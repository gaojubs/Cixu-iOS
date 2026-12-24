"""Writes a PyTorch model as an ONNX file for the Android app.

Its numbers take 16 or 8 bits instead of 32. The first steps of the network widen
them again, and ONNX Runtime does that only once, when it opens the file. So the
file is small, and the network still computes with full precision.

An ONNX file is a list of numbered fields (protobuf). Few of them have to change,
so they are read and written right here, without the package "onnx".
"""
import io
import os

import numpy as np

FLOAT, INT8, HALF = 1, 3, 10    # kinds of numbers in an ONNX file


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
    """The number, the contents and all bytes of every field."""
    at = 0
    while at < len(data):
        start = at
        key, at = number(data, at)
        if key & 7 == 0:
            value, at = number(data, at)
        else:
            size, at = {1: (8, at), 5: (4, at)}.get(key & 7) or number(data, at)
            value = data[at:at + size]
            at += size
        yield key >> 3, value, data[start:at]


def varint(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)
    return bytes(out)


def field(key, value):
    if isinstance(value, int):
        return varint(key << 3) + varint(value)
    value = value.encode() if isinstance(value, str) else bytes(value)
    return varint(key << 3 | 2) + varint(len(value)) + value


def tensor(name, kind, numbers):
    return b''.join(field(1, size) for size in numbers.shape) + field(2, kind) + field(8, name) + field(9, numbers.tobytes())


def step(kind, inputs, output, attribute=b''):
    return (b''.join(field(1, name) for name in inputs) + field(2, output) + field(3, output + '/' + kind) + field(4, kind) + attribute)


# "to" is a whole number and says which kind of numbers comes out.
widen = field(5, field(1, 'to') + field(3, FLOAT) + field(20, 2))


def eight_bits(weight):
    """Whole numbers up to 127, and a factor for each row or for each column."""
    best = None
    for axis in (0, 1):
        scale = np.maximum(np.abs(weight).max(axis, keepdims=True), 1e-9) / 127
        whole = np.clip(np.round(weight / scale), -127, 127)
        error = float(np.square(whole * scale - weight).mean())
        if best is None or error < best[0]:
            best = error, whole.astype(np.int8), scale.astype(np.float32)
    return best[1:]


def smaller(model, bits):
    out = b''
    for key, value, whole in fields(memoryview(model)):
        if key != 7:
            out += bytes(whole)
            continue
        first, rest, weights = [], [], []
        for k, v, w in fields(value):
            if k != 5:
                rest.append(bytes(w))
                continue
            shape, kind, name, raw = [], 0, '', b''
            for part, content, _ in fields(v):
                if part == 1 and isinstance(content, int):
                    shape.append(content)
                elif part == 1:
                    at = 0
                    while at < len(content):
                        size, at = number(content, at)
                        shape.append(size)
                elif part == 2:
                    kind = content
                elif part == 8:
                    name = bytes(content).decode()
                elif part == 9:
                    raw = content
            if kind != FLOAT or len(raw) < 4000:
                rest.append(bytes(w))
                continue
            numbers = np.frombuffer(raw, '<f4').reshape(shape)
            if bits == 8 and len(shape) == 2:
                whole_numbers, scale = eight_bits(numbers)
                weights += [tensor(name + '_small', INT8, whole_numbers), tensor(name + '_scale', FLOAT, scale)]
                first += [step('Cast', [name + '_small'], name + '_wide', widen), step('Mul', [name + '_wide', name + '_scale'], name)]
            else:
                weights.append(tensor(name + '_half', HALF, numbers.astype('<f2')))
                first.append(step('Cast', [name + '_half'], name, widen))
        graph = b''.join(field(1, x) for x in first) + b''.join(rest) + b''.join(field(5, x) for x in weights)
        out += field(7, graph)
    return out


def write(model, example, path, inputs, outputs, changing, bits):
    """"changing" names the sizes that differ from text to text, see dynamic_axes."""
    import torch
    from torch.onnx._internal.torchscript_exporter import onnx_proto_utils
    # Only for networks that bring steps of their own. It would need the package onnx.
    onnx_proto_utils._add_onnxscript_fn = lambda data, _: data
    made = io.BytesIO()
    with torch.no_grad():
        torch.onnx.export(model, example, made, dynamo=False, opset_version=17,
                          input_names=inputs, output_names=outputs, dynamic_axes=changing)
    data = smaller(made.getvalue(), bits)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as file:
        file.write(data)
    print(path.rsplit('/', 1)[-1], '%.1f MB instead of %.1f' % (len(data) / 1e6, len(made.getvalue()) / 1e6))
