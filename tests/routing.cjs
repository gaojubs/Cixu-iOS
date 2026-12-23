'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {initialState,reduce,daily,history,hydrate,status,getLatest}=require('../src/model');
const {mark,next,startRound,practiceMisses}=require('../src/round');
const {beginSession,studyPlan,saveSessions,loadSessions,refreshSessions,nextOption,actionTitle}=require('../src/studyPlan');
const day=(offset,hour=0)=>new Date(2026,11,22+offset,hour).getTime();
const now=day(0,18);
const rated=(state,id,grade,time)=>reduce(state,{type:'rate',id,grade},time);

test('home, quick start and group summary choose the same deck and never pad a short review',()=>{
  let s=initialState(day(-30));
  const [late,lessLate,soon]=s.cards;
  s=rated(s,lessLate.id,3,day(-1));
  s=rated(s,late.id,3,day(-5));
  s=rated(s,soon.id,3,day(0,11));
  const plan=studyPlan(s,[],now);
  assert.equal(plan.preferred,'review');
  assert.equal(plan.review.left,2);
  assert.equal(plan.learn.left,19);
  assert.equal(actionTitle(plan.review),'复习 · 2 词');
  assert.equal(plan.review.first.id,late.id);
  const [auto]=beginSession(s,[],undefined,now);
  assert.deepEqual(auto.items.map(q=>q.id),[late.id,lessLate.id]);
  let done=auto;
  for(const q of auto.items){
    s=rated(s,q.id,1,now);
    done=next(mark(done,s,1));
  }
  const remaining=studyPlan(s,[done],now);
  assert.equal(remaining.preferred,'learn');
  assert.equal(nextOption(remaining,done),remaining.learn);
  assert.equal(startRound(s,'review',s.homeDeck,now),null);
  assert.equal(remaining.learn.left,19);
  assert.deepEqual(daily(s,now).count,{learn:1,review:2});
  assert.equal(studyPlan(s,[],day(1)).review.left,3);
});

test('a revealed answer in each lane survives switching, a restart and a goal change',()=>{
  let s=initialState(day(-10));
  const id=s.cards.at(-1).id;
  s=rated(s,id,3,day(-3));
  let [learn]=beginSession(s,[],'learn',now);
  s=rated(s,learn.items[0].id,3,now);
  learn=mark(learn,s,3);
  const [review,paused]=beginSession(s,[learn],'review',now);
  const answer={type:'rate',grade:1,id};
  s=reduce(s,answer,now);
  const sessions=[mark(review,s,1),...refreshSessions([paused],s,answer)];
  const reboot=loadSessions(hydrate(s),JSON.parse(saveSessions(sessions)));
  assert.deepEqual(reboot,sessions);
  assert.equal(studyPlan(s,reboot,now).preferred,'review');
  assert.equal(beginSession(s,reboot,'learn',now)[0].pending.id,learn.items[0].id);
  assert.equal(studyPlan(s,reboot,now).review.left,0);
  assert.equal(actionTitle(studyPlan(s,reboot,now).review),'继续复习');
  const correction={type:'settings',settings:{goal:1}};
  s=reduce(s,correction,now);
  const adjusted=refreshSessions(reboot,s,correction,now);
  assert.ok(adjusted.every(r=>r.total===1&&r.pending));
  assert.equal(saveSessions(adjusted.map(next)),null);
  assert.equal(history(s).length,3);
  assert.deepEqual(refreshSessions(adjusted,s,{type:'restore'}),[]);
});

test('same-day voluntary recall does not move tomorrow’s review, including after restart',()=>{
  let s=initialState(day(-2));
  s=reduce(s,{type:'settings',settings:{goal:1}},now);
  const [learn]=beginSession(s,[],'learn',now);
  const id=learn.items[0].id;
  s=rated(s,id,1,day(0,23));
  const practice=practiceMisses(next(mark(learn,s,1)));
  const [restored]=loadSessions(hydrate(s),JSON.parse(saveSessions([mark(practice,s,3)])));
  assert.equal(restored.pending.grade,3);
  assert.equal(restored.pending.practice,true);
  assert.equal(getLatest(s,id).grade,1);
  assert.equal(studyPlan(s,[],day(1)-1).review.left,0);
  assert.equal(studyPlan(s,[],day(1)).review.first.id,id);
  assert.deepEqual(daily(s,day(1)-1).count,{learn:1,review:0});
});

test('correcting a past miss and a later review marked familiar is reversible',()=>{
  let s=initialState(day(-50));
  const id=s.cards[0].id;
  for (const [d,grade] of [[-40,3],[-39,3],[-36,3],[-29,3],[-15,1]]) s=rated(s,id,grade,day(d));
  const miss=getLatest(s,id);
  s=reduce(s,{type:'familiar',value:true,learning:true,id},now);
  const markId=getLatest(s,id).id;
  assert.deepEqual(daily(s,now).count,{learn:0,review:1});
  s=reduce(s,{type:'regrade',id,eventId:miss.id,grade:3},now);
  assert.ok(s.cards[0].graduatedAt);
  const changed=reduce(hydrate(s),{type:'regrade',id,eventId:markId,grade:1},now);
  assert.equal(changed.cards[0].schedule.due,day(1));
  assert.equal(status(changed.cards[0]),'learning');
  assert.deepEqual(daily(changed,now).count,{learn:0,review:1});
  assert.equal(history(hydrate(changed)).length,6);
  const undone=reduce(changed,{type:'undo',id},now);
  assert.equal(status(undone.cards[0]),'graduated');
  assert.throws(()=>rated(undone,id,1,now),/已完成/);
});

// 每日新词 → 20 → 保存, tapped twice: the second save may reach storage after
// the first. A group left halfway must survive both, a restart included.
test('saving the same daily goal twice keeps a half-finished group',()=>{
  let s=initialState(day(-1));
  let [learn]=beginSession(s,[],'learn',now);
  s=rated(s,learn.items[0].id,3,now);
  learn=next(mark(learn,s,3));
  let sessions=[learn];
  for (let i=0;i<2;i++) {
    const save={type:'settings',settings:{goal:20}};
    s=reduce(s,save,now);
    sessions=refreshSessions(sessions,s,save,now);
  }
  assert.equal(sessions.length,1);
  assert.equal(sessions[0].position,1);
  assert.equal(sessions[0].total,learn.total);
  const reboot=loadSessions(hydrate(s),JSON.parse(saveSessions(sessions)));
  assert.deepEqual(reboot,sessions);
  assert.equal(actionTitle(studyPlan(s,reboot,now).learn),'继续学新词');
});
