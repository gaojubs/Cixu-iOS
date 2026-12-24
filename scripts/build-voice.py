"""Turns the voice Alba into two models, so that the phone can read any word or
sentence without a connection. An iPhone uses Core ML, Android ONNX Runtime.

  modules/cixu-widgets/ios/Voice/Text.mlmodelc    signs for sounds → how long each
                                                  one lasts and what it is like
  modules/cixu-widgets/ios/Voice/Sound.mlmodelc   that, for each 256 samples → sound
  modules/cixu-widgets/android/src/main/assets/cixu/
    Text.onnx and Sound.onnx                      the same two for Android

Source (see 来源与鸣谢 in the app): en_GB-alba-medium.onnx of Piper. This file only
holds numbers, so they are read directly, and the network is written down again
below. "check" compares it with the original, sample by sample.

Usage: python3 scripts/build-voice.py en_GB-alba-medium.onnx [check]

Needs numpy, torch, coremltools and Xcode; onnxruntime for "check".
"""
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile

import numpy as np
import torch
import torch.nn.functional as F

import android_model

HERE = os.path.dirname(os.path.abspath(__file__))
FOLDER = os.path.join(HERE, '../modules/cixu-widgets/ios/Voice')
ANDROID = os.path.join(HERE, '../modules/cixu-widgets/android/src/main/assets/cixu')
WIDTH, HEADS, NEAR, BINS, LIMIT = 192, 2, 4, 10, 5.0


def weights(path):
    """The named arrays of an ONNX file, and those of its single convolutions."""
    def number(data, at):
        result = shift = 0
        while True:
            byte = data[at]
            at += 1
            result |= (byte & 127) << shift
            if byte < 128:
                return result, at
            shift += 7

    def fields(data):
        at = 0
        while at < len(data):
            key, at = number(data, at)
            if key & 7 == 0:
                value, at = number(data, at)
            else:
                size, at = {1: (8, at), 5: (4, at)}.get(key & 7) or number(data, at)
                value = data[at:at + size]
                at += size
            yield key >> 3, value

    def array(data):
        shape, kind, name, raw = [], 0, '', b''
        for key, value in fields(data):
            if key == 1:
                at = 0
                while not isinstance(value, int) and at < len(value):
                    size, at = number(value, at)
                    shape.append(size)
                if isinstance(value, int):
                    shape.append(value)
            elif key == 2:
                kind = value
            elif key == 8:
                name = bytes(value).decode()
            elif key == 9:
                raw = value
        return name, np.frombuffer(raw, '<f4').reshape(shape) if kind == 1 and len(raw) else None

    graph = next(value for key, value in fields(memoryview(open(path, 'rb').read())) if key == 7)
    found, places = {}, {}
    for key, value in fields(graph):
        if key == 5:
            name, numbers = array(value)
            if numbers is not None:
                found[name] = numbers
        elif key == 1:
            node = [(k, bytes(v).decode()) for k, v in fields(value) if k in (1, 3, 4)]
            inputs, name = [v for k, v in node if k == 1], next((v for k, v in node if k == 3), '')
            if (4, 'Conv') in node:
                # "/flow/flows.6/enc/in_layers.0/Conv" has weights without a name.
                place = name.strip('/').rsplit('/', 1)[0].replace('/', '.')
                places[place] = inputs[1:]
    for place, inputs in places.items():
        for kind, name in zip(('weight', 'bias'), inputs):
            found[place + '.' + kind] = found[name]
    # These two have other names there.
    found['enc_p.emb.weight'], found['dp.flows.0.scale'] = found['sid'], found['/dp/flows.0/Exp_output_0']
    return {name: torch.tensor(np.array(numbers)) for name, numbers in found.items()}


