"""Adds the exam word lists, phrases, slang and the index of the fuzzy search to
the dictionary.

  assets/dictionary.db        page "deck-<id>" for each list, and the table "words"
  assets/deck-examples.json   sentences for words that examples.json does not have
  assets/spoken.json          what slang.txt says, for words that are in a list
  assets/school-phonetics.json
                              the words of the high-school list whose transcriptions
                              are written in another way than all others

Sources (see 来源与鸣谢 in the app):
  ECDICT (ecdict.csv, MIT)    meanings, pronunciation, frequency, and which words
                              belong to IELTS, TOEFL and GRE
  book.json, reading-edition.json, deck-meanings.txt
                              better meanings for the words that are met first
  phrases.txt, slang.txt      written for this app
  a list for English majors   only which words belong to TEM-8 (marked with *)
  Tatoeba (cmn.txt, CC BY)    pairs of sentences, with their numbers and authors
  Misaki (lexicon-gb-en.txt of the Kokoro package, Apache 2.0)
                              transcriptions that ECDICT does not have, see phonetics.py

Usage: python3 scripts/build-decks.py ecdict.csv tem.txt cmn.txt lexicon-gb-en.txt
"""
import bisect
import collections
import csv
import gzip
import json
import math
import os
import re
import sqlite3
import subprocess
import sys

import phonetics

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')
WORD = re.compile(r"[a-z]+(?:[-' ][a-z]+)*")
csv.field_size_limit(10 ** 9)

PARTS = {'a': 'adj', 'ad': 'adv', 'adj': 'adj', 'adv': 'adv', 'interj': 'int', 'n': 'n', 'v': 'v', 'vt': 'vt', 'vi': 'vi',
         'prep': 'prep', 'conj': 'conj', 'pron': 'pron', 'art': 'art', 'num': 'num', 'int': 'int', 'aux': 'aux', 'abbr': 'abbr'}
# Characters that two dictionaries write differently for the same thing. The
# app folds what is typed in the same way (src/fuzzy.js).
VARIANTS = dict(zip('桔帐黏惟彷彿砲沈脉佈佔週隻雇僱踫嘻迹跡粧妆捲昇着钩秆徬徨傢俱象', '橘账粘唯仿佛炮沉脉布占周只雇雇碰嬉迹迹妆妆卷升着勾杆彷徨家具像'))

PHRASES = ('air conditioner,ice cream,soy sauce,credit card,climate change,global warming,mobile phone,cell phone,washing machine,living room,'
           'dining room,post office,police station,high school,primary school,middle school,traffic jam,traffic light,fast food,orange juice,'
           'side effect,good luck,common sense,role model,artificial intelligence,machine learning,social media,public transport,'
           'driving license,identity card,police officer,vice versa,ice hockey,table tennis,swimming pool,shopping mall,department store,'
           'science fiction,fairy tale,folk music,weather forecast,sunflower,polar bear,natural gas,solar energy,nuclear power,raw material,'
           'human rights,civil war,real estate,interest rate,stock market,supply chain,labor force,life expectancy,peer pressure').split(',')


# Names, words of the first lessons, and words nobody should be made to learn.
LEFT_OUT = set('york tom ken lee terry roger turner sydney scoring best guy fishing teaching mummy '
               'bitch piss crap penis nigger condom orgasm erotic'.split())

# Entries of the dictionary that leave out what everybody calls the thing.
ENTRIES = {'orange': 'n. 橙子, 橘子, 柑橘; 橙色, 橘黄色\na. 橙色的, 橘黄色的',
           'wood': 'n. 木头, 木材; 树林\na. 木制的'}


def fold(text):
    return ''.join(VARIANTS.get(c, c) for c in text)


def sections(name):
    """(what stands in brackets above, line) for the lines of a file."""
    above = ''
    for line in open(os.path.join(ROOT, 'scripts', name), encoding='utf-8'):
        line = line.rstrip('\n')
        if re.match(r'\[\w*\]( |$)', line):
            above = line[1:line.index(']')]
        elif line and not line.startswith('#'):
            yield above, line


