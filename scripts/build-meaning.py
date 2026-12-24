"""Makes what the app needs to search by meaning: 抠门 finds "stingy".

  modules/cixu-widgets/ios/Meaning/
    Meaning.mlmodelc          turns a Chinese text into 128 numbers
    characters.txt            the characters that it knows
    meaning.bin               such a row for each meaning and each entry
  modules/cixu-widgets/android/src/main/assets/cixu/
    Meaning.onnx              the same model for Android, which takes the other two
                              files from the folder above
  assets/meaning.json         the edition of the dictionary these rows belong to
  scripts/meaning-axes.npy    the 128 directions that are kept of the 1024 numbers
                              the larger model gives

A larger model says what the meanings and entries of the dictionary mean. It is
far too big for the app, so a small one has learnt to put what people type where
the larger one would. Texts that mean the same have rows in the same direction.
What people say and no dictionary explains is in spoken-words.txt.

Sources (see 来源与鸣谢 in the app):
  Qwen3-Embedding-0.6B (Apache 2.0)   the larger model, a folder of Hugging Face
  bge-small-zh-v1.5 (MIT)             the model that the small one is made of
  ECDICT, Tatoeba, spoken-words.txt   the words and sentences it learns from

Usage: python3 scripts/build-meaning.py rows WORK qwen ecdict.csv
       python3 scripts/build-meaning.py model WORK qwen ecdict.csv bge cmn.txt words.txt

"rows" is needed after build-decks.py has changed the dictionary. "model" makes a
new small model as well, which takes about half an hour on an M-series Mac.
words.txt is a list of common Chinese words, one on each line. For the model in
the app these were the vocabularies of several tokenizers and of the word vectors
in macOS. WORK is a folder for what need not be computed twice.

Needs numpy, torch, transformers, tokenizers, safetensors, coremltools and Xcode.
"""
import collections
import copy
import csv
import gzip
import importlib.util
import json
import math
import os
import random
import re
import shutil
import sqlite3
import struct
import subprocess
import sys
import zlib

import numpy as np

import android_model

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = os.path.join(ROOT, 'modules', 'cixu-widgets', 'ios', 'Meaning')
ANDROID = os.path.join(ROOT, 'modules', 'cixu-widgets', 'android', 'src', 'main', 'assets', 'cixu')
AXES = os.path.join(ROOT, 'scripts', 'meaning-axes.npy')
WIDTH = 128     # numbers in a row
PLACES = 18     # characters the small model reads, with the begin and the end
SHARE = .6      # how much the best meaning counts, the rest is for the whole entry
LATER = .01     # what each place further back in the list of meanings costs
RARE, FORM, NAME = .012, .03, .05   # costs of rare words, inflected forms and names
USUAL = 600     # the first words are all equally common, or "the" would fit everything
OTHER = .03     # cost of a word that is in no list of the app and not among the first 6000
TASK = 'Instruct: Given a Chinese word, slang expression or description, retrieve the dictionary definition with the same meaning\nQuery:'
CHINESE = re.compile('[\u4e00-\u9fff]+')
csv.field_size_limit(10 ** 9)

spec = importlib.util.spec_from_file_location('decks', os.path.join(ROOT, 'scripts', 'build-decks.py'))
decks = importlib.util.module_from_spec(spec)
spec.loader.exec_module(decks)


def unit(rows):
    return rows / np.maximum(np.linalg.norm(rows, axis=1, keepdims=True), 1e-9)


# ---- What the dictionary says