class Part(torch.nn.Module):
    def __init__(self, found, prefix):
        super().__init__()
        self.names = {}
        for i, (name, numbers) in enumerate((n, v) for n, v in found.items() if n.startswith(prefix)):
            self.register_buffer('w%d' % i, numbers.clone())
            self.names[name] = 'w%d' % i

    def __getitem__(self, name):
        return getattr(self, self.names[name])

    def conv(self, name, x, dilation=1, groups=1):
        weight = self[name + '.weight']
        bias = self[name + '.bias'] if name + '.bias' in self.names else None
        return F.conv1d(x, weight, bias, padding=(weight.shape[2] - 1) * dilation // 2, dilation=dilation, groups=groups)

    def norm(self, name, x):
        x = x - x.mean(1, keepdim=True)
        x = x * torch.rsqrt((x * x).mean(1, keepdim=True) + 1e-5)
        return x * self[name + '.gamma'].view(1, -1, 1) + self[name + '.beta'].view(1, -1, 1)


class Text(Part):
    """Signs → mean, spread and logarithm of the length of each."""

    def attention(self, name, x, band):
        size = WIDTH // HEADS
        q, k, v = (self.conv(name + '.conv_' + c, x).view(HEADS, size, -1).transpose(1, 2) for c in 'qkv')
        q = q / math.sqrt(size)
        near = torch.matmul(q, self[name + '.emb_rel_k'][0].t())
        scores = torch.matmul(q, k.transpose(1, 2)) + torch.matmul(near.unsqueeze(2), band.transpose(1, 2)).squeeze(2)
        share = torch.softmax(scores, -1)
        near = torch.matmul(share.unsqueeze(2), band).squeeze(2)
        out = torch.matmul(share, v) + torch.matmul(near, self[name + '.emb_rel_v'][0])
        return self.conv(name + '.conv_o', out.transpose(1, 2).reshape(1, WIDTH, -1))

    def separable(self, name, x):
        for i in range(3):
            y = self.conv(f'{name}.convs_sep.{i}', x, 3 ** i, WIDTH)
            y = F.gelu(self.norm(f'{name}.norms_1.{i}', y))
            y = self.conv(f'{name}.convs_1x1.{i}', y)
            x = x + F.gelu(self.norm(f'{name}.norms_2.{i}', y))
        return x

    def spline(self, name, z, x):
        """Bends the second row of z, with a curve that depends on the first."""
        first, second = z[:, :1], z[:, 1:]
        h = self.conv(name + '.proj', self.separable(name + '.convs', self.conv(name + '.pre', first) + x))[0].t()
        value = second[0].t()

        def steps(part):
            sizes = 1e-3 + (1 - 1e-3 * BINS) * torch.softmax(part / math.sqrt(WIDTH), -1)
            sizes = sizes * 2 * LIMIT
            ends = torch.cumsum(sizes, -1) - LIMIT
            return sizes, ends - sizes
        widths, lefts = steps(h[:, :BINS])
        heights, floors = steps(h[:, BINS:2 * BINS])
        slopes = 1e-3 + F.softplus(h[:, 2 * BINS:])
        one = torch.ones_like(value)
        before, after = torch.cat([one, slopes], 1), torch.cat([slopes, one], 1)
        # The step that the value falls into.
        above = (value >= floors[:, 1:]).float()
        here = torch.cat([one, above], 1) - torch.cat([above, torch.zeros_like(value)], 1)
        width, left, height, floor, before, after = (
            (part * here).sum(1, keepdim=True) for part in (widths, lefts, heights, floors, before, after))
        slope, up = height / width, value - floor
        bend = up * (before + after - 2 * slope)
        a, b, c = bend + height * (slope - before), height * before - bend, -slope * up
        bent = 2 * c / (-b - torch.sqrt(torch.clamp(b * b - 4 * a * c, min=0))) * width + left
        inside = (value.abs() <= LIMIT).float()
        return torch.cat([first, (inside * bent + (1 - inside) * value).t().unsqueeze(0)], 1)

    def forward(self, signs, noise):
        x = F.embedding(signs[0].long(), self['enc_p.emb.weight']).t().unsqueeze(0) * math.sqrt(WIDTH)
        place = torch.cumsum(torch.ones_like(x[0, 0]), 0)
        offsets = torch.arange(-NEAR, NEAR + 1).float()
        band = ((place.view(1, -1, 1) - place.view(-1, 1, 1) - offsets.view(1, 1, -1)).abs() < .5).float()
        for i in range(6):
            x = self.norm(f'enc_p.encoder.norm_layers_1.{i}', x + self.attention(f'enc_p.encoder.attn_layers.{i}', x, band))
            y = self.conv(f'enc_p.encoder.ffn_layers.{i}.conv_2', torch.relu(self.conv(f'enc_p.encoder.ffn_layers.{i}.conv_1', x)))
            x = self.norm(f'enc_p.encoder.norm_layers_2.{i}', x + y)
        stats = self.conv('enc_p.proj', x)
        x = self.conv('dp.proj', self.separable('dp.convs', self.conv('dp.pre', x)))
        z = noise
        for i in (7, 5, 3):
            z = self.spline(f'dp.flows.{i}', z.flip(1), x)
        z = (z.flip(1) - self['dp.flows.0.m'].view(1, 2, 1)) * self['dp.flows.0.scale'].view(1, 2, 1)
        return stats[:, :WIDTH], torch.exp(stats[:, WIDTH:]), z[:, :1]


class Sound(Part):
    """One column for each 256 samples → the samples."""

    def forward(self, columns):
        z = columns
        for i in (6, 4, 2, 0):
            z = z.flip(1)
            first, second = z[:, :WIDTH // 2], z[:, WIDTH // 2:]
            x, out = self.conv(f'flow.flows.{i}.pre', first), 0
            for j in range(4):
                y = self.conv(f'flow.flows.{i}.enc.in_layers.{j}', x)
                y = self.conv(f'flow.flows.{i}.enc.res_skip_layers.{j}', torch.tanh(y[:, :WIDTH]) * torch.sigmoid(y[:, WIDTH:]))
                if j < 3:
                    x, y = x + y[:, :WIDTH], y[:, WIDTH:]
                out = out + y
            z = torch.cat([first, second - self.conv(f'flow.flows.{i}.post', out)], 1)
        x = self.conv('dec.conv_pre', z)
        for i, stride in enumerate((8, 8, 4)):
            name = f'dec.ups.{i}'
            x = F.conv_transpose1d(F.leaky_relu(x, .1), self[name + '.weight'], self[name + '.bias'], stride, stride // 2)
            parts = 0
            for j, dilations in enumerate(((1, 2), (2, 6), (3, 12))):
                y = x
                for k, dilation in enumerate(dilations):
                    y = y + self.conv(f'dec.resblocks.{3 * i + j}.convs.{k}', F.leaky_relu(y, .1), dilation)
                parts = parts + y
            x = parts / 3
        return torch.tanh(self.conv('dec.conv_post', F.leaky_relu(x, .01)))[0, 0]


def spoken(text, sound, signs, spread=.4, wobble=.1, seed=0):
    """What the app does with the two models."""
    chance = np.random.default_rng(seed)
    signs = np.array([signs], np.int32)
    mean, scale, length = text(signs, chance.standard_normal((1, 2, signs.shape[1]), np.float32) * np.float32(wobble))
    counts = np.ceil(np.exp(length[0, 0])).astype(int)
    columns = np.repeat(mean, counts, 2), np.repeat(scale, counts, 2)
    return sound(columns[0] + columns[1] * chance.standard_normal(columns[0].shape, np.float32) * np.float32(spread))


def convert(text, sound, folder):
    import coremltools as ct
    from coremltools.converters.mil.mil import Builder
    from coremltools.converters.mil.mil.passes.graph_pass import AbstractGraphPass
    from coremltools.converters.mil.mil.passes.helper import block_context_manager
    from coremltools.converters.mil.mil.passes.pass_registry import register_pass

    @register_pass(namespace='cixu')
    class store_half(AbstractGraphPass):
        """Keeps the big constants with 16 bits. They are widened when the model is
        opened. Computing with 16 bits as well would add a faint hiss."""

        def apply(self, program):
            for function in program.functions.values():
                self.shorten(function)

        @block_context_manager
        def shorten(self, block):
            for op in list(block.operations):
                value = op.outputs[0].val if op.op_type == 'const' else None
                if getattr(value, 'dtype', None) == np.float32 and value.size > 1000:
                    old = op.outputs[0]
                    new = Builder.constexpr_cast(source_val=value.astype(np.float16), output_dtype='fp32', before_op=op, name=old.name + '_wide')
                    block.replace_uses_of_var_after_op(anchor_op=op, old_var=old, new_var=new, no_check_var_types=True)
                    block.remove_ops([op])

    passes = ct.PassPipeline.DEFAULT
    passes.append_pass('cixu::store_half')
    signs, size = torch.ones(1, 40, dtype=torch.int32), ct.RangeDim(4, 1500, default=40)
    long = ct.RangeDim(4, 6000, default=100)
    options = dict(minimum_deployment_target=ct.target.iOS16, compute_precision=ct.precision.FLOAT32,
                   compute_units=ct.ComputeUnit.CPU_ONLY, pass_pipeline=passes)
    made = {
        'Text': ct.convert(torch.jit.trace(text, (signs, torch.zeros(1, 2, 40))),
                           inputs=[ct.TensorType(name='signs', shape=(1, size), dtype=np.int32), ct.TensorType(name='noise', shape=(1, 2, size), dtype=np.float32)],
                           outputs=[ct.TensorType(name=name, dtype=np.float32) for name in ('mean', 'spread', 'length')], **options),
        'Sound': ct.convert(torch.jit.trace(sound, torch.zeros(1, WIDTH, 100)),
                            inputs=[ct.TensorType(name='columns', shape=(1, WIDTH, long), dtype=np.float32)],
                            outputs=[ct.TensorType(name='samples', dtype=np.float32)], **options),
    }
    os.makedirs(folder, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        for name, model in made.items():
            model.author, model.license = 'Piper, en_GB-alba-medium', 'CC BY 4.0'
            model.save(f'{work}/{name}.mlpackage')
            shutil.rmtree(f'{folder}/{name}.mlmodelc', ignore_errors=True)
            subprocess.run(['xcrun', 'coremlcompiler', 'compile', f'{work}/{name}.mlpackage', folder], check=True, stdout=subprocess.DEVNULL)


def convert_android(text, sound, folder):
    changing = {'signs': {1: 'signs'}, **dict.fromkeys(('noise', 'mean', 'spread', 'length'), {2: 'signs'})}
    android_model.write(text, (torch.ones(1, 40, dtype=torch.int32), torch.zeros(1, 2, 40)), f'{folder}/Text.onnx',
                        ['signs', 'noise'], ['mean', 'spread', 'length'], changing, 16)
    android_model.write(sound, (torch.zeros(1, WIDTH, 100),), f'{folder}/Sound.onnx',
                        ['columns'], ['samples'], {'columns': {2: 'steps'}, 'samples': {0: 'samples'}}, 16)


def check(path, text, sound, folder, android):
    """Without chance, all four have to give the same samples."""
    import time
    import coremltools as ct
    import onnxruntime
    original, *small = [onnxruntime.InferenceSession(x, providers=['CPUExecutionProvider'])
                        for x in (path, f'{android}/Text.onnx', f'{android}/Sound.onnx')]
    plain = (lambda signs, noise: [x.numpy() for x in text(torch.tensor(signs), torch.tensor(noise))],
             lambda columns: sound(torch.tensor(columns)).numpy())
    parts = [ct.models.CompiledMLModel(f'{folder}/{name}.mlmodelc', ct.ComputeUnit.CPU_ONLY) for name in ('Text', 'Sound')]

    def first(signs, noise):
        out = parts[0].predict({'signs': signs, 'noise': noise})
        return out['mean'], out['spread'], out['length']
    phone = first, lambda columns: parts[1].predict({'columns': columns})['samples']
    other = (lambda signs, noise: small[0].run(None, {'signs': signs, 'noise': noise}),
             lambda columns: small[1].run(None, {'columns': columns})[0])
    chance = np.random.default_rng(3)
    for count in (12, 40, 90, 200, 400):
        signs = np.zeros(2 * count + 3, np.int64)
        signs[0], signs[2:-1:2], signs[-1] = 1, chance.choice([14, 21, 24, 26, 31, 32, 59, 74, 120, 3, 100, 88], count), 2
        start = time.time()
        true = original.run(None, {'input': signs[None], 'input_lengths': np.array([len(signs)]), 'scales': np.array([0, 1, 0], np.float32)})[0].ravel()
        times = [time.time() - start]
        for models in (plain, phone, other):
            start = time.time()
            made = spoken(*models, signs, 0, 0)
            times.append(time.time() - start)
            same = len(made) == len(true)
            print(len(signs), 'signs', len(true) / 22050, 's |', 'same length' if same else (len(made), len(true)),
                  '| noise %.1f dB' % (10 * np.log10(np.mean((made - true) ** 2) / np.mean(true ** 2))) if same else '', '| %.0f ms' % (1000 * times[-1]))
        print('   original', round(1000 * times[0]), 'ms')


def main():
    found = weights(sys.argv[1])
    with torch.no_grad():
        text, sound = Text(found, ('enc_p.', 'dp.')).eval(), Sound(found, ('flow.', 'dec.')).eval()
        if 'check' not in sys.argv:
            convert(text, sound, FOLDER)
            convert_android(text, sound, ANDROID)
        else:
            check(sys.argv[1], text, sound, FOLDER, ANDROID)


if __name__ == '__main__':
    main()
