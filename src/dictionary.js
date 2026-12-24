'use strict';

const { openDictionary } = require('./dictionaryDb');
const { nearest } = require('./meaning');
const { normalize, inflection, notebookFields, spellingKey } = require('./exampleWords');
const { alike, alikeEnough, allowed, chinese, core, fold, likely, looseScore, pairsOf, patterns, sensesOf, slips, sure, together } = require('./fuzzy');
const { ipa } = require('./ipa');
const { phraseKeys, phraseSpellings, tokens } = require('./phrases');
const { read, shown } = require('./transcription');
const { builtIn, isExamDeck } = require('./decks');
const book = require('../assets/book.json');
const edition = require('../assets/reading-edition.json');
const dictionaryName = '离线英汉词典';
const cachedPages = new Map();
const readings = new Map();
let otherReadings;
let opening;
let originalExamples;
let stockMeanings;
let indexedCards;
let localIndex;
let localByWord;

function dictionary() {
  if (!opening) {
    opening = openDictionary().catch(error => {
      opening = undefined;
      throw error;
    });
  }
  return opening;
}

async function warmup() {
  try { return Boolean(await dictionary()); }
  catch { return false; }
}

function page(db, kind, number) {
  const name = kind + String(number).padStart(kind === 'e' ? 4 : 3, '0');
  let task = cachedPages.get(name);
  if (task) cachedPages.delete(name);
  else {
    task = db.read(name).then(rows => {
      if (kind === 'c') for (const row of rows) row.push(normalize(row[0]));
      return rows;
    }).catch(error => {
      if (cachedPages.get(name) === task) cachedPages.delete(name);
      throw error;
    });
  }
  cachedPages.set(name, task);
  if (cachedPages.size > 12) cachedPages.delete(cachedPages.keys().next().value);
  return task;
}

function lowerBound(rows, term, key = value => value) {
  let left = 0, right = rows.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (key(rows[mid]) < term) left = mid + 1;
    else right = mid;
  }
  return left;
}

// The dictionary was typed with English commas and has its own short names for
// adjectives and adverbs. Everything else in the app is written like this.
const tidy = text => text.replace(/^(ad?)\. /gm, (_, part) => (part === 'a' ? 'adj' : 'adv') + '. ')
  .replace(/, *(?=[^\x00-\x7f])/g, '，').replace(/; *(?=[^\x00-\x7f])/g, '；').replace(/\.{3}/g, '……');
function fromRow([word, phonetic, meaning = '', partCode = '', lemma = '']) {
  // "~" is a guess that may be wrong. Only the voice uses it.
  return { word, phonetic: phonetic?.[0] === '~' ? '' : ipa(phonetic), meaning: tidy(meaning), partCode, lemma, deck: dictionaryName, dictionary: true };
}

const recordKey = row => normalize(row[0]);
// All entries with this spelling: "Polish" and "polish", the plain one first.
async function entries(db, term) {
  const { ends } = db.manifest;
  const number = lowerBound(ends, term);
  if (number === ends.length) return [];
  const rows = await page(db, 'e', number), start = lowerBound(rows, term, recordKey);
  let end = start;
  while (end < rows.length && recordKey(rows[end]) === term) end++;
  return rows.slice(start, end).sort((a, b) => Number(b[0] === term) - Number(a[0] === term));
}

async function exact(db, term) {
  const [first] = db ? await entries(db, term) : [];
  return first ? fromRow(first) : null;
}

// How a word is read, with "~" in front if this is a guess, or ''.
async function reading(word) {
  const term = normalize(word);
  if (!readings.has(term)) {
    const db = await dictionary();
    let text = (await entries(db, term)).map(row => row[1]).find(Boolean);
    if (!text) {
      otherReadings ||= db.all('SELECT word, sound FROM sounds', []).then(rows => new Map(rows.map(row => [row.word, row.sound])), () => new Map());
      text = (await otherReadings).get(term) || '';
    }
    if (readings.size > 4000) readings.clear();
    readings.set(term, text[0] === '~' ? text : ipa(text).replace(/^\/|\/$/g, ''));
  }
  return readings.get(term);
}

// The transcription to show for a word or a phrase.
async function phonetic(text) {
  const own = await exact(await dictionary(), normalize(text));
  return own?.phonetic || shown(await read(text, reading));
}

