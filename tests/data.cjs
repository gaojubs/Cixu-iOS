'use strict';
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const Module = require('node:module');
const model = require('../src/model');
const book = require('../src/readingBook');
const {initialState,reduce,status,queue,daily,preview,history,getLatest,backupOf,hydrate,validateBackup} = model;
const start = new Date(2026,2,7,22,34,10).getTime();
function later(days, hour=0) {
  const d = new Date(start);
  d.setDate(d.getDate()+days);
  return d.setHours(hour,0,0,0);
}
function sameProgress(actual,expected) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(expected)));
}
function testIntervals() {
  let state = initialState(start);
  assert.equal(state.cards.length,book.count);
  assert.equal(new Set(state.cards.map(c=>c.word.toLowerCase())).size,book.count);
  assert.deepEqual(queue(state,'learn',book.deck,start).map(c=>c.word),book.studyOrder.slice(0,20));
  assert.equal(queue(state,'review','',start).length,0);
  assert.equal(daily(state,start).learn,20);
  assert.equal(daily(state,start,14).week.length,14);
  const id = queue(state,'learn','',start)[0].id;
  const card = () => state.cards.find(c=>c.id===id);
  let attempts = 0;
  for (const [t,due] of [[start,later(1)],[later(1,12),later(4)],[later(4,8),later(11)],[later(11,18),later(25)],[later(25,9),null]]) {
    const original = card();
    const expected = preview(state,original,t);
    assert.deepEqual(Object.keys(expected),['1','3']);
    assert.equal(expected[3].due,due);
    state = reduce(state,{type:'rate',id,grade:3},t);
    assert.equal(card().schedule.reps,++attempts);
    assert.deepEqual(card().schedule,expected[3]);
    assert.equal(state.events.at(-1).before,original.schedule);
    if (due !== null) {
      assert.equal(status(card()),'learning');
      assert.equal(queue(state,'review','',due-1).length,0);
      assert.equal(queue(state,'review','',due)[0].id,id);
    }
    sameProgress(hydrate(state),state);
  }
  assert.equal(status(card()),'graduated');
  assert.equal(card().graduatedAt,later(25,9));
  assert.equal(queue(state,'review','',later(100)).length,0);
  state = reduce(state,{type:'familiar',id,value:true});
  assert.equal(status(card()),'familiar');
  state = reduce(state,{type:'familiar',id,value:false});
  assert.equal(status(card()),'graduated');
  state = reduce(state,{type:'undo',id});
  assert.equal(status(card()),'learning');
  assert.equal(card().schedule.due,later(25));
  state = reduce(state,{type:'rate',id,grade:1},later(26));
  assert.equal(card().schedule.level,0);
  assert.equal(card().schedule.due,later(27));
  assert.equal(queue(state,'review','',later(99)).length,1);
  state = reduce(state,{type:'rate',id,grade:3},later(26,11));
  assert.equal(card().schedule.level,1);
  assert.equal(card().schedule.due,later(27));
  const missed = state.events.at(-2);
  const independent = reduce(state,{type:'regrade',id,eventId:missed.id,grade:3});
  assert.equal(independent.cards.find(c=>c.id===id).graduatedAt,later(26,11));
  assert.equal(card().schedule.level,1);
  const first = state.events[0];
  state = reduce(state,{type:'undo',id,eventId:first.id});
  assert.equal(state.events[0].first,true);
  assert.equal(card().schedule.reps,5);
  sameProgress(hydrate(state),state);
  state = reduce(state,{type:'reset',id});
  assert.equal(status(card()),'new');
  assert.equal(state.events.length,0);
  assert.throws(()=>reduce(state,{type:'rate',id,grade:4}),/认识/);
  assert.throws(()=>reduce(state,{type:'rate',id,grade:2}),/认识/);
  assert.equal(globalThis.WordScheduler,undefined,'normal study must not load the old engine');
}

