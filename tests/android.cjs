'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {compileModsAsync,withPlugins}=require('expo/config-plugins');
const policy=require('../src/feedbackPolicy');

const root=path.resolve(__dirname,'..'), own=path.join(root,'modules/cixu-widgets');
const kotlin=path.join(own,'android/src/main/java');
const read=(...names)=>fs.readFileSync(path.join(...names),'utf8');
const all=(text,pattern)=>[...text.matchAll(pattern)].map(match=>match[1]);

test('the app asks for nothing that it does not use and never plays in the background',async t=>{
  const {expo}=structuredClone(require('../app.json'));
  for (const name of ['RECORD_AUDIO','READ_EXTERNAL_STORAGE','WRITE_EXTERNAL_STORAGE','SYSTEM_ALERT_WINDOW',
    'FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK']) {
    assert.ok(expo.android.blockedPermissions.includes('android.permission.'+name),name);
  }
  // Expo makes the changes of the last plugin first. Ours has to come after those
  // of expo-audio, which adds a service for playing in the background.
  const names=expo.plugins.map(plugin=>[plugin].flat()[0]), at=names.indexOf('./modules/cixu-widgets/withAndroid.js');
  assert.ok(at>=0&&at<names.indexOf('expo-audio'));
  const projectRoot=fs.mkdtempSync(path.join(os.tmpdir(),'cixu-android-'));
  t.after(()=>fs.rmSync(projectRoot,{recursive:true,force:true}));
  execFileSync('tar',['-xf',path.join(root,'node_modules/expo/template.tgz'),'-C',projectRoot,'--strip-components=1','package/android']);
  expo._internal={projectRoot:root};
  await compileModsAsync(withPlugins(expo,expo.plugins),{projectRoot,platforms:['android']});
  const manifest=read(projectRoot,'android/app/src/main/AndroidManifest.xml');
  // The permission shows that expo-audio has made its changes.
  assert.match(manifest,/android\.permission\.MODIFY_AUDIO_SETTINGS/);
  assert.doesNotMatch(manifest,/<service/);
  // The backup of the phone has room for the words and the progress, but not
  // for the dictionary as well.
  const [,folder]=read(root,'src/dictionaryDb.native.js').match(/Directory\(Paths\.document, '([\w-]+)'\)/);
  const rules=all(manifest,/android:(?:fullBackupContent|dataExtractionRules)="@xml\/(\w+)"/g);
  assert.equal(rules.length,2);
  for (const name of rules) {
    assert.ok(read(projectRoot,'android/app/src/main/res/xml',name+'.xml').includes('<exclude domain="file" path="'+folder+'/"/>'),name);
  }
  // The models are read right out of the package. The libraries say nothing
  // about the computer that they were built on.
  const build=read(projectRoot,'android/app/build.gradle');
  assert.match(build,/^android\.androidResources\.noCompress 'onnx', 'bin'$/m);
  assert.match(build,/cppFlags\('-fmacro-prefix-map='/);
});

test('the native modules have the names and functions that the app asks for',()=>{
  const modules=new Map(require('../modules/cixu-widgets/expo-module.config.json').android.modules.map(name=>{
    const source=read(kotlin,name.replaceAll('.','/')+'.kt'), dot=name.lastIndexOf('.');
    assert.match(source,new RegExp('^package '+name.slice(0,dot)+'$','m'));
    assert.match(source,new RegExp('^class '+name.slice(dot+1)+' : Module\\(\\)','m'));
    // The names of the functions, each with the number of its parameters.
    const functions=Array.from(source.matchAll(/Function\("(\w+)"\)(?: Coroutine)? \{(?:(.*?)->)?/g),
      ([,called,parameters=''])=>[called,all(parameters,/(\w+): (?!Promise\b)/g).length]);
    return [all(source,/\bName\("(\w+)"\)/g)[0],new Map(functions)];
  }));
  const asked=[];
  for (const file of fs.readdirSync(path.join(root,'src')).filter(name=>/\.(native|android)\.js$/.test(name))) {
    const source=read(root,'src',file);
    for (const [,variable,name] of source.matchAll(/(\w+) ?= ?requireOptionalNativeModule\('(\w+)'\)/g)) {
      asked.push(name);
      const calls=[...source.matchAll(new RegExp('\\b'+variable+'\\??\\.(\\w+)\\(([^()]*)\\)','g'))];
      assert.ok(calls.length,file+' does nothing with '+name);
      for (const [text,called,given] of calls) {
        assert.equal(modules.get(name)?.get(called),given.split(',').filter(x=>x.trim()).length,file+': '+text);
      }
    }
  }
  assert.deepEqual(asked.sort(),[...modules.keys()].sort());
});

test('ONNX Runtime finds its models, reports nothing to anybody and is named in the notices',()=>{
  const [provider='']=read(own,'android/src/main/AndroidManifest.xml').match(/<provider[^>]*"ai\.onnxruntime\.TelemetryInitializer"[^>]*>/)||[];
  assert.match(provider,/tools:node="remove"/);
  const folder=path.join(kotlin,'expo/modules/cixu'), gradle=read(own,'android/build.gradle');
  const files=all(fs.readdirSync(folder).map(name=>read(folder,name)).join('\n'),/"(?:cixu\/)?(\w+\.(?:onnx|bin|txt))"/g);
  assert.deepEqual(files.sort(),['Meaning.onnx','Sound.onnx','Text.onnx','characters.txt','meaning.bin']);
  for (const name of files) {
    if (name.endsWith('.onnx')) assert.ok(fs.statSync(path.join(own,'android/src/main/assets/cixu',name)).size>1e7,name);
    else {
      // Gradle takes them from the folder of the iPhone.
      assert.ok(gradle.includes("'"+name+"'"),name);
      assert.ok(fs.statSync(path.join(own,'ios/Meaning',name)).size>1e4,name);
    }
  }
  const [version]=all(gradle,/onnxruntime-android:([\d.]+)'/g);
  for (const name of ['THIRD_PARTY_NOTICES.md','assets/notices.json']) assert.ok(read(root,name).includes('ONNX Runtime '+version),name);
});

// src/feedback.android.js on a phone that only writes down what it is asked for.
function phone(version) {
  const taps=[];
  let now=0;
  const parts={
    'react-native':{AppState:{currentState:'active'},Platform:{Version:version}},
    'expo-haptics':{performAndroidHapticsAsync:async kind=>{taps.push(kind);}},
    './feedbackPolicy':policy,
  };
  const source=read(root,'src/feedback.android.js').replace(/^import (.+) from (.+);$/gm,'const $1=require($2);').replace(/^export /gm,'');
  const run=new Function('require','performance',source+'\nreturn {feedback,setFeedbackMode};');
  return {...run(name=>parts[name],{now:()=>now+=1000}),taps};
}

test('every pulse has a tap that the phone knows, on old versions of Android too',()=>{
  // expo-haptics refuses a tap that came with a later version of Android.
  const codes={BASE:1,O_MR1:27,R:30,UPSIDE_DOWN_CAKE:34}, since=new Map();
  const library=read(root,'node_modules/expo-haptics/android/src/main/java/expo/modules/haptics/arguments/HapticsTypes.kt');
  for (const [,names,code] of library.matchAll(/([A-Z_, ]+) ->\s+Build\.VERSION_CODES\.(\w+)/g)) {
    for (const name of names.trim().split(', ')) since.set(name.toLowerCase().replaceAll('_','-'),codes[code]);
  }
  const events=all(read(root,'src/feedbackPolicy.js'),/^  (\w+): +\[/gm);
  assert.ok(events.includes('select')&&events.includes('complete'));
  for (const version of [24,29,30,36]) {
    const {feedback,setFeedbackMode,taps}=phone(version);
    let now=0,pulses=0;
    const pulse=async()=>{pulses++;};
    const other=policy.createFeedback({selectionAsync:pulse,impactAsync:pulse,notificationAsync:pulse},()=>true,()=>now+=1000);
    for (const {id} of policy.modes) {
      setFeedbackMode(id);
      other.configure(id);
      for (const event of events) {
        feedback(event);
        other.play(event);
        assert.equal(taps.length,pulses,id+' '+event);
        if (pulses) assert.ok(since.get(taps.at(-1))<=version,'Android API '+version+', '+id+' '+event+': '+taps.at(-1));
      }
    }
    assert.ok(pulses>events.length);
  }
});

// A file of src as Android runs it, with these parts of the phone.
function android(file,parts) {
  const module={exports:{}};
  new Function('require','module',read(root,'src',file))(name=>parts[name],module);
  return module.exports;
}

test('a file comes straight out of the package, and one that was saved leaves no copy behind',async()=>{
  const asked=[];
  const {packed}=android('packed.android.js',{
    expo:{requireOptionalNativeModule:()=>({extract:async(...given)=>{asked.push(given);return 5;}})},
    'expo-asset':{Asset:{fromModule:uri=>({uri})}},
  });
  // While developing, the files are on the computer.
  assert.equal(packed('http://localhost:8081/assets/?unstable_path=.%2Fassets/Alba.db'),null);
  for (const uri of ['assets_alba','file:///android_res/raw/assets_alba.db']) {
    assert.equal(await packed(uri)({uri:'file:///new'},7,5),5);
    await packed(uri)({uri:'file:///new'});
    assert.deepEqual(asked.splice(0),[['assets_alba',7,5,'file:///new'],['assets_alba',0,0,'file:///new']]);
  }
  const gone=[];
  class File {
    constructor(uri) {this.uri=uri;}
    delete() {gone.push(this.uri);}
  }
  const {save}=android('save.android.js',{
    expo:{requireOptionalNativeModule:()=>({save:async name=>{if (name==='full') throw new Error(name);return name==='saved';}})},
    'expo-file-system':{File},
  });
  assert.equal(await save('saved','a.json','application/json'),true);
  assert.equal(await save('left','a.json','application/json'),false);
  await assert.rejects(save('full','a.json','application/json'),/没有保存成功/);
  assert.deepEqual(gone,['saved','left','full']);
});