// The other words that belong to a word: success → succeed, successful, successfully.
// First the other parts of speech, each word with what it means as such.
const familyParts = { n: ['n.', 'n'], v: ['v.', 'v', 'vt', 'vi'], a: ['adj.', 'adj'], r: ['adv.', 'adv'] };
async function family(card) {
  const word = card?.word?.trim();
  if (!word || /\s/.test(word)) return [];
  const term = normalize(word), db = await dictionary();
  // "succeeds" has no family of its own.
  const names = [...new Set([word, term, card.lemma, inflection(term)].filter(Boolean))];
  const found = await db.all('SELECT word, others FROM family WHERE word IN (' + names.map(() => '?').join() + ')', names);
  const row = names.map(name => found.find(item => item.word === name)).find(Boolean);
  if (!row) return [];
  const places = row.others.split(' ').map(item => ({ part: item[0], rank: Number(item.slice(1)) }));
  const entry = new Map((await db.all('SELECT rank, word, gloss FROM words WHERE rank IN (' + places.map(item => item.rank).join() + ')', []))
    .map(item => [item.rank, item]));
  return places.map(({ part, rank }) => {
    const [label, ...wanted] = familyParts[part], { word: name, gloss } = entry.get(rank);
    const senses = tidy(gloss.replace(/；(?=[a-z]+\. )/g, '\n')).split('\n').map(line => line.match(/^(?:([a-z]+)\. *(?:& *[a-z]+\. *)?)?(.*)$/));
    const [, own, meaning] = senses.find(sense => wanted.includes(sense[1])) || senses[0];
    return { word: name, part: own === 'num' ? 'num.' : label, meaning };
  });
}

const worked = card => !!(card.schedule || card.familiar || card.inNotebook);
function indexCards(cards) {
  if (indexedCards === cards) return;
  indexedCards = cards;
  localByWord = new Map();
  localIndex = [];
  // Lists that come with the app share many words. Show such a word once, with
  // the record that has been worked on.
  const stock = new Map();
  for (const card of cards) {
    const entry = { card, word: normalize(card.word), meaning: '', exam: isExamDeck(card.deck) };
    if (builtIn(card.deck)) {
      const twin = stock.get(entry.word);
      if (twin) {
        if (worked(card) && !worked(twin.card)) Object.assign(twin, entry);
        continue;
      }
      stock.set(entry.word, entry);
    }
    localIndex.push(entry);
  }
  // A list of one's own comes before one of the app.
  for (const { card, word } of localIndex) {
    const previous = localByWord.get(word);
    if (!previous || builtIn(previous.deck) && !builtIn(card.deck)) localByWord.set(word, card);
  }
}
// Only a search for a meaning needs this, so the first letter typed is quick.
const foldedMeaning = entry => entry.meaning ||= fold(normalize(entry.card.meaning));

function localBuckets(term, cards) {
  indexCards(cards);
  const buckets = [[], [], [], []];
  for (const entry of localIndex) {
    if (entry.word === term) buckets[0].push(entry.card);
    else if (entry.word.startsWith(term)) buckets[1].push(entry.card);
    else if (entry.word.includes(term)) buckets[2].push(entry.card);
    // The exam lists come from the dictionary, which is searched as well.
    else if (!entry.exam && foldedMeaning(entry).includes(term)) buckets[3].push(entry.card);
  }
  buckets[0].sort((a, b) => Number(!!builtIn(a.deck)) - Number(!!builtIn(b.deck)));
  return buckets;
}

function searchLocal(value, cards = [], limit = 30) {
  const term = fold(normalize(value));
  return term && limit > 0 ? localBuckets(term, cards).flat().slice(0, limit) : [];
}

const names = {
  n: '名词', v: '动词', vt: '及物动词', vi: '不及物动词', adj: '形容词', a: '形容词',
  adv: '副词', ad: '副词', pron: '代词', prep: '介词', conj: '连词', det: '限定词',
  art: '冠词', num: '数词', int: '感叹词', interj: '感叹词', aux: '助动词', modal: '情态动词',
  abbr: '缩写', phr: '短语', pl: '名词复数',
};
const codeNames = {
  n: '名词', v: '动词', j: '形容词', r: '副词', i: '介词', p: '代词', c: '连词',
  d: '限定词', m: '数词', u: '感叹词', a: '冠词', e: '存在句', t: '不定式标记', x: '否定词',
};

