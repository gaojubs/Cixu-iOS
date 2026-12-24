"""The words that belong to a word: success -> succeed, successful, successfully.

    python3 scripts/build-families.py ecdict.csv WORK

Adds the table "family" to assets/dictionary.db. WORK is the folder of
build-meaning.py; its dictionary.npz has a vector for every Chinese meaning.
Run this after build-decks.py: the table points to the places in "words".

1. The rules of word formation below propose pairs: decide + ion -> decision.
2. Spelling alone also proposes state and station. Whether a pair is a real one is
   learned from all pairs together: each is either related or alike by chance, and how
   often a rule is right comes out of expectation maximisation, with the likeness of the
   meanings and whether one word explains the other in the English definitions.
3. scripts/families.txt adds what no rule can know (strong, strength) and cuts what only
   looks alike (import, important). The pairs of common words were read by a person.
4. For every word, the closest and most common relatives of each part of speech are kept.
"""

import collections
import csv
import heapq
import importlib.util
import math
import os
import re
import sqlite3
import sys

import numpy as np
import torch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
csv.field_size_limit(10 ** 9)
torch.manual_seed(1)
torch.set_num_threads(1)  # The same result every time.

# ---- How English builds words

ENDINGS = {
    'n': 'ness ity ety ty y cy ency ancy ence ance ce ion ation ition ment er or ar eer ier ist ism ian an ee ess ship hood dom age '
         'ure ature iture al ant ent ient th ry ery ary ory itude ude ics ium ster let ette ing t ter ade',
    'adj': 'ful less ous ious eous uous al ial ual ic ical tic etic atic istic ive ative itive able ible uble ish y ly ary ory ant '
           'ent ient ed ing en some ese an ian esque ar ular ate id ile ine ern worthy like',
    'v': 'ize ise yze yse ify efy en ate',
    'adv': 'ly ally y ward wards wise ways'}
PARTS = collections.defaultdict(list)
for part, endings in ENDINGS.items():
    for ending in endings.split():
        PARTS[ending].append(part)
# What the word in front of an ending is itself.
BEFORE = {'v': 'er or able ible ment ion ation ition ive ative itive ing ed ee ance ence ant ent ory ery',
          'n': 'ful less ous ious eous uous ial ual ic ical ish ship hood ist ian eer ess ary esque ular like some worthy dom ster',
          'adj': 'ness ity ety ly ally en th ency ancy cy itude'}
BEFORE = {ending: part for part, endings in BEFORE.items() for ending in endings.split()}

# end of the word, what is left of it, and in front of which endings (all, if none are named)
CHANGES = '''
- - ; e - ; y i ; y - ; ate - ; le l ; ble bil ity ; le ul ar ate ous ; le ulat ion ive or
d s ion ive or ible ory ure ; de s ion ive or ible ory ure ; t s ion ive or ible ory ; t ss ion ive or ible ory
de ss ion ive or ory ; eed ess ion ive or ory ful ; eive ept ion ive or ible acle ual ; be pt ion ive ure ; b pt ion ive
me mpt ion ive uous ; eem empt ion ive ; lve lut ion ive e ; rve rvat ion ive or ory ; eal el ation ative atory
ail al ent ence ency ant ance ; ain an ation atory ative ; ain en ance ; ain in ence ent ; ain ent ion ive ; aim am ation atory ant
ounce unci ation ; oke oc ation ative able ; uire uisit ion ive or ; uce uct ion ive or ory ; oy uct ion ive ; ose osit ion ive or ; ose osal .
fy fic ation ance ant ate ative atory ; fy fact ion ory ive ; ply plic ation ant able ity ate ative ; ply plicat ion ive or
el uls ion ive ory ; rt rs ion ive e al ant ; nd nt ion ive ious ial ; ene ent ion ive or ; eat etit ion ive ious ; ete etit ion ive or ; ete et ence ent
er r ance y al ic ical ous ation ative ess ian ate ant ; re r al ic ical ist ism ize ise ous ; or r ess ix
our or ous ious ize ise ist ate ation al ific ary ; er er al y ous ; ous os ity ; ious i ety ; ous - ity ate ; ious - ity ion ; uous u ity ; ious ios ity
ical ic . ; ics ic . al ian ally ize ise ist ; ic - ize ise ism ist y al ally ity ; ical - y ist ize ise ism
a at ic ize ise ist ically ism ; e at ic ical ize ise ; m mat ic ical ize ise ; a - al ic an ous ian ese ical ; sis t ic ical ically ; sis s e t
is i ze se ; ysis - yze yse yst ytic ytical ; ia i al an c ; ia - ic ian ; us - al ar ous ic ; um - al ous ic ; on - al ic ous ; ium - ial ; is - ic al
nt nc e y ; te - cy ; t - cy ; ce t ial ual ic ; ism - ist istic ize ise ; ist - istic ism ize ise y ic ical ; ast - astic asm ; asm - astic ast
l - ful ; c ck y er ing ; n nal . ; ue - al ous able ation ; w wl edge ; ge - ion ious ; ge g ation ; ed - ly ness
or - id ible ific ify ; ble - ify or ; id - ity or ify ; le - ity ify ; e t y ive ion ; se - sion sive ; ect ec tion ; nge ng ible ent ency ; al - ity ize'''
CHANGES = [(old.strip('-'), left.strip('-'), {x.strip('.') for x in only} or None)
           for old, left, *only in (rule.split() for rule in re.split(r'[;\n]', CHANGES.strip()))]
