'use strict';

const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {gunzipSync}=require('node:zlib');
const Module=require('node:module');
const {initialState,reduce,queue,daily,backupOf,validateBackup,hydrate,standing}=require('../src/model');
const {beginSession,refreshSessions,comesToday}=require('../src/studyPlan');
const {decks,waiting,deckCounts,isExamDeck}=require('../src/decks');
const {libraryIndex}=require('../src/libraryData');
const {wordOfDay,dailyCard}=require('../src/dailyWord');
const {ipa}=require('../src/ipa');
const {slips}=require('../src/fuzzy');
const book=require('../src/readingBook');

const db=new DatabaseSync(require.resolve('../assets/dictionary.db'),{readOnly:true});
after(()=>db.close());
const readPage=db.prepare('SELECT payload FROM pages WHERE name=?');
const original=Module._load;
Module._load=function(request,...args) {
  if (request==='./dictionaryDb') return {openDictionary:async()=>({
    manifest:JSON.parse(db.prepare('SELECT manifest FROM catalog').get().manifest),
    read:async name=>JSON.parse(gunzipSync(readPage.get(name).payload).toString('utf8')),
    all:async(sql,params)=>db.prepare(sql).all(...params),
  })};
  return original.call(this,request,...args);
};
const {search,deckCards,studyExamples,lookup}=require('../src/dictionary');
Module._load=original;
const now=new Date(2026,11,23,9).getTime();
const exams=decks.filter(({name})=>isExamDeck(name));
async function withDecks(state,list=exams) {
  for (const {id,name} of list) state=reduce(state,{type:'addDeck',deck:name,cards:await deckCards(id)},now);
  return state;
}