function partsOfSpeech(card) {
  if (!card) return '';
  if (card.partOfSpeech) return card.partOfSpeech;
  const labels = new Set();
  const pattern = /(?:^|[\s;；,，/])(adj|adv|pron|prep|conj|det|art|num|interj|int|aux|modal|abbr|phr|pl|vt|vi|ad|a|n|v)\.(?=[\s/\u3400-\u9fff]|$)/gi;
  for (const match of String(card.meaning || '').matchAll(pattern)) labels.add(names[match[1].toLowerCase()]);
  if (!labels.size && /的(?:过去式|过去分词|现在分词|第三人称单数)/.test(card.meaning)) labels.add('动词');
  if (!labels.size && /的复数(?:形式)?(?:[\s）),，;；。]|$)/.test(card.meaning)) labels.add('名词');
  if (!labels.size && /的(?:缩写|缩约形式|缩略形式)/.test(card.meaning)) labels.add('缩写');
  if (!labels.size) for (const part of (card.partCode || '').split('/')) {
    const label = codeNames[part.split(':')[0]];
    if (label) labels.add(label);
  }
  return [...labels].join(' · ');
}

function roots(term) {
  const options = [inflection(term)];
  if (term.endsWith("'s")) options.push(term.slice(0, -2));
  if (term.endsWith("'")) options.push(term.slice(0, -1));
  if (/i(?:es|ed)$/.test(term)) options.push(term.slice(0, -3) + 'y');
  if (term.endsWith('es')) options.push(term.slice(0, -2));
  if (term.endsWith('s') && !term.endsWith('ss')) options.push(term.slice(0, -1));
  const stem = term.endsWith('ing') ? term.slice(0, -3) : term.endsWith('ed') ? term.slice(0, -2) : '';
  if (stem) {
    options.push(stem, stem + 'e');
    if (/([^aeiou])\1$/.test(stem)) options.push(stem.slice(0, -1));
  }
  return [...new Set(options.filter(word => word.length > 1 && word !== term))];
}

async function lookup(word, cards = []) {
  const term = normalize(word);
  if (!term) return null;
  indexCards(cards);
  // Take the index reference before awaiting I/O. A later search may use a new deck.
  const personal = localByWord;
  const own = personal.get(term) || personal.get(spellingKey(term));
  if (own && partsOfSpeech(own)) return own;
  let failure;
  const db = await dictionary().catch(error => {
    failure = error;
    return null;
  });
  const found = await exact(db, term);
  if (own) return { ...own, partOfSpeech: partsOfSpeech(found) };
  const candidates = found?.lemma ? [normalize(found.lemma)] : !found ? roots(term) : [];
  for (const key of candidates) {
    if (key === term) continue;
    const base = personal.get(key) || await exact(db, key);
    if (!base?.meaning) continue;
    return {
      ...(found || { word, phonetic: '', dictionary: true, deck: base.deck, inferredForm:true }),
      lemma:base.word, rootMeaning:base.meaning, rootPhonetic:base.phonetic || '', meaning:found?.meaning || base.meaning,
      partOfSpeech: partsOfSpeech(found) || partsOfSpeech(base),
    };
  }
  if (failure) throw failure;
  return found;
}

// The words of a list that comes with the app, the most frequent first.
async function deckCards(id) {
  if (id === 'gaokao') return require('./readingBook').cards;
  const db = await dictionary();
  const rows = await db.read('deck-' + id);
  return rows.map(([word, phonetic, meaning], i) => ({ id: id + '-' + String(i + 1).padStart(8, '0'), word, phonetic, meaning }));
}

// Prefix and Chinese candidates carry only a short gloss. Resolve the row
// that was tapped, even if the user has continued typing in the meantime.
async function notebookEntry(result,cards=[]) {
  if (!result?.word?.trim()) throw Error('缺少单词');
  if (result.id) return result;
  const item=await lookup(result.word,cards);
  if (item?.id) return item;
  const entry=notebookFields(item||result,result.word);
  if (!entry.meaning) throw Error('没有可保存的释义');
  if (!entry.phonetic) entry.phonetic=await phonetic(entry.word).catch(()=>'');
  return entry;
}