# Pairs without an ending.
BARE = [pair.split() for pair in '''uce uct;eive eit;eive eipt;nd nt;nd nse;nd nce;ain aint;oin oint;eigh eight;ue uit;eed ess;ede ess;fe ve;f ve
ef eve;oof ove;ice ise;th the;e y;er ry;ence ent;ance ant;ency ent;ancy ant;ct x;ose osure;ume umption;ire iration;ay aid;ee eech;ibe ipt;ive ife
ieve ief'''.replace('\n', ';').split(';')]
DOUBLED = set('er ing ed y ish en able ance ence al ery age ist ible ation or ar'.split())
OPPOSITES = 'un in im il ir dis non'.split()
PREFIXES = OPPOSITES + 'mis de anti counter re en em be over under out fore pre co inter sub super trans semi a up multi ex post'.split()


def bases(word):
    """What the word can be made of: {base: (ending, rule)}."""
    found = {}
    for ending in sorted(PARTS, key=len, reverse=True):
        if not word.endswith(ending) or len(word) - len(ending) < 2:
            continue
        rest = word[:-len(ending)]
        for old, left, only in CHANGES:
            if (only is None or ending in only) and rest.endswith(left):
                base = rest[:len(rest) - len(left)] + old
                if len(base) >= 3 and base != word:
                    found.setdefault(base, (ending, old + '/' + left))
        if ending in DOUBLED and len(rest) > 3 and rest[-1] == rest[-2] and rest[-1] in 'bdfgklmnprstvz':
            found.setdefault(rest[:-1], (ending, 'double'))
    for pair in BARE:
        for old, new in (pair, pair[::-1]):
            if word.endswith(new) and len(word) - len(new) >= 2:
                found.setdefault(word[:-len(new)] + old, ('', old + '/' + new))
    for old, left, only in CHANGES:
        if only and '' in only and word.endswith(left):
            found.setdefault(word[:-len(left)] + old, ('', old + '/' + left))
    return found


# ---- What the dictionary says

