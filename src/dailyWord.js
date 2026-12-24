'use strict';

// Rare and beautiful words, all of them from the lists that come with the app,
// each with its pronunciation, meaning and a sentence of its own.
const words=require('../assets/daily-words.json');
const byWord=new Map(words.map(row=>[row[0],row]));
// A word comes back only after most of the others have been seen.
const memory=Math.floor(words.length*.8);

function hash(text) {
  let h=2166136261;
  for (let i=0;i<text.length;i++) h=Math.imul(h^text.charCodeAt(i),16777619);
  h=Math.imul(h^h>>>15,2246822507);
  h=Math.imul(h^h>>>13,3266489909);
  return (h^h>>>16)>>>0;
}
const dayOf=time=>new Date(time).toDateString();

// The word of a day follows from the moment at which this person first opened
// the app on it, and from a number that only this phone knows. So it stays the
// same until midnight, and is another one for everybody else.
function wordOfDay(saved,now,random=Math.random) {
  if (saved&&saved.day===dayOf(now)&&byWord.has(saved.word)) return saved;
  const salt=Number.isInteger(saved?.salt)?saved.salt:Math.floor(random()*2**32);
  const seen=(Array.isArray(saved?.seen)?saved.seen:[]).filter(word=>byWord.has(word)).slice(-memory);
  const known=new Set(seen);
  const left=words.filter(([word])=>!known.has(word));
  const word=left[hash(salt+'/'+now)%left.length][0];
  return {day:dayOf(now),opened:now,salt,word,seen:[...seen,word]};
}

function dailyCard(name) {
  const [word,phonetic,meaning,en,zh]=byWord.get(name);
  return {word,phonetic,meaning,example:en,examples:[{en,zh,usage:''}],deck:'今日推荐',daily:true};
}

module.exports={wordOfDay,dailyCard};
