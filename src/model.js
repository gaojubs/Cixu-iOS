'use strict';

// The iOS queue uses four fixed intervals. Only v1 backup import needs the
// original Android validator and its memory-state schema.
require('../shared/importer');
const book = require('./readingBook');
const {upgradeReading} = require('./readingUpgrade');
const {cardsOf,existingWord,isNotebookWord,normalize} = require('./exampleWords');
const importer = globalThis.WordImporter;
const defaults = {goal:20,readingEdition:book.edition};
const intervals = [1,3,7,14];
const rank = new Map((book.studyOrder || []).map((word,index) => [word.toLowerCase(),index+1]));

let sequence = 0;
function identifier() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  // IDs distinguish local records only. Hermes may not supply Web Crypto.
  sequence++;
  return Date.now().toString(36) + '-' + sequence.toString(36) + '-' + Math.random().toString(36).slice(2);
}

function fields(input, deck) {
  if (typeof input?.word !== 'string' || !input.word.trim() ||
      typeof input.meaning !== 'string' || !input.meaning.trim()) throw new Error('请填写单词和释义。');
  if (typeof deck !== 'string' || !deck.trim()) throw new Error('请填写词库名。');
  if ((input.phonetic != null && typeof input.phonetic !== 'string') ||
      (input.example != null && typeof input.example !== 'string')) throw new Error('音标和例句须为文本。');
  const result = {
    word:input.word.trim(),meaning:input.meaning.trim(),deck:deck.trim(),
    phonetic:input.phonetic?.trim() || '',example:input.example?.trim() || '',
  };
  if (input.examples != null) {
    result.examples = importer.normalizeExamples(input.examples);
    if (!result.example) result.example = result.examples[0]?.en || '';
  }
  return result;
}

function initialState(now = Date.now()) {
  if (!book.deck || !book.cards?.length || book.cards.length !== book.count) throw new Error('内置高考词库数据不完整。');
  const cards = book.cards.map(row => ({
    ...fields(row,book.deck),id:row.id, created:now, schedule:null,
  }));
  return {revision:1,cards,events:[],settings:{...defaults},homeDeck:book.deck};
}

function dayKey(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}

function status(card) {
  if (card.familiar) return 'familiar';
  if (card.graduatedAt != null) return 'graduated';
  return card.schedule ? 'learning' : 'new';
}

function daily(state, now = Date.now(), days = 7) {
  const totals = new Map();
  // Neighbouring records mostly share a day. Look the date up once per day,
  // not once per answer of a whole year.
  let from = 1, to = 0, today;
  function record(time, first) {
    if (time > now) return;
    if (time < from || time >= to) {
      const date = new Date(time), key = dayKey(date);
      // Where summer time starts at midnight, a day begins at one o'clock.
      from = date.setHours(0,0,0,0);
      to = date.setHours(24,0,0,0);
      today = totals.get(key);
      if (!today) totals.set(key,today = {learn:0,review:0});
    }
    today[first ? 'learn' : 'review']++;
  }
  for (const event of state.events) record(event.time,event.first);
  let due = 0, fresh = 0;
  for (const card of state.cards) {
    const kind = status(card);
    if (kind === 'familiar' && card.familiarLearnedAt != null) record(card.familiarLearnedAt,true);
    if (kind === 'familiar' && card.familiarReviewedAt != null) record(card.familiarReviewedAt,false);
    if (kind === 'new') fresh++;
    if (kind === 'learning' && card.schedule.due <= now) due++;
  }
  const cursor = new Date(now);
  cursor.setHours(12,0,0,0);
  const count = totals.get(dayKey(cursor)) || {learn:0,review:0};
  let streak = 0;
  if (!totals.has(dayKey(cursor))) cursor.setDate(cursor.getDate()-1);
  while (totals.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate()-1);
  }
  const week = [];
  cursor.setTime(now);
  cursor.setHours(12,0,0,0);
  for (let i=0; i<days; i++) {
    const day = dayKey(cursor);
    week.unshift({day,...(totals.get(day) || {learn:0,review:0})});
    cursor.setDate(cursor.getDate()-1);
  }
  const learn = Math.min(fresh,Math.max(0,state.settings.goal-count.learn));
  return {count, fresh, learn, due, week, streak};
}