function testLearner() {
  let state = initialState(start);
  const [a,b,c] = state.cards;
  state = reduce(state,{type:'settings',settings:{goal:2}});
  assert.throws(()=>reduce(state,{type:'settings',settings:{goal:0}}));
  state = reduce(state,{type:'familiar',id:a.id,value:true,learning:true},start);
  assert.equal(daily(state,start).learn,1);
  assert.equal(getLatest(state,a.id).grade,0);
  assert.equal(history(state)[0].marked,true);
  const partial = reduce(state,{type:'familiar',id:b.id,value:true},start);
  assert.equal(daily(partial,start).count.learn,1);
  assert.equal(history(partial).length,1);
  state = reduce(state,{type:'rate',id:b.id,grade:1},start);
  assert.equal(queue(state,'learn','',start).length,0);
  assert.equal(queue(state,'review','',start).length,0);
  assert.equal(queue(state,'review','',later(1)).length,1);
  const review = reduce(state,{type:'rate',id:b.id,grade:3},start);
  assert.equal(daily(review,start).count.review,1);
  assert.equal(review.events[1].before.reps,1);
  sameProgress(hydrate(review),review);
  state = reduce(state,{type:'undo',id:a.id,eventId:getLatest(state,a.id).id});
  assert.equal(status(state.cards[0]),'new');
  assert.equal(daily(state,start).learn,1);
  const marked = reduce(state,{type:'familiar',id:b.id,value:true},start);
  assert.equal(queue(marked,'review','',start).length,0);
  const resumed = reduce(marked,{type:'familiar',id:b.id,value:false},start);
  assert.deepEqual(resumed.cards[1],state.cards[1]);
  assert.throws(()=>reduce(state,{type:'rate',id:c.id,grade:1,expectedRevision:state.revision-1}),/变动/);
  const added = reduce(state,{type:'import',deck:'专属',cards:[
    {word:'Test',meaning:'测试'},{word:' test ',meaning:'重复'},{word:'Alpha',meaning:'首字母'},
  ]},later(1));
  assert.equal(added.cards.length,book.count+2);
  assert.equal(added.homeDeck,'专属');
  assert.equal(queue(added,'learn','专属',later(1)).length,2);
  const custom = added.cards.at(-2);
  const renamed = reduce(added,{type:'edit',card:{id:custom.id,meaning:'验证'}});
  assert.equal(renamed.cards.at(-2).meaning,'验证');
  assert.throws(()=>reduce(added,{type:'edit',card:{id:custom.id,word:'ALPHA'}}),/已有/);
  const deleted = reduce(renamed,{type:'delete',id:b.id});
  assert.equal(deleted.events.length,0);
  sameProgress(hydrate(deleted),deleted);
  const malformed = structuredClone(backupOf(state));
  malformed.events[0].grade=4;
  assert.throws(()=>validateBackup(malformed),/评分/);
}

function testRepeatMiss() {
  let state = initialState(start);
  const id = state.cards[0].id;
  const missed = {type:'rate',id,grade:1};
  state = reduce(state,missed,start);
  const first = getLatest(state,id);
  assert.equal(preview(state,state.cards[0],start+1000)[1].due,later(1));
  assert.equal(queue(state,'review','',start).length,0);
  assert.equal(queue(state,'review','',later(1)).length,1);
  const twice = reduce(state,missed,start+1000);
  assert.equal(twice.cards[0].schedule.due,later(1));
  assert.equal(queue(twice,'review','',later(1)-1).length,0);
  assert.equal(queue(twice,'review','',later(1)).length,1);
  assert.deepEqual(daily(twice,start+2000).count,{learn:1,review:1});
  const restored = reduce(state,{type:'restore',backup:JSON.parse(JSON.stringify(backupOf(twice)))});
  assert.equal(restored.cards[0].schedule.due,later(1));
  assert.equal(reduce(twice,{type:'undo',id}).cards[0].schedule.due,later(1));
  const corrected = reduce(twice,{type:'regrade',id,eventId:first.id,grade:3});
  assert.equal(corrected.cards[0].schedule.due,later(1));
  assert.equal(reduce(corrected,{type:'regrade',id,eventId:first.id,grade:1}).cards[0].schedule.due,later(1));
  const removed = reduce(restored,{type:'undo',id,eventId:first.id});
  assert.equal(removed.cards[0].schedule.due,later(1));
  assert.deepEqual(daily(removed,start+2000).count,{learn:1,review:0});
  const nextDay = reduce(twice,missed,later(1,12));
  assert.equal(nextDay.cards[0].schedule.due,later(2));
  assert.equal(reduce(nextDay,missed,later(1,13)).cards[0].schedule.due,later(2));
}

