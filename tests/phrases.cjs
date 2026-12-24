'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {gunzipSync}=require('node:zlib');
const Module=require('node:module');
const {phraseKey,phraseKeys}=require('../src/phrases');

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
const {search}=require('../src/dictionary');
Module._load=load;

test('a phrase is found in the form in which it was read or heard',async()=>{
  const wanted={
    'Lies in':'lie in','lying in':'lie in','cut me some slack':'cut sb some slack','spilling the tea':'spill the tea','gave up':'give up',
    'whats up':"what's up","What's up?":"what's up",'he kicked the bucket':'kick the bucket','in long run':'in the long run',
    'turn the lights off':'turn off','took it for granted':'take it for granted','powerbank':'power bank','hangs out':'hang out',
    'you win some you lose some':'you win some, you lose some','dont mention it':"don't mention it",'getting on my nerves':"get on sb's nerves",
    'loking forward to':'look forward to','slayed':'slay','taken into consideration':'take into consideration',
  };
  for (const [asked,word] of Object.entries(wanted)) {
    const found=await search(asked);
    assert.ok(found.slice(0,2).some(card=>card.word===word),asked+' → '+found.slice(0,3).map(card=>card.word));
    // The page shows the first one like the word itself.
    assert.ok(found[0].asked||asked==='loking forward to',asked);
  }
});

test('what is written exactly like this comes first, and nonsense finds nothing',async()=>{
  for (const word of ['lie in','give up','a piece of cake','lies','look forward to']) {
    const [first]=await search(word);
    assert.equal(first.word,word);
    assert.equal(first.asked,undefined);
  }
  for (const word of ['xqzzt foo',"'","''' '",'- -','a','sb sb sb sb sb sb sb sb sb sb sb sb']) assert.ok(Array.isArray(await search(word)),word);
  assert.deepEqual(await search('xqzzt foo'),[]);
});

test('a word of a list is shown with its own card',async()=>{
  const mine={id:'7',word:'lie in',meaning:'赖床（我自己写的）',deck:'我的',progress:null};
  const [first]=await search('lies in',[mine]);
  assert.equal(first.id,'7');
  assert.equal(first.meaning,mine.meaning);
});

test('the dictionary has the key of every phrase, made by the same rules',()=>{
  const rows=db.prepare('SELECT phrases.key, phrases.word, words.word AS entry FROM phrases LEFT JOIN words USING (rank)').all();
  assert.ok(rows.length>7000);
  for (const {key,word,entry} of rows) {
    assert.ok(entry===null||entry===word,word);
    assert.equal(key,phraseKey(word));
    if (/^[a-z -]+$/.test(word)) assert.ok(phraseKeys(word).keys.includes(key),word);
  }
});