function queue(state, mode = 'learn', deck = '', now = Date.now()) {
  const candidates = state.cards.filter(card => (!deck || card.deck === deck) && !card.familiar && card.graduatedAt == null);
  if (mode === 'review') {
    return candidates.filter(card => card.schedule?.due != null && card.schedule.due <= now)
      .sort((a,b) => a.schedule.due-b.schedule.due);
  }
  const available = daily(state,now).learn;
  if (!available) return [];
  let fresh = candidates.filter(card => !card.schedule);
  // The other lists of the app are in their order of study already.
  if (fresh.some(card => card.deck === book.deck)) {
    fresh = fresh.map(card => ({card,order:card.deck === book.deck && rank.get(card.word.toLowerCase()) || Number.MAX_SAFE_INTEGER}))
      .sort((a,b) => a.order-b.order).map(entry => entry.card);
  }
  // Both quick-add paths share the same new-word slots and daily goal.
  if (fresh.some(isNotebookWord)) {
    fresh.sort((a,b)=>Number(isNotebookWord(b))-Number(isNotebookWord(a)) ||
      (isNotebookWord(a) ? a.created-b.created : 0));
  }
  return fresh.slice(0,available);
}

function compareEvents(a,b) {
  return a.time-b.time || Number(b.first)-Number(a.first) ||
    (a.before?.reps || 0)-(b.before?.reps || 0) || a.id.localeCompare(b.id);
}
function markedEntry(card) {
  const time=card.familiarLearnedAt??card.familiarReviewedAt;
  if (!card.familiar || time==null) return null;
  return {id:card.familiarMark,cardId:card.id,time,grade:0,marked:true,first:card.familiarLearnedAt!=null};
}
function history(state) {
  const entries = state.events.slice();
  for (const card of state.cards) {
    const marked = markedEntry(card);
    if (marked) entries.push(marked);
  }
  return entries.sort((a,b) => compareEvents(b,a));
}
function getLatest(state, id) {
  const card = state.cards.find(row => row.id === id);
  if (!card) return null;
  const mark = markedEntry(card);
  if (mark) return mark;
  for (let i=state.events.length-1; i>=0; i--) {
    if (state.events[i].cardId === id) return state.events[i];
  }
  return null;
}

// Local calendar dates keep the next question available from the start of
// that day, including across daylight-saving transitions.
function advance(before, grade, time) {
  if (grade !== 1 && grade !== 3) throw new Error('请选择「不认识」或「认识」。');
  const level = grade === 1 ? 0 : (before?.level ?? 0) + 1;
  let due = null;
  // A miss resets the interval, never the day's progress. Optional recall
  // at the end of a group is independent of this next scheduled review.
  if (level <= intervals.length) {
    const local = new Date(time);
    local.setDate(local.getDate()+(level===0 ? 1 : intervals[level-1]));
    due = local.setHours(0,0,0,0);
  }
  return {kind:'steps',level:Math.min(level,intervals.length),due,
    reps:(before?.reps || 0)+1,lastReview:time};
}

function preview(state, card, now = Date.now()) {
  const time = Math.max(now,card.schedule?.lastReview ?? now);
  return {1:advance(card.schedule,1,time),3:advance(card.schedule,3,time)};
}

function withSchedule(card,schedule) {
  const next = {...card,schedule};
  if (schedule && schedule.due == null) next.graduatedAt = schedule.lastReview;
  else delete next.graduatedAt;
  return next;
}

function importedSchedule(before,time,due) {
  return {kind:'steps',level:0,due,reps:(before?.reps || 0)+1,lastReview:time};
}

