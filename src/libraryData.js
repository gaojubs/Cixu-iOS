'use strict';
const {normalize, inLibraryFilter}=require('./exampleWords');
const {status}=require('./model');
const {cardPhonetic}=require('./ipa');
const {allowed,alikeEnough,chinese,core,fold,likely,looseScore,pairsOf,sensesOf,slips,sure,together}=require('./fuzzy');

// Build once per immutable collection and selected deck. No word indexing on
// a normal scroll, or even on opening the library without using search.
function libraryIndex(cards,deck) {
  const scoped=deck && !cards.every(c=>c.deck===deck) ? cards.filter(c=>c.deck===deck) : cards;
  const groups=new Map([['all',scoped]]);
  const keys=new WeakMap();
  function keyOf(card) {
    let key=keys.get(card);
    if (!key) {
      key={word:normalize(card.word),meaning:fold(card.meaning.toLowerCase()),senses:null};
      keys.set(card,key);
    }
    return key;
  }
  // 橘 finds 橘子, 橘色 and what is written 桔子. The closest meaning comes first.
  // "close" has the words that mean about the same, as soon as they are known.
  function byMeaning(group,wanted,close) {
    const main=core(wanted)||wanted, pieces=main.length>2?pairsOf(main):[main[0]];
    const found=[], values=close?[...close.values()]:[], enough=close&&alikeEnough(values);
    // A word that is not among the closest ones comes after them.
    const last=values.reduce((a,b)=>Math.min(a,b),1);
    const guess=score=>Math.min(likely(score,2500),score<1?1:last-score*.01);
    for (const card of group) {
      const key=keyOf(card), value=close?.get(key.word);
      let score=Infinity;
      if (pieces.some(piece=>key.meaning.includes(piece))) {
        key.senses||=sensesOf(key.meaning);
        // What stands in brackets only explains a meaning, so it comes last.
        if (key.meaning.includes(wanted)) score=7;
        key.senses.forEach((sense,i)=>{score=Math.min(score,looseScore(sense,wanted)+Math.min(i,6)*.1);});
      }
      if (close?sure(score)||value>=enough:score<Infinity) found.push({card,order:together(score,value??guess(score),2500)});
    }
    return found.sort((a,b)=>a.order-b.order).map(row=>row.card);
  }
  function bySpelling(group,wanted) {
    const start=[],inside=[];
    for (const card of group) {
      const {word,meaning}=keyOf(card);
      if (word.startsWith(wanted)) start.push(card);
      else if (word.includes(wanted)||meaning.includes(wanted)) inside.push(card);
    }
    if (start.length||inside.length) return start.concat(inside);
    // Nothing is written like this. Which words did they mean?
    const most=allowed(wanted), near=[];
    if (most) for (const card of group) {
      const cost=slips(wanted,keyOf(card).word,most);
      if (cost<Infinity) near.push({card,cost});
    }
    return near.sort((a,b)=>a.cost-b.cost).map(row=>row.card);
  }
  return function select(filter,text,close) {
    let group=groups.get(filter);
    if (!group) {
      const subset=scoped.filter(c=>inLibraryFilter(c,filter,status));
      group=subset.length===scoped.length ? scoped : subset;
      groups.set(filter,group);
    }
    const q=fold(normalize(text));
    if (!q || !group.length) return group;
    return chinese.test(q)?byMeaning(group,q,close):bySpelling(group,q);
  };
}

function previewMeaning(meaning) {
  const end=meaning.search(/[\r\n]/);
  return end<0 ? meaning : meaning.slice(0,end);
}

// SwiftUI List.ForEach estimates the *content*, before listRowInsets.
// Keep a minimum rather than a fixed frame so Dynamic Type can expand it.
function libraryContentHeight(fontScale) {
  return Math.max(53,Math.ceil(44*fontScale)+4);
}

// Add the pronunciation on the title baseline only when both parts fit.
// Long headwords, small displays and large Dynamic Type favour the word.
function rowPronunciation(item,budget) {
  const ipa=cardPhonetic(item);
  if(!ipa||/[\r\n]/.test(ipa)||item.word.length*11+ipa.length*7+15>budget)return '';
  return /^[[/]/.test(ipa)?ipa:'/'+ipa+'/';
}

module.exports={libraryIndex,previewMeaning,libraryContentHeight,rowPronunciation};
