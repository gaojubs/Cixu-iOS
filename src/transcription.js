'use strict';

// How a phrase or a sentence is read, put together from the transcriptions of
// its words. The page shows it for phrases, and the voice speaks from it.
const vowel='(?:eɪ|aɪ|ɔɪ|aʊ|əʊ|ɪə|eə|ʊə|iː|uː|ɑː|ɔː|ɜː|[iueæɑɒɔəʌɪʊ])';
const startsOpen=new RegExp('^[ˈˌ]?'+vowel), endsOpen=/(?:ə|ɔː|ɑː|ɜː)$/;
const table=text=>new Map(text.split(' ').map(pair=>pair.split(':')));
// Inside a sentence these words are short. The last word of all keeps its full
// form: "look for" ends in fɔː, "for me" begins with fə.
const weak=table('a:ə an:ən the:ðə of:əv to:tə and:ənd for:fə from:frəm at:ət as:əz than:ðən but:bət can:kən was:wəz were:wə are:ə have:həv has:həz had:həd do:du does:dəz must:məst them:ðəm us:əs her:hə him:hɪm am:əm would:wəd should:ʃəd could:kəd some:səm');
const plain=table("a:ə an:æn the:ðə of:ɒv to:tuː and:ænd for:fɔː from:frɒm at:æt as:æz than:ðæn but:bʌt can:kæn was:wɒz were:wɜː are:ɑː have:hæv has:hæz had:hæd do:duː does:dʌz must:mʌst them:ðem us:ʌs her:hɜː him:hɪm am:æm would:wʊd should:ʃʊd could:kʊd some:sʌm i:aɪ you:ju he:hi she:ʃi we:wi they:ðeɪ me:mi it:ɪt its:ɪts my:maɪ your:jɔː his:hɪz our:aʊə their:ðeə this:ðɪs that:ðæt these:ðiːz those:ðəʊz is:ɪz be:bi been:biːn in:ɪn on:ɒn or:ɔː if:ɪf by:baɪ with:wɪð not:nɒt so:səʊ no:nəʊ sb:ˈsʌmbədi sth:ˈsʌmθɪŋ one's:wʌnz sb's:ˈsʌmbədiz live:lɪv mr:ˈmɪstə mrs:ˈmɪsɪz ms:mɪz dr:ˈdɒktə st:seɪnt etc:etˈsetərə ok:əʊˈkeɪ");
const small=new Set("a an the of to and for from at as than but can was were are have has had do does must them us her him am would should could some i you he she we they me it its my your his our their this that is be been in on or if by with so there it's i'm he's she's we're you're they're i've you've we've i'll you'll he'll she'll we'll they'll i'd he'd she'd".split(' '));
const letters=table('a:eɪ b:biː c:siː d:diː e:iː f:ef g:dʒiː h:eɪtʃ i:aɪ j:dʒeɪ k:keɪ l:el m:em n:en o:əʊ p:piː q:kjuː r:ɑː s:es t:tiː u:juː v:viː w:ˈdʌbəljuː x:eks y:waɪ z:zed');
const spelled=word=>[...word.toLowerCase()].map(c=>letters.get(c)).filter(Boolean).map((s,i,all)=>i===all.length-1?'ˈ'+s.replace('ˈ',''):s).join(' ');