test('every exam list has the promised size, one entry per word, and what a card needs',async()=>{
  assert.deepEqual(exams.map(deck=>deck.id),['ielts','toefl','gre','tem8']);
  for (const {id,count} of exams) {
    const cards=await deckCards(id);
    assert.equal(cards.length,count,id);
    assert.equal(new Set(cards.map(c=>c.word.toLowerCase())).size,count);
    assert.equal(new Set(cards.map(c=>c.id)).size,count);
    for (const card of cards) {
      assert.ok(card.word.trim()&&/[\u3400-\u9fff]/.test(card.meaning),id+' '+card.word);
      assert.ok(!card.phonetic||/^\/[^/]+\/$/.test(card.phonetic),card.word+' '+card.phonetic);
    }
    const silent=cards.filter(card=>!card.phonetic).length;
    assert.ok(silent<count*.02,id+' without pronunciation: '+silent);
    const shown=cards.filter(card=>studyExamples({...card,deck:decks.find(d=>d.id===id).name}).length).length;
    assert.ok(shown>count*.15,id+' with sentences: '+shown);
  }
});
test('adding a list selects it, keeps the high-school words, and does nothing twice',async()=>{
  const start=initialState(now);
  assert.deepEqual(waiting(start.cards).map(deck=>deck.id),['ielts','toefl','gre','tem8']);
  const [ielts]=exams,cards=await deckCards('ielts');
  const state=reduce(start,{type:'addDeck',deck:ielts.name,cards},now);
  assert.equal(state.homeDeck,ielts.name);
  assert.equal(deckCounts(state.cards).get(book.deck),book.count);
  assert.equal(deckCounts(state.cards).get(ielts.name),ielts.count);
  assert.deepEqual(waiting(state.cards).map(deck=>deck.id),['toefl','gre','tem8']);
  assert.deepEqual(queue(state,'learn',ielts.name,now).map(c=>c.word),cards.slice(0,20).map(c=>c.word));
  assert.deepEqual(queue(state,'learn','',now).map(c=>c.word),book.studyOrder.slice(0,20));
  const again=reduce(state,{type:'addDeck',deck:ielts.name,cards},now+1);
  assert.equal(again.cards,state.cards);
  assert.throws(()=>reduce(start,{type:'addDeck',deck:'空',cards:[]}));
  // A word that the person has put into a list of the same name stays theirs.
  const own=reduce(start,{type:'import',deck:ielts.name,cards:[{word:cards[3].word,meaning:'我的释义'}]},now);
  const merged=reduce(own,{type:'addDeck',deck:ielts.name,cards},now+2);
  assert.equal(merged.cards.filter(c=>c.deck===ielts.name&&c.word===cards[3].word).length,1);
  assert.equal(deckCounts(merged.cards).get(ielts.name),ielts.count);
});
test('the order of study survives a backup and a restart',async()=>{
  let state=await withDecks(initialState(now));
  const [ielts]=exams;
  state=reduce(state,{type:'homeDeck',deck:ielts.name},now);
  const [first]=queue(state,'learn',ielts.name,now);
  state=reduce(state,{type:'rate',id:first.id,grade:3},now+5);
  const restored=validateBackup(JSON.parse(JSON.stringify(backupOf(state))));
  assert.equal(restored.cards.length,state.cards.length);
  const before=queue(state,'learn',ielts.name,now+6).map(c=>c.id);
  assert.deepEqual(queue({...state,...restored},'learn',ielts.name,now+6).map(c=>c.id),before);
  assert.deepEqual(queue(hydrate(state),'learn',ielts.name,now+6).map(c=>c.id),before);
});
test('removing a list takes its records and unfinished group, nothing else, and it can come back',async()=>{
  const [ielts,toefl]=exams;
  let state=await withDecks(initialState(now),[ielts,toefl]);
  state=reduce(state,{type:'homeDeck',deck:ielts.name},now);
  let sessions=beginSession(state,[],'learn',now);
  const learned=sessions[0].items[0].id;
  state=reduce(state,{type:'rate',id:learned,grade:3},now);
  const kept=queue(state,'learn',book.deck,now)[0];
  state=reduce(state,{type:'rate',id:kept.id,grade:3},now);
  state=reduce(state,{type:'homeDeck',deck:book.deck},now);
  sessions=refreshSessions(beginSession(state,sessions,'learn',now),state,{type:'homeDeck'},now);
  assert.equal(sessions.length,2);
  state=reduce(state,{type:'homeDeck',deck:ielts.name},now);
  const action={type:'removeDeck',deck:ielts.name};
  const removed=reduce(state,action,now);
  assert.equal(removed.homeDeck,book.deck);
  assert.ok(!removed.cards.some(c=>c.deck===ielts.name));
  assert.deepEqual(removed.events.map(e=>e.cardId),[kept.id]);
  assert.deepEqual(refreshSessions(sessions,removed,action,now).map(r=>r.deck),[book.deck]);
  assert.equal(daily(removed,now).count.learn,1);
  validateBackup(backupOf(removed));
  assert.throws(()=>reduce(removed,action,now));
  const back=reduce(removed,{type:'addDeck',deck:ielts.name,cards:await deckCards('ielts')},now);
  assert.equal(back.cards.find(c=>c.id===learned).schedule,null);
  // The list for high school is one of them.
  const without=reduce(removed,{type:'removeDeck',deck:book.deck},now);
  assert.equal(without.homeDeck,toefl.name);
  const again=reduce(without,{type:'addDeck',deck:book.deck,cards:await deckCards('gaokao')},now);
  assert.equal(deckCounts(again.cards).get(book.deck),book.count);
  assert.deepEqual(queue(again,'learn',book.deck,now).map(c=>c.word),book.studyOrder.slice(0,20));
});
test('a word of several lists is found once, with the record that was worked on',async()=>{
  let state=await withDecks(initialState(now));
  const shared=state.cards.filter(c=>c.word==='abandon');
  assert.ok(shared.length>1);
  assert.equal((await search('abandon',state.cards)).filter(c=>c.word==='abandon').length,1);
  const last=shared.at(-1);
  state=reduce(state,{type:'rate',id:last.id,grade:3},now);
  const [found]=await search('abandon',state.cards);
  assert.equal(found.id,last.id);
  assert.equal((await lookup('abandon',state.cards)).id,last.id);
  assert.equal((await search('放弃',state.cards)).filter(c=>c.word==='abandon').length,1);
  state=reduce(state,{type:'import',deck:'我的',cards:[{word:'abandon',meaning:'v. 丢下'}]},now);
  assert.deepEqual((await search('abandon',state.cards)).filter(c=>c.word==='abandon').map(c=>c.deck),['我的',last.deck]);
});

