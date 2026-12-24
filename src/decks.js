'use strict';

const book=require('./readingBook');

// The word lists that come with the app. The first is on every phone from the
// beginning. The others stay in the dictionary (scripts/build-decks.py) until
// somebody chooses them, so nobody carries thousands of words they do not need.
const decks=Object.freeze([
  {id:'gaokao',name:book.deck,count:book.count},
  {id:'ielts',name:'雅思词汇',count:4130},
  {id:'toefl',name:'托福词汇',count:6577},
  {id:'gre',name:'GRE 词汇',count:7368},
  {id:'tem8',name:'专八词汇',count:3845},
]);
const byName=new Map(decks.map(deck=>[deck.name,deck]));
const builtIn=name=>byName.get(name);
// Their meanings and sentences belong to the app, not to a person.
const isExamDeck=name=>name!==book.deck&&byName.has(name);

// How many words each list on this phone has, in the order in which they came.
// Several menus ask for the same collection.
const counted=new WeakMap();
function deckCounts(cards) {
  let counts=counted.get(cards);
  if (!counts) {
    counts=new Map();
    for (const {deck} of cards) counts.set(deck,(counts.get(deck)||0)+1);
    counted.set(cards,counts);
  }
  return counts;
}
const waiting=cards=>decks.filter(deck=>!deckCounts(cards).has(deck.name));

module.exports={decks,builtIn,isExamDeck,deckCounts,waiting};