class Words:
    def __init__(self, database, ecdict):
        rows = {}
        self.rank, self.names, self.gloss, self.senses, self.place = [], [], [], [], {}
        for rank, word, gloss, senses in database.execute('SELECT rank, word, gloss, senses FROM words ORDER BY rank'):
            if re.fullmatch('[A-Za-z][a-z]+', word):
                self.rank.append(rank)
                self.names.append(word)
                self.gloss.append(gloss)
                self.senses.append(senses.strip(';').split(';'))
        for i, word in enumerate(self.names):
            if word.islower() or word.lower() not in self.place:
                self.place[word.lower()] = i
        wanted = set(self.names)
        for row in csv.DictReader(open(ecdict, encoding='utf-8', newline='')):
            if row['word'] in wanted:
                rows[row['word']] = row
        self.parts, self.shown, self.chinese, self.english, self.lemma, self.definition = [], [], [], [], [], []
        for word, gloss in zip(self.names, self.gloss):
            row = rows.get(word, {'translation': '', 'definition': '', 'exchange': ''})
            self.definition.append(set(re.findall('[a-z]+', row['definition'].replace('\\n', ' ').lower())))
            short = {'vt': 'v', 'vi': 'v', 'a': 'adj', 'ad': 'adv', 's': 'adj', 'r': 'adv'}
            for found, text in (self.parts, row['translation']), (self.shown, gloss):
                said = re.findall(r'(?:^|\\n|[\s;；，,])(n|v|vt|vi|a|adj|ad|adv)\.', text)
                found.append(list(dict.fromkeys(short.get(x, x) for x in said)))
            # How many meanings there are for each part of speech.
            self.chinese.append(collections.Counter())
            for label, items in re.findall(r'(?:^|\\n)(n|v|vt|vi|a|adj|ad|adv)\. *(.*?)(?=\\n|$)', row['translation']):
                self.chinese[-1][short.get(label, label)] += len(re.split('[,，;；]', items))
            self.english.append(collections.Counter(short.get(x, x) for x in re.findall(r'(?:^|\\n)([nvasr])\b', row['definition'])))
            lemma = re.search('(?:^|/)0:([^/]+)', row['exchange'])
            self.lemma.append(lemma[1] if lemma and lemma[1].lower() != word.lower() else '')

    def alone(self, i):
        """Not only a form of another word: interesting and building, but not walks."""
        word, said, english = self.names[i], self.parts[i], self.english[i]
        if not self.lemma[i] or word.endswith('ics'):
            return True
        if word.endswith('ing') and 'n' in said and english['n']:
            return True
        return word.endswith(('ing', 'ed')) and 'adj' in said and english['adj'] > 0


def shared(a, b):
    return len(os.path.commonprefix([a, b]))


def proposals(words):
    """{(i, j): (shared letters, kind of pair, ending, change)}"""
    pairs, stems = {}, collections.defaultdict(list)
    for word, i in words.place.items():
        for base, (ending, change) in bases(word).items():
            j = words.place.get(base)
            if j is not None and j != i and shared(base, word) >= 2:
                pairs.setdefault((min(i, j), max(i, j)), (shared(base, word), f'-{ending} {change}', '-' + ending, change))
            if ending:
                stems[base].append((i, ending))
    for siblings in stems.values():
        for n, (i, one) in enumerate(siblings[:40]):
            for j, other in siblings[n + 1:40]:
                length = shared(words.names[i].lower(), words.names[j].lower())
                if i != j and one != other and length >= 4:
                    pairs.setdefault((min(i, j), max(i, j)), (length, '~'.join(sorted((one, other))), '~', ''))
    for word, i in words.place.items():
        for prefix in PREFIXES:
            rest = word[len(prefix):]
            if word.startswith(prefix) and len(rest) >= 3 and rest in words.place:
                j = words.place[rest]
                pairs.setdefault((min(i, j), max(i, j)), (len(rest), prefix + '-', prefix + '-', ''))
    return pairs


# ---- Which pairs are real

# What Chinese writes down for the sound of a foreign name.
SOUNDS = set('丁万丘东丝丰丹丽乌乐乔于亚亨亭什仁伊伍休伟伦伯佐佛佩佳依侯俄保儒克兰兴兹内冈农冯凡凯切利加努劳勃勒匈华卓南博卡卢古可台史叶吉吕哈哥哲唐因图圣'
             '圭坎坦埃培基塔塞士夏多大天夸奇奈奎契奥女妮妲姆威娃娜孔季宁安宰宾密寇富寿尔尚尤尼居屈山巴布希帕帖席平库庞康廉延廷弗强当彭彼德怀思恩恰惠意戈戴'
             '扎托扬拉拜拿提摩撒文斯施日旺昂昆明易普曼朔朗木本朱朵杜杰松林柏查柯根格桑梅森欣欧歇歌比毛永汉汤沃沙法波泰泽洛津派浦海涅温滕潘澳热爱牛特狄玛玻'
             '珀珊珍班理琳琼瑙瑞瑟瓜瓦甘田申登白皮盖福科穆章简米索约纳纽绍维缪罗翁翰考耳耶肖肯胡腊舍舒艾芒芙芝芬苏若英范茜茨茹荣莉莎莫莱莲菲萨蒂蒙蒲薇西詹'
             '诺谢豪贝费贾赖赛赞赫路辛达迈连迪通道邓邦里金钦锡门阿陶隆雄雅雷霍霞露韦香马高魁魏鲁鲍麦黎黑默黛齐龙')


