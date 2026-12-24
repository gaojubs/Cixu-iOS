'use strict';

const {daily,status}=require('./model');
const {isTarget,normalize,studyExamples}=require('./dictionary');
const {cardPhonetic}=require('./ipa');

// Limit custom imports to the text that could actually fit in a widget. Keep
// the card ID intact because it is also the destination of the deep link.
function excerpt(text='',limit) {
  const value=text.replace(/\s+/g,' ').trim();
  if (value.length<=limit) return value;
  const chars=Array.from(value.slice(0,limit*2+1));
  return chars.length<=limit?value:chars.slice(0,limit-1).join('')+'…';
}

function recentWords(state,round,now) {
  const start=round?round.position+Number(round.pending?.grade===3):0;
  const remaining=new Set(round?.items.slice(start).map(item=>item.id));
  const hidden=[];
  const recent=[];
  for (const card of state.cards) {
    if (remaining.has(card.id)) {
      hidden.push(card.word);
      continue;
    }
    if (state.homeDeck && card.deck!==state.homeDeck) continue;
    const time=card.familiarLearnedAt??card.familiarReviewedAt??card.schedule?.lastReview;
    if (time!=null && time<=now && card.id.length<=256) recent.push({card,time});
  }
  recent.sort((a,b)=>b.time-a.time);
  const words=[],seen=new Set();
  for (const {card} of recent) {
    const key=normalize(card.word);
    if (seen.has(key) || hidden.some(word=>isTarget(card.word,word))) continue;
    seen.add(key);
    words.push({id:card.id,word:excerpt(card.word,64),phonetic:excerpt(cardPhonetic(card),80),
      meaning:excerpt(card.meaning,140),example:excerpt(studyExamples(card)[0]?.en,220)});
    if (words.length===6) break;
  }
  return words;
}

function widgetSnapshot(state,round=null,now=Date.now()) {
  const today=daily(state,now);
  const goal=state.settings.goal;
  const start=new Date(now);
  const days=[];
  // Match the queue's local calendar even on a 23- or 25-hour day. All counts
  // assume no further answers until the app sends another snapshot.
  const times=Array.from({length:7},(_,i)=>i?
    new Date(start.getFullYear(),start.getMonth(),start.getDate()+i).getTime():now);
  const due=times.map(()=>0),allDue=times.map(()=>0);
  let fresh=0;
  let future=state.events[state.events.length-1]?.time>now;
  for (const card of state.cards) {
    const selected=!state.homeDeck || card.deck===state.homeDeck;
    const kind=status(card);
    if (kind==='new' && selected) fresh++;
    if (card.familiarLearnedAt>now || card.familiarReviewedAt>now) future=true;
    if (kind!=='learning') continue;
    for (let i=times.length-1;i>=0;i--) {
      if (card.schedule.due>times[i]) break;
      allDue[i]++;
      if (selected) due[i]++;
    }
  }
  for (let i=0;i<times.length;i++) {
    // Re-read history for forecasts only after restoring records from a
    // device with a clock ahead of ours. Typically a rolling week suffices.
    const metrics=!i?today:future?daily(state,times[i]):null;
    const prior=days[i-1];
    const cursor=new Date(times[i]);
    const day=[cursor.getFullYear(),String(cursor.getMonth()+1).padStart(2,'0'),
      String(cursor.getDate()).padStart(2,'0')].join('-');
    const week=metrics?metrics.week.map(d=>d.learn+d.review):prior.week.slice(1).concat(0);
    const streak=metrics?metrics.streak:prior.learned+prior.reviewed?prior.streak:0;
    const allLearn=metrics?metrics.learn:Math.min(goal,today.fresh);
    // The daily goal and activity span every deck. Tappable queues are
    // limited to the home deck, just like the two learning modes.
    days.push({day,goal,learned:metrics?.count.learn??0,reviewed:metrics?.count.review??0,
      learn:Math.min(fresh,allLearn),due:due[i],allLearn,allDue:allDue[i],streak,week});
  }
  return {days,words:recentWords(state,round,now)};
}

// Never expose an upcoming question from the other, paused group.
function widgetRound(sessions) {
  const [current,...paused]=sessions;
  if (!paused.length) return current;
  const upcoming=paused.flatMap(r=>r.items.slice(r.position));
  return {...current,items:current.items.concat(upcoming)};
}

module.exports={widgetSnapshot,widgetRound};