class Dictionary:
    """The table "words", with the meanings as they are written in the sources."""

    def __init__(self, ecdict):
        path = 'file:' + os.path.join(ROOT, 'assets', 'dictionary.db') + '?mode=ro'
        database = sqlite3.connect(path, uri=True)
        self.rows = database.execute('SELECT rank, word, senses FROM words ORDER BY rank').fetchall()
        self.listed = set(decks.school())
        for (payload,) in database.execute("SELECT payload FROM pages WHERE name LIKE 'deck-%'"):
            self.listed.update(row[0].lower() for row in json.loads(gzip.decompress(payload)))
        self.words = [word for _, word, _ in self.rows]
        self.senses = [[x for x in senses[1:-1].split(';') if x] for _, _, senses in self.rows]
        self.distinct = list(dict.fromkeys(x for senses in self.senses for x in senses))
        place = {word: i for i, word in enumerate(self.words)}
        lower = {word.lower(): i for i, word in enumerate(self.words)}
        # The search by characters writes 大象 as 大像. A model wants the real word.
        seen = collections.defaultdict(collections.Counter)

        def note(meaning):
            for _, items in decks.senses(meaning):
                for item in items:
                    seen[decks.fold(item)][item] += 1
        base = {}
        for row in csv.DictReader(open(ecdict, encoding='utf-8', newline='')):
            i = place.get(row['word'])
            if i is None:
                continue
            note(row['translation'])
            for part in row['exchange'].split('/'):
                if part[:2] == '0:' and part[2:].lower() != row['word'].lower() and part[2:].lower() in lower:
                    base[i] = lower[part[2:].lower()]
        for meanings in (decks.school(), decks.written()):
            for meaning in meanings.values():
                note(meaning)
        everyday = [item.split()[1:] for line in open(os.path.join(ROOT, 'scripts', 'everyday-senses.txt'), encoding='utf-8')
                    if line[0] != '#' for item in line.strip().split('|')]
        self.phrases = set(decks.phrases())
        ours = [meaning for _, meaning in decks.phrases().values()] + [entry[1] for entry in decks.slang().values()]
        for items in [decks.names(meaning) for meaning in ours] + everyday:
            for item in items:
                seen[decks.fold(item)][item] += 1
        written = {x: seen[x].most_common(1)[0][0] if x in seen else x for x in self.distinct}
        self.meanings = [written[x] for x in self.distinct]
        self.entries = [(word + '：' + '，'.join(written[x] for x in senses[:8]))[:60].replace('\n', ' ')
                        for word, senses in zip(self.words, self.senses)]
        # "believed" only repeats what "believe" says, or has a meaning of its own.
        self.forms = set(base)
        self.repeated = {i for i, b in base.items()
                         if len(set(self.senses[i]) - set(self.senses[b])) <= .34 * len(set(self.senses[i]))}

    def edition(self):
        text = '\n'.join(f'{rank}\t{word}\t{senses}' for rank, word, senses in self.rows)
        return zlib.crc32(text.encode()) & 0x7fffffff


# ---- What the larger model makes of it

class Larger:
    END = 151643

    def __init__(self, folder):
        import torch
        from tokenizers import Tokenizer
        from transformers import AutoModel
        self.torch = torch
        self.model = AutoModel.from_pretrained(folder, local_files_only=True, use_safetensors=True, dtype=torch.float16).eval().to('mps')
        self.split = Tokenizer.from_file(os.path.join(folder, 'tokenizer.json'))

    def rows(self, texts, task='', batch=1024):
        """A row of 1024 numbers for each text. The task is read only once."""
        from transformers import DynamicCache
        torch, end = self.torch, self.END
        out = np.zeros((len(texts), 1024), np.float16)
        order = np.argsort([len(x) for x in texts], kind='stable')
        read = lambda text: [x for x in self.split.encode(text).ids if x != end]
        with torch.inference_mode():
            before = read(task) if task else []
            start = DynamicCache()
            if before:
                self.model(input_ids=torch.tensor([before], device='mps'), past_key_values=start, use_cache=True)
            for at in range(0, len(texts), batch):
                which = order[at:at + batch]
                ids = [read(texts[i])[:63] + [end] for i in which]
                n, width = len(ids), max(map(len, ids))
                table, used = torch.full((n, width), end), torch.zeros((n, width), dtype=torch.long)
                for i, row in enumerate(ids):
                    table[i, :len(row)] = torch.tensor(row)
                    used[i, :len(row)] = 1
                last = (used.sum(1) - 1).to('mps')
                mask = torch.cat([torch.ones((n, len(before)), dtype=torch.long), used], 1).to('mps')
                extra = {}
                if before:
                    cache = copy.deepcopy(start)
                    cache.batch_repeat_interleave(n)
                    extra = {'past_key_values': cache}
                hidden = self.model(input_ids=table.to('mps'), attention_mask=mask, use_cache=bool(before), **extra).last_hidden_state
                row = hidden[torch.arange(n, device='mps'), last].float()
                out[which] = torch.nn.functional.normalize(row, dim=1).cpu().numpy()
        assert np.isfinite(out).all()
        return out