function updateCard(state, card, events = state.events) {
  return {...state,cards:state.cards.map(old => old.id === card.id ? card : old),events};
}
function resume(card) {
  const {familiar,familiarMark,familiarLearnedAt,familiarReviewedAt,...rest} = card;
  return rest;
}
function rate(state, card, grade, now) {
  if (card.familiar) throw new Error('请先将熟词恢复学习。');
  if (card.graduatedAt != null) throw new Error('这个词已完成练习。');
  const time = Math.max(now,card.schedule?.lastReview ?? now);
  const schedule = advance(card.schedule,grade,time);
  const event = {id:identifier(),cardId:card.id,time,grade,first:!card.schedule,before:card.schedule};
  const events = state.events.concat(event);
  if (events.length > 1 && compareEvents(events[events.length-2],event)>0) events.sort(compareEvents);
  return updateCard(state,withSchedule(card,schedule),events);
}

function stale() {
  return Object.assign(new Error('学习记录已变动，请重新打开后再试。'),{code:'STALE_REVIEW'});
}

// A past correction replays only the suffix of that word. Unchanged imported
// ratings preserve their original dates and never award an iOS graduation.
function correct(state, card, action) {
  const {type,eventId,grade} = action;
  const undo = type === 'undo';
  if (card.familiar && (eventId === card.familiarMark || (undo && eventId == null))) {
    if (undo) return updateCard(state,resume(card));
    const time=card.familiarLearnedAt??card.familiarReviewedAt;
    if (time != null) {
      // Correcting an earlier miss may have graduated the underlying word.
      // This action edits an existing later mark, not a new practice attempt.
      const prior=resume(card);
      delete prior.graduatedAt;
      return rate(state,prior,grade,time);
    }
    throw stale();
  }
  const rows = state.events.filter(e => e.cardId === card.id);
  const index = eventId == null ? rows.length-1 : rows.findIndex(e => e.id === eventId);
  if (index < 0) throw stale();
  if (!undo && rows[index].grade === grade && !rows[index].legacy) return state;
  let schedule = rows[index].before;
  const replacements = new Map();
  for (let i=index; i<rows.length; i++) {
    const row = rows[i];
    if (i === index && undo) continue;
    const updated = {...row,before:schedule,first:!schedule};
    if (i === index) {
      updated.grade = grade;
      delete updated.legacy;
      delete updated.legacyDue;
    }
    schedule = updated.legacy ? importedSchedule(schedule,updated.time,updated.legacyDue)
      : advance(schedule,updated.grade,updated.time);
    replacements.set(row.id,updated);
  }
  const events = state.events.filter(e => !(undo && e.id === rows[index].id))
    .map(e => replacements.get(e.id) || e);
  const corrected=withSchedule(card,schedule);
  if (!schedule && corrected.familiarReviewedAt!=null) {
    corrected.familiarLearnedAt=corrected.familiarReviewedAt;
    delete corrected.familiarReviewedAt;
  }
  return updateCard(state,corrected,events);
}

function settingsFrom(settings) {
  if (!Number.isInteger(settings?.goal) || settings.goal < 1 || settings.goal > 200) {
    throw new Error('每日新词数应为 1 至 200 之间的整数。');
  }
  const {goal,readingEdition} = settings;
  return Number.isSafeInteger(readingEdition) && readingEdition>0 ? {goal,readingEdition} : {goal};
}

function backupOf(state) {
  const {cards,events,settings,homeDeck} = state;
  return {format:'lexiloop-backup',version:2,cards,events,settings,homeDeck};
}

