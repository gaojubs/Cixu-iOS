'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {gunzipSync}=require('node:zlib');
const Module=require('node:module');

const db=new DatabaseSync(require.resolve('../assets/dictionary.db'),{readOnly:true});
const manifest=JSON.parse(db.prepare('SELECT manifest FROM catalog').get().manifest);
const load=Module._load;
Module._load=function(request,...rest) {
  if (request==='./meaning') return {nearest:null};
  if (request==='./dictionaryDb') return {openDictionary:async()=>({manifest,
    read:async name=>JSON.parse(gunzipSync(db.prepare('SELECT payload FROM pages WHERE name = ?').get(name).payload).toString('utf8')),
    all:async(sql,values)=>db.prepare(sql).all(...values)})};
  return load.call(this,request,...rest);
};
const {family,lookup}=require('../src/dictionary');
Module._load=load;
const listed=db.prepare('SELECT word, others FROM family').all();
const names=new Map(db.prepare('SELECT rank, word FROM words').all().map(row=>[row.rank,row.word]));
const relatives=async(word,lemma)=>(await family({word,lemma})).map(row=>row.word);

test('a word shows its other parts of speech first, each with its own meaning',async()=>{
  const rows=await family({word:'success'});
  assert.deepEqual(rows.slice(0,2).map(row=>[row.word,row.part]),[['succeed','v.'],['successful','adj.']]);
  assert.ok(rows.some(row=>row.word==='successfully'&&row.part==='adv.'));
  assert.match(rows[0].meaning,/^成功/);
  // "natural" is also a noun, but the list says adj.
  const natural=(await family({word:'nature'})).find(row=>row.word==='natural');
  assert.equal(natural.part,'adj.');
  assert.match(natural.meaning,/^自然的/);
  const wanted={decision:['decide','decisive'],beauty:['beautify','beautiful','beautifully'],strong:['strength','strengthen','strongly'],
    analyze:['analysis','analyst','analytical'],die:['death','dead'],long:['length','lengthen'],science:['scientific','scientist'],
    economy:['economic','economist','economize'],able:['ability','enable','unable'],anxious:['anxiety','anxiously'],France:['French'],
    explain:['explanation'],destroy:['destruction','destructive'],high:['height','heighten','highly'],describe:['description','descriptive']};
  for (const [word,others] of Object.entries(wanted)) {
    const found=await relatives(word);
    for (const other of others) assert.ok(found.includes(other),word+' → '+other+' ('+found+')');
  }
});

test('a form of a word leads to the family of the word, a phrase and an unknown word have none',async()=>{
  const own=await relatives('succeed');
  assert.ok(own.includes('success'));
  assert.deepEqual(await relatives('succeeds','succeed'),own);
  assert.deepEqual(await relatives('Succeeds'),own);
  assert.deepEqual(await relatives('SUCCEED '),own);
  for (const word of ['look forward to','zzyzxq','',undefined]) assert.deepEqual(await relatives(word),[]);
});

test('what only looks alike is kept apart',async()=>{
  const strangers=['country county','important import','station state','stay stable','message mess','general gene','university universe','nature native','part party','custom customer','plan plane',
    'require request','apart apartment','depart department','design designate','even evening','fact factory','comma command','corporate corpse',
    'moment momentum','positive position','prove provide','rest restaurant','secret secretary','sever several','wit with','treat treaty','ear early'];
  const family=new Map(listed.map(({word,others})=>[word,new Set(others.split(' ').map(item=>names.get(Number(item.slice(1)))))]));
  const wrong=strangers.filter(pair=>{
    const [one,other]=pair.split(' ');
    return family.get(one)?.has(other)||family.get(other)?.has(one);
  });
  assert.deepEqual(wrong,[]);
});

test('every place in the table is a word with a page of its own',async()=>{
  const pages=new Set();
  for (const {payload} of db.prepare("SELECT payload FROM pages WHERE name LIKE 'e%'").all())
    for (const [word] of JSON.parse(gunzipSync(payload).toString('utf8'))) pages.add(word.toLowerCase());
  assert.ok(listed.length>25000,listed.length+' families');
  for (const {word,others} of listed) {
    const items=others.split(' '), found=items.map(item=>names.get(Number(item.slice(1))));
    assert.ok(items.length<=8&&items.every(item=>/^[nvar]\d+$/.test(item)),word);
    assert.ok(found.every(other=>other&&pages.has(other.toLowerCase())),word);
    assert.ok(!found.includes(word)&&new Set(found).size===found.length,word);
    // The label stands in front of the first word of a part of speech only.
    const parts=items.map(item=>item[0]);
    assert.equal(parts.filter((part,i)=>part!==parts[i-1]).length,new Set(parts).size,word);
  }
});

test('the words of the exams have short, clean meanings and open the right entry',async()=>{
  const words=JSON.parse(gunzipSync(db.prepare("SELECT payload FROM pages WHERE name = 'deck-ielts'").get().payload).toString('utf8')).map(row=>row[0]);
  let have=0;
  for (const word of words) {
    const rows=await family({word});
    if (rows.length) have++;
    for (const row of rows) {
      assert.ok(row.meaning&&!/^[a-z]+\./.test(row.meaning),word+' → '+row.word+': '+row.meaning);
      assert.match(row.part,/^(?:n|v|adj|adv|num)\.$/);
    }
  }
  assert.ok(have>words.length*.6,have+' of '+words.length);
  for (const word of ['success','decision','beauty','Poland']) {
    for (const row of await family({word})) assert.equal((await lookup(row.word)).word,row.word);
  }
});
