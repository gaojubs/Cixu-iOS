'use strict';

// What scripts/slang.txt says about a word. A card of a list only has the
// meanings that are to be learnt, so the app shows this next to them.
const {normalize}=require('./exampleWords');
let entries;
const labelled=/^\[[俚口英]\]/;

function entry(word) {
  entries ||= require('../assets/spoken.json');
  const key=normalize(word);
  return Object.hasOwn(entries,key) ? entries[key] : null;
}
// The meaning in two parts: what a list or the dictionary says, and the slang.
function spokenMeaning(card) {
  const lines=String(card?.meaning||'').split(/\r?\n/), slang=lines.filter(line=>labelled.test(line));
  const more=slang.length||!card?.word ? slang : (entry(card.word)?.[0]||'').split('\n').filter(line=>labelled.test(line));
  return {meaning:lines.filter(line=>!labelled.test(line)).join('\n'),note:more.join('\n')};
}
function spokenExample(word) {
  const [note,en,zh]=entry(word)||[];
  return en ? {en,zh,usage:labelled.test(note)?'俚语、口语用法':''} : null;
}

module.exports={spokenMeaning,spokenExample};
