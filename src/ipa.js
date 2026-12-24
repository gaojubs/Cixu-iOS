'use strict';

// The dictionary writes "i'femәrәl". Show it like the word lists: ɪˈfemərəl.
// scripts/build-decks.py does the same for the exam lists.
const pairs=[['ɒː','ɔː'],['əː','ɜː'],['ɛə','eə'],['ɛː','ɜː'],['ɛ','e'],['ɒi','ɔɪ'],['ɔi','ɔɪ'],['ai','aɪ'],['ei','eɪ'],
  ['iə','ɪə'],['uə','ʊə'],['au','aʊ'],['əu','əʊ'],['iː','\u0001'],['uː','\u0002']];
function ipa(text) {
  if (!text||/^[/[]/.test(text)) return text||'';
  let s=text.split(/;|,  |\. /)[0].trim().replace(/ә/g,'ə').replace(/[єεɜ]/g,'ɛ').replace(/:/g,'ː').replace(/[g^]/g,'ɡ')
    .replace(/'/g,'ˈ').replace(/[,.]/g,'ˌ').replace(/hw/g,'w').replace(/\(([^)]*)\)/g,'$1');
  for (const [from,to] of pairs) s=s.split(from).join(to);
  s=s.replace(/i/g,'ɪ').replace(/u/g,'ʊ').replace(/\u0001/g,'iː').replace(/\u0002/g,'uː').replace(/ɚ/g,'ə')
    // Slips of the source: "down" with a j, "cosmos" with another letter.
    .replace(/([əa])j(?=[^aeiouɪʊəæʌɑɒɔɜ]|$)/g,'$1ʊ').replace(/ɔ(?![ːɪ])/g,'ɒ').replace(/(^|[^aeɔ])ɪɪ/g,'$1iɪ')
    .replace(/(^|[^aeɔ])ɪ$/,'$1i').trim();
  // Better the original than half of a transcription.
  return /^[ˈˌa-zæɑɒɔəɜʌɪʊʃʒθðŋɡː \-]+$/.test(s)?'/'+s+'/':text;
}

// The high-school list has "ɹˈɛgjʊlˌeɪt" for some words, with other letters and the
// stress in front of the vowel. Show them like all others.
const unlike=/[ɹɛɐɚg]|\/[^ˈˌaeiouæɑɒɔəɜɪʊʌ/]+[ˈˌ][aeiouæɑɒɔəɜɪʊʌ]/;
let school;
function cardPhonetic({word,phonetic}) {
  const own=phonetic?.trim()||'';
  if (!unlike.test(own)) return own;
  school||=require('../assets/school-phonetics.json');
  return Object.hasOwn(school,word)?school[word]:own;
}
module.exports={ipa,cardPhonetic};
