'use strict';

// Characters that two dictionaries write differently for the same thing: 桔子
// and 橘子, 帐户 and 账户. scripts/build-decks.py folds the index the same way.
const spelled='桔帐黏惟彷彿砲沈脉佈佔週隻雇僱踫嘻迹跡粧妆捲昇着钩秆徬徨傢俱象';
const standard='橘账粘唯仿佛炮沉脉布占周只雇雇碰嬉迹迹妆妆卷升着勾杆彷徨家具像';
const variants=new Map(Array.from(spelled,(c,i)=>[c,standard[i]]));
const varying=new RegExp('['+spelled+']','g');
const fold=text=>text.replace(varying,c=>variants.get(c));
const chinese=/[\u3400-\u9fff]/;

// What is left of 橘子, 快乐的 or 大象 without the parts that say little.
function core(term) {
  const rest=term.replace(/(?:[子儿头的地得了着过们者性]|\s)+$/,'');
  const main=rest.length===2?rest.replace(/^[大小老阿]/,''):rest;
  return main&&main!==term?main:'';
}
function pairsOf(term) {
  const list=[];
  for (let i=0;i<term.length-1;i++) list.push(term.slice(i,i+2));
  return list;
}
// Every character in this order, with others between them: 环保 in 环境保护.
function spread(text,term) {
  let at=-1;
  for (const c of term) if ((at=text.indexOf(c,at+1))<0) return false;
  return true;
}

// 橘子 is the same as 橘, and 石头 the same as 石. But 王子 is not a 王.
const bare=/^[^王电原分太公孔老弟才君天父母量质中因粒离女孤幼胎镜点口心街回额][子儿头]$/;

// How far a meaning is from a term: 0 is the same word, Infinity another one.
function senseScore(sense,term) {
  const at=sense.indexOf(term);
  if (at<0) return Infinity;
  const more=sense.length-term.length;
  if (!more) return 0;
  if (!at&&more===1&&/[的地]$/.test(sense)) return .15;
  if (term.length===1&&bare.test(sense)) return .4;
  // A 金橘 is a kind of 橘. An 橘园 only has to do with it.
  return 1+Math.min(8,more)*.14-(at+term.length===sense.length?.06:0);
}
function looseScore(sense,term) {
  const direct=senseScore(sense,term);
  if (direct<Infinity) return direct;
  if (term.length<2) return Infinity;
  const main=core(term), rest=main?senseScore(sense,main):Infinity;
  if (rest<Infinity) return rest+.3;
  const word=main.length>1?main:term;
  if (word.length<2) return Infinity;
  if (sense.length>1&&word.includes(sense)) return 2.3+(word.length-sense.length)*.1;
  if (sense.length<=word.length*3+1&&spread(sense,word)) return 2.6+sense.length*.05;
  // Long terms are often a sentence in small: 气候变化 has 气候 and 变化.
  const shared=word.length>2?pairsOf(word).filter(pair=>sense.includes(pair)).length:0;
  return shared?3.8-Math.min(4,shared)*.2+Math.min(12,sense.length)*.03:Infinity;
}

// Both kinds of search together, the best first. "value" says how close a word
// comes in meaning (src/meaning.native.js), "score" how its characters fit (above).
// A word that is called exactly like this wins, and a common one before a rare
// one. Everything else goes by its meaning: 门 is in 抠门, but not what it means.
function together(score,value,rank) {
  return -10*value-(score<.99?2.4-.6*score-Math.log2(rank+1)*.08:0);
}
// The value of a word that only the person's own list has, as its characters
// suggest it. Without the model all words are put in order like this.
const likely=(score,rank)=>.9-(score+Math.log2(rank+1)*.06)*.1;
// Not everything that comes closest is close. The values belong to one search.
const alikeEnough=values=>Math.max(.4,.72*Math.max(0,...values));
// Two characters in common say little: 说话 is in 不爱说话, but means the opposite.
// Once the meanings are known, such a word has to be close as well.
const sure=score=>score<3||(score>=7&&score<Infinity);

// The patterns that find every meaning the function above accepts.
function patterns(term) {
  const main=core(term), word=main.length>1?main:term;
  const list=[term];
  if (main) list.push(main);
  if (word.length>1) list.push(Array.from(word).join('%'));
  if (word.length>2) list.push(...pairsOf(word));
  return [...new Set(list)].map(item=>'%'+item+'%');
}

// The number of slips between two spellings: a letter too many, one missing,
// a wrong one, or two in the wrong order. What happens more often counts less.
const vowels=/[aeiouy]/;
function slips(a,b,most) {
  if (Math.abs(a.length-b.length)>most+1) return Infinity;
  let before=[], last=[0];
  for (let j=1;j<=b.length;j++) last.push(last[j-1]+(b[j-1]===b[j-2]?.6:1));
  for (let i=1;i<=a.length;i++) {
    const row=[last[0]+(a[i-1]===a[i-2]?.6:1)];
    let least=row[0];
    for (let j=1;j<=b.length;j++) {
      const from=a[i-1], to=b[j-1];
      let cost=last[j-1]+(from===to?0:vowels.test(from)&&vowels.test(to)?.8:1);
      cost=Math.min(cost,last[j]+(from===a[i-2]?.6:1),row[j-1]+(to===b[j-2]?.6:1));
      if (i>1&&j>1&&from===b[j-2]&&a[i-2]===to) cost=Math.min(cost,before[j-2]+.75);
      row.push(cost);
      if (cost<least) least=cost;
    }
    if (least>most) return Infinity;
    before=last;
    last=row;
  }
  return last[b.length]<=most?last[b.length]:Infinity;
}
const allowed=term=>term.length<4?0:term.length<7?1:2;

// Letters that sound like another one at the beginning of a word.
const alike={f:'p',p:'f',c:'ks',k:'cq',s:'cp',g:'j',j:'g',n:'kgp',r:'w',w:'r',z:'sx',x:'z',i:'e',e:'i',a:'eo',o:'ah',u:'e',h:'w'};

// The senses of an entry, without what stands in brackets behind them.
const sensesOf=meaning=>meaning.replace(/[(（][^)）]*[)）]/g,' ').replace(/[a-z]+\.(?=\s|[\u3400-\u9fff])/g,' ')
  .split(/[\s，,；;、。．.…/]+/).filter(Boolean);

module.exports={fold,chinese,core,pairsOf,senseScore,looseScore,together,likely,alikeEnough,sure,patterns,slips,allowed,alike,sensesOf};