// All meanings that have something to do with a Chinese term, the closest
// first. Two searches work together. One compares characters: 橘子 finds what is
// called 桔子, then 柑橘 and 橘色. The other one compares what the words mean, so
// 抠门 finds "stingy", which the dictionary only calls 小气的 and 吝啬的.
async function byMeaning(db, term, cards, limit) {
  indexCards(cards);
  const wanted = fold(term), main = core(wanted) || wanted;
  // The best of these meanings, by its characters. What stands in brackets
  // only explains a meaning, so it comes last.
  function closest(senses, text = '') {
    let score = text.includes(wanted) ? 7 : Infinity, sense = '';
    senses.forEach((item, i) => {
      const value = looseScore(item, wanted) + Math.min(i, 6) * .1;
      if (value < score) [score, sense] = [value, item];
    });
    return {score, sense};
  }
  const pieces = main.length > 2 ? pairsOf(main) : [main[0]];
  const own = new Map();
  for (const entry of localIndex) {
    if (db && entry.exam) continue;
    const text = foldedMeaning(entry);
    if (!pieces.some(piece => text.includes(piece))) continue;
    const {score} = closest(sensesOf(text), text);
    if (score < (own.get(entry.word)?.score ?? Infinity)) own.set(entry.word, {card: entry.card, score});
  }
  const mine = [...own.values()].sort((a, b) => a.score - b.score).slice(0, limit + 50);
  const found = new Map(mine.map(({card, score}) => [normalize(card.word), {card, score, sense: '', order: together(score, likely(score, 2500), 2500)}]));
  if (db) {
    const entries = (where, values) => db.all('SELECT rank, word, gloss, senses FROM words WHERE ' + where, values);
    const marks = list => '(' + list.map(() => '?').join() + ')';
    const likes = patterns(wanted), words = [...found.keys()];
    const rows = new Map((await Promise.all([
      entries(likes.map(() => 'senses LIKE ?').join(' OR ') +
        ' ORDER BY CASE WHEN senses LIKE ? OR senses LIKE ? THEN 0 WHEN senses LIKE ? THEN 1 WHEN senses LIKE ? THEN 2 ELSE 3 END, rank LIMIT ?',
        [...likes, '%;' + wanted + ';%', '%;' + main + ';%', '%' + wanted + '%', '%' + main + '%', limit + 120]),
      nearest && words.length ? entries('word IN ' + marks(words), words) : [],
    ])).flat().map(row => [row.rank, row]));
    const close = await nearest?.(term, limit + 10, [...rows.keys()]).catch(() => null);
    const enough = close ? alikeEnough([...close.values()].map(({value}) => value)) : 0;
    const more = close ? [...close.keys()].filter(rank => !rows.has(rank) && close.get(rank).value >= enough) : [];
    if (more.length) for (const row of await entries('rank IN ' + marks(more), more)) rows.set(row.rank, row);
    for (const {rank, word, gloss, senses} of rows.values()) {
      const key = normalize(word), list = senses.slice(1, -1).split(';'), near = close?.get(rank), before = found.get(key);
      let {score, sense} = closest(list);
      if (score >= 1 && near) sense = list[near.place];
      score = Math.min(score, before?.score ?? Infinity);
      if (near && !before && !sure(score) && near.value < enough) continue;
      const order = together(score, near?.value ?? likely(score, rank), rank);
      // The entry of the person's own list is shown with its own meaning.
      if (!before || near || order < before.order) found.set(key, {order, score, sense, card: before?.card || localByWord.get(key) ||
        {word, meaning: gloss, dictionary: true, deck: dictionaryName}});
    }
  }
  return [...found.values()].sort((a, b) => a.order - b.order).slice(0, limit)
    .map(({card, sense}) => !card.dictionary || !sense || fold(card.meaning).includes(sense) ? card :
      {...card, meaning: sense + '；' + card.meaning});
}

// The words that come closest to a Chinese text in meaning, for the lists of the
// library: word → how close. The search by characters alone needs no database.
async function related(text) {
  const db = nearest && await dictionary().catch(() => null);
  const close = db && await nearest(normalize(text), 600).catch(() => null);
  if (!close?.size) return null;
  const rows = await db.all('SELECT rank, word FROM words WHERE rank IN (' + [...close.keys()].join() + ')', []);
  return new Map(rows.map(({rank, word}) => [normalize(word), close.get(rank).value]));
}