def is_name(gloss):
    parts = [part for part in re.split('[，；、]', re.sub(r'(?:^|；)[a-z]+\. ', '；', gloss)) if part]
    return bool(parts) and all(len(part) > 1 and SOUNDS.issuperset(part) for part in parts)


def strangers(words, i, j, ending):
    """Harper and harp: a name only belongs to what is called after it, like Darwin and Darwinism."""
    named = is_name(words.gloss[i]), is_name(words.gloss[j])
    if not any(named) or all(named) and ending not in ('-n', '-an', '-ian', '-ean', '-ese'):
        return any(named)
    one, other = (re.sub(r'[a-z]+\. ', '', words.gloss[x]) for x in (i, j))
    return not any(one[n:n + 2] in other and '，' not in one[n:n + 2] for n in range(len(one) - 1))


class Likeness:
    """How alike the meanings of two words are, from -1 to 1."""

    def __init__(self, words, path, most=10):
        stored = np.load(path, allow_pickle=True)
        at = {str(text): i for i, text in enumerate(stored['texts'])}
        rows = stored['rows'].astype(np.float32)
        rows -= rows.mean(0)
        self.rows = rows / (np.linalg.norm(rows, axis=1, keepdims=True) + 1e-9)
        self.at = np.zeros((len(words.names), most), np.int64)
        self.there = np.zeros((len(words.names), most), bool)
        for i, senses in enumerate(words.senses):
            for n, row in enumerate([at[x] for x in senses if x in at][:most]):
                self.at[i, n], self.there[i, n] = row, True

    def __call__(self, a, b):
        out = np.zeros(len(a), np.float32)
        for start in range(0, len(a), 4000):
            x, y = a[start:start + 4000], b[start:start + 4000]
            table = np.einsum('nid,njd->nij', self.rows[self.at[x]], self.rows[self.at[y]], optimize=True)
            table[~(self.there[x][:, :, None] & self.there[y][:, None, :])] = -1
            # The first meaning of either word counts more than its last one.
            out[start:start + 4000] = .6 * table.max((1, 2)) + .4 * np.maximum(table[:, 0].max(1), table[:, :, 0].max(1))
        return out


def forms(word):
    word = word.lower()
    out = {word, word + 's', word + 'es', word + 'ed', word + 'ing', word + word[-1] + 'ing', word + word[-1] + 'ed'}
    return out | ({word + 'd', word[:-1] + 'ing'} if word[-1] == 'e' else {word[:-1] + 'ies', word[:-1] + 'ied'} if word[-1] == 'y' else set())


