"""British transcriptions for the words that ECDICT has none for.

First what the word list of Misaki says, then what follows from a related word:
"slayed" from "slay", "stressful" from "stress", "girlfriend" from its two parts.
Abbreviations are spelled out. phonetics.txt has the names and the slang that
were written by hand. For what is left, mostly names and rare terms, a small
network that had learnt from all of these words has guessed; four in five are
right. "?" in phonetics-guessed.txt.gz marks where it was unsure itself. The app
uses those to speak, but does not show them.
"""
import gzip
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))

LETTERS = dict(zip('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'eɪ biː siː diː iː ef dʒiː eɪtʃ aɪ dʒeɪ keɪ el em en əʊ piː kjuː ɑː es tiː juː viː ˈdʌbəljuː eks waɪ zed'.split()))
VOWEL = '(?:eɪ|aɪ|ɔɪ|aʊ|əʊ|ɪə|eə|ʊə|iː|uː|ɑː|ɔː|ɜː|[iueæɑɒɔəʌɪʊ])'
SOUND = re.compile(VOWEL + '|tʃ|dʒ|[bdfɡhjklmnŋprsʃtθðvwzʒ]|[ˈˌ]')
ONSETS = set('pl pr pj bl br bj tr tw tj dr dw dj kl kr kw kj ɡl ɡr ɡw fl fr fj vj θr θw ʃr sl sw sp st sk sm sn sf spl spr spj str stj skr skw skj hj mj nj lj sj'.split())
NOTATION = {'A': 'eɪ', 'I': 'aɪ', 'O': 'əʊ', 'Q': 'əʊ', 'W': 'aʊ', 'Y': 'ɔɪ', 'ʤ': 'dʒ', 'ʧ': 'tʃ', 'ɹ': 'r', 'ᵊ': 'ə', 'a': 'æ'}


def sounds(text):
    """The sounds of a transcription, or None if it has other signs."""
    found = SOUND.findall(text)
    return found if ''.join(found) == text and re.search(VOWEL, text) and not re.search('[ˈˌ]([ˈˌ]|$)', text) else None


def vowels(row):
    return [i for i, s in enumerate(row) if re.fullmatch(VOWEL, s)]


def written(row, word=''):
    """With the stress in front of the syllable, and none on a single one."""
    marks, plain = {}, []
    for s in row:
        if s in 'ˈˌ':
            marks[len(plain)] = s
        else:
            plain.append(s)
    at = vowels(plain)
    # "sharpened" has two syllables, although only one vowel is written.
    if len(at) < 2 and not re.search('[ptkbdɡfvszʃʒθð][nlm](?![iueæɑɒɔəʌɪʊɜ])', ''.join(plain)):
        return ''.join(plain)
    out = {}
    for place, mark in marks.items():
        following = [i for i in at if i >= place]
        if not following:
            continue
        start = end = following[0]
        before = max([i for i in at if i < end], default=-1)
        while start - 1 > before and (start == end or ''.join(plain[start - 1:end]) in ONSETS) and plain[start - 1] != 'ŋ':
            start -= 1
        if before < 0:
            start = 0
        # "dis-like", but "di-splay".
        elif re.match('dis|mis', word) and end - start == 2 and plain[start] == 's' and plain[start + 1] in 'lmnw':
            start += 1
        out.setdefault(start, mark)
    if 'ˈ' not in out.values():
        first = next(iter(sorted(out)), 0)
        out[first] = 'ˈ'
    return ''.join(out.get(i, '') + s for i, s in enumerate(plain))


def spelled(word):
    letters = [LETTERS[c] for c in (word.upper() if word.islower() else re.sub('s$', '', word).upper()) if c in LETTERS]
    return ' '.join(letters[:-1]) + ' ˈ' + letters[-1].replace('ˈ', '') + ('z' if word.endswith('s') and not word.islower() else '')


def misaki(path):
    out = {}
    for line in open(path, encoding='utf-8'):
        word, *signs = line.split()
        text = ''.join(NOTATION.get(s, s) for s in signs).replace('ɛː', 'eə').replace('ɛ', 'e').replace('iə', 'ɪə')
        row = sounds(text)
        if row:
            out.setdefault(word, written(row, word))
    return out


def single(text):
    """Only the first of two pronunciations in a row: "ʃeɪkˌʃiːk", "əˈbjuːsˌəˈbjuːz"."""
    for at in (i for i, c in enumerate(text) if c == 'ˌ' and i > 1):
        first, second = ([s for s in sounds(part) or [] if s not in 'ˈˌ'] for part in (text[:at], text[at + 1:]))
        # "ˌdiːˌdiːˈtiː" is DDT.
        if first and second and abs(len(first) - len(second)) < (3 if len(first) > 2 else 1):
            row = list(range(len(second) + 1))
            for i, a in enumerate(first, 1):
                last, row[0] = row[0], i
                for j, b in enumerate(second, 1):
                    last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (a != b))
            if 2 * row[-1] <= max(len(first), len(second)):
                return text[:at]
    return text


def mended(text):
    """A part of ECDICT writes "p\\\\:mәntli" for ˈpɜːməntli, "'wjd" for ˈwʊd, "gou" for
    ɡəʊ, and several pronunciations without a space between them. '' if in doubt."""
    s = re.sub(r'\\+:', 'ɜː', text.strip().strip('[]/ ')).replace('ә', 'ə').replace(':', 'ː').replace('g', 'ɡ').replace('^', 'ɡ')
    s = re.split(r"[;\]]|\. |, |(?<=.)[,.](?=[,.'ˈˌ-]|$)", s)[0]
    s = re.sub(r'\((ə|e|i|t|d|j|h)\)', r'\1', s)
    s = re.sub(r'\(.*?\)+', '', s).replace("'", 'ˈ').replace(',', 'ˌ').replace('.', 'ˌ')
    s = re.sub('j(?![əɜɑɔeiuʊaɪæɒʌː])|(?<=[əa])j', 'ʊ', s)
    s = re.sub('oʊ|ou', 'əu', s)
    s = re.sub('a(?=ː)', 'ɑ', s).replace('ɒː', 'ɔː').replace('əː', 'ɜː').replace('ɛː', 'ɜː').replace('ɔi', 'ɔɪ').replace('ɒi', 'ɔɪ')
    s = re.sub('[ɛɜ](?!ː)', 'e', re.sub('ɔ(?![ːɪ])', 'ɒ', s)).replace('ˈˈ', 'ˈ')
    for old, new in (('ai', 'aɪ'), ('ei', 'eɪ'), ('iə', 'ɪə'), ('uə', 'ʊə'), ('au', 'aʊ'), ('əu', 'əʊ'), ('iː', '1'), ('uː', '2')):
        s = s.replace(old, new)
    s = s.replace('i', 'ɪ').replace('u', 'ʊ').replace('1', 'iː').replace('2', 'uː')
    s = single(re.sub('(?<![aeɔ])ɪ$', 'i', re.sub('(?<=[ːə])r$', '', s)))
    return s if sounds(s) else ''


HISS, HARD = {'s', 'z', 'ʃ', 'ʒ', 'tʃ', 'dʒ'}, {'p', 't', 'k', 'f', 'θ', 's', 'ʃ', 'tʃ'}
# ending → how the related word may be spelled, and what is heard after it.
AFTER = [
    ("'s", ('',), 's'), ('ies', ('y',), 's'), ('es', ('', 'e'), 's'), ('s', ('',), 's'),
    ('ied', ('y',), 'd'), ('ed', ('', 'e'), 'd'), ('ings', ('', 'e'), 'ɪ ŋ z'), ('ing', ('', 'e'), 'ɪ ŋ'), ('in\'', ('', 'e'), 'ɪ n'),
    ('ically', ('ic',), 'l i'), ('ily', ('y',), 'l i'), ('ly', ('', 'le', 'l'), 'l i'),
    ('iness', ('y',), 'n ə s'), ('nesses', ('',), 'n ə s ɪ z'), ('ness', ('',), 'n ə s'), ('less', ('',), 'l ə s'), ('fully', ('',), 'f ə l i'), ('ful', ('',), 'f ə l'),
    ('ments', ('',), 'm ə n t s'), ('ment', ('',), 'm ə n t'), ('ability', ('able',), None), ('able', ('', 'e'), 'ə b ə l'), ('ably', ('', 'e'), 'ə b l i'),
    ('iest', ('y',), 'ɪ s t'), ('est', ('', 'e'), 'ɪ s t'), ('ier', ('y',), 'ə'), ('iers', ('y',), 'ə z'), ('ers', ('', 'e'), 'ə z'), ('er', ('', 'e'), 'ə'), ('ors', ('', 'e'), 'ə z'), ('or', ('', 'e'), 'ə'),
    ('ish', ('', 'e'), 'ɪ ʃ'), ('ists', ('', 'e'), 'ɪ s t s'), ('ist', ('', 'e'), 'ɪ s t'), ('isms', ('', 'e'), 'ɪ z ə m z'), ('ism', ('', 'e'), 'ɪ z ə m'),
    ('ises', ('ize', '', 'e'), None), ('ise', ('ize',), ''), ('ised', ('ized',), ''), ('ising', ('izing',), ''), ('isation', ('ization',), ''), ('ize', ('', 'e'), 'aɪ z'), ('ized', ('', 'e'), 'aɪ z d'), ('izing', ('', 'e'), 'aɪ z ɪ ŋ'),
    ('like', ('',), 'l aɪ k'), ('hood', ('',), 'h ʊ d'), ('ship', ('',), 'ʃ ɪ p'), ('ward', ('',), 'w ə d'), ('wards', ('',), 'w ə d z'), ('wise', ('',), 'w aɪ z'), ('y', ('', 'e'), 'i'),
    ('our', ('or',), ''), ('oured', ('ored',), ''), ('ours', ('ors',), ''), ('ouring', ('oring',), ''), ('tre', ('ter',), ''), ('ogue', ('og',), ''),
]
BEFORE = {'un': 'ʌ n', 're': 'r iː', 'non': 'n ɒ n', 'over': 'ˌ əʊ v ə', 'under': 'ˌ ʌ n d ə', 'pre': 'p r iː', 'mis': 'm ɪ s', 'dis': 'd ɪ s', 'anti': 'ˌ æ n t i', 'inter': 'ˌ ɪ n t ə',
          'super': 'ˌ s uː p ə', 'sub': 's ʌ b', 'semi': 'ˌ s e m i', 'multi': 'ˌ m ʌ l t i', 'micro': 'ˌ m aɪ k r əʊ', 'counter': 'ˌ k aʊ n t ə', 'co': 'k əʊ', 'de': 'd iː', 'ultra': 'ˌ ʌ l t r ə',
          'hyper': 'ˌ h aɪ p ə', 'out': 'ˌ aʊ t', 'photo': 'ˌ f əʊ t əʊ', 'electro': 'ɪ ˌ l e k t r əʊ', 'thermo': 'ˌ θ ɜː m əʊ', 'hydro': 'ˌ h aɪ d r əʊ', 'neuro': 'ˌ n j ʊə r əʊ', 'psycho': 'ˌ s aɪ k əʊ',
          'bio': 'ˌ b aɪ əʊ', 'geo': 'ˌ dʒ iː əʊ', 'macro': 'ˌ m æ k r əʊ', 'mini': 'ˌ m ɪ n i', 'mono': 'ˌ m ɒ n əʊ', 'poly': 'ˌ p ɒ l i', 'pseudo': 'ˌ s j uː d əʊ', 'tele': 'ˌ t e l i', 'trans': 't r æ n z',
          'im': 'ɪ m', 'in': 'ɪ n', 'ir': 'ɪ', 'il': 'ɪ', 'auto': 'ˌ ɔː t əʊ', 'cardio': 'ˌ k ɑː d i əʊ', 'cyber': 'ˌ s aɪ b ə', 'extra': 'ˌ e k s t r ə', 'fore': 'f ɔː', 'post': 'ˌ p əʊ s t', 'pro': 'p r əʊ', 'up': 'ˌ ʌ p'}


class Phonetics:
    def __init__(self, known, lists, common):
        """known: word → transcription of ECDICT. lists: that of Misaki. common: words that may be parts of others."""
        # Not with two pronunciations in a row, or the American r at the end.
        self.known = {word: text for word, text in known.items() if sounds(text) and not re.search('[ːə]r$', text) and
                      single(text) == text and len(vowels(sounds(text))) <= len(re.findall('[aeiouy]+', word)) + 2}
        self.lists, self.common, self.cache = lists, common, {}
        self.own, self.guesses = {}, {}
        for line in open(os.path.join(HERE, 'phonetics.txt'), encoding='utf-8'):
            if not line.startswith('#'):
                for item in line.strip().split(' | '):
                    word, text = item.split(' ', 1)
                    self.own[word.lower()] = spelled(word) if text == '*' else text.strip('-')
        for line in gzip.open(os.path.join(HERE, 'phonetics-guessed.txt.gz'), 'rt', encoding='utf-8'):
            word, text = line.rstrip('\n').split(' ', 1)
            self.guesses[word] = text
        self.own.update((word, self.guesses[word].replace(' ?', '')) for word, text in self.own.items() if text == '=')

    def base(self, word):
        """The sounds of a word that is written down somewhere, with a stress mark."""
        text = self.known.get(word) or self.lists.get(word)
        row = sounds(text) if text else None
        return row if not row or 'ˈ' in row else ['ˈ'] + row

    def __call__(self, word):
        if word not in self.cache:
            self.cache[word] = self.find(word)
        return self.cache[word]

    def find(self, word):
        key = word.lower()
        if key in self.own:
            return self.own[key]
        if key not in self.known and (re.fullmatch('[A-Z]{2,5}s?', word) and (len(word) < 4 or not re.search('[AEIOUY]', word[1:])) or
                                      re.fullmatch('[bcdfghjklmnpqrstvwxz]{2,5}', key)):
            return spelled(word)
        row = self.base(key)
        if not row:
            row = self.related(key) or self.prefixed(key) or self.compound(key)
            # "Wigley" has nothing to do with "ley".
            if row and key.endswith('ley') and row[-1] == 'eɪ':
                row = [*[s for s in row[:-1] if s != 'ˌ'], 'i']
        return written(row, key) if row else ''

    def unfinished(self, key, base):
        """Does "passengers" sound like "passenger" in ECDICT?"""
        ending = re.search('(?:s|ed|ing)$', key)
        if not ending or key.endswith('ss'):
            return False
        heard = self.known[key]
        if {'s': heard[-1] in 'szʃʒ', 'ed': heard[-1] in 'td', 'ing': heard.endswith('ɪŋ')}[ending.group()]:
            return False
        stem = key[:ending.start()]
        return any(b in self.known and self.known[b] == heard for b in (base.lower(), stem, stem + 'e', stem[:-1])) or \
            bool(base) and key.startswith(base.lower()[:-1]) and base.lower() != key

    def better(self, word, text):
        """For a transcription of ECDICT that has other signs in it than sounds."""
        key = word.lower()
        own = self.lists.get(key)
        text = own and written(sounds(own), key) or mended(text)
        # Some of them stop in the middle of the word.
        whole = text and 2 * len(vowels(sounds(text))) >= len(re.findall('[aeiouy]+', key))
        return '/' + text + '/' if whole else self.filled(word)

    def filled(self, word):
        """For the dictionary: "/…/", "~…" for an uncertain guess, or nothing."""
        text = self(word)
        if not text:
            text = self.guesses.get(word.lower(), '') if word.lower() not in self.own else ''
            if text.endswith(' ?'):
                return '~' + text[:-2]
        return '/' + text + '/' if text else ''

    def stems(self, stem, tails):
        for tail in tails:
            yield stem + tail, tail
        if len(stem) > 3 and stem[-1] == stem[-2] and '' in tails:
            yield stem[:-1], ''

    def related(self, word, deep=True):
        for ending, tails, heard in AFTER:
            stem = word[:-len(ending)]
            if heard is None or not word.endswith(ending) or len(stem) < 2:
                continue
            for base, tail in self.stems(stem, tails):
                row = self.base(base) or (self.related(base, False) or self.prefixed(base) if deep and len(base) > 3 else None)
                if not row or len(base) < 3 and ending not in ("'s", 's', 'es', 'ed', 'ing'):
                    continue
                if not self.fits(base, ending):
                    continue
                last, out = row[-1], list(row)
                more = heard.split()
                if heard == 's':
                    more = ['ɪ', 'z'] if last in HISS else ['s'] if last in HARD else ['z']
                elif heard == 'd':
                    more = ['ɪ', 'd'] if last in ('t', 'd') else ['t'] if last in HARD else ['d']
                elif more and re.fullmatch(VOWEL, more[0]):
                    # "bothering", "purer": the r is heard again.
                    if re.search('r[e]?$', base) and re.fullmatch('ə|ɔː|ɑː|ɜː|eə|ɪə|ʊə', last):
                        out.append('r')
                    if base.endswith('le') and out[-2:] == ['ə', 'l']:
                        out[-2:] = ['l']
                    if last == 'i' and more[0] == 'i':
                        more = more[1:]
                elif heard == 'l i':
                    if tail == 'le' and out[-2:] == ['ə', 'l']:
                        out[-2:] = []
                    elif tail == 'l' or last == 'l':
                        more = ['i']
                    if ending == 'ily' and last == 'i':
                        out[-1] = 'ɪ'
                elif ending == 'iness' and last == 'i':
                    out[-1] = 'i'
                return out + more
        return None

    def fits(self, base, ending):
        # "bus" is not "bu" + "s", "wicked" not "wick" + "ed".
        return ending not in ('y', 'er', 'ers', 'or', 'ors', 'est', 'ish', 'ist', 'ists', 'ism', 'isms', 'en', 'in\'', 'ward', 'wards', 'ship', 'hood', 'like', 'wise') or base in self.common or base in self.lists

    def prefixed(self, word):
        for prefix, heard in BEFORE.items():
            rest = word[len(prefix):].lstrip('-')
            if not word.startswith(prefix) or len(rest) < 4 or rest not in self.common:
                continue
            row = self.base(rest)
            if row:
                more = heard.split()
                if prefix.endswith('r') and more[-1] in ('ə', 'ɔː') and re.fullmatch(VOWEL, next(s for s in row if s not in 'ˈˌ')):
                    more.append('r')
                return more + row
        return None

    def compound(self, word):
        parts = [p for p in re.split('[-]', word) if p]
        if len(parts) == 1:
            splits = [(word[:i], word[i:]) for i in range(3, len(word) - 2) if word[:i] in self.common and word[i:] in self.common]
            if not splits:
                return None
            parts = max(splits, key=lambda p: min(len(p[0]), len(p[1])))
        out = []
        for i, part in enumerate(parts):
            row = self.base(part) or (self.related(part) if len(part) > 3 else None)
            if not row:
                return None
            if i:
                row = [{'ˈ': 'ˌ'}.get(s, s) for s in row if s != 'ˌ']
                if len(vowels(row)) == 1:
                    row = [s for s in row if s not in 'ˈˌ']
                if re.search('re?$', parts[i - 1]) and re.fullmatch('ə|ɔː|ɑː|ɜː|eə|ɪə|ʊə', out[-1]) and re.fullmatch(VOWEL, next(s for s in row if s not in 'ˈˌ')):
                    out.append('r')
            out += row
        return out