class Work:
    """Rows of the larger model that are known already, in a folder."""

    def __init__(self, folder, larger):
        self.folder, self.larger, self.model = folder, larger, None
        os.makedirs(folder, exist_ok=True)

    def rows(self, name, texts, task=''):
        path = os.path.join(self.folder, name + '.npz')
        kept = np.load(path) if os.path.exists(path) else {'texts': np.array([], str), 'rows': np.zeros((0, 1024), np.float16)}
        known, rows = list(kept['texts']), kept['rows']
        there = set(known)
        new = [x for x in dict.fromkeys(texts) if x not in there]
        if new:
            print(name + ':', len(new), 'new texts', flush=True)
            self.model = self.model or Larger(self.larger)
            rows = np.concatenate([rows, self.model.rows(new, task)])
            known += new
            np.savez(path, texts=np.array(known), rows=rows)
        at = {text: i for i, text in enumerate(known)}
        return rows[[at[x] for x in texts]].astype(np.float32)


# ---- The rows for the phone

def packed(rows):
    """Four bits for each number, in steps that fit the row best."""
    best, fit = None, None
    for reach in (2.2, 2.6, 3.0):
        step = rows.std(1, keepdims=True) * reach / 7.5
        level = np.clip(np.floor(rows / step), -8, 7)
        alike = (rows * unit(level + .5)).sum(1)
        if best is None:
            best, fit = level, alike
        else:
            best = np.where((alike > fit)[:, None], level, best)
            fit = np.maximum(alike, fit)
    code = (best + 8).astype(np.uint8)
    return code[:, 0::2] | code[:, 1::2] << 4


def write_rows(dictionary, meanings, entries, axes):
    n = len(dictionary.rows)
    ranks = np.array([rank for rank, _, _ in dictionary.rows])
    number = {x: i for i, x in enumerate(dictionary.distinct)}
    links = [number[x] for senses in dictionary.senses for x in senses]
    starts = np.cumsum([0] + [len(senses) for senses in dictionary.senses])
    is_in = lambda some: np.array([i in some for i in range(n)], float)
    # The place among the single words: phrases do not make a word rarer.
    place = np.cumsum([word not in dictionary.phrases for word in dictionary.words])
    other = np.array([at > 6000 and word.lower() not in dictionary.listed for at, word in zip(place, dictionary.words)])
    costs = (RARE * np.log2(np.maximum(ranks, USUAL) + 1) + FORM * is_in(dictionary.forms) + 9 * is_in(dictionary.repeated) +
             NAME * np.array([word[:1].isupper() for word in dictionary.words]) + OTHER * other)
    edition = dictionary.edition()
    head = struct.pack('<6i2f', 0x314D5843, edition, WIDTH, len(meanings), n, len(links), SHARE, LATER)
    data = head + b''.join(x.tobytes() for x in (
        ranks.astype('<i4'), starts.astype('<i4'), np.array(links, '<i4'), costs.astype('<f4'),
        packed(unit(meanings @ axes)), packed(unit(entries @ axes))))
    os.makedirs(FOLDER, exist_ok=True)
    open(os.path.join(FOLDER, 'meaning.bin'), 'wb').write(data)
    json.dump({'edition': edition}, open(os.path.join(ROOT, 'assets', 'meaning.json'), 'w'))
    print('meaning.bin: %d meanings, %d entries, %.1f MB' % (len(meanings), n, len(data) / 1e6))


# ---- The small model