function testMarkRevealed() {
  const original = initialState(start);
  const id = original.cards[0].id;
  const mark = {type:'familiar',id,value:true,learning:true};
  for (const grade of [1,3]) {
    const answer = reduce(original,{type:'rate',id,grade},start);
    const replaceEventId = getLatest(answer,id).id;
    const marked = reduce(answer,{...mark,replaceEventId},start+2000);
    assert.equal(marked.revision,answer.revision+1);
    assert.equal(marked.events.length,0);
    assert.equal(marked.cards[0].schedule,null);
    assert.equal(marked.cards[0].familiarLearnedAt,start);
    assert.deepEqual(daily(marked,start+2000).count,{learn:1,review:0});
    assert.deepEqual(history(marked).map(e=>e.grade),[0]);
    assert.equal(answer.events[0].id,replaceEventId);
    const restored = hydrate(marked);
    const undo = reduce(restored,{type:'undo',id,eventId:restored.cards[0].familiarMark});
    sameProgress(backupOf(undo),backupOf(original));
    const reviewed = reduce(answer,{type:'rate',id,grade},later(1,8));
    assert.throws(()=>reduce(reviewed,{...mark,replaceEventId}),/变动/);
    assert.throws(()=>reduce(reviewed,{...mark,id:answer.cards[1].id,replaceEventId}),/变动/);
    assert.throws(()=>reduce(marked,{...mark,replaceEventId}),/变动/);
    const kept = reduce(reviewed,{...mark,replaceEventId:getLatest(reviewed,id).id},later(1,9));
    assert.equal(status(kept.cards[0]),'familiar');
    assert.equal(kept.cards[0].familiarLearnedAt,undefined);
    assert.deepEqual(kept.events,answer.events);
    assert.deepEqual(kept.cards[0].schedule,answer.cards[0].schedule);
    assert.deepEqual(daily(kept,later(1,9)).count,{learn:0,review:1});
    assert.equal(queue(kept,'review','',later(1,9)).length,0);
    const resumed = reduce(hydrate(kept),{type:'familiar',id,value:false});
    sameProgress(backupOf(resumed),backupOf(answer));
    assert.equal(queue(resumed,'review','',later(1,9)).length,1);
  }
  let ready = original;
  for (const time of [start,later(1),later(4),later(11)]) {
    ready = reduce(ready,{type:'rate',id,grade:3},time);
  }
  const complete = reduce(ready,{type:'rate',id,grade:3},later(25));
  assert.equal(status(complete.cards[0]),'graduated');
  const marked = reduce(complete,{...mark,replaceEventId:getLatest(complete,id).id},later(25,1));
  assert.equal(marked.cards[0].graduatedAt,undefined);
  sameProgress(backupOf(reduce(marked,{type:'undo',id})),backupOf(ready));
}

function androidBackup() {
  require('../shared/scheduler');
  const first = WordScheduler.review(null,4,start,.9);
  const second = WordScheduler.review(first,2,later(20),.9);
  return {
    format:'lexiloop-backup',version:1,settings:{goal:12,retention:.9},
    cards:[
      {id:'x',word:'Android',deck:'原始词库',meaning:'原词义',schedule:second,created:start-1000},
      {id:'y',word:'Extra',deck:'原始词库',meaning:'新增',schedule:null,created:start-1000,familiar:true,familiarLearnedAt:start},
    ],
    events:[
      {id:'a',cardId:'x',time:start,grade:4,first:true,before:null,retention:.9},
      {id:'b',cardId:'x',time:later(20),grade:2,first:false,before:first,retention:.9},
    ],
  };
}

function testPortable() {
  const input = androidBackup();
  const oldSchedule = input.cards[0].schedule;
  const migrated = validateBackup(input);
  assert.equal(migrated.version,2);
  assert.equal(migrated.events[0].grade,4);
  assert.equal(migrated.events[1].grade,2);
  assert(migrated.events.every(e=>e.legacy));
  assert.equal(migrated.cards[0].schedule.due,oldSchedule.due);
  assert.equal(migrated.cards[0].schedule.level,0);
  assert.equal(migrated.cards[0].graduatedAt,undefined);
  assert.equal(migrated.cards[1].familiar,true);
  assert.equal(input.cards[0].schedule,oldSchedule);
  const restored = reduce(initialState(),{type:'restore',backup:migrated});
  assert.equal(restored.cards.length,2);
  assert.deepEqual(restored.settings,{goal:12});
  assert.equal(history(restored).length,3);
  const state = reduce(restored,{type:'rate',id:'x',grade:3},later(60));
  assert.equal(state.cards[0].schedule.level,1);
  assert.equal(state.cards[0].schedule.due,later(61));
  const rolledBack = reduce(state,{type:'undo',id:'x'});
  assert.deepEqual(rolledBack.cards,restored.cards);
  const legacyCorrection = reduce(state,{type:'regrade',id:'x',eventId:'a',grade:3});
  assert.equal(legacyCorrection.events[0].legacy,undefined);
  assert.equal(legacyCorrection.events[1].legacy,true);
  sameProgress(hydrate(legacyCorrection),legacyCorrection);
  const stale = structuredClone(input);
  stale.cards[0].schedule.reps++;
  assert.throws(()=>validateBackup(stale),/不一致/);
  const noBefore = structuredClone(input);
  noBefore.events.forEach(e=>delete e.before);
  assert.equal(validateBackup(noBefore).cards[0].schedule.due,oldSchedule.due);
}

