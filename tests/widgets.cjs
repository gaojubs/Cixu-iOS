'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {initialState,daily,queue,reduce}=require('../src/model');
const {startRound,mark,next}=require('../src/round');

// Node has no native SQLite module. Building a snapshot must not open it.
const Module=require('node:module');
const original=Module._load;
Module._load=function(name,parent,isMain) {
  if (name==='./dictionaryDb') return {openDictionary:()=>assert.fail('Unexpected dictionary query')};
  return original.call(this,name,parent,isMain);
};
const {widgetSnapshot,widgetRound}=require('../src/widgetSnapshot');
Module._load=original;

const at=(offset,hour=0)=>new Date(2026,2,7+offset,hour).getTime();
const now=at(0,23)+59*60000;

function checkForecast(state,round=null,time=now) {
  const data=widgetSnapshot(state,round,time);
  assert.equal(data.days.length,7);
  for (const [index,day] of data.days.entries()) {
    const t=index?at(index):time;
    const metrics=daily(state,t);
    assert.deepEqual(day,{
      day:metrics.week.at(-1).day,goal:state.settings.goal,
      learned:metrics.count.learn,reviewed:metrics.count.review,
      learn:queue(state,'learn',state.homeDeck,t).length,
      due:queue(state,'review',state.homeDeck,t).length,
      allLearn:metrics.learn,allDue:metrics.due,streak:metrics.streak,
      week:metrics.week.map(d=>d.learn+d.review),
    });
  }
  return data;
}

test('seven local calendar days agree with Home, Statistics and the selected deck queues',()=>{
  let state=initialState(at(-5));
  const [outside]=state.cards;
  state=reduce(state,{type:'rate',id:outside.id,grade:1},at(-1,20));
  state=reduce(state,{type:'import',deck:'短词库',cards:['first','second','third','fourth','last']
    .map(word=>({word,meaning:'释义'}))},at(-1,21));
  const [a,b,c,d]=state.cards.slice(-5);
  state=reduce(state,{type:'rate',id:a.id,grade:3},at(-1,22));
  state=reduce(state,{type:'rate',id:a.id,grade:3},at(0,8));
  state=reduce(state,{type:'rate',id:b.id,grade:1},at(0,12));
  state=reduce(state,{type:'familiar',id:c.id,value:true,learning:true},at(0,13));
  state=reduce(state,{type:'familiar',id:d.id,value:true},at(0,14));
  const {days,words}=checkForecast(state);
  assert.deepEqual([days[0].learn,days[0].due,days[0].allLearn,days[0].allDue],[1,0,18,1]);
  assert.deepEqual(days.map(d=>d.streak),[2,2,0,0,0,0,0]);
  assert.deepEqual(words.map(row=>row.id),[c.id,b.id,a.id]);
  state=reduce(state,{type:'rate',id:b.id,grade:1},at(0,16));
  state=reduce(state,{type:'settings',settings:{goal:1}});
  const updated=checkForecast(state).days;
  assert.deepEqual(updated.map(d=>d.due),[0,1,1,2,2,2,2]);
  assert.equal(updated[0].learn,0);
  state=reduce(state,{type:'homeDeck',deck:''});
  assert.equal(checkForecast(state).days[0].due,1);
});

test('a new learner, corrections, undo and reset never produce invented progress or words',()=>{
  let state=initialState(at(0));
  const {id}=queue(state,'learn',state.homeDeck,now)[0];
  const empty=widgetSnapshot(state,null,now);
  assert.deepEqual(empty.words,[]);
  state=reduce(state,{type:'rate',id,grade:1},now);
  const rated=widgetSnapshot(state,null,now);
  assert.equal(rated.days[0].due,0);
  assert.equal(rated.days[1].due,1);
  assert.equal(rated.words[0].word,'illustrate');
  assert.match(rated.words[0].example,/illustrated/i);
  state=reduce(state,{type:'regrade',id,grade:3},now);
  const corrected=widgetSnapshot(state,null,now);
  assert.equal(corrected.days[0].due,0);
  assert.equal(corrected.days[1].due,1);
  assert.equal(corrected.words.length,1);
  for (const type of ['undo','reset']) {
    const restored=reduce(state,{type,id},now);
    assert.deepEqual(widgetSnapshot(restored,null,now),empty);
  }
});