def small_model(count):
    """Four layers, like the one it is made of. It only knows single characters."""
    import torch
    from torch import nn

    class Layer(nn.Module):
        def __init__(self, d=512, wide=2048):
            super().__init__()
            self.q, self.k, self.v, self.o = (nn.Linear(d, d) for _ in range(4))
            self.up, self.down = nn.Linear(d, wide), nn.Linear(wide, d)
            self.n1, self.n2 = nn.LayerNorm(d, eps=1e-12), nn.LayerNorm(d, eps=1e-12)

        def forward(self, x, mask, b, n):
            split = lambda y: y.reshape(b, n, 8, 64).permute(0, 2, 1, 3)
            to = torch.softmax(torch.matmul(split(self.q(x)), split(self.k(x)).permute(0, 1, 3, 2)) / 8 + mask, -1)
            x = self.n1(x + self.o(torch.matmul(to, split(self.v(x))).permute(0, 2, 1, 3).reshape(b, n, 512)))
            return self.n2(x + self.down(nn.functional.gelu(self.up(x))))

    class Small(nn.Module):
        def __init__(self, d=512):
            super().__init__()
            self.word, self.place = nn.Embedding(count, d), nn.Parameter(torch.zeros(PLACES, d))
            self.norm = nn.LayerNorm(d, eps=1e-12)
            self.layers = nn.ModuleList(Layer() for _ in range(4))
            self.out = nn.Linear(d, WIDTH)
            self.size = None    # Core ML needs to know how many texts and characters

        def forward(self, ids):
            b, n = self.size or ids.shape
            used = (ids != 0).to(torch.float32)
            mask = (1 - used).reshape(b, 1, 1, n) * -1e4
            x = self.norm(self.word(ids) + self.place[:n])
            for layer in self.layers:
                x = layer(x, mask, b, n)
            # The first place, together with the mean of all characters.
            used = used.reshape(b, n, 1)
            return self.out(x[:, 0] + (x * used).sum(1) / used.sum(1))
    return Small()


def numbered(texts, characters):
    """0 fills up, 1 is any other character, 2 begins and 3 ends the text."""
    at = {c: i + 4 for i, c in enumerate(characters)}
    out = np.zeros((len(texts), PLACES), np.int64)
    for i, text in enumerate(texts):
        row = [2] + [at.get(c, 1) for c in text.lower() if not c.isspace()][:PLACES - 2] + [3]
        out[i, :len(row)] = row
    return out


def begin(folder, texts):
    """The original model with only the single characters that the app may meet."""
    import torch
    from safetensors.torch import load_file
    listed = open(os.path.join(folder, 'vocab.txt'), encoding='utf-8').read().split('\n')
    met = set(''.join(texts).lower())
    met |= set(bytes([a, b]).decode('gb2312', 'ignore') for a in range(0xB0, 0xF8) for b in range(0xA1, 0xFF))
    characters = [c for c in listed if len(c) == 1 and c in met and re.match(r'[\u4e00-\u9fffa-z0-9·\-+%&]', c)]
    at = {c: i for i, c in enumerate(listed) if c}
    model = small_model(len(characters) + 4)
    weights = load_file(os.path.join(folder, 'model.safetensors'))
    get = lambda name: weights.get(name, weights.get('bert.' + name))
    with torch.no_grad():
        model.word.weight.copy_(get('embeddings.word_embeddings.weight')[[at[c] for c in ['[PAD]', '[UNK]', '[CLS]', '[SEP]'] + characters]])
        model.place.copy_(get('embeddings.position_embeddings.weight')[:PLACES] + get('embeddings.token_type_embeddings.weight')[0])
        model.norm.weight.copy_(get('embeddings.LayerNorm.weight'))
        model.norm.bias.copy_(get('embeddings.LayerNorm.bias'))
        for i, layer in enumerate(model.layers):
            for part, name in (('q', 'attention.self.query'), ('k', 'attention.self.key'), ('v', 'attention.self.value'), ('o', 'attention.output.dense'),
                               ('n1', 'attention.output.LayerNorm'), ('up', 'intermediate.dense'), ('down', 'output.dense'), ('n2', 'output.LayerNorm')):
                for kind in ('weight', 'bias'):
                    getattr(getattr(layer, part), kind).copy_(get(f'encoder.layer.{i}.{name}.{kind}'))
    return model, characters


