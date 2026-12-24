'use strict';

const {daily,queue,status}=require('./model');
const {fitRound,restoreRound,startRound}=require('./round');

function unfinished(round) {
  return !!round?.items[round.position];
}
function lane(round) {
  if (round.mode!=='mix') return round.mode;
  // Pre-update mixed sessions keep their exact order until finished.
  return round.items[0].context?'review':'learn';
}
function sameLane(a,b) {
  return a.deck===b.deck && lane(a)===lane(b);
}

// Preserve the original preference key and primary round shape. Additional
// suspended groups are stored alongside it, never in the learner database.
function saveSessions(sessions) {
  const [active,...parked]=sessions.filter(unfinished);
  if (!active) return null;
  return JSON.stringify(parked.length?{...active,parked}:active);
}
function loadSessions(state,saved) {
  if (!saved || typeof saved!=='object') return [];
  const {parked,...active}=saved;
  const result=[];
  for (const entry of [active,...(Array.isArray(parked)?parked:[])]) {
    const session=restoreRound(state,entry);
    if (session&&!result.some(other=>sameLane(other,session))) result.push(session);
  }
  return result;
}

// Rebind untouched groups to the new revision. A change to a card in
// another group (for example via All Decks) invalidates that group's
// cached questions, never its persisted grading history.
function refreshSessions(sessions,state,action,now=Date.now()) {
  if (!sessions.length || action.type==='restore') return [];
  const id=action.id??action.card?.id;
  const left=action.type==='removeDeck'&&new Set(state.cards.map(card=>card.id));
  const result=[];
  for (const round of sessions) {
    if (!unfinished(round)||left&&!round.items.every(q=>left.has(q.id))) continue;
    if (id && round.items.some(q=>q.id===id)) {
      const card=state.cards.find(c=>c.id===id);
      if (action.type!=='edit' || !card || round.deck&&card.deck!==round.deck) continue;
    }
    const fitted=fitRound(state,round,now);
    if (fitted) result.push(fitted);
  }
  return result;
}

function studyPlan(state,sessions,now=Date.now()) {
  const deck=state.homeDeck;
  const active=sessions.filter(r=>r.deck===deck&&unfinished(r));
  function option(mode) {
    const remaining=queue(state,mode,deck,now);
    const saved=active.find(r=>lane(r)===mode);
    const item=saved?.items[saved.position];
    const first=item?state.cards.find(c=>c.id===item.id):remaining[0];
    return {mode,saved,first,left:remaining.length,size:Math.min(5,remaining.length),
      context:item?.context??first?.schedule?.reps??0};
  }
  const review=option('review'),learn=option('learn');
  const preferred=active.length?lane(active[0]):review.left?'review':'learn';
  return {deck,review,learn,preferred};
}

// Whether a new word is still among those of today. A group that was left
// halfway comes first and uses up some of them.
function comesToday(state,sessions,id,now=Date.now()) {
  const {learn}=studyPlan(state,sessions,now);
  const held=learn.saved?learn.saved.items.slice(learn.saved.position).map(item=>item.id):[];
  if (held.includes(id)) return true;
  const fresh=held.filter(key=>{
    const card=state.cards.find(c=>c.id===key);
    return card&&status(card)==='new';
  });
  const at=queue(state,'learn',state.homeDeck,now).filter(card=>!held.includes(card.id)).findIndex(card=>card.id===id);
  return at>=0&&at<daily(state,now).learn-fresh.length;
}

function beginSession(state,sessions,requested,now=Date.now()) {
  const deck=state.homeDeck;
  const mode=requested||studyPlan(state,sessions,now).preferred;
  const group=sessions.find(r=>unfinished(r)&&r.deck===deck&&lane(r)===mode)||
    startRound(state,mode,deck,now);
  if (!group) return null;
  return [group,...sessions.filter(r=>unfinished(r)&&!sameLane(group,r))];
}

function nextOption(plan,round) {
  const mode=lane(round);
  if (plan[mode].first) return plan[mode];
  const other=plan[mode==='review'?'learn':'review'];
  return other.first?other:null;
}
function actionTitle(option) {
  const {mode,saved,size}=option;
  if (saved) {
    if (saved.items[saved.position].practice) return '继续练错词';
    if (saved.mode==='mix') return '继续上次练习';
    return mode==='review'?'继续复习':'继续学新词';
  }
  return (mode==='review'?'复习':'学新词')+' · '+size+' 词';
}

module.exports={studyPlan,comesToday,beginSession,loadSessions,saveSessions,refreshSessions,nextOption,actionTitle};
