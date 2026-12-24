'use strict';

const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {gunzipSync}=require('node:zlib');
const Module=require('node:module');
const {notebookIndex,inLibraryFilter}=require('../src/exampleWords');
const {initialState,reduce,daily,queue,backupOf,validateBackup,hydrate,status}=require('../src/model');
const {candidates}=require('../src/round');

// Use the actual compressed dictionary, including the abbreviated frequency
// and reverse-search pages. Only the Expo asset bridge is replaced.
const db=new DatabaseSync(require.resolve('../assets/dictionary.db'),{readOnly:true});
after(()=>db.close());
const manifest=JSON.parse(db.prepare('SELECT manifest FROM catalog').get().manifest);
const readPage=db.prepare('SELECT payload FROM pages WHERE name=?');
const original=Module._load;
function dictionary() {
  Module._load=function(request,...args) {
    if (request==='./dictionaryDb') return {openDictionary:async()=>({
      manifest,read:async name=>JSON.parse(gunzipSync(readPage.get(name).payload).toString('utf8')),
      all:async(sql,params)=>db.prepare(sql).all(...params),
    })};
    return original.call(this,request,...args);
  };
  try { return require('../src/dictionary'); }
  finally { Module._load=original; }
}
const {lookup,search,notebookEntry}=dictionary();
const now=new Date(2026,10,24,12).getTime();
const tomorrow=new Date(2026,10,25).getTime();
const initial=initialState(now);
const deck=initial.homeDeck;
const save=(card,token,target=deck)=>({type:'addFromSearch',card,token,deck:target});
const isSaved=card=>inLibraryFilter(card,'notebook',status);

test('hell → hello saves the full prefix result and leaves the existing hell card untouched',async()=>{
  const initial=reduce(initialState(now),{type:'import',deck,cards:[{word:'hell',meaning:'n. 地狱'}]},now);
  const [hell,hello]=await search('HeLL',initial.cards);
  assert.equal(hell.word,'hell');
  assert.equal(hello.word,'hello');
  assert.ok(!hello.phonetic);
  const find=notebookIndex(initial.cards,deck);
  assert.equal(find(hell).id,hell.id);
  assert.equal(find(hello),undefined);
  const entry=await notebookEntry(hello,initial.cards);
  const full=await lookup('hello');
  assert.equal(entry.word,'hello');
  assert.ok(entry.phonetic);
  assert.equal(entry.phonetic,full.phonetic);
  assert.equal(entry.meaning,full.meaning);
  const state=reduce(initial,save(entry,hello.word),now+1);
  const card=notebookIndex(state.cards,deck)(hello);
  assert.equal(card.inNotebook,true);
  assert.ok(isSaved(card));
  assert.ok(!card.fromExample);
  assert.equal(state.cards.length,initial.cards.length+1);
  assert.deepEqual(state.cards.find(c=>c.id===hell.id),hell);
  assert.equal(daily(state,now+1).count.learn,0);
  assert.equal(candidates(state,'mix',deck,now+1)[0].id,card.id);
  assert.equal(reduce(state,save({...entry,word:'HELLO'},'HELLO','其他词库'),now+2),state);
  const matches=await search('hell',state.cards);
  assert.deepEqual(matches.slice(0,2).map(row=>row.word),['hell','hello']);
  assert.equal(matches.filter(row=>row.word==='hello').length,1);
});

test('Chinese reverse lookup resolves the actual English gloss, IPA and card before saving',async()=>{
  const state=reduce(initial,{type:'homeDeck',deck:''},now);
  const result=(await search('企鹅',state.cards)).find(row=>row.word==='penguin');
  assert.match(result.meaning,/企鹅/);
  const full=await lookup(result.word);
  const entry=await notebookEntry(result,state.cards);
  assert.ok(entry.phonetic);
  assert.equal(entry.phonetic,full.phonetic);
  assert.equal(entry.meaning,full.meaning);
  // A longer entry is shown in short, but saved in full.
  const fruit=(await search('橙子',state.cards)).find(row=>row.word==='orange');
  assert.equal((await notebookEntry(fruit,state.cards)).meaning,(await lookup('orange')).meaning);
  assert.notEqual((await lookup('orange')).meaning,fruit.meaning);
  const updated=reduce(state,save(entry,result.word,'我的词库'),now+1);
  assert.equal(updated.homeDeck,'');
  const card=notebookIndex(updated.cards,'我的词库')(result);
  assert.equal(card.word,'penguin');
  assert.equal(card.deck,'我的词库');
  assert.equal(card.meaning,full.meaning);
  assert.equal((await notebookEntry(result,updated.cards)).id,card.id);
  assert.equal(queue(updated,'learn','',now+1)[0].id,card.id);
  assert.ok(!queue(updated,'learn',deck,now+1).includes(card));
});