function convertAndroid(data) {
  // This reads existing records only. No new score uses the old scheduler.
  require('../shared/scheduler');
  require('../shared/storage');
  const cards = Array.isArray(data.cards) ? data.cards.map(card =>
    card?.familiar && !(typeof card.familiarMark === 'string' && card.familiarMark)
      ? {...card,familiarMark:identifier()} : card) : data.cards;
  const checked = globalThis.Store.validateBackup({...data,cards});
  const active = new Map(checked.cards.map(card => [card.id,card]));
  const following = new Map();
  const events = checked.events.sort(compareEvents);
  // An older export may omit a "before" field. In that case only the time of
  // the next actual review is known. Restore the exact current due in all cases.
  for (let i=events.length-1; i>=0; i--) {
    const item = events[i], next = following.get(item.cardId);
    item.legacyDue = next ? next.before?.due ?? next.time : active.get(item.cardId).schedule.due;
    following.set(item.cardId,item);
  }
  const latest = new Map();
  const converted = events.map(({id,cardId,time,grade,legacyDue}) => {
    const before = latest.get(cardId) || null;
    latest.set(cardId,importedSchedule(before,time,legacyDue));
    return {id,cardId,time,grade,first:before == null,before,legacy:true,legacyDue};
  });
  return backupOf({
    cards:checked.cards.map(card => ({...card,schedule:latest.get(card.id) || null})),
    events:converted,settings:settingsFrom(checked.settings),homeDeck:data.homeDeck,
  });
}

function timestamp(value) {
  return Number.isSafeInteger(value) && Math.abs(value) <= 8.64e15;
}
function validId(value) {
  return typeof value === 'string' && !!value.trim();
}
function checkSchedule(schedule) {
  if (schedule === null) return null;
  if (schedule?.kind !== 'steps' || !Number.isInteger(schedule.level) ||
      schedule.level < 0 || schedule.level > intervals.length ||
      !Number.isSafeInteger(schedule.reps) || schedule.reps < 1 || schedule.level > schedule.reps ||
      !timestamp(schedule.lastReview) ||
      !(schedule.due === null ? schedule.level === intervals.length && schedule.reps > intervals.length :
        timestamp(schedule.due) && schedule.due >= schedule.lastReview)) {
    throw new Error('备份中的练习进度无效。');
  }
  const {level,due,reps,lastReview} = schedule;
  return {kind:'steps',level,due,reps,lastReview};
}

// Whether a card certainly belongs after another. Rows of one list have the
// same letters, then eight digits.
const follows = (a,b) => a.created < b.created || a.created === b.created && a.id < b.id &&
  a.id.length === b.id.length && /^\d{8}$/.test(b.id.slice(-8)) && a.id.startsWith(b.id.slice(0,-8));

