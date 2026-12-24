'use strict';

// Phrases are looked up the way they were read or heard: "lies in", "cut me
// some slack", "a piece of cake". All of these share a key with the entry.
// scripts/build-decks.py writes the keys of the entries with this file.
const {inflection,normalize}=require('./exampleWords');

const list=text=>new Set(text.split(' '));
const articles=list('a an the');
const being=list('am is are was were been being be');
const someone=list('sb sth someone somebody something');
const objects=list('me you him us them it this that these those');
const owners=list("my your his her its our their one's");
const selves=list('myself yourself himself herself itself ourselves yourselves themselves oneself');
const subjects=list('i you he she it we they who people everyone everybody someone somebody');
const helpers=list("will would shall should can could may might must do did have to not never just always really ll ve d dont doesnt didnt wont cant couldnt wouldnt shouldnt havent hasnt isnt arent wasnt");
const short=/^(?:(i)'?m|(you|they)'?re|(we)'re|(it)'s|(he|she|that|there|here|who|what|where|how)'?s)$/;

// "laid", "lay" and "lie" have to end in the same place, whichever is asked for.
function root(word) {
  if (word==='does'||word==='done') return 'do';
  if (being.has(word)) return 'be';
  const seen=[word];
  for (let next=inflection(word);next!==seen.at(-1);next=inflection(next)) {
    if (seen.includes(next)) return seen.slice(seen.indexOf(next)).sort()[0];
    seen.push(next);
  }
  const base=seen.at(-1);
  return base.length<6?base:base.replace(/our$/,'or').replace(/is(e|ation)$/,'iz$1').replace(/yse$/,'yze');
}

function tokens(text) {
  return normalize(text).replace(/\([^)]*\)/g,' ').replace(/[^a-z0-9']+/g,' ').split(' ').flatMap(word=>{
    word=word.replace(/^'+|'+$/g,'');
    const parts=word.match(short);
    return parts?[parts.slice(1).find(Boolean),'be']:word?[word]:[];
  });
}

function part(word) {
  if (articles.has(word)) return '';
  if (someone.has(word)) return '_';
  if (selves.has(word)) return '@';
  if (owners.has(word)||/'s$/.test(word)) return '$';
  return root(word.replace(/'/g,''));
}
// "she is fed up with" and "fed up with" are the same.
const joined=parts=>parts.filter(Boolean).join(' ')
  .replace(/^(?:(?:i|you|he|she|it|we|they|that|there|_) )?be (?=\S+ \S)/,'');
const phraseKey=text=>joined(tokens(text).map(part));

// What a word of the question may stand for in the entry, the likeliest first.
function meant(word) {
  if (objects.has(word)) return [word,'_',''];
  if (word==='her') return ['$','_',''];
  const own=part(word);
  return own==='$'||own==='_'||own==='@'?[own,'']:[own];
}
function combine(choices,limit) {
  let rows=[{cost:0,parts:[]}];
  for (const options of choices) {
    rows=rows.flatMap(({cost,parts})=>options.map((option,i)=>({cost:cost+i,parts:[...parts,option]})))
      .sort((a,b)=>a.cost-b.cost).slice(0,limit);
  }
  return rows;
}
// The question without "he will", "don't" and the like in front.
function beginnings(words) {
  const out=[words];
  let rest=words;
  if (subjects.has(rest[0])) out.push(rest=rest.slice(1));
  while (rest.length>1&&helpers.has(rest[0].replace(/'/g,''))) out.push(rest=rest.slice(1));
  return out.filter((row,i)=>!i||row.length>1);
}

// The keys to look for, and the beginning of a key while the last word is
// still being typed.
function phraseKeys(text,limit=40) {
  const words=tokens(text), keys=new Map();
  beginnings(words).forEach((row,start)=>{
    for (const {cost,parts} of combine(row.map(meant),limit)) {
      const key=joined(parts);
      if (key&&!keys.has(key)) keys.set(key,cost+start);
    }
  });
  const open=words.length>1?joined([...words.slice(0,-1).map(part),words.at(-1).replace(/'/g,'')]):'';
  // "turn the lights off" is "turn off" with something in between.
  const apart=words.length>2&&words.length<8&&particles.has(words.at(-1))?joined([part(words[0]),words.at(-1)]):'';
  return {keys:[...keys].sort((a,b)=>a[1]-b[1]).slice(0,limit).map(([key])=>key),open,apart};
}
const particles=list('up down in out on off over away back around through together apart along by');

// The same question in words, for the rest of the dictionary, which has no keys.
function phraseSpellings(text,limit=24) {
  const words=tokens(text), out=new Set();
  for (const row of beginnings(words)) {
    const choices=row.map(word=>{
      if (objects.has(word)||word==='her') return [word,'sb','someone','sth'].concat(word==='her'?"one's":[]);
      if (owners.has(word)||/'s$/.test(word)) return ["one's",word,"sb's","someone's"];
      return selves.has(word)?['oneself',word]:[...new Set([inflection(word),word,being.has(word)?'be':word])];
    });
    for (const {parts} of combine(choices,limit)) out.add(parts.join(' '));
  }
  out.delete(normalize(text));
  return [...out].slice(0,limit);
}

module.exports={phraseKey,phraseKeys,phraseSpellings,tokens};