// Words that somebody who wrote this may have meant.
async function misspelled(db, term, seen, limit) {
  const most = allowed(term);
  if (!most || limit <= 0) return [];
  const near = new Map();
  function compare(key, card) {
    if (seen.has(key) || near.has(key)) return;
    let cost = slips(term, key, most);
    // While the end of the word is still missing.
    if (cost === Infinity && term.length > 4 && key.length > term.length) cost = slips(term, key.slice(0, term.length), 1) + .5;
    if (cost < Infinity) near.set(key, {cost, order: near.size, card: localByWord.get(key) || card});
  }
  const letters = [term[0]];
  for (let i = 0; i < letters.length; i++) {
    if (!/[a-z]/.test(letters[i])) continue;
    for (const [word, meaning, key] of await page(db, 'c', letters[i].charCodeAt(0) - 97)) {
      compare(key, {word, meaning: tidy(meaning), dictionary: true, deck: dictionaryName});
    }
    // "fotograph" does not even begin with the right letter.
    if (!i && !near.size) letters.push(...(alike[term[0]] || ''));
  }
  // Rare words of the person's own.
  for (const {card, word} of localIndex) compare(word, card);
  return [...near.values()].sort((a, b) => a.cost - b.cost || a.order - b.order)
    .slice(0, Math.min(limit, 8)).map(({card}) => card);
}

// A phrase in another form than the entry has: "lies in" is "lie in", "cut me
// some slack" has "sb" there, "powerbank" is written in two words.
async function otherForms(db, term, complete, corrected = false) {
  if (term.length > 70) return [];
  const {keys, open, apart} = phraseKeys(term);
  const several = /[^\s-][\s-]+[^\s-]/.test(term);
  if (!keys.length || !several && complete) return [];
  const known = async wanted => {
    const rows = await db.all('SELECT key, word FROM phrases WHERE ' + (several ? 'key IN (' + wanted.map(() => '?').join() + ')' :
      "replace(key, ' ', '') = ?") + ' ORDER BY rank LIMIT 12', wanted);
    return rows.sort((a, b) => wanted.indexOf(a.key) - wanted.indexOf(b.key)).map(row => row.word).slice(0, 4);
  };
  const same = await known(several ? keys : keys.slice(0, 1));
  const cards = new Map();
  async function take(words, found) {
    for (const word of words) {
      const key = normalize(word);
      if (key === term && !corrected || cards.has(key)) continue;
      const card = localByWord.get(key) || await exact(db, key);
      if (card?.meaning) cards.set(key, found ? {...card, asked:corrected || term} : card);
    }
  }
  await take(same, true);
  if (!several || complete) return [...cards.values()];
  // The rest of the dictionary has no keys.
  if (!cards.size) for (const spelling of phraseSpellings(term)) {
    await take([spelling], true);
    if (cards.size) break;
  }
  if (!cards.size && apart) await take(await known([apart]), true);
  if (cards.size < 3 && open) {
    await take((await db.all('SELECT word FROM phrases WHERE key LIKE ? ORDER BY rank LIMIT 5', [open + '%'])).map(row => row.word), false);
  }
  if (cards.size || corrected) return [...cards.values()];
  // A slip in one of the words.
  const words = tokens(term);
  for (const [i, word] of words.entries()) {
    if (word.length < 4 || !/^[a-z]/.test(word)) continue;
    const common = await page(db, 'c', word.charCodeAt(0) - 97);
    if (inflection(word) !== word || common.some(row => row[2] === word)) continue;
    for (const {word: meant} of await misspelled(db, word, new Set([word]), 8)) {
      const found = await otherForms(db, words.map((other, at) => at === i ? normalize(meant) : other).join(' '), false, term);
      if (found.length) return found;
    }
    break;
  }
  return [];
}

async function search(value, cards = [], limit = 30) {
  const found = await results(value, cards, limit), [first] = found, term = normalize(value);
  // The exact match also says how it is read. Phrases have to be put together.
  if (first?.dictionary && !first.phonetic && (first.asked || normalize(first.word)) === term) {
    const text = await phonetic(first.word).catch(() => '');
    if (text) found[0] = { ...first, phonetic: text };
  }
  return found;
}

