'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {gunzipSync}=require('node:zlib');
const Module=require('node:module');
const {cardPhonetic,ipa}=require('../src/ipa');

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
const {search,lookup,notebookEntry,phonetic,reading}=require('../src/dictionary');
Module._load=load;
const {read,shown,signs,inWords}=require('../src/transcription');

test('nearly every word of the search has a clean transcription',()=>{
  const wanted=new Set(db.prepare("SELECT word FROM words WHERE word NOT LIKE '% %'").all().map(row=>row.word.toLowerCase()));
  const found=new Map();
  let broken=0;
  for (const {payload} of db.prepare("SELECT payload FROM pages WHERE name LIKE 'e%'").all()) {
    for (const [word,raw] of JSON.parse(gunzipSync(payload).toString('utf8'))) {
      if (!raw) continue;
      const text=ipa(raw.replace('~','/'));
      if (raw[0]!=='~'&&!/^\/[ˈˌbdefhijklmnprstuvwzæðŋɑɒɔəɜɡɪʃʊʌʒθaː -]+\/$/.test(text)) broken++;
      if (raw[0]!=='~') found.set(word.toLowerCase(),text);
    }
  }
  const without=[...wanted].filter(word=>!found.has(word));
  assert.ok(broken<5,broken+' transcriptions have other signs');
  assert.ok(without.length<wanted.size*.025,without.length+' of '+wanted.size);
  for (const [word,text] of [['girlfriend','ˈɡɜːlfrend'],['online','ɒnˈlaɪn'],['permanently','ˈpɜːmənəntli'],['passengers','ˈpæsɪndʒəz'],['schedule','ˈʃedjuːl'],['rizz','rɪz']]) {
    assert.equal(found.get(word),'/'+text+'/');
  }
});

test('the words of the high-school list look like all others',()=>{
  const {cards}=require('../src/readingBook');
  const other=cards.filter(card=>cardPhonetic(card)!==card.phonetic.trim());
  assert.ok(other.length>700,other.length+' words');
  // Another letter, or a consonant that belongs behind the stress.
  const left=cards.filter(card=>/[ɹɛɐɚ]|^\/[^ˈˌaeiouæɑɒɔəɜɪʊʌ/]+[ˈˌ][aeiouæɑɒɔəɜɪʊʌ]/.test(cardPhonetic(card)));
  assert.deepEqual(left.map(card=>card.word),[]);
  for (const [word,text] of [['workshop','ˈwɜːkʃɒp'],['strip','strɪp'],['restore','rɪˈstɔː']])
    assert.equal(cardPhonetic(cards.find(card=>card.word===word)),'/'+text+'/');
  assert.equal(cardPhonetic({word:'zzyzxq',phonetic:' /ɹˈɛd/ '}),'/ɹˈɛd/');
  assert.equal(cardPhonetic({word:'strip'}),'');
});

test('a phrase shows how it is read, an uncertain guess does not',async()=>{
  for (const [asked,text] of [['lie in','laɪ ɪn'],['Lies in','laɪ ɪn'],['spill the tea','spɪl ðə tiː'],['in the end','ɪn ði end'],["what's up",'wɒts ʌp'],['cut me some slack','kʌt ˈsʌmbədi səm slæk']]) {
    const [first]=await search(asked);
    assert.equal(first.phonetic,'/'+text+'/',asked);
  }
  assert.equal(await phonetic('look for'),'/lʊk fɔː/');
  assert.equal(await phonetic('far enough'),'/fɑːr ɪˈnʌf/');
  assert.equal(await phonetic('zzyzxq'),'');
  const unsure=JSON.parse(gunzipSync(db.prepare("SELECT payload FROM pages WHERE name = 'e0100'").get().payload)).find(row=>row[1][0]==='~')[0];
  assert.match(await reading(unsure),/^~/);
  assert.equal((await lookup(unsure)).phonetic,'');
  assert.equal(await phonetic(unsure),'');
  assert.ok(signs(await read(unsure,reading)));
  assert.equal((await notebookEntry({word:'spill the tea',dictionary:true})).phonetic,'/spɪl ðə tiː/');
});

test('sentences are read the way they are spoken',async()=>{
  assert.equal(inWords('It cost $3.50 in 2015, about 12% more.').replace(/\s+/g,' '),'It cost three dollars fifty in twenty fifteen, about twelve percent more.');
  assert.equal(inWords('the 21st, 7:30, 1,250 and 1905').replace(/\s+/g,' ').trim(),'the twenty first, seven thirty, one thousand two hundred and fifty and nineteen oh five');
  assert.equal(inWords('$1 and £2.5 million').replace(/\s+/g,' '),'one dollar and two point five million pounds');
  assert.equal(inWords('in the 1990s').replace(/\s+/g,' ').trim(),'in the nineteen nineties');
  const say=async text=>(await read(text,reading)).map(word=>word.sound+word.stop).join(' ');
  assert.equal(await say('I have a lot of apples.'),'aɪ həv ə lɒt əv ˈæplz.');
  assert.equal(await say('Mr. Smith is here, isn\u2019t he?'),'ˈmɪstə smɪθ ɪz hɪə, ˈɪznt hi?');
  assert.equal(await say("The dog's owner slayed it"),'ðə dɒɡz ˈəʊnə sleɪd ɪt');
  assert.equal(await read('Xqzwvut was here',reading),null);
  const text=shown(await read('look after',reading));
  assert.equal(text,'/lʊk ˈɑːftə/');
});

test('the signs for the voice are those that it has learnt',()=>{
  // Taken from the table of the model, with a pause sign after each one.
  assert.deepEqual(signs([{sound:'ˈteɪbl',light:false,stop:''}]),[1,0,32,0,120,0,164,0,15,0,24,0,10,0,2]);
  // A single syllable is stressed too, unless it is a small word.
  assert.deepEqual(signs([{sound:'ðə',light:true,stop:''},{sound:'kæt',light:false,stop:'?'}]),[1,0,41,0,59,0,3,0,23,0,120,0,39,0,32,0,13,0,2]);
  assert.equal(signs(null),null);
});