test('recent words omit hidden questions, alternate spellings and pending retries',()=>{
  let state=initialState(at(-3));
  const {id}=queue(state,'learn',state.homeDeck,now)[0];
  state=reduce(state,{type:'rate',id,grade:3},at(-2,8));
  state=reduce(state,{type:'import',deck:'自建',cards:[
    {word:'Illustrated',meaning:'描绘'},{word:'ILLUSTRATE',meaning:'说明'},{word:'hazel',meaning:'榛树'},
  ]},at(-1,10));
  const [form,same,other]=state.cards.slice(-3);
  for (const card of [form,same,other]) state=reduce(state,{type:'rate',id:card.id,grade:3},at(-1,11));
  state=reduce(state,{type:'homeDeck',deck:''});
  assert.equal(widgetSnapshot(state,null,now).words.filter(w=>w.word.toLowerCase()==='illustrate').length,1);
  const round={items:[{id}],position:0};
  assert.deepEqual(widgetSnapshot(state,round,now).words.map(w=>w.word),['hazel']);
  const group=startRound(state,'mix',state.homeDeck);
  const current=group.items[0].id;
  state=reduce(state,{type:'rate',id:current,grade:1},now);
  const pending=mark(group,state,1);
  assert.equal(next(pending).items.length,group.total);
  // Legacy groups may still contain an inserted repeat. Hide that answer too.
  const after=next({...pending,pending:{...pending.pending,deferred:false}});
  assert.equal(after.items[3].id,current);
  assert.ok([pending,after].every(r=>!widgetSnapshot(state,r,now).words.some(w=>w.id===current)));
});

test('switching to new words still conceals a paused review in the widget',()=>{
  let state=initialState(at(-2));
  const id=state.cards[0].id;
  state=reduce(state,{type:'rate',id,grade:3},at(-1,8));
  const review=startRound(state,'review',state.homeDeck,now);
  const learn=startRound(state,'learn',state.homeDeck,now);
  assert.equal(widgetSnapshot(state,learn,now).words[0].id,id);
  const masked=widgetRound([learn,review]);
  assert.ok(masked.items.slice(masked.position).some(item=>item.id===id));
  assert.deepEqual(widgetSnapshot(state,masked,now).words,[]);
  assert.equal(learn.items.length,5);
});

test('only six recent compact entries are shared, and snapshots are read-only',()=>{
  let state=initialState(at(0));
  state=reduce(state,{type:'import',deck:'自建',cards:Array.from({length:8},(_,i)=>({
    word:'word'+i,meaning:'🌎'.repeat(200),example:'An example.\n译文：一个例句。'
  }))},at(0,1));
  for (const [i,card] of state.cards.slice(-8).entries()) state=reduce(state,{type:'rate',id:card.id,grade:3},at(0,i+2));
  const before=JSON.stringify(state);
  const snapshot=widgetSnapshot(state,null,now);
  assert.equal(JSON.stringify(state),before);
  assert.deepEqual(snapshot.words.map(w=>w.word),['word7','word6','word5','word4','word3','word2']);
  for (const row of snapshot.words) {
    assert.deepEqual(Object.keys(row).sort(),['example','id','meaning','phonetic','word']);
    assert.equal(row.example,'An example.');
    assert.ok(Array.from(row.meaning).length<=140);
    assert.doesNotThrow(()=>encodeURIComponent(row.meaning));
  }
});

test('a restored backup with future study records respects the clock',()=>{
  let state=initialState(at(-3));
  const [a,b]=state.cards;
  state=reduce(state,{type:'rate',id:a.id,grade:3},at(1,12));
  state=reduce(state,{type:'familiar',id:b.id,value:true,learning:true},at(2,12));
  const {days,words}=checkForecast(state);
  assert.deepEqual(words,[]);
  assert.deepEqual(days.map(d=>d.streak),[0,0,1,2,0,0,0]);
});

test('the widgets use the colours of the wallpaper that is chosen in the app',()=>{
  const {palette,wallpaperNames}=require('../src/appearance');
  const code=require('node:fs').readFileSync(require.resolve('../widgets/WidgetViews.swift'),'utf8');
  const hex=color=>'0x'+color.slice(1);
  for (const id of Object.keys(wallpaperNames)) {
    const day=palette(false,id),night=palette(true,id);
    const colors='WidgetTheme(base: ('+hex(day.panel)+', '+hex(night.paper)+'), accent: ('+hex(day.accent)+', '+hex(night.accent)+'))';
    assert.ok(code.includes((id==='ice'?'let ice = ':'"'+id+'": ')+colors),id);
  }
});