// Expo's transport is mocked here. The exact production SQL runs against a real
// SQLite engine, including rollback during a multi-table write.
async function testDatabase() {
  const db = new DatabaseSync(':memory:');
  const bridge = {
    execAsync:async sql=>db.exec(sql),
    getFirstAsync:async sql=>db.prepare(sql).get(),
    getAllAsync:async sql=>db.prepare(sql).all(),
    runAsync:async(sql,args)=>db.prepare(sql).run(...args),
    withExclusiveTransactionAsync:async fn=>{
      db.exec('BEGIN EXCLUSIVE');
      try { await fn(bridge); db.exec('COMMIT'); }
      catch(error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  const originalLoad = Module._load;
  Module._load = function(name,parent,main) {
    if (name==='expo-sqlite') return {openDatabaseAsync:async()=>bridge};
    if (name==='./db' && parent.filename.endsWith('storage.js')) return require('../src/db.native');
    return originalLoad(name,parent,main);
  };
  const adapter = require('../src/db.native');
  const store = require('../src/storage');
  Module._load = originalLoad;
  const [first,second] = await Promise.all([store.load(),store.load()]);
  assert.equal(first,second);
  assert.equal(first.cards.length,book.count);
  assert.equal(db.prepare('SELECT count(*) AS count FROM cards').get().count,book.count);
  const id = first.cards[0].id;
  const operation = {type:'rate',id,grade:3,expectedRevision:first.revision};
  const [one,two] = await Promise.allSettled([store.dispatch(operation),store.dispatch(operation)]);
  assert.equal(one.status,'fulfilled');
  assert.equal(two.status,'rejected');
  sameProgress(hydrate(await adapter.read(bridge)),one.value);
  db.exec("CREATE TRIGGER reject_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'simulated write failure'); END");
  await assert.rejects(store.dispatch({type:'rate',id,grade:1}),/simulated write failure/);
  sameProgress(await store.load(),one.value);
  db.exec('DROP TRIGGER reject_event');
  const mark = {type:'familiar',id,value:true,learning:true,replaceEventId:getLatest(one.value,id).id};
  db.exec("CREATE TRIGGER reject_replacement BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'failed replacement'); END");
  await assert.rejects(store.dispatch(mark),/failed replacement/);
  sameProgress(await store.load(),one.value);
  db.exec('DROP TRIGGER reject_replacement');
  const marked = await store.dispatch(mark);
  sameProgress(hydrate(await adapter.read(bridge)),marked);
  assert.equal(marked.events.length,0);
  assert.equal(marked.cards[0].familiar,true);
  const next = await store.dispatch({type:'restore',backup:androidBackup()});
  assert.equal(next.cards.length,2);
  sameProgress(hydrate(await adapter.read(bridge)),next);
  await assert.rejects(adapter.write(bridge,one.value,next),/本地数据已更新/);
  const last = await store.dispatch({type:'delete',id:'x'});
  assert.equal(last.events.length,0);
  sameProgress(hydrate(await adapter.read(bridge)),last);
  db.close();
}

async function testTransfer() {
  const original = Module._load, mock = {selected:null,uri:null,text:null};
  class File {
    constructor(folder,filename) { this.uri = filename ? folder+'/'+filename : folder; }
    create() {}
    async write(content) { mock.text = content; }
    async text() { if (mock.unreadable) throw new Error('native text error'); return mock.text; }
    delete() { mock.deleted = this.uri; }
  }
  const modules = {
    'react-native':{Platform:{OS:'ios'}},
    'expo-file-system':{File,Paths:{cache:'test://cache'}},
    'expo-document-picker':{getDocumentAsync:async opts=>{
      assert.equal(opts.copyToCacheDirectory,true);
      return mock.selected ? {canceled:false,assets:[{name:mock.selected,uri:'test://selected'}]} : {canceled:true};
    }},
    'expo-sharing':{isAvailableAsync:async()=>true,shareAsync:async uri=>{mock.uri=uri;}},
  };
  Module._load = function(name,parent,main) {
    return modules[name] || original(name,parent,main);
  };
  try {
    const transfer = require('../src/transfer');
    assert.equal(await transfer.pickBackup(),null);
    assert.equal(await transfer.pickWords(),null);
    await transfer.exportTemplate();
    assert.match(mock.uri,/\.csv$/);
    mock.selected='临时词库.csv';
    const first = await transfer.pickWords();
    assert.equal(mock.deleted,'test://selected');
    assert.equal(first.deck,'临时词库');
    assert.equal(first.cards.length,1);
    assert.equal(first.cards[0].word,'recall');
    assert.match(first.cards[0].examples[0].zh,/车牌号/);
    mock.selected='intake.tsv';
    mock.text='Word\tMeaning\nhand\t手\nfoot\t脚\n';
    assert.equal((await transfer.pickWords()).cards.length,2);
    mock.selected='import.json';
    mock.text='\uFEFF'+JSON.stringify({deck:'指定词库',cards:first.cards});
    assert.equal((await transfer.pickWords()).deck,'指定词库');
    mock.text='\uFEFF'+JSON.stringify(androidBackup());
    assert.equal((await transfer.pickBackup()).events[0].legacy,true);
    await assert.rejects(transfer.pickWords(),/从备份恢复/);
    // A spreadsheet saved in a Chinese encoding is a common first attempt.
    mock.unreadable=true;
    mock.deleted=null;
    await assert.rejects(transfer.pickWords(),/CSV UTF-8/);
    await assert.rejects(transfer.pickBackup(),/JSON 备份/);
    assert.equal(mock.deleted,'test://selected');
    mock.unreadable=false;
    // Android reads such a file all the same, and gets nonsense.
    mock.text=new TextDecoder().decode(Uint8Array.from([0x68,0x61,0x6e,0x64,0x2c,0xca,0xd6,0x0a]));
    await assert.rejects(transfer.pickWords(),/CSV UTF-8/);
    const state = initialState(start);
    await transfer.exportBackup(state);
    assert.match(mock.uri,/词序备份-.*\.json$/);
    assert.deepEqual((await transfer.pickBackup()).cards,state.cards);
    mock.text='broken';
    await assert.rejects(transfer.pickBackup(),/JSON/);
  } finally {
    Module._load = original;
  }
}

// In Cairo 24 April 2026 begins at one o'clock. The night after it is an ordinary one.
function testClockChange() {
  const zone = process.env.TZ;
  process.env.TZ = 'Africa/Cairo';
  try {
    const evening = new Date(2026,3,24,22).getTime(), night = new Date(2026,3,25,0,30).getTime();
    assert.equal(new Date(2026,3,24).getHours(),1);
    let state = initialState(evening);
    const ids = state.cards.slice(0,3).map(card=>card.id);
    state = reduce(state,{type:'rate',id:ids[0],grade:3},evening);
    for (const id of ids.slice(1)) state = reduce(state,{type:'rate',id,grade:3},night);
    const {count,streak,week} = daily(state,night+1000);
    assert.equal(count.learn,2);
    assert.equal(streak,2);
    assert.deepEqual(week.slice(-2).map(day=>day.learn),[1,2]);
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
}

// Two words can carry the same mark in a file that was edited or merged by hand.
function testSharedMarks() {
  let state = initialState(start);
  const ids = state.cards.slice(0,3).map(card=>card.id);
  state = reduce(state,{type:'rate',id:ids[2],grade:3},start);
  for (const id of ids.slice(0,2)) state = reduce(state,{type:'familiar',id,value:true},start+1000);
  const file = JSON.parse(JSON.stringify(backupOf(state)));
  const marked = file.cards.filter(card=>card.familiar);
  assert.equal(marked.length,2);
  marked[0].familiarMark = marked[1].familiarMark = file.events[0].id;
  const restored = validateBackup(file);
  const marks = restored.cards.filter(card=>card.familiar).map(card=>card.familiarMark);
  assert.equal(new Set([...marks,restored.events[0].id]).size,3);
  const undone = reduce(hydrate(restored),{type:'undo',id:ids[0],eventId:marks[0]});
  assert.deepEqual(ids.slice(0,2).map(id=>!!undone.cards.find(card=>card.id===id).familiar),[false,true]);
}

(async()=>{
  testIntervals();
  testLearner();
  testRepeatMiss();
  testMarkRevealed();
  testPortable();
  testClockChange();
  testSharedMarks();
  await testDatabase();
  await testTransfer();
  console.log('Passed built-in book ordering, two grades, local 1/3/7/14 intervals, graduation, next-day misses and early review, undo/correction, replacing initial and review scores with familiar, filters, quota, Android v1 import, iOS v2 round trip, real SQL rollback, concurrent writes, template and CSV/TSV/JSON intake.');
})().catch(error=>{ console.error(error); process.exitCode=1; });