test('a Chinese term finds other names for the same thing, the closest first',async()=>{
  const {cards}=initialState(now);
  const words=async text=>(await search(text,cards)).map(card=>card.word);
  for (const text of ['橘','橘子','桔子','橙子']) assert.equal((await words(text))[0],'orange',text);
  assert.ok((await words('橘')).includes('tangerine'));
  for (const [text,word] of Object.entries({大象:'elephant',妈妈:'mother',快乐的:'happy',鸡蛋:'egg',酒店:'hotel',环保:'environmentalist'})) {
    assert.ok((await words(text)).slice(0,5).includes(word),text);
  }
  const [orange]=await search('橙子',cards);
  assert.match(orange.meaning,/橙子/);
  assert.deepEqual(await words('鑫淼焱垚'),[]);
});
test('a slip of the pen still finds the word, and a correct word stays first',async()=>{
  const words=async text=>(await search(text,[])).map(card=>card.word);
  for (const [text,word] of Object.entries({recieve:'receive',enviroment:'environment',fotography:'photography',
    definately:'definitely',tommorow:'tomorrow',nowledge:'knowledge',seperate:'separate',beatiful:'beautiful'})) {
    assert.ok((await words(text)).slice(0,3).includes(word),text+': '+(await words(text)).slice(0,5));
  }
  assert.equal((await words('orange'))[0],'orange');
  assert.ok((await words('believed')).slice(0,2).includes('believe'));
  assert.ok(slips('recieve','receive',1)<slips('recieve','relieve',1));
  assert.equal(slips('cat','dog',1),Infinity);
});
test('the library finds related meanings and misspelt words too',async()=>{
  const state=await withDecks(initialState(now),[exams[1]]);
  const select=libraryIndex(state.cards,exams[1].name);
  const fruit=libraryIndex(reduce(state,{type:'import',deck:'水果',cards:[
    {word:'citrus',meaning:'n. 柑橘属果树'},{word:'orange',meaning:'n. 柑桔，桔子；橙色'},{word:'plum',meaning:'n. 李子'}]},now).cards,'水果');
  assert.deepEqual(fruit('all','橘子').map(c=>c.word),['orange','citrus']);
  assert.match(select('all','快乐的')[0].meaning,/快乐的/);
  assert.equal(select('all','accomodate')[0].word,'accommodate');
  assert.ok(select('all','photo').every(c=>/photo/i.test(c.word+c.meaning)));
  assert.equal(select('all',''),select('all',' '));
});