const ones='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens='  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function counted(n) {
  if (n<20) return ones[n];
  if (n<100) return tens[Math.floor(n/10)]+(n%10?' '+ones[n%10]:'');
  if (n<1000) return ones[Math.floor(n/100)]+' hundred'+(n%100?' and '+counted(n%100):'');
  for (const [name,size] of Object.entries({billion:1e9,million:1e6,thousand:1e3})) if (n>=size) {
    return counted(Math.floor(n/size))+' '+name+(n%size?(n%size<100?' and ':' ')+counted(n%size):'');
  }
  return '';
}
const ordinals={one:'first',two:'second',three:'third',five:'fifth',eight:'eighth',nine:'ninth',twelve:'twelfth'};
const ordinal=n=>counted(n).replace(/[a-z]+$/,word=>ordinals[word]||word.replace(/y$/,'ie')+'th');
const year=n=>n%100===0?counted(n/100)+' hundred':counted(Math.floor(n/100))+(n%100<10?' oh ':' ')+counted(n%100);
const amount=text=>{
  const [whole,part]=text.replace(/,/g,'').split('.');
  return counted(+whole)+(part?' point '+[...part].map(digit=>ones[+digit]).join(' '):'');
};
const currencies={$:'dollar','£':'pound','€':'euro'};
function money(sign,text,more='') {
  const [whole,part]=text.split('.'), name=currencies[sign]+(amount(whole)==='one'&&!more?'':'s');
  if (part?.length!==2||more) return amount(text)+more+' '+name;
  return amount(whole)+' '+name+(+part?' '+counted(+part):'');
}
// Numbers and signs as they are read.
function inWords(text) {
  return text.replace(/[‘’]/g,"'").replace(/[“”"()[\]{}*_]/g,' ').replace(/\s*(?:—|–|…|\.{3}|--)\s*/g,', ').replace(/&/g,' and ').replace(/=|\+/g,' ')
    .replace(/([$£€])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)( (?:hundred|thousand|million|billion))?/g,(_,sign,n,more)=>money(sign,n,more))
    .replace(/\d{1,3}(?:,\d{3})+(?:\.\d+)?/g,amount)
    .replace(/(\d)\s*%/g,'$1 percent').replace(/\b(\d{1,2}):(\d\d)\b/g,(_,h,m)=>counted(+h)+(+m?' '+(m<10?'oh ':'')+counted(+m):' o\'clock'))
    .replace(/\b(1[1-9]\d\d|20[1-9]\d)(s?)\b/g,(_,n,s)=>s?year(+n).replace(/y$/,'ies').replace(/([^s])$/,'$1s'):year(+n))
    .replace(/\b(\d{1,9})(?:st|nd|rd|th)\b/g,(_,n)=>ordinal(+n)).replace(/\b(\d{1,2})0s\b/g,(_,n)=>counted(+n*10).replace(/y$/,'ies'))
    .replace(/\d+\.\d+/g,amount)
    .replace(/\d{1,12}/g,n=>' '+(n.length>1&&n[0]==='0'?[...n].map(digit=>ones[+digit]).join(' '):counted(+n))+' ');
}

const past=sound=>/[td]$/.test(sound)?'ɪd':/[pkfθsʃ]$/.test(sound)?'t':'d';
const going=sound=>/(?:ə|ɔː|ɑː|ɜː|eə|ɪə|ʊə)$/.test(sound)?'rɪŋ':'ɪŋ';
const plural=sound=>/(?:[szʃʒ])$/.test(sound)?'ɪz':/[ptkfθ]$/.test(sound)?'s':'z';
/** @type {[string, string[], (sound: string) => string][]} */
const endings=[["'ll",[''],()=>'əl'],["'ve",[''],()=>'əv'],["'d",[''],()=>'d'],['ies',['y','ie'],plural],['es',['','e'],plural],['s',[''],plural],['ied',['y'],past],['ed',['','e'],past],['ing',['','e'],going]];
// Joined on by one rule: "John's", "co-worker", "BBC".
async function wordSound(word,find) {
  const key=word.toLowerCase();
  if (plain.has(key)) return plain.get(key);
  if (/^[A-Z]{2,4}$/.test(word)&&!/[AEIOU]/.test(word)) return spelled(word);
  const own=await find(key);
  if (own) return own;
  if (key.endsWith("'s")) {
    const base=await wordSound(word.slice(0,-2),find);
    return base&&base+plural(base);
  }
  if (key.endsWith("'")) return wordSound(word.slice(0,-1),find);
  if (key.includes('-')) {
    const parts=[];
    for (const part of word.split('-').filter(Boolean)) parts.push(await wordSound(part,find));
    return parts.every(Boolean)?parts.join(' '):'';
  }
  if (key.length===1) return letters.get(key)||'';
  if (/^[A-Z]{2,5}$/.test(word)||/^[bcdfghjklmnpqrstvwxz]{2,5}$/.test(key)) return spelled(word);
  // "slayed", "selfies", "doomscrolling"
  for (const [ending,tails,add] of endings) {
    if (!key.endsWith(ending)) continue;
    const stem=key.slice(0,-ending.length);
    for (const base of [...tails.map(tail=>stem+tail),stem.slice(-1)===stem.slice(-2,-1)?stem.slice(0,-1):''].filter(base=>base.length>2)) {
      const sound=(plain.get(base)||await find(base)).replace(/\/$/,'');
      if (sound) return sound+add(sound);
    }
  }
  return '';
}

// [{sound, light, stop}], or null when a word in it is unknown.
async function read(text,find) {
  const words=inWords(String(text??'')).match(/[A-Za-z\u00c0-\u024f][A-Za-z\u00c0-\u024f'-]*|[.,!?;:]+/g)||[], out=[];
  for (const word of words) {
    if (/^[.,!?;:]/.test(word)) {
      // "Mr. Smith" does not end there.
      if (out.length&&!(word==='.'&&/^(?:mr|mrs|ms|dr|st)$/.test(out.at(-1).word))) out.at(-1).stop=/[?!]/.exec(word)?.[0]||word[0].replace(':',',').replace(';',',');
      continue;
    }
    const key=word.toLowerCase().replace(/^'+|'+$/g,'');
    if (!key) continue;
    const sound=await wordSound(word.replace(/^'+|'+$/g,''),find);
    if (!sound) return null;
    out.push({word:key,sound:sound.replace(/[~/]/g,''),unsure:sound.includes('~'),light:small.has(key),stop:''});
  }
  out.forEach((item,i)=>{
    const next=out[i+1];
    if (next&&!item.stop&&weak.has(item.word)) item.sound=weak.get(item.word);
    if (!next||item.stop) return;
    if (startsOpen.test(next.sound)) {
      if (item.word==='the') item.sound='ði';
      else if (item.word==='to') item.sound='tu';
      // "far away": the r is only heard before a vowel.
      else if (/re?$/.test(item.word)&&endsOpen.test(item.sound)) item.sound+='r';
    }
  });
  return out;
}

const shown=words=>words?.length&&words.length<8&&!words.some(item=>item.unsure)?'/'+words.map(item=>item.sound).join(' ')+'/':'';

// The signs that the voice has learnt, as numbers: a stress stands directly
// before its vowel, and every sign is followed by a pause sign.
const numbers=table("e:61 r:88 a:14 b:15 d:17 f:19 h:20 i:21 j:22 k:23 l:24 m:25 n:26 p:28 s:31 t:32 u:33 v:34 w:35 z:38 æ:39 ð:41 ŋ:44 ɑ:51 ɒ:52 ɔ:54 ə:59 ɜ:62 ɡ:66 ɪ:74 ʃ:96 ʊ:100 ʌ:102 ʒ:108 ˈ:120 ˌ:121 ː:122 θ:126 aɪ:161 aʊ:162 ɔɪ:163 eɪ:164 ,:8 .:10 !:4 ?:13");
const stressed=new RegExp('([ˈˌ])((?:(?!'+vowel+')[^ˈˌ ])*)','g');
function signs(words) {
  if (!words?.length) return null;
  const out=[1,0];
  const add=n=>out.push(n,0);
  words.forEach(({sound,light,stop},i)=>{
    if (i) add(3);
    for (let part of sound.split(' ')) {
      if (!/[ˈˌ]/.test(part)&&!light) part='ˈ'+part;
      for (const [sign] of part.replace(stressed,'$2$1').matchAll(/eə|eɪ|aɪ|aʊ|ɔɪ|./gu)) {
        if (sign==='eə') {add(18);add(59);}
        else if (numbers.has(sign)) add(+numbers.get(sign));
      }
    }
    if (stop) add(+numbers.get(stop));
  });
  if (!words.at(-1).stop) add(10);
  out.push(2);
  return out;
}

module.exports={read,shown,signs,inWords};