def phrases():
    """The phrases in phrases.txt: {phrase: (place among the words, meaning)}."""
    out = {}
    for place, line in sections('phrases.txt'):
        word, meaning = line.split(' = ', 1)
        assert word not in out, word
        out[word] = int(place), meaning.replace(' / ', '\n')
    return out


def slang():
    """The entries of slang.txt: {word: (+, < or =, meaning, sentence, translation)}."""
    out = {}
    for label, line in sections('slang.txt'):
        word, how, rest = re.match(r'(.+?) ([+<=]) (.+)$', line).groups()
        meaning, _, sentence = rest.partition(' | ')
        en, _, zh = sentence.partition(' = ')
        assert word not in out and bool(en) == bool(zh), line
        if label and '[' not in meaning:
            meaning = f'[{label}] {meaning}'
        out[word] = how, meaning.replace(' / ', '\n'), en, zh
    return out


def names(meaning):
    """What such a meaning calls the thing: the words somebody may look for."""
    out = []
    for line in meaning.split('\n'):
        line = re.sub(r'^\[[^\]]*\] *|(?<=；)[a-z]+\. *|^[a-z]+\. *', '', re.sub(r'\[[^\]]*\] *', '', line))
        # 开（支票） is not just 开.
        line = re.sub(r'(?<![^，；])([^，；（）])（([\u4e00-\u9fff]{1,3})）(?=[，；]|$)', r'\1\2', line)
        for item in re.split('[，；、]', re.sub('（[^）]*）', '', line)):
            # 对……感兴趣 is found as 感兴趣.
            item = max(re.split('…+', item), key=len).strip()
            if re.search('[\u4e00-\u9fff]', item) and not re.search('[A-Za-z]{3}', item) and len(item) <= 14 and item not in out:
                out.append(item)
    return out


def added(word, before, entry):
    """What the dictionary says about a word, together with an entry of slang.txt."""
    how, meaning = entry[:2]
    return meaning if how == '=' or not before else meaning + '\n' + before if how == '<' else before + '\n' + meaning


def british(word):
    """How a word like center or neighbor is written in school."""
    return [re.sub('er$', 're', word), re.sub('or(ite)?$', r'our\1', word)]


def written():
    """The meanings in deck-meanings.txt."""
    out = {}
    for line in open(os.path.join(ROOT, 'scripts', 'deck-meanings.txt'), encoding='utf-8'):
        if line.strip() and not line.startswith('#'):
            word, meaning = line.strip().split(' ', 1)
            assert word not in out and all(re.match(LABEL, part) for part in meaning.split(' / ')), line
            out[word] = meaning.replace(' / ', '\n')
    return out


LABEL = r'(?:adj|adv|n|v|vt|vi|prep|conj|pron|num|int)\. ?'


def school():
    """The meanings of the high-school list, without its notes about phrases."""
    base = json.load(open(os.path.join(ASSETS, 'book.json'), encoding='utf-8'))
    edition = json.load(open(os.path.join(ASSETS, 'reading-edition.json'), encoding='utf-8'))
    found = {row['word']: edition['glosses'].get(row['word'], row['meaning']) for row in base['cards'] if row['word'] not in edition['retired']}
    found.update({row['word']: row['meaning'] for row in edition['additions']})
    out = {}
    for word, meaning in found.items():
        # "n. 合同；v. 收缩，缩小。" is two lines.
        parts = [part.strip() for part in re.split(r'[。\n]|[；;]\s*(?=' + LABEL + ')', meaning)]
        parts = [part for part in parts if re.match(LABEL, part)]
        if parts:
            out[word.lower()] = '\n'.join(parts)
    return out