async function results(value, cards, limit) {
  const term = normalize(value);
  if (!term || limit <= 0) return [];
  if (chinese.test(term)) {
    const db = await dictionary().catch(() => null);
    return byMeaning(db, term, cards, limit).catch(() => byMeaning(null, term, cards, limit));
  }
  const buckets = localBuckets(term, cards);
  const [exactLocal, prefixes, contains, meanings] = buckets;
  if (exactLocal.length >= limit) return exactLocal.slice(0, limit);
  const local = buckets.flat();
  const seen = new Set(local.map(card => normalize(card.word)));
  try {
    const db = await dictionary();
    if (!db) return local.slice(0, limit);
    const [head, common] = await Promise.all([
      exactLocal.length ? null : exact(db, term),
      /^[a-z]/.test(term) ? page(db, 'c', term.charCodeAt(0) - 97) : [],
    ]);
    const list = [...exactLocal];
    if (head) list.push(head);
    seen.add(term);
    const forms = await otherForms(db, term, list.length > 0);
    for (const card of forms) {
      if (!seen.has(normalize(card.word)) || !list.length) list.push(card);
      seen.add(normalize(card.word));
    }
    const known = exactLocal.length || forms.length || common.some(row => row[2] === term);
    const byPrefix = new Map();
    for (const card of prefixes) {
      const key = normalize(card.word);
      if (!byPrefix.has(key)) byPrefix.set(key, []);
      byPrefix.get(key).push(card);
    }
    // Rank across the entire letter before falling back to alphabetical order.
    // A saved word takes the frequency slot, keeping its own gloss and deck.
    for (const [word, meaning, key] of common) {
      if (!key.startsWith(term)) continue;
      if (byPrefix.has(key)) {
        list.push(...byPrefix.get(key));
        byPrefix.delete(key);
      } else if (!seen.has(key)) {
        list.push({ word, meaning: tidy(meaning), dictionary: true, deck: dictionaryName });
        seen.add(key);
      }
      if (list.length >= limit) return list.slice(0, limit);
    }
    for (const group of byPrefix.values()) list.push(...group);
    if (list.length >= limit) return list.slice(0, limit);
    // "believed" leads to "believe", which is not a slip.
    const base = normalize(head?.lemma);
    let form = known || !base || base === term ? null : await lookup(base, cards);
    // The dictionary does not have every form, such as "slayed".
    if (!known && !list.length && /(?:s'|'s|ies|es|s|ing|ed)$/.test(term)) for (const key of roots(term)) {
      const card = localByWord.get(key) || await exact(db, key);
      if (card?.meaning) {
        form = {...card, asked: term};
        break;
      }
    }
    if (form && !seen.has(normalize(form.word))) {
      list.push(form);
      seen.add(normalize(form.word));
    }
    // Nothing common is written like this, so it is probably a slip.
    if (!known && !form && list.length < 6) {
      for (const card of await misspelled(db, term, seen, limit - list.length)) {
        list.push(card);
        seen.add(normalize(card.word));
      }
    }
    // Then rare entries, and words that have the term inside.
    const { ends } = db.manifest;
    const inside = [...contains];
    if (term.length > 2) {
      for (const {word, gloss} of await db.all("SELECT word, gloss FROM words WHERE word LIKE ? AND word NOT LIKE ? ORDER BY rank LIMIT ?",
        ['%' + term + '%', term + '%', 12])) {
        const key = normalize(word);
        if (!seen.has(key)) inside.push({ word, meaning: gloss, dictionary: true, deck: dictionaryName });
        seen.add(key);
      }
    }
    const room = limit - inside.length - meanings.length;
    pages: for (let n = lowerBound(ends, term); n < ends.length && list.length < room; n++) {
      const records = await page(db, 'e', n);
      for (let i = lowerBound(records, term, recordKey); i < records.length; i++) {
        const key = recordKey(records[i]);
        if (!key.startsWith(term)) break pages;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(fromRow(records[i]));
        if (list.length >= room) break pages;
      }
    }
    return list.concat(inside, meanings).slice(0, limit);
  } catch {
    return local.slice(0, limit);
  }
}

const clean = text => typeof text === 'string' ? text.trim() : '';
const sentenceKey = text => clean(text).replace(/\s+/g, ' ');

