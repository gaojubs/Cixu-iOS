'use strict';

// Search, popovers and the final transaction must agree on spelling. Most
// words are plain already, and there may be many thousands of them.
const plain = /^[a-z](?:[a-z' -]*[a-z])?$/;
function normalize(value) {
  if (typeof value === 'string' && plain.test(value)) return value;
  return String(value ?? '').trim().toLowerCase().replace(/’/g, "'")
    .replace(/[‐‑]/g, '-').normalize('NFD').replace(/\p{M}/gu, '');
}

// These were separate study cards before the reading revision. Keep
// exact matches first for anyone with history under either spelling.
function spellingKey(value) {
  return normalize(value).replace(/^(optim|priorit)ise$/,'$1ize').replace(/^sceptical$/,'skeptical');
}

function existingWord(cards, word, token, preferredDeck) {
  const keys = new Set([spellingKey(word),spellingKey(token)].filter(Boolean));
  let other;
  for (const card of cards) {
    if (!keys.has(spellingKey(card.word))) continue;
    if (!preferredDeck || card.deck === preferredDeck) return card;
    other ||= card;
  }
  return other;
}

// The cards of one word in all lists. Few words have the same length, and only
// those need a closer look.
function cardsOf(cards, word) {
  const key = spellingKey(word);
  return cards.filter(card => card.word.length === word.length && spellingKey(card.word) === key);
}

// Some inflections are also words with their own meaning, e.g. "saw".
// Only fold a dictionary-confirmed form when the gloss describes that form.
function isInflected(item) {
  const surface=item?.word?.trim()||'';
  const gloss=item?.meaning?.trim()||'';
  return !item?.id &&
    (item?.inferredForm || /的(?:过去式|过去分词|现在分词|第三人称单数|复数|比较级|最高级)/.test(gloss) ||
      /^pl\./i.test(gloss)) &&
    !/^(?:saw|found|left|rose|lay|fell|bore|wound|bound|light|bear|leaves|axes|bases)$/i.test(surface);
}

const formGroups = new Map();
function inflection(term) {
  if (!/^[a-z]+$/.test(term)) return term;
  const initial = term[0];
  if (!formGroups.has(initial)) {
    const forms = require('../assets/word-forms.json');
    const block = forms[initial];
    const entries = typeof block === 'string' ? block.split(' ').map(pair => {
      const [word,base] = pair.split(':');
      return /** @type {const} */ ([word,base]);
    }) : [];
    formGroups.set(initial, new Map(entries));
  }
  return formGroups.get(initial).get(term) || term;
}

// Build once per change to the collection, not per result or keystroke.
function notebookIndex(cards,preferredDeck) {
  const byWord=new Map();
  const bySpelling=new Map();
  for (const card of cards) {
    const key=normalize(card.word);
    if (!byWord.has(key)||card.deck===preferredDeck) byWord.set(key,card);
    const spelling=spellingKey(key);
    if (!bySpelling.has(spelling)||card.deck===preferredDeck) bySpelling.set(spelling,card);
  }
  return item=>{
    const word=normalize(item?.word);
    const exact=byWord.get(word)||bySpelling.get(spellingKey(word));
    if (exact || !isInflected(item)) return exact;
    const root=normalize(item.lemma)||inflection(word);
    return byWord.get(root)||bySpelling.get(spellingKey(root));
  };
}

function notebookFields(item, token) {
  const surface = item?.word?.trim() || token.trim();
  const gloss = item?.meaning?.trim() || '';
  const form = item?.lemma && item.rootMeaning?.trim() &&
    normalize(item.lemma) !== normalize(surface) && isInflected(item);
  return {
    word:form ? item.lemma.trim() : surface,
    meaning:form ? item.rootMeaning.trim() : gloss,
    phonetic:(form ? item.rootPhonetic : item?.phonetic) || '',
  };
}

function exampleEntry(item, token, row) {
  const context = {en:row.en.trim(),zh:row.zh?.trim() || ''};
  if (row.source) context.source=row.source;
  // Usage and sense describe the original headword, not the selected word.
  return {
    ...notebookFields(item,token),
    example:context.en,examples:[context],
  };
}

function exampleDeck(homeDeck, activeDeck) {
  // The empty string means "all decks". Do not create a deck named after
  // the offline dictionary or change the user's current deck selection.
  return (activeDeck ?? homeDeck) || '我的词库';
}

const isNotebookWord=card=>card.fromExample===true || card.inNotebook===true;
function inLibraryFilter(card, filter, status) {
  if (filter==='notebook') return isNotebookWord(card);
  return filter==='all'||status(card)===filter;
}

module.exports={normalize,spellingKey,existingWord,cardsOf,exampleEntry,exampleDeck,inLibraryFilter,
  inflection,notebookIndex,notebookFields,isNotebookWord};