def ipa(text):
    """The transcription of ECDICT in the letters that the other word list uses."""
    s = re.split(r";|,  |\. ", text)[0].strip().strip('[]/')
    s = s.replace('ә', 'ə').replace('є', 'ɛ').replace('ε', 'ɛ').replace('ɜ', 'ɛ').replace(':', 'ː').replace('g', 'ɡ').replace('^', 'ɡ').replace('\\', '')
    s = s.replace("'", 'ˈ').replace(',', 'ˌ').replace('.', 'ˌ').replace('hw', 'w')
    s = re.sub(r'\(([^)]*)\)', r'\1', s)
    for old, new in (('ɒː', 'ɔː'), ('əː', 'ɜː'), ('ɛə', 'eə'), ('ɛː', 'ɜː'), ('ɛ', 'e'), ('ɒi', 'ɔɪ'), ('ɔi', 'ɔɪ'), ('ai', 'aɪ'),
                     ('ei', 'eɪ'), ('iə', 'ɪə'), ('uə', 'ʊə'), ('au', 'aʊ'), ('əu', 'əʊ'), ('iː', '\1'), ('uː', '\2')):
        s = s.replace(old, new)
    s = s.replace('i', 'ɪ').replace('u', 'ʊ').replace('\1', 'iː').replace('\2', 'uː').replace('ɚ', 'ə')
    # Slips of the source: "down" with a j, "cosmos" with another letter.
    s = re.sub(r'([əa])j(?=[^aeiouɪʊəæʌɑɒɔɜ]|$)', r'\1ʊ', s)
    s = re.sub(r'ɔ(?![ːɪ])', 'ɒ', s)
    s = re.sub(r'(^|[^aeɔ])ɪɪ', r'\1iɪ', s)
    # "happy", "city": the last vowel is short but not lax.
    s = re.sub(r'(?<=[^aeɔ])ɪ$', 'i', s) if s.endswith('ɪ') else s
    s = s.strip(' -')
    return '/' + s + '/' if s and re.fullmatch(r'[ˈˌa-zæɑɒɔəɜʌɪʊʃʒθðŋɡɛː \-]+', s) else ''


def senses(translation):
    """[(part of speech, [sense, ...]), ...] without names, notes and special fields."""
    out, special = [], []
    for line in translation.replace('\\r', '').replace('\\n', '\n').split('\n'):
        line = line.strip()
        field = re.match(r'\[[^\]]*\]\s*', line)
        if field:
            line = line[field.end():]
        found = re.match(r'([a-z]+)\.\s*', line)
        part = PARTS.get(found.group(1)) if found else ''
        if found and part is None:
            continue
        body = line[found.end():] if found else line
        body = re.sub(r'[(（【\[][^)）】\]]*[)）】\]]', '', body)
        items = []
        for item in re.split(r'[,，;；、。]', body):
            item = item.strip(' .…·')
            if not item or re.search(r'人名|姓氏|[A-Za-z]{2}|的(过去|现在|第三|复数|名词复|比较级|最高级)|^\d|地名', item):
                continue
            if item not in items and len(item) <= 14:
                items.append(item)
        if items:
            (special if field else out).append((part or '', items))
    return out or special[:1]


def short(parts, each=4, lines=3):
    """The meaning as it is studied: a few senses for each part of speech."""
    merged = []
    for part, items in parts:
        # "vt. 减少，减轻 / vi. 减轻，减弱" is one verb.
        if part in ('vt', 'vi', 'v') and merged and merged[-1][0] in ('vt', 'vi', 'v') and set(items[:each]) & set(merged[-1][1][:each]):
            merged[-1] = ('v', merged[-1][1] + [i for i in items if i not in merged[-1][1]])
        elif merged and merged[-1][0] == part:
            merged[-1] = (part, merged[-1][1] + [i for i in items if i not in merged[-1][1]])
        else:
            merged.append((part, list(items)))
    return '\n'.join((part + '. ' if part else '') + '，'.join(items[:each]) for part, items in merged[:lines])