def lessons(dictionary, ecdict, tatoeba, wordlist):
    """What people may type into the search, and what the spoken words mean."""
    chance = random.Random(11)
    spoken = {}
    for line in open(os.path.join(ROOT, 'scripts', 'spoken-words.txt'), encoding='utf-8'):
        if line[0] != '#':
            for item in line.strip().split('|'):
                word, meaning = item.split('=')
                assert word not in spoken, word
                spoken[word] = meaning.split()
    listed = [x.strip() for x in open(wordlist, encoding='utf-8') if 2 <= len(x.strip()) <= 8 and CHINESE.fullmatch(x.strip())]
    clauses = set()
    for line in open(tatoeba, encoding='utf-8'):
        for part in re.split(r'[，。！？、；：“”…,.!?\s]+', line.split('\t')[1]):
            part = ''.join(CHINESE.findall(part))
            if 2 <= len(part) <= 14:
                clauses.add(part)
    clauses = sorted(clauses)
    usual = set(''.join(listed + clauses))
    terms = set()
    for row in csv.DictReader(open(ecdict, encoding='utf-8', newline='')):
        terms.update(x for x in CHINESE.findall(row['translation']) if 2 <= len(x) <= 9 and set(x) <= usual)
    terms = sorted(terms)
    some = lambda low, high, most: chance.sample([x for x in terms if low <= len(x) <= high], most)
    shapes = ('很{} 不{} {}的人 {}的东西 喜欢{} 爱{} 没{} 太{}了 {}的 非常{} 不会{} {}的地方 怕{} 想{} {}的时候 没有{} 特别{} 不想{} 被{} {}了 有点{} 让人{} '
              '{}的感觉 会{} 专门{}的人 做{}的人 看{} 买{} 一种{} 总是{} 不喜欢{} 容易{} 说{} 给人{} {}工具 {}一下').split()
    short = [x for x in listed if len(x) <= 3]
    made = {chance.choice(shapes).format(chance.choice(short)) for _ in range(92000)}
    explained = [x for meaning in spoken.values() for x in meaning]
    texts = [x for x in dict.fromkeys(dictionary.meanings + listed + [x for x in terms if len(x) == 2] + clauses +
                                      some(3, 4, 110000) + some(5, 9, 50000) + sorted(made) + explained)
             if len(x) <= 14 and x not in spoken]
    # What people look up most often counts three times.
    common = [x for rank, _, senses in dictionary.rows if rank <= 15000 for x in senses[1:-1].split(';')]
    return texts, set(listed) | set(common), spoken


def teach(dictionary, meanings, entries, axes, work, bge, sources):
    import torch
    from torch.nn import functional as F
    texts, often, spoken = lessons(dictionary, *sources)
    if os.environ.get('SAMPLE'):   # a quick run that only shows whether everything works
        texts = texts[::int(os.environ['SAMPLE'])]
        spoken = {k: v for k, v in spoken.items() if set(v) <= set(texts)}
    model, characters = begin(bge, texts + dictionary.meanings)
    target = unit(unit(work.rows('lessons', texts) + work.rows('questions', texts, TASK)) @ axes)
    at = {x: i for i, x in enumerate(texts)}
    again = [at[x] for x in texts if x in often] * 2
    strings, goals = texts + [texts[i] for i in again], [target, target[again]]
    for word, meaning in spoken.items():
        goal = unit(target[[at[x] for x in meaning]].sum(0, keepdims=True))
        lines = [word] * 8 + [shape.format(word) for shape in ('{}的', '{}了', '很{}', '太{}了', '有点{}', '被{}')]
        strings += lines
        goals.append(np.repeat(goal, len(lines), 0))
    ids, goals = torch.tensor(numbered(strings, characters)), torch.tensor(np.concatenate(goals).astype(np.float32))
    print(len(strings), 'lessons,', len(spoken), 'spoken words,', len(characters), 'characters', flush=True)
    torch.manual_seed(3)
    chance = np.random.default_rng(3)
    model.to('mps').train()
    length = (ids != 0).sum(1)
    known = torch.tensor(unit(np.concatenate([meanings, entries]) @ axes)).to('mps')
    weights = [p for p in model.parameters() if p.dim() > 1]
    others = [p for p in model.parameters() if p.dim() <= 1]
    best = torch.optim.AdamW([{'params': weights, 'weight_decay': .01}, {'params': others, 'weight_decay': 0}], lr=5e-4, betas=(.9, .98))
    size, done = 1024, 0
    steps = 11 * len(ids) // size
    pace = torch.optim.lr_scheduler.LambdaLR(best, lambda s: min(1, (s + 1) / 200) * max(.01, .5 * (1 + math.cos(math.pi * min(1, s / steps)))))
    while done < steps:
        # Batches of about the same length need less filling.
        chunks = [c[torch.argsort(length[c])] for c in torch.randperm(len(ids)).split(size * 32)]
        batches = [b for c in chunks for b in c.split(size)]
        chance.shuffle(batches)
        for b in batches[:steps - done]:
            found = F.normalize(model(ids[b, :int(length[b].max())].to('mps')), dim=1)
            goal, some = goals[b].to('mps'), known[torch.randint(len(known), (12288,), device='mps')]
            # The same place, and the same neighbours among what the dictionary has.
            wanted = F.softmax(goal @ some.T / .05, 1)
            apart = (wanted * (torch.log(wanted + 1e-9) - F.log_softmax(found @ some.T / .05, 1))).sum(1).mean()
            loss = (1 - (found * goal).sum(1)).mean() + .3 * apart
            best.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            best.step()
            pace.step()
            done += 1
            if done % 500 == 0 or done == steps:
                print(done, 'of', steps, 'loss %.4f' % loss.item(), flush=True)
    model.to('cpu').eval()
    torch.save({'model': model.state_dict(), 'characters': characters}, os.path.join(work.folder, 'small.pt'))
    return model, characters


