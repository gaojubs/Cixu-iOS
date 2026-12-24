'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {libraryIndex,previewMeaning,libraryContentHeight}=require('../src/libraryData');
const {initialState,reduce,status}=require('../src/model');
const {normalize,inLibraryFilter}=require('../src/exampleWords');

test('library keeps array identity on idle refreshes and finds every original match',()=>{
  const state=initialState();
  const index=libraryIndex(state.cards,state.homeDeck);
  assert.equal(index('all',''),state.cards);
  assert.equal(index('new','  '),state.cards);
  for(const filter of ['all','new','learning','graduated','familiar','notebook']){
    const active=index(filter,'');
    assert.equal(index(filter,''),active);
    for(const value of ['  DeP  ','调查','concrete','混凝土','化合物','解释','train','没这个单词']){
      const q=normalize(value);
      const reference=state.cards.filter(c=>inLibraryFilter(c,filter,status)&&
        (normalize(c.word).includes(q)||c.meaning.toLowerCase().includes(q)));
      // The closest word comes first, and some that only look like it follow.
      const found=index(filter,value);
      for(const card of reference) assert.ok(found.includes(card),value+' '+card.word);
      assert.equal(new Set(found).size,found.length);
      assert.equal(index(filter,value).map(c=>c.id).join(),found.map(c=>c.id).join());
    }
  }
});
test('cached filters respect a new collection, personal decks, undo, and edits',()=>{
  const original=initialState();
  const id=original.cards[0].id;
  const marked=reduce(original,{type:'familiar',id,value:true});
  const withExtra=reduce(marked,{type:'addFromSearch',deck:'旅行',token:'café',card:{word:'café',meaning:'n. 咖啡馆'}});
  const select=libraryIndex(withExtra.cards,'');
  assert.deepEqual(select('familiar','').map(c=>c.id),[id]);
  assert.equal(select('notebook','CAFE')[0].word,'café');
  assert.equal(libraryIndex(withExtra.cards,original.homeDeck)('notebook','').length,0);
  const personal=libraryIndex(withExtra.cards,'旅行');
  assert.equal(personal('all','').length,1);
  const edit=reduce(withExtra,{type:'edit',card:{id:withExtra.cards.at(-1).id,meaning:'n. 街角小店'}});
  assert.equal(libraryIndex(edit.cards,'旅行')('notebook','咖啡馆').length,0);
  assert.equal(personal('all','咖啡馆').length,1);
  const undo=reduce(marked,{type:'familiar',id,value:false});
  assert.equal(libraryIndex(undo.cards,'')('familiar','').length,0);
  const rated=reduce(undo,{type:'rate',id,grade:3});
  assert.deepEqual(libraryIndex(rated.cards,'')('learning','').map(c=>c.id),[id]);
});
test('gloss previews stay one line while search retains all senses; estimated content excludes row padding',()=>{
  const card={word:'example',meaning:'n. 一例\r\nv. 第二义',deck:'测试'};
  assert.equal(previewMeaning(card.meaning),'n. 一例');
  assert.equal(libraryIndex([card],'测试')('all','第二义')[0],card);
  assert.equal(libraryContentHeight(1),53);
  assert.ok(libraryContentHeight(2)>=92);
  assert.equal(libraryContentHeight(.8),53);
});

test('slang and phrases are explained, also for a word that a list only knows in its first sense',async()=>{
  const {spokenMeaning,spokenExample}=require('../src/spoken');
  const entries=require('../assets/spoken.json');
  const slay={word:'slay',meaning:'v. 杀害，残杀',deck:'GRE'};
  assert.equal(spokenMeaning(slay).meaning,slay.meaning);
  assert.match(spokenMeaning(slay).note,/^\[俚\] v\. 惊艳全场/);
  assert.deepEqual(spokenMeaning({word:'no cap',meaning:'[俚] 不骗你，说真的'}),{meaning:'',note:'[俚] 不骗你，说真的'});
  assert.deepEqual(spokenMeaning({word:'orange',meaning:'n. 橙子'}),{meaning:'n. 橙子',note:''});
  assert.ok(spokenExample('Slay').zh);
  assert.equal(spokenExample('constructor'),null);
  for (const [word,[meaning,en,zh]] of Object.entries(entries)) assert.ok(meaning&&word===word.toLowerCase()&&Boolean(en)===Boolean(zh),word);
});