function validateBackup(input) {
  if (input?.format !== 'lexiloop-backup' || ![1,2].includes(input.version)) {
    throw new Error('请选择词序导出的完整备份。');
  }
  const data = input.version === 1 ? convertAndroid(input) : input;
  if (!Array.isArray(data.cards) || !Array.isArray(data.events)) throw new Error('备份缺少词条或学习记录。');
  const settings = settingsFrom(data.settings);
  const words = new Map(), latest = new Map(), eventIds = new Set();
  // An undo finds a mark by its id, so no two records may share one.
  const marks = new Set(data.events.map(row => row?.id));
  const cards = data.cards.map(row => {
    const clean = fields(row,row?.deck);
    const key = clean.word.toLowerCase();
    let taken = words.get(clean.deck);
    if (!taken) words.set(clean.deck,taken = new Set());
    if (!validId(row.id) || latest.has(row.id) || taken.has(key) || !timestamp(row.created)) {
      throw new Error('备份中的词条编号、单词或创建日期无效。');
    }
    taken.add(key);
    latest.set(row.id,null);
    const card = withSchedule({...clean,id:row.id,created:row.created},checkSchedule(row.schedule));
    if (row.fromExample === true) card.fromExample=true;
    if (row.inNotebook === true) card.inNotebook=true;
    if (card.graduatedAt !== row.graduatedAt) throw new Error('备份中的毕业时间无效。');
    if (row.familiar != null && typeof row.familiar !== 'boolean') throw new Error('熟词标记无效。');
    if (row.familiar) {
      card.familiar = true;
      card.familiarMark = validId(row.familiarMark) && !marks.has(row.familiarMark) ? row.familiarMark : identifier();
      marks.add(card.familiarMark);
    }
    if (row.familiarLearnedAt != null) {
      if (!row.familiar || row.schedule || !timestamp(row.familiarLearnedAt)) throw new Error('熟词的首次学习时间无效。');
      card.familiarLearnedAt = row.familiarLearnedAt;
    }
    if (row.familiarReviewedAt != null) {
      if (!row.familiar || !row.schedule || !timestamp(row.familiarReviewedAt) ||
          row.familiarReviewedAt<row.schedule.lastReview) throw new Error('熟词的复习时间无效。');
      card.familiarReviewedAt=row.familiarReviewedAt;
    }
    return card;
  });
  const events = data.events.map(row => {
    if (!validId(row?.id) || eventIds.has(row.id) || !latest.has(row.cardId) ||
        !timestamp(row.time) || typeof row.first !== 'boolean' ||
        (row.legacy != null && typeof row.legacy !== 'boolean') ||
        !(row.legacy ? [1,2,3,4] : [1,3]).includes(row.grade)) {
      throw new Error('备份中的评分、日期或词条编号无效。');
    }
    eventIds.add(row.id);
    const {id,cardId,time,grade,first} = row;
    const event = {id,cardId,time,grade,first,before:checkSchedule(row.before)};
    if (row.legacy) {
      if (!timestamp(row.legacyDue) || row.legacyDue < row.time) throw new Error('导入的练习日期无效。');
      event.legacy = true;
      event.legacyDue = row.legacyDue;
    }
    return event;
  }).sort(compareEvents);
  for (const event of events) {
    const prev = latest.get(event.cardId), before = event.before;
    if (event.first !== !prev || event.first !== !before ||
        (prev && (prev.time !== before.lastReview || prev.reps !== before.reps || prev.time > event.time))) {
      throw new Error('练习记录无法对应到原来的练习进度。');
    }
    latest.set(event.cardId,{time:event.time,reps:(prev?.reps || 0)+1});
  }
  for (const card of cards) {
    const final = latest.get(card.id);
    if ((final?.reps || 0) !== (card.schedule?.reps || 0) || final?.time !== card.schedule?.lastReview) {
      throw new Error('“'+card.word+'”的练习进度和记录不一致。');
    }
  }
  // The rows are nearly always in order already. Asking the system to compare
  // the names of 25,000 of them takes longer than everything above.
  if (cards.some((card,i) => i && !follows(cards[i-1],card))) cards.sort((a,b) => a.created-b.created || a.id.localeCompare(b.id));
  const homeDeck = typeof data.homeDeck === 'string' ? data.homeDeck : undefined;
  return backupOf({cards,events,settings,homeDeck});
}

function hydrate(snapshot) {
  const checked = validateBackup(backupOf(snapshot));
  const {cards,events,settings,homeDeck} = checked;
  return {cards,events,settings,homeDeck:homeDeck ?? '',revision:snapshot.revision};
}

function importWords(state, action, now) {
  const deck = action.deck?.trim();
  if (!deck || !Array.isArray(action.cards) || !action.cards.length) throw new Error('请填写词库名并选择有效词条。');
  const known = new Set(state.cards.filter(c => c.deck === deck).map(c => c.word.toLowerCase()));
  const batch = identifier(), additions = [];
  for (const item of action.cards) {
    const row = fields(item,deck), key = row.word.toLowerCase();
    if (known.has(key)) continue;
    known.add(key);
    const id = batch + '-' + String(additions.length).padStart(8,'0');
    additions.push({...row,id,created:now,schedule:null});
  }
  if (!additions.length) return state;
  return {...state,cards:state.cards.concat(additions),homeDeck:deck};
}