def certainty(words, pairs, likeness):
    """How likely each pair is a real one."""
    keys, about = list(pairs), list(pairs.values())
    a, b = np.array([k[0] for k in keys]), np.array([k[1] for k in keys])
    alike = likeness(a, b)
    chance = np.random.default_rng(1).integers(0, len(words.names), (2, 80000))
    form = [forms(word) for word in words.names]
    said = np.array([bool(form[i] & words.definition[j] or form[j] & words.definition[i]) for i, j in keys], np.float32)
    kinds = [kind for kind, n in collections.Counter(x[1] for x in about).items() if n >= 4]
    number = {kind: i + 3 for i, kind in enumerate(kinds)}
    kind = torch.tensor([number.get(x[1], 0 if x[2] == '~' else 1 if x[2][-1] == '-' and x[2] != '-' else 2) for x in about])
    length = np.array([x[0] for x in about], np.float32)
    short = np.array([min(len(words.names[i]), len(words.names[j])) for i, j in keys], np.float32)
    signs = torch.tensor(np.stack([np.minimum(length, 8) / 3 - 2, length / short * 3 - 2.4, length <= 3, length <= 2, said], 1).astype(np.float32))
    grid = np.linspace(-.3, 1.001, 54)
    place = np.clip(np.digitize(alike, grid) - 1, 0, len(grid) - 2)

    def density(values, weights=None):
        counts = np.histogram(values, grid, weights=weights)[0].astype(float)
        counts = np.convolve(np.pad(counts, 3, mode='edge'), np.array([1, 4, 8, 10, 8, 4, 1]) / 36, 'valid')
        counts += 1e-3 * counts.sum() / len(counts)
        return counts / counts.sum()

    by_chance, real = density(likeness(*chance)), density(alike[said > 0])
    rate, weight = torch.zeros(len(kinds) + 3, requires_grad=True), torch.zeros(signs.shape[1], requires_grad=True)
    level = torch.tensor(-1., requires_grad=True)
    belief = .3 * real[place] / (.3 * real[place] + .7 * by_chance[place])
    for _ in range(16):
        target = torch.tensor(belief.astype(np.float32))
        solver = torch.optim.LBFGS([rate, weight, level], max_iter=20, line_search_fn='strong_wolfe')

        def loss():
            solver.zero_grad()
            value = torch.nn.functional.binary_cross_entropy_with_logits(level + rate[kind] + signs @ weight, target, reduction='sum')
            value = value + .25 * (rate ** 2).sum()
            value.backward()
            return value
        solver.step(loss)
        with torch.no_grad():
            before = torch.sigmoid(level + rate[kind] + signs @ weight).numpy()
        belief = before * real[place] / (before * real[place] + (1 - before) * by_chance[place])
        real = density(alike, belief)
    return dict(zip(keys, belief))


# ---- The families

def by_hand(words):
    together, apart, unseen = [], [], set()
    exact = {word: i for i, word in enumerate(words.names)}
    for line in open(os.path.join(ROOT, 'scripts', 'families.txt'), encoding='utf-8'):
        if line.startswith('#') or not line.strip():
            continue
        names = line.strip('-~ \n').split()
        # A name and a word can be spelled the same way: Polish, polish.
        places = [exact.get(x) for x in names]
        if line[0] in '-~':
            first, others = places[0], {x for x in places[1:] if x is not None and x != places[0]}
            if first is not None and line[0] == '-':
                apart.append((first, others))
            elif first is not None:
                unseen |= {frozenset((first, x)) for x in others}
        else:
            together.append([x for x in dict.fromkeys(places) if x is not None])
    return together, apart, unseen


def plain(word):
    """One spelling for realise and realize, colour and color."""
    word = re.sub('is(e|ed|er|ing|ation|able)$', r'iz\1', word.lower())
    word = re.sub('yse(d|r)?$', r'yze\1', word)
    word = re.sub('our(?=$|s|ed|ing|er|ful|less|able|ite|ism|ist|ly|hood)', 'or', word)
    return re.sub('ll(ed|er|ing|or)$', r'l\1', re.sub('tre(d)?$', r'ter\1', re.sub('ence$', 'ense', word) if word in ('defence', 'offence', 'pretence', 'licence') else word))