test('the word of the day comes from a built-in list, stays all day and differs between people',async()=>{
  const words=require('../assets/daily-words.json');
  const known=new Set(book.cards.map(c=>c.word.toLowerCase()));
  for (const {id} of exams) for (const {word} of await deckCards(id)) known.add(word.toLowerCase());
  assert.ok(words.length>=300);
  assert.equal(new Set(words.map(row=>row[0])).size,words.length);
  for (const [word,phonetic,gloss,en,zh] of words) {
    assert.ok(known.has(word.toLowerCase()),word);
    assert.match(phonetic,/^\/[^/]+\/$/);
    assert.ok(gloss&&/[\u3400-\u9fff]/.test(gloss)&&/[\u3400-\u9fff]/.test(zh)&&en.length<=60,word);
  }
  const morning=wordOfDay(null,now,()=>.25);
  assert.equal(wordOfDay(JSON.parse(JSON.stringify(morning)),now+3.6e6).word,morning.word);
  assert.equal(dailyCard(morning.word).examples.length,1);
  // Another phone, or the same one opened at another time.
  const others=Array.from({length:40},(_,i)=>wordOfDay(null,now,()=>i/40).word);
  assert.ok(new Set(others).size>30);
  const later=Array.from({length:40},(_,i)=>wordOfDay({salt:morning.salt},now+i*977).word);
  assert.ok(new Set(later).size>30);
  // Nothing comes back for more than half a year, across a restart as well.
  let saved=morning;
  const seen=[saved.word];
  for (let day=1;day<200;day++) {
    saved=JSON.parse(JSON.stringify(wordOfDay(saved,now+day*864e5+day*60007)));
    seen.push(saved.word);
  }
  assert.equal(new Set(seen).size,seen.length);
  // Damaged or old data gives a new word instead of an error.
  for (const value of [undefined,{},{day:new Date(now).toDateString(),word:'gone'},{seen:'x',salt:'y'}]) {
    assert.ok(dailyCard(wordOfDay(value,now).word).phonetic);
  }
});
test('one tap puts the word of the day among the next words, wherever it was before',()=>{
  const start=initialState(now),home=start.homeDeck;
  const learn=(state,word='ephemeral',deck=state.homeDeck||'我的词库')=>
    reduce(state,{type:'learnNext',deck,card:{...dailyCard('ephemeral'),word}},now+1);
  assert.equal(standing(start,'ephemeral').kind,'open');
  const added=learn(start),card=added.cards.at(-1);
  assert.equal(added.cards.length,start.cards.length+1);
  assert.equal(card.deck,home);
  assert.equal(card.examples[0].en,card.example);
  assert.equal(queue(added,'learn',home,now+2)[0].id,card.id);
  assert.equal(standing(added,'ephemeral').kind,'next');
  assert.equal(learn(added),added);           // A second tap.
  // A word far down in the list comes to the front. It is not added twice.
  const far=start.cards.at(-1),front=learn(start,far.word.toUpperCase());
  assert.equal(front.cards.length,start.cards.length);
  assert.equal(queue(front,'learn',home,now+2)[0].id,far.id);
  assert.equal(validateBackup(backupOf(front)).cards.find(c=>c.id===far.id).inNotebook,true);
  // Another list has it as well, but is not the one being studied.
  const other=reduce(reduce(start,{type:'import',deck:'别的',cards:[{word:'ephemeral',meaning:'短暂的'}]},now),{type:'homeDeck',deck:home},now);
  assert.equal(standing(other,'ephemeral').kind,'open');
  const both=learn(other);
  assert.equal(both.cards.filter(c=>c.word==='ephemeral').length,2);
  assert.equal(queue(both,'learn',home,now+2)[0].deck,home);
  // The copy that waits already counts, whichever comes first in the library.
  const joined=reduce(both,{type:'homeDeck',deck:''},now);
  assert.equal(standing(joined,'ephemeral').kind,'next');
  assert.equal(standing(joined,'ephemeral').card.deck,home);
  assert.equal(learn(joined),joined);
  // With all lists together, the one that is there is enough.
  const all=learn(reduce(other,{type:'homeDeck',deck:''},now));
  assert.equal(all.cards.length,other.cards.length);
  assert.equal(queue(all,'learn','',now+2)[0].deck,'别的');
  // What was learned once, in whatever list, stays as it is.
  const rated=reduce(other,{type:'rate',id:other.cards.find(c=>c.deck==='别的').id,grade:3},now+1);
  assert.equal(standing(rated,'ephemeral').kind,'learned');
  assert.equal(learn(rated),rated);
  const known=reduce(added,{type:'familiar',id:card.id,value:true},now+1);
  assert.equal(standing(known,'ephemeral').kind,'learned');
  assert.throws(()=>learn(start,''));
  // Today, unless the words of today or a group left halfway leave no room.
  assert.equal(comesToday(added,[],card.id,now+2),true);
  const small=reduce(start,{type:'settings',settings:{...start.settings,goal:5}},now);
  const groups=beginSession(small,[],'learn',now+1);
  const late=learn(small),id=late.cards.at(-1).id;
  assert.equal(comesToday(late,[],id,now+2),true);
  assert.equal(comesToday(late,refreshSessions(groups,late,{type:'learnNext',card:{word:'ephemeral'}},now+2),id,now+2),false);
});
test('pronunciations of the dictionary look like those of the word lists',()=>{
  assert.equal(ipa("i'femәrәl"),'/ɪˈfemərəl/');
  assert.equal(ipa("'kɔzmɔs"),'/ˈkɒzmɒs/');
  assert.equal(ipa("'stɒ:ri"),'/ˈstɔːri/');
  assert.equal(ipa("sә'rajndiŋz"),'/səˈraʊndɪŋz/');
  assert.equal(ipa("'vɒiidʒ"),'/ˈvɔɪɪdʒ/');
  assert.equal(ipa('/wɜːd/'),'/wɜːd/');
  assert.equal(ipa(''),'');
});