// A list that comes with the app. Its rows keep their numbers, so the order of
// study survives a backup, and choosing it twice adds nothing twice.
function addDeck(state,action,now) {
  const deck=action.deck?.trim();
  if (!deck || !Array.isArray(action.cards) || !action.cards.length) throw new Error('这个词库暂时无法打开。');
  const ids=new Set(),words=new Set();
  for (const card of state.cards) {
    ids.add(card.id);
    if (card.deck===deck) words.add(card.word.toLowerCase());
  }
  const additions=[];
  for (const row of action.cards) {
    const key=row.word.toLowerCase();
    if (!validId(row.id) || ids.has(row.id) || words.has(key)) continue;
    ids.add(row.id);
    words.add(key);
    additions.push({...fields(row,deck),id:row.id,created:now,schedule:null});
  }
  if (!additions.length && !words.size) throw new Error('这个词库暂时无法打开。');
  return {...state,cards:additions.length?state.cards.concat(additions):state.cards,homeDeck:deck};
}
function removeDeck(state,{deck}) {
  const gone=new Set();
  const cards=state.cards.filter(card=>card.deck!==deck||!gone.add(card.id));
  if (!gone.size) throw new Error('词库已不存在。');
  return {...state,cards,events:state.events.filter(event=>!gone.has(event.cardId)),
    homeDeck:state.homeDeck===deck?cards[0]?.deck||'':state.homeDeck};
}

// Only a newly created, untouched card carries this mark. It is deliberately
// non-enumerable: copying a card for an edit/grade, backing it up, or reading
// SQLite cannot transfer the right to undo to another instance.
const searchAddition=Symbol('search addition');
function canUndoSearchAdd(session,card,token) {
  const mark=card?.[searchAddition];
  return !!mark && mark.session===session && mark.token===normalize(token) &&
    card.inNotebook===true && status(card)==='new' && !card.familiarMark &&
    card.familiarLearnedAt==null;
}

// Where the word of the day stands: 'open' to be chosen, 'next' among the first
// new words of the list being studied, or 'learned' before in whatever list.
function standing({cards,homeDeck},word) {
  const own=cardsOf(cards,word);
  if (own.some(card=>status(card)!=='new')) return {kind:'learned'};
  const mine=own.filter(({deck})=>!homeDeck||deck===homeDeck);
  const card=mine.find(isNotebookWord)||mine[0];
  return {kind:card&&isNotebookWord(card)?'next':'open',card};
}
// One tap on the word of the day. If it waits somewhere in the list already, it
// only comes to the front.
function learnNext(state,action,now) {
  const row=fields(action.card,action.deck);
  const {kind,card}=standing(state,row.word);
  if (kind!=='open') return state;
  return card?updateCard(state,{...card,inNotebook:true}):
    {...state,cards:state.cards.concat({...row,id:identifier(),created:now,schedule:null,inNotebook:true})};
}