class Families:
    def __init__(self, words, belief, about, likeness):
        self.words, self.about, self.likeness = words, about, likeness
        together, apart, self.unseen = by_hand(words)
        chosen = {i for line in together for i in line}
        self.alone = [words.alone(i) or i in chosen for i in range(len(words.names))]
        self.near = collections.defaultdict(dict)
        for (i, j), value in belief.items():
            if value >= LEAST and self.alone[i] and self.alone[j] and not strangers(words, i, j, about[i, j][2]):
                self.near[i][j] = self.near[j][i] = min(.98, float(value))
        for line in together:
            for i in line:
                for j in line:
                    if i != j:
                        self.near[i][j] = SURE
        for i, others in apart:
            for j in others:
                self.near[i].pop(j, None)
                self.near[j].pop(i, None)
        for i, others in apart:
            for j in sorted(others):
                self.cut(i, j, others)
        # React is re + act, and reactive has the same beginning although "reactive" itself is no re + active.
        self.prefix = {}
        for i in list(self.near):
            for prefix in PREFIXES:
                rest = words.place.get(words.names[i][len(prefix):].lower())
                if words.names[i].startswith(prefix) and rest in self.near and rest in self.reached(i):
                    self.prefix[i] = max(self.prefix.get(i, ''), prefix, key=len)
        for i in sorted(self.near, key=lambda x: len(words.names[x])):
            for j in self.near[i]:
                prefix = self.prefix.get(j)
                if prefix and i not in self.prefix and shared(words.names[i], words.names[j]) >= len(prefix) + 3:
                    self.prefix[i] = prefix

    def cut(self, i, j, others):
        """Separates two words, and with them what belongs to either: on the way between them, the weakest link goes,
        but none among the others that the same line keeps away from the first word."""
        while True:
            came = {}
            if j not in self.reached(i, came):
                return
            way = [j]
            while way[-1] != i:
                way.append(came[way[-1]])
            links = [link for link in zip(way, way[1:]) if not others.issuperset(link)]
            weakest = min(links, key=lambda link: self.near[link[0]][link[1]])
            if self.near[weakest[0]][weakest[1]] == SURE:
                print('families.txt says both:', *(self.words.names[x] for x in way))
                return
            for a, b in (weakest, weakest[::-1]):
                del self.near[a][b]

    def reached(self, start, came=None):
        """{word: (certainty, steps)}; "came" gets the word before each one on the way."""
        best, done, heap = {start: 1.}, {}, [(-1., 0, start)]
        while heap:
            value, steps, i = heapq.heappop(heap)
            if i in done:
                continue
            done[i] = -value, steps
            if steps == 4:
                continue
            for j, step in self.near[i].items():
                product = -value * step
                if product >= LEAST and product > best.get(j, 0):
                    best[j] = product
                    if came is not None:
                        came[j] = i
                    heapq.heappush(heap, (-product, steps + 1, j))
        done.pop(start)
        return done

    def part(self, i, others):
        """The part of speech under which a relative is listed. The first of the others is the word that it is listed for."""
        word, english = self.words.names[i], self.words.english[i]
        # The app shows the meaning that has this label, so it should be one of those.
        said = self.words.shown[i] or ([] if re.match(r'[a-z]+\. ', self.words.gloss[i]) else self.words.parts[i])
        if not said and re.match(r'(?!num)[a-z]+\. ', self.words.gloss[i]):
            return None  # Only a preposition, a conjunction or an abbreviation.
        first, second = (english.most_common(2) + [('', 0), ('', 0)])[:2]
        if word.endswith('ly') and first[0] in ('adj', 'adv') and first[1] > second[1]:
            return first[0]
        # What it mostly is, unless the words made from it need something else: patience comes from
        # patient, the adjective, but nobody is in need of a verb "to prison".
        needed = collections.Counter()
        for j in others:
            pair = self.about.get((min(i, j), max(i, j)))
            if pair and pair[2][0] == '-' and len(self.words.names[j]) >= len(word):
                needed['adj' if pair[3] == 'nt/nc' else BEFORE.get(pair[2][1:])] += 1
        needed.pop(None, None)
        for ending in sorted(PARTS, key=len, reverse=True):
            if len(ending) > 1 and word.endswith(ending) and len(word) - len(ending) >= 3:
                needed.update(PARTS[ending])
                break
        chinese = self.words.chinese[i]
        possible = said or [part for part in ('n', 'v', 'adj', 'adv') if english[part] or needed[part]]
        if not possible:
            return None
        own = self.about.get((min(i, others[0]), max(i, others[0])))
        if own and own[2] in ('-ly', '-ally', '-ness', '-ity') and 'adj' in possible and len(word) < len(self.words.names[others[0]]):
            return 'adj'

        def share(counts, part):
            return counts[part] / max(1, sum(counts.values()))
        return max(possible, key=lambda part: share(chinese, part) + share(english, part)
                   + .9 * needed[part] / max([1, *needed.values()]) + .2 * (part == possible[0]))

    def apartness(self, i, j):
        """For react, reaction comes before action; for act, action before reaction."""
        one, other = self.prefix.get(i), self.prefix.get(j)
        if one == other:
            return 0
        return .7 if (other or one) in OPPOSITES else 1.6

    def chosen(self, i):
        """[(part of speech, word)], at most eight."""
        words, name = self.words, self.words.names[i]
        found = self.reached(i)
        if not found:
            return []
        others = np.array(list(found))
        alike = dict(zip(others.tolist(), self.likeness(np.full(len(others), i), others)))
        own = plain(name)
        seen, groups = {own}, collections.defaultdict(list)
        rated = []
        for j, (value, steps) in found.items():
            word = words.names[j]
            if word[0].isupper() and name[0].islower() or steps > 2 and alike[j] < .3 or steps > 1 and alike[j] < .12:
                continue
            if words.rank[j] > max(RARE, 4 * words.rank[i]) or frozenset((i, j)) in self.unseen:
                continue
            made = bool(words.lemma[j]) and word.endswith(('ing', 'ed'))
            odd = plain(word) != word.lower() and not (plain(name) != name.lower())
            rated.append((math.log2(words.rank[j] + 60) + 1.1 * steps + 1.2 * made - 1.5 * alike[j] + 3 * (1 - value) + 1.5 * odd
                          + self.apartness(i, j), j, steps))
        for score, j, steps in sorted(rated):
            word, spelled = words.names[j], plain(words.names[j])
            part = self.part(j, [i] + others.tolist())
            if spelled in seen or part not in ('n', 'v', 'adj', 'adv') or not words.gloss[j]:
                continue
            group, rank = groups[part], words.rank[j]
            if len(group) >= MOST[part] or group and rank > 9000 and rank > 14 * words.rank[group[0]]:
                continue
            seen.add(spelled)
            group.append(j)
        mine = (words.shown[i] or words.parts[i] or [''])[0]
        order = sorted(groups, key=lambda part: (part == mine, 'n v adj adv'.split().index(part)))
        # What says the most in the least room: the first of every part of speech, then the second.
        kept = sorted(((n + 1.5 * (part == mine), order.index(part), j) for part in order for n, j in enumerate(groups[part])))[:8]
        keep = {j for _, _, j in kept}
        return [(part, j) for part in order for j in groups[part] if j in keep]