function legacyPair(value) {
  const text = clean(value);
  const split = /\s*(?:译文|中文|翻译)\s*[:：]\s*|\r?\n[ \t]*(?=[\u3400-\u9fff《“「])|[.!?]\s+(?=[\u3400-\u9fff])/.exec(text);
  if (!split || !split.index || !/[A-Za-z]/.test(text.slice(0, split.index))) return { en: text, zh: '' };
  const end = split.index + Number(/^[.!?]/.test(split[0]));
  return { en: text.slice(0, end).trim(), zh: text.slice(split.index + split[0].length).trim() };
}

function examples(card) {
  if (!card) return [];
  const result = [];
  function add(item) {
    const row = typeof item === 'string' ? legacyPair(item) : item;
    if (!row || !clean(row.en)) return;
    const en = clean(row.en), zh = clean(row.zh), usage = clean(row.usage);
    const match = result.find(old => sentenceKey(old.en) === sentenceKey(en) &&
      (!old.zh || !zh || old.zh === zh) && (!old.usage || !usage || old.usage === usage));
    if (!match) {
      result.push({ en, zh, usage, ...(row.source ? { source: row.source } : {}) });
      return;
    }
    if (!match.zh) match.zh = zh;
    if (!match.usage) match.usage = usage;
    if (!match.source && row.source) match.source = row.source;
  }
  if (Array.isArray(card.examples)) {
    add(card.example);
    card.examples.forEach(add);
    return result;
  }
  const word = clean(card.word).toLowerCase();
  const own = card.deck === book.deck;
  let pairs;
  if (own || isExamDeck(card.deck)) {
    if (Object.hasOwn(edition.examples, word)) pairs = edition.examples[word];
    else {
      const common = require('../assets/examples.json');
      const more = own || Object.hasOwn(common, word) ? common : require('../assets/deck-examples.json');
      if (Object.hasOwn(more, word)) pairs = more[word];
    }
  }
  if (!own && pairs) pairs.forEach(add);
  else if (Array.isArray(pairs) && pairs.length) {
    originalExamples ||= new Map([...book.cards,...edition.additions].map(entry => [entry.word.toLowerCase(), sentenceKey(entry.example)]));
    if (sentenceKey(card.example) !== originalExamples.get(word)) add(card.example);
    pairs.forEach(add);
  }
  add(card.example);
  return result;
}

// Corrections are applied to exact source sentences only, never to a user's
// own examples. Attribution stays attached when a translation is revised.
function readingExamples(card) {
  const rows = examples(card);
  const own = card?.deck === book.deck;
  if (!own && !isExamDeck(card?.deck) || card.examples) return rows;
  const word = clean(card.word).toLowerCase();
  const notes = Object.hasOwn(edition.notes,word) ? edition.notes[word] : {};
  stockMeanings ||= new Map(require('./readingBook').cards.map(entry=>[entry.word.toLowerCase(),entry.meaning.trim()]));
  // Notes about one sense fit the wording of the first list only.
  const edited = !own || card.meaning && stockMeanings.has(word) && card.meaning.trim()!==stockMeanings.get(word);
  const supplied = own && sentenceKey(card.example);
  const custom = supplied && supplied !== originalExamples?.get(word);
  return rows.map(row => {
    if (custom && sentenceKey(row.en)===supplied) return row;
    const note = Object.prototype.hasOwnProperty.call(notes,row.en) && notes[row.en];
    // The previous dictionary's generated labels repeat short, sometimes
    // unrelated fragments. Only show verified expressions or context notes.
    const usage = row.usage.startsWith('此处用义 · ') ? '' : row.usage;
    if (!note) return usage===row.usage ? row : {...row,usage};
    const source = note.zh && row.source ? {...row.source,zhEdited:true} : row.source;
    const result = {...row,usage,...note,source};
    if (edited) delete result.sense;
    return result;
  });
}

// Keep the source order in details and in user-authored word lists. On the
// first encounter with a built-in word, prefer a short complete context.
function studyExamples(card) {
  const rows = readingExamples(card);
  const chosen = rows.find(row => row.priority);
  if (chosen) return [chosen,...rows.filter(row => row !== chosen)];
  if (card?.deck !== book.deck && !isExamDeck(card?.deck) || card.examples || rows.length < 2 ||
      !rows[0].source || rows[0].en.length <= 90) return rows;
  const score = row => Math.abs(row.en.length - 64) + (row.zh ? 0 : 120) - (row.usage ? 9 : 0);
  const best = rows.reduce((a,b) => score(b) < score(a) ? b : a);
  return best === rows[0] ? rows : [best, ...rows.filter(row => row !== best)];
}