function change(state, action, now) {
  if (action.type==='upgradeReading') return upgradeReading(state,action.protectedIds,now);
  if (action.type === 'addFromExample'||action.type === 'addFromSearch') {
    const row=fields(action.card,action.deck);
    if (existingWord(state.cards,row.word,action.token,action.deck)) return state;
    const origin=action.type==='addFromExample'?{fromExample:true}:{inNotebook:true};
    const card={...row,id:identifier(),created:now,schedule:null,...origin};
    if (action.type==='addFromSearch' && action.session && normalize(action.token)) {
      Object.defineProperty(card,searchAddition,{value:{session:action.session,token:normalize(action.token)}});
    }
    return {...state,cards:state.cards.concat(card)};
  }
  if (action.type==='learnNext') return learnNext(state,action,now);
  if (action.type==='undoSearchAdd') {
    const {card,session,token}=action;
    if (!canUndoSearchAdd(session,card,token) || !state.cards.includes(card) ||
        state.events.some(event=>event.cardId===card.id)) return state;
    // No word-based delete, no rewriting history, and no fallthrough to
    // the general delete action even if the incoming request is stale.
    return {...state,cards:state.cards.filter(row=>row!==card)};
  }
  if (action.type === 'settings') {
    return {...state,settings:settingsFrom({...state.settings,...action.settings})};
  }
  if (action.type === 'homeDeck') {
    if (typeof action.deck !== 'string' || (action.deck && !state.cards.some(c => c.deck === action.deck))) {
      throw new Error('词库已不存在。');
    }
    return {...state,homeDeck:action.deck};
  }
  if (action.type === 'import') return importWords(state,action,now);
  if (action.type === 'addDeck') return addDeck(state,action,now);
  if (action.type === 'removeDeck') return removeDeck(state,action);
  if (action.type === 'restore') {
    const data = validateBackup(action.backup);
    return upgradeReading({cards:data.cards,events:data.events,settings:data.settings,homeDeck:data.homeDeck ?? state.homeDeck},[],now);
  }
  const id = action.id ?? action.card?.id;
  const card = state.cards.find(c => c.id === id);
  if (!card) throw new Error('该词条已被删除。');
  switch (action.type) {
    case 'rate': return rate(state,card,action.grade,now);
    case 'undo':
    case 'regrade': return correct(state,card,action);
    case 'familiar': {
      if (typeof action.value !== 'boolean') throw new Error('熟词状态无效。');
      // Marking a revealed card replaces just its pending answer. Keeping the
      // pre-answer snapshot lets both "上一词" and a later unmark resume it.
      const pending = action.replaceEventId == null ? null : getLatest(state,id);
      if (action.replaceEventId != null && (!action.value || !action.learning || card.familiar ||
          pending?.id !== action.replaceEventId || pending.legacy)) throw stale();
      if (!!card.familiar === action.value) return state;
      if (!action.value) return updateCard(state,resume(card));
      const before = pending ? withSchedule(card,pending.before) : card;
      const marked = {...before,familiar:true,familiarMark:identifier()};
      if (action.learning && !before.schedule) marked.familiarLearnedAt = pending?.time ?? now;
      if (action.learning && before.schedule) marked.familiarReviewedAt = pending?.time ?? Math.max(now,before.schedule.lastReview);
      const events = pending ? state.events.filter(event => event.id !== pending.id) : state.events;
      return updateCard(state,marked,events);
    }
    case 'reset':
      return updateCard(state,withSchedule(resume(card),null),state.events.filter(e => e.cardId !== id));
    case 'due': {
      if (status(card) !== 'learning') throw new Error('仅学习中的词可以提前复习。');
      return updateCard(state,{...card,schedule:{...card.schedule,due:Math.max(now,card.schedule.lastReview)}});
    }
    case 'delete':
      return {...state,cards:state.cards.filter(c => c.id !== id),events:state.events.filter(e => e.cardId !== id)};
    case 'edit': {
      const next = fields({...card,...action.card},action.card.deck ?? card.deck);
      const wordKey = next.word.toLowerCase();
      if (state.cards.some(c => c.id !== id && c.deck === next.deck && c.word.toLowerCase() === wordKey)) {
        throw new Error('这个词库已有相同的单词。');
      }
      return updateCard(state,{...card,...next});
    }
    default: throw new Error('未知的学习操作。');
  }
}

function reduce(state, action, now = Date.now()) {
  if (action.expectedRevision != null && action.expectedRevision !== state.revision) throw stale();
  const next = change(state,action,now);
  if (next === state) return state;
  const homeDeck = next.homeDeck && next.cards.some(c => c.deck === next.homeDeck) ? next.homeDeck : '';
  return {...next,homeDeck,revision:state.revision + 1};
}

module.exports = {initialState, reduce, queue, preview, daily, history, getLatest, status, validateBackup, backupOf, hydrate,canUndoSearchAdd,standing};