SURE = .985     # said by hand
LEAST = .45     # less than this is no relation
RARE = 34000    # no word after this place for a common one
MOST = {'n': 3, 'v': 2, 'adj': 3, 'adv': 2}


def build(ecdict, work, path=os.path.join(ROOT, 'assets', 'dictionary.db')):
    database = sqlite3.connect(path)
    words = Words(database, ecdict)
    pairs = proposals(words)
    likeness = Likeness(words, os.path.join(work, 'dictionary.npz'))
    families = Families(words, certainty(words, pairs, likeness), pairs, likeness)
    rows = []
    for i, word in enumerate(words.names):
        chosen = families.chosen(i) if families.alone[i] else []
        if chosen:
            # n12 n40 v7: part of speech and place in "words"
            rows.append((word, ' '.join({'n': 'n', 'v': 'v', 'adj': 'a', 'adv': 'r'}[part] + str(words.rank[j]) for part, j in chosen)))
    with database:
        database.execute('DROP TABLE IF EXISTS family')
        database.execute('CREATE TABLE family (word TEXT PRIMARY KEY, others TEXT NOT NULL) WITHOUT ROWID')
        database.executemany('INSERT INTO family VALUES (?,?)', rows)
    database.execute('VACUUM')
    database.close()
    return words, families, rows


if __name__ == '__main__':
    words, families, rows = build(sys.argv[1], sys.argv[2])
    print(len(rows), 'words with a family,', sum(others.count(' ') + 1 for _, others in rows), 'relatives')