test('confirmed inflections use the headword and recognize existing cards in the preferred deck',async()=>{
  const [result]=await search('believed',[]);
  const entry=await notebookEntry(result,[]);
  const base=await lookup('believe');
  assert.equal(entry.word,base.word);
  assert.equal(entry.meaning,base.meaning);
  assert.equal(entry.phonetic,base.phonetic);
  const other={...entry,id:'a',deck:'A',word:'BELIEVE'};
  const mine={...entry,id:'b',deck:'B',familiar:true};
  assert.equal(notebookIndex([other,mine],'B')(result).id,'b');
  assert.equal(notebookIndex([other],'B')(result).id,'a');
  // A form can resolve to its lemma's fields. The index must still find
  // that card without creating a second record or resetting familiarity.
  const resolved=await notebookEntry(result,[mine]);
  assert.equal(resolved.word,'believe');
  assert.equal(notebookIndex([mine],'B')(resolved),mine);
  const state=reduce(initial,save(entry,result.word),now+1);
  assert.equal(reduce(state,save(entry,result.word,'其他词库'),now+2),state);
  const withSurface=reduce(initial,{type:'import',deck:'自选',cards:[{word:'BELIEVED',meaning:'自定义释义'}]},now+1);
  assert.equal(reduce(withSurface,save(entry,result.word),now+2),withSurface);
});

test('ambiguous standalone words never silently become their dictionary roots',async()=>{
  for (const surface of ['leaves','found','saw']) {
    const [result]=await search(surface,[]);
    const root={id:'root',word:result.lemma,deck:'自选',meaning:'原形'};
    assert.equal(notebookIndex([root],'自选')(result),undefined);
    const entry=await notebookEntry(result,[root]);
    assert.equal(entry.word,surface);
    assert.equal(entry.meaning,result.meaning);
  }
});

test('legacy example cards and search cards share the notebook after backup, with normal quotas and reviews',async()=>{
  const example={word:'palimpsest',meaning:'重写本',example:'The city is a palimpsest.'};
  const old=reduce(initial,{type:'addFromExample',card:example,deck},now+1);
  const legacy=JSON.parse(JSON.stringify(backupOf(old)));
  for (const card of legacy.cards) delete card.inNotebook;
  const imported=reduce(initial,{type:'restore',backup:legacy},now+2);
  const [result]=await search('penguin',imported.cards);
  const entry=await notebookEntry(result,imported.cards);
  const updated=reduce(imported,save(entry,result.word),now+3);
  const checked=validateBackup(JSON.parse(JSON.stringify(backupOf(updated))));
  const restored=hydrate({...checked,revision:updated.revision});
  const saved=restored.cards.filter(isSaved);
  assert.deepEqual(saved.map(c=>c.word).sort(),['palimpsest','penguin']);
  const penguin=saved.find(c=>c.word==='penguin');
  assert.equal(penguin.inNotebook,true);
  assert.equal(saved.find(c=>c.word==='palimpsest').example,example.example);
  assert.ok(queue(restored,'learn',deck,now+3).slice(0,2).every(isSaved));
  const limited=reduce(restored,{type:'settings',settings:{goal:1}},now+4);
  const learned=reduce(limited,{type:'rate',id:penguin.id,grade:3},now+5);
  assert.equal(queue(learned,'learn',deck,now+5).length,0);
  assert.equal(queue(learned,'review',deck,now+5).length,0);
  assert.equal(queue(learned,'review',deck,tomorrow)[0].id,penguin.id);
  const familiar=reduce(learned,{type:'familiar',id:penguin.id,value:true},now+6);
  assert.equal(queue(familiar,'review',deck,tomorrow).length,0);
  assert.equal(familiar.cards.filter(isSaved).length,2);
  assert.equal(reduce(familiar,save(entry,result.word),now+7),familiar);
});