def convert(model, characters, folder):
    """The small model as files for Core ML and Android, with eight bits for each number."""
    import coremltools as ct
    import coremltools.optimize.coreml as smaller
    import torch
    example = torch.tensor(numbered(['不爱说话的人'], characters), dtype=torch.int32)
    model.size = (1, PLACES)
    with torch.no_grad():
        traced = torch.jit.trace(model, example)
    model.size = None
    made = ct.convert(traced, inputs=[ct.TensorType(name='characters', shape=(1, PLACES), dtype=np.int32)],
                      outputs=[ct.TensorType(name='meaning', dtype=np.float32)], minimum_deployment_target=ct.target.iOS16,
                      compute_precision=ct.precision.FLOAT16, compute_units=ct.ComputeUnit.CPU_ONLY)
    made = smaller.linear_quantize_weights(made, smaller.OptimizationConfig(
        global_config=smaller.OpLinearQuantizerConfig(mode='linear_symmetric', weight_threshold=2048)))
    package = os.path.join(folder, 'Meaning.mlpackage')
    shutil.rmtree(package, ignore_errors=True)
    made.save(package)
    texts = ['抠门', '橘子', '说话不算数', '天快亮的时候']
    with torch.no_grad():
        want = unit(model(torch.tensor(numbered(texts, characters))).numpy())
    got = unit(np.array([made.predict({'characters': numbered([x], characters).astype(np.int32)})['meaning'][0] for x in texts]))
    assert (want * got).sum(1).min() > .995, 'the converted model says something else'
    shutil.rmtree(os.path.join(FOLDER, 'Meaning.mlmodelc'), ignore_errors=True)
    os.makedirs(FOLDER, exist_ok=True)
    subprocess.run(['xcrun', 'coremlcompiler', 'compile', package, FOLDER], check=True, stdout=subprocess.DEVNULL)
    # ONNX Runtime takes a text of any length, so there is nothing to fill up.
    android_model.write(model, (example[:, example[0] > 0],), os.path.join(ANDROID, 'Meaning.onnx'),
                        ['characters'], ['meaning'], {'characters': {1: 'places'}}, 8)
    open(os.path.join(FOLDER, 'characters.txt'), 'w', encoding='utf-8').write(''.join(characters))


def main():
    what, folder, qwen, ecdict, *sources = sys.argv[1:]
    dictionary, work = Dictionary(ecdict), Work(folder, qwen)
    known = work.rows('dictionary', dictionary.meanings + dictionary.entries)
    meanings, entries = known[:len(dictionary.meanings)], known[len(dictionary.meanings):]
    if what == 'model':
        bge, tatoeba, wordlist = sources
        spread, directions = np.linalg.eigh(known.T @ known / len(known))
        axes = directions[:, ::-1][:, :WIDTH].astype(np.float32)
        model, characters = teach(dictionary, meanings, entries, axes, work, bge, (ecdict, tatoeba, wordlist))
        convert(model, characters, folder)
        np.save(AXES, axes)
    write_rows(dictionary, meanings, entries, np.load(AXES))


if __name__ == '__main__':
    main()