const alternateLemmas = {
  leaves: ['leaf', 'leave'], lives: ['life', 'live'], axes: ['ax', 'axe', 'axis'], bases: ['base', 'basis'],
  does: ['do', 'doe'], better: ['good', 'well'], best: ['good', 'well'], worse: ['bad', 'ill'], worst: ['bad', 'ill'],
};
const particles = new Set('a an the of at to by in on off up down out into with without for from over under as after before about through back away along around across and or is are be'.split(' '));

function sameFamily(actual, target) {
  if (actual === target || inflection(actual) === inflection(target)) return true;
  if (/^(?:optim|priorit)i[sz](?:e[ds]?|ing)$|^s[ck]eptical$/.test(actual) &&
      spellingKey(actual.replace(/i[sz](?:e[ds]?|ing)$/,'ize')) === spellingKey(target)) return true;
  if (Object.hasOwn(alternateLemmas, actual) && alternateLemmas[actual].includes(target)) return true;
  if (Object.hasOwn(alternateLemmas, target) && alternateLemmas[target].includes(actual)) return true;
  return actual !== 'news' && actual === inflection(actual) && roots(actual).includes(target);
}

function inPhrase(parts, sentence, offset) {
  const tokens = [...sentence.matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)];
  const at = tokens.findIndex(token => token.index === offset);
  if (at === -1) return true;
  const wordAt = i => normalize(tokens[i][0]);
  function contiguous(start, end) {
    for (let i = start; i < end; i++) {
      const between = sentence.slice(tokens[i].index + tokens[i][0].length, tokens[i + 1].index);
      if (/[^\s‐‑-]/.test(between)) return false;
    }
    return true;
  }
  for (let i = 0; i < parts.length; i++) {
    const start = at - i;
    if (start < 0 || start + parts.length > tokens.length) continue;
    if (parts.every((part, j) => sameFamily(wordAt(start + j), part)) && contiguous(start, start + parts.length - 1)) return true;
  }
  if (parts.length === 2 && parts[1] === wordAt(at)) {
    for (let gap = 1; gap <= 3; gap++) {
      const start = at - gap - 1;
      if (start < 0 || !sameFamily(wordAt(start), parts[0]) || !contiguous(start, at)) continue;
      const object = wordAt(start + 1);
      if (gap === 1 && /^(it|him|her|them|me|us|you|this|that)$/.test(object)) return true;
      if (gap > 1 && /^(a|an|the|this|that|these|those|my|your|his|her|its|our|their)$/.test(object) &&
          tokens.slice(start + 2, at).every(token => !particles.has(normalize(token[0])))) return true;
    }
  }
  return false;
}

function isTarget(token, word, sentence, offset) {
  const term = normalize(token).replace(/'s$|'$/, '');
  const target = normalize(word);
  if (!term || !target) return false;
  if (term === target) return true;
  const parts = target.split(/[-\s]+/);
  if (parts.length > 1 && parts.includes(term) && particles.has(term) &&
      typeof sentence === 'string' && Number.isInteger(offset)) return inPhrase(parts, sentence, offset);
  const actual = term.split(/[-\s]+/);
  if (actual.length > 1) return actual.length === parts.length && actual.every((part, i) => sameFamily(part, parts[i]));
  return parts.some(part => sameFamily(term, part));
}

function concealedMatch(token, hidden, sentence, offset) {
  if (!hidden) return false;
  if (isTarget(token,hidden,sentence,offset)) return true;
  const target=normalize(hidden);
  const parts=normalize(token).split('-');
  return parts.some(part=>(parts.length>1 && isTarget(part,hidden,sentence,offset)) ||
    (target==='fulfill'||target==='fulfil') && /^fulfil(?:l|led|ling|s|ls)?$/.test(part));
}

module.exports = { search, searchLocal, related, family, lookup, reading, phonetic, notebookEntry, deckCards, partsOfSpeech, examples, readingExamples, studyExamples, normalize, isTarget, concealedMatch, warmup };