def main():
    source, majors, pairs, spoken = sys.argv[1:5]
    rows = {}
    folded = {}
    for row in csv.DictReader(open(source, encoding='utf-8')):
        rows[row['word']] = row
        folded.setdefault(row['word'].lower(), row['word'])

    # Words and phrases that nobody has counted, with a place that fits them.
    placed = {}

    def rank(word):
        if word in placed:
            return placed[word]
        values = [int(rows[word][key] or 0) for key in ('frq', 'bnc')]
        values = [v for v in values if v > 0]
        return math.exp(sum(map(math.log, values)) / len(values)) if len(values) == 2 else values[0] * 1.6 if values else 10 ** 6

    def tags(word):
        return set(rows[word]['tag'].split())

    def lemma(word):
        found = re.search(r'(?:^|/)0:([^/]+)', rows[word]['exchange'] or '')
        return found.group(1) if found else ''

    def forms(word):
        found = re.findall(r'(?:^|/)[pdi3srt]:([^/]+)', rows[word]['exchange'] or '')
        # "halted" belongs to "halt", whatever is said about "halter".
        return {word, *(f for f in found if f not in rows or lemma(f) in ('', word))}

    def usable(word):
        if not re.fullmatch(r'[a-z]+(?:-[a-z]+)*', word) or len(word) < 3 or not rows[word]['translation']:
            return False
        if senses(rows[word]['translation']) and senses(rows[word]['translation'])[0][0] == 'abbr' or not re.search('[aeiouy]', word):
            return False
        base = lemma(word)
        # "accountants" stands for "accountant", which has the pronunciation.
        if base and base in rows and base != word and not rows[word]['phonetic']:
            return False
        if not rows[word]['phonetic'] and word.endswith('s') and (word[:-1] in rows or word[:-2] in rows):
            return False
        return bool(senses(rows[word]['translation']))

    starred = []
    for line in open(majors, encoding='utf-8', errors='replace'):
        found = re.match(r'\*\s*([^\[]+?)\s*\[', line)
        if found:
            word = re.sub(r'\s+\d+$', '', re.split(r'[,，(/]', found.group(1))[0].strip())
            starred.append(word if word in rows else folded.get(word.lower(), ''))
    lists = {name: [w for w in rows if name in tags(w)] for name in ('ielts', 'toefl', 'gre')}
    lists['tem8'] = list(dict.fromkeys(w for w in starred if w))

    decks = {}
    for name, words in lists.items():
        # The first years of English are left out, and what the high-school list
        # has comes last. Before that, the most frequent words come first.
        words = [w for w in dict.fromkeys(words) if usable(w) and w not in LEFT_OUT and not any('zk' in tags(form) for form in (w, *british(w)) if form in rows)]
        decks[name] = sorted(words, key=lambda w: ('gk' in tags(w), rank(w), w))

    database = sqlite3.connect(os.path.join(ASSETS, 'dictionary.db'))
    page = lambda name: json.loads(gzip.decompress(database.execute('SELECT payload FROM pages WHERE name = ?', (name,)).fetchone()[0]))
    if not database.execute("SELECT 1 FROM sqlite_master WHERE name = 'words'").fetchone():
        heads = [row[0] for i in range(26) for row in page('c%03d' % i)]
    else:
        heads = [row[0] for row in database.execute('SELECT word FROM words')]
    everyday = {}
    for line in open(os.path.join(ROOT, 'scripts', 'everyday-senses.txt'), encoding='utf-8'):
        if not line.startswith('#'):
            for word, *more in map(str.split, line.split('|')):
                everyday.setdefault(word, []).extend(more)
    better = {**school(), **written()}
    # The words that the first page recommends have been looked over by hand.
    daily = {word: (sound, {'en': en, 'zh': zh, 'usage': ''}) for word, sound, _, en, zh in json.load(open(os.path.join(ASSETS, 'daily-words.json'), encoding='utf-8'))}
    fixed, said = phrases(), slang()
    assert not {w.lower() for w in fixed} & {w.lower() for w in said}
    fixed_keys = {word.lower(): word for word in (*fixed, *said)}
    for word in said:
        if word not in rows or rank(word) > 14000:
            placed[word] = 12000 if ' ' in word else 14000 if word.islower() else 16000
    placed.update({word: place for word, (place, _) in fixed.items()})
    heads += [w for w in PHRASES if w in rows]
    heads = {w for w in heads if w in rows and w.lower() not in fixed_keys} | {w for deck in decks.values() for w in deck if w.lower() not in fixed_keys}
    heads = sorted(heads | set(fixed) | set(said), key=lambda w: (rank(w), w))

    def packed(value):
        return gzip.compress(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0)

    with database:
        database.execute('DROP TABLE IF EXISTS words')
        database.execute('CREATE TABLE words (rank INTEGER PRIMARY KEY, word TEXT NOT NULL, gloss TEXT NOT NULL, senses TEXT NOT NULL)')
        for i, word in enumerate(heads):
            how, meaning = said[word][:2] if word in said else ('=', fixed[word][1]) if word in fixed else ('', '')
            mine = [fold(item) for item in names(meaning)]
            source_row = None if how == '=' else rows.get(word) or rows.get(folded.get(word.lower()))
            found = senses(source_row['translation']) if source_row else []
            every = [fold(item) for _, items in found for item in items]
            # The first name in the entry stays the first one.
            first = [fold(item) for _, items in senses(better.get(word, '')) for item in items] or every[:1]
            every = first + [fold(item) for item in everyday.get(word, ())] + every
            every = list(dict.fromkeys(mine + every if how == '<' else every + mine))
            if every:
                gloss = better.get(word) or short(found, 5, 2)
                gloss = added(word, gloss, (how, meaning)) if how in ('<', '=') else gloss or meaning
                database.execute('INSERT INTO words VALUES (?,?,?,?)', (i + 1, word, gloss.replace('\n', '；'), ';' + ';'.join(every) + ';'))
        # The keys that find "lie in" for "lies in". The app makes them the same way.
        several = [(i + 1, word) for i, word in enumerate(heads) if re.search(r'\w[ -]+\w', word)]
        keys = json.loads(subprocess.run(['node', '-e', '''const {phraseKey}=require('./src/phrases');
            console.log(JSON.stringify(JSON.parse(require('node:fs').readFileSync(0,'utf8')).map(phraseKey)))'''],
            input=json.dumps([word for _, word in several]), stdout=subprocess.PIPE, text=True, check=True, cwd=ROOT).stdout)
        database.execute('DROP TABLE IF EXISTS phrases')
        database.execute('CREATE TABLE phrases (rank INTEGER PRIMARY KEY, key TEXT NOT NULL, word TEXT NOT NULL)')
        database.executemany('INSERT INTO phrases VALUES (?,?,?)', [(rank, key, word) for (rank, word), key in zip(several, keys)])

        there = set()
        for name, payload in database.execute("SELECT name, payload FROM pages WHERE name LIKE 'c%' OR name LIKE 'e%'").fetchall():
            # Page "c": word, first line. Page "e": word, pronunciation, everything,
            # parts of speech, and the word that it is a form of.
            entries, changed = json.loads(gzip.decompress(payload)), False
            place = 1 if name[0] == 'c' else 2
            for row in entries:
                word = fixed_keys.get(row[0].lower())
                if row[0] in ENTRIES:
                    now = ENTRIES[row[0]]
                elif word in fixed:
                    now = fixed[word][1]
                elif word and not (name[0] == 'c' and said[word][0] == '+'):
                    now = added(word, row[place], said[word])
                else:
                    continue
                if word and (word in fixed or said[word][0] != '+'):
                    # "OMG" may stand there as "omg", with nothing but another meaning.
                    row[0] = word
                if word and name[0] == 'e':
                    there.add(word)
                    if word in fixed or said[word][0] == '=':
                        row[3:5] = ['', '']
                row[place], changed = now.split('\n')[0] if name[0] == 'c' else now, True
            if changed:
                database.execute('UPDATE pages SET payload = ? WHERE name = ?', (packed(entries), name))
        # What the dictionary itself does not have yet, such as "power bank".
        manifest = json.loads(database.execute('SELECT manifest FROM catalog').fetchone()[0])
        new = collections.defaultdict(list)
        for word in (*fixed, *said):
            if word not in there:
                new['e%04d' % bisect.bisect_left(manifest['ends'], word.lower())].append(word)
        for name, words in new.items():
            entries = page(name)
            for word in words:
                entries.insert(bisect.bisect_left([row[0].lower() for row in entries], word.lower()),
                               [word, '', fixed[word][1] if word in fixed else said[word][1], '', ''])
            database.execute('UPDATE pages SET payload = ? WHERE name = ?', (packed(entries), name))
            manifest['count'] += len(words)
        database.execute('UPDATE catalog SET manifest = ?', (json.dumps(manifest, ensure_ascii=False, separators=(',', ':')),))
        # Transcriptions for the single words that ECDICT has none for. The app puts
        # those of phrases together from their words.
        pages = {name: json.loads(gzip.decompress(payload)) for name, payload in
                 database.execute("SELECT name, payload FROM pages WHERE name LIKE 'c%' OR name LIKE 'e%'")}
        entries = [row for name, words in pages.items() if name[0] == 'e' for row in words if ' ' not in row[0]]
        read = {row[0].lower(): re.sub('[-/ ]', '', ipa(row[1])) for row in entries if row[1].strip()}
        common = {row[0].lower() for name, words in pages.items() if name[0] == 'c' for row in words} | {w.lower() for w in heads[:30000] if ' ' not in w}
        sound = phonetics.Phonetics(read, phonetics.misaki(spoken), {word for word in common if len(word) > 2})
        silent = broken = 0
        for row in entries:
            key = row[0].lower()
            if key in sound.own or not row[1].strip():
                row[1] = sound.filled(row[0])
                silent += row[1][:1] != '/'
            elif key not in sound.known or re.search('[][/]', row[1]):
                row[1] = sound.better(row[0], row[1])
                broken += 1
            elif sound.unfinished(key, row[4] if len(row) > 4 else ''):
                # "receipting" with the transcription of "receipt".
                better_one = sound.lists.get(key) or phonetics.written(sound.related(key) or [], key)
                row[1] = '/' + better_one + '/' if better_one else row[1]
        database.execute('CREATE TABLE sounds (word TEXT PRIMARY KEY, sound TEXT NOT NULL) WITHOUT ROWID')
        database.executemany('INSERT INTO sounds VALUES (?,?)', sorted((w, '/' + s + '/') for w, s in sound.own.items() if s and w not in {row[0].lower() for row in entries}))
        # A phrase needs one part for each of its words. Otherwise the app does it.
        for name, words in pages.items():
            if name[0] == 'e':
                for row in words:
                    if ' ' in row[0] and row[1].strip():
                        parts = [phonetics.sounds(part) for part in ipa(row[1]).strip('/').split()]
                        if len(parts) != len(row[0].split()) or not all(parts):
                            parts = [phonetics.mended(part) for part in row[1].split()]
                            row[1] = '/' + ' '.join(parts) + '/' if len(parts) == len(row[0].split()) and all(parts) else ''
                            broken += 1
                database.execute('UPDATE pages SET payload = ? WHERE name = ?', (packed(words), name))
        print('single words', len(entries), '| without a transcription', silent, '| mended', broken)
        final = {row[0]: row[1] if row[1][:1] == '/' else ipa(row[1]) for row in entries if row[1][:1] != '~'}
        # The old index only knew how a meaning begins.
        database.execute("DELETE FROM pages WHERE name LIKE 'z%' OR name LIKE 'deck-%'")
        for name, words in decks.items():
            database.execute('INSERT INTO pages VALUES (?,?)', ('deck-' + name, packed(
                [[w, daily[w][0] if w in daily else final.get(w) or re.sub('^~(.+)', r'/\1/', sound.filled(w)), better.get(w) or short(senses(rows[w]['translation']))] for w in words])))
    database.execute('VACUUM')
    database.close()

    # A card of a list only has the meanings that are to be learnt. The app shows
    # what slang.txt says below them.
    with open(os.path.join(ASSETS, 'spoken.json'), 'w', encoding='utf-8') as file:
        json.dump({word.lower(): [meaning, en, zh] for word, (_, meaning, en, zh) in said.items() if meaning[0] == '[' or en},
                  file, ensure_ascii=False, separators=(',', ':'))

    # The high-school list has "ɹˈɛgjʊlˌeɪt" for some words: other letters, and the stress in
    # front of the vowel. Its cards stay as they are, but the app shows what the dictionary has.
    listed = [json.load(open(os.path.join(ASSETS, 'book.json')))['cards'], json.load(open(os.path.join(ASSETS, 'reading-edition.json')))['additions']]
    unlike = re.compile('[ɹɛɐɚg]|/[^ˈˌaeiouæɑɒɔəɜɪʊʌ/]+[ˈˌ][aeiouæɑɒɔəɜɪʊʌ]')
    with open(os.path.join(ASSETS, 'school-phonetics.json'), 'w', encoding='utf-8') as file:
        json.dump({card['word']: final[card['word']] for cards in listed for card in cards
                   if unlike.search(card.get('phonetic') or '') and final.get(card['word'], '')[:1] == '/'},
                  file, ensure_ascii=False, separators=(',', ':'))

    # Sentences. Those of the high-school list are used for the same word.
    book = json.load(open(os.path.join(ASSETS, 'examples.json')))
    book.update(json.load(open(os.path.join(ASSETS, 'reading-edition.json')))['examples'])
    needed = {w for deck in decks.values() for w in deck} - set(book)
    where = collections.defaultdict(set)
    for word in needed:
        for form in forms(word):
            where[form.lower()].add(word)
    unfit = re.compile(r"\b(sex\w*|rap(e|ed|ist)|suicid\w*|kill\w*|murder\w*|naked|nude|drunk\w*|damn|hell|shit|fuck\w*|bitch\w*|bastard|penis|vagina|porn\w*|nazi\w*|hitler|jew\w*|muslim\w*|islam\w*|israel\w*|palestin\w*|taiwan\w*|tibet\w*|hong kong|china|chinese|communis\w*|president|trump|obama|democrat\w*|republican\w*|terroris\w*|bomb\w*|corpse|whore|prostitut\w*|virgin|condom\w*|breasts?|urine|piss\w*|god|jesus|allah|gay|lesbian\w*|slave\w*|negro\w*|esperanto)\b", re.I)
    chosen = collections.defaultdict(list)
    credit = re.compile(r'tatoeba\.org #(\d+) \(([^)]*)\) & #(\d+) \(([^)]*)\)')

    def offer(en, zh, cost, row):
        # Rocky the dog is not a rocky road.
        text = en[0].lower() + re.sub(r"(?<=[^.!?\"“] )[A-Z][\w'-]*", '', en)[1:]
        tokens = set(re.findall(r"[a-z]+(?:[-'][a-z]+)*", text.lower()))
        for word in {w for token in tokens for w in where.get(token, ())}:
            chosen[word].append((cost, en, zh, row))

    # The sentences of the app's own list contain many of these words as well.
    own = {}
    for entries in book.values():
        for entry in entries:
            if entry.get('zh') and len(entry['en']) <= 190:
                own.setdefault(entry['en'], entry)
    for entry in own.values():
        offer(entry['en'], entry['zh'], abs(len(entry['en']) - 58) * .6, {'en': entry['en'], 'zh': entry['zh'], 'usage': '', **({'source': entry['source']} if entry.get('source') else {})})
    for line in open(pairs, encoding='utf-8'):
        en, zh, note = line.rstrip('\n').split('\t')
        source_ = credit.search(note)
        # Only text in simplified characters. GB 2312 has no others.
        try:
            zh.encode('gb2312')
        except UnicodeEncodeError:
            continue
        if not source_ or not 18 <= len(en) <= 130 or unfit.search(en):
            continue
        a, b, c, d = source_.groups()
        offer(en, zh, abs(len(en) - 58) + (22 if re.search(r'\b(Tom|Mary|John|Bill|Ken)\b', en) else 0), {
            'en': en, 'zh': zh, 'usage': '', 'source': {'kind': 'tatoeba', 'enId': int(a), 'zhId': int(c), 'enAuthor': b, 'zhAuthor': d,
                                                        'enLicense': 'CC BY 2.0 FR', 'zhLicense': 'CC BY 2.0 FR'}})
    examples = {}
    for word in sorted(chosen):
        examples[word] = [row for *_, row in sorted(chosen[word], key=lambda r: r[:3])[:2]]
    for word in sorted(needed & set(daily)):
        if len(examples.get(word, ())) < 2:
            examples.setdefault(word, []).append(daily[word][1])
    with open(os.path.join(ASSETS, 'deck-examples.json'), 'w', encoding='utf-8') as file:
        json.dump(examples, file, ensure_ascii=False, separators=(',', ':'))
    for name, words in decks.items():
        with_text = sum(w in examples or w in book for w in words)
        silent = sum(not ipa(rows[w]['phonetic'] or '') and not sound.filled(w) for w in words)
        print(f'{name}: {len(words)} words, {with_text} with sentences, {silent} without pronunciation')
    print('dictionary words', len(heads), '| sentences for', len(examples), 'more words |', len(fixed), 'phrases,', len(said), 'entries of slang,',
          sum(map(len, new.values())), 'of them new')


if __name__ == '__main__':
    main()
