'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const xcode=require('xcode');
const {installTarget}=require('../widgets/withWidgets');

const projectRoot=path.resolve(__dirname,'..');
function createProject(t) {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cixu-native-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const platformProjectRoot=path.join(temp,'ios');
  fs.mkdirSync(platformProjectRoot);
  const projectName='HelloWorld';
  const pbx=path.join(platformProjectRoot,'project.pbxproj');
  const template=path.join(projectRoot,'node_modules/expo/template.tgz');
  fs.writeFileSync(pbx,execFileSync('tar',['-xOf',template,'package/ios/HelloWorld.xcodeproj/project.pbxproj']));
  const catalog=path.join(platformProjectRoot,projectName,'Images.xcassets');
  fs.mkdirSync(path.join(catalog,'AppIcon.appiconset'),{recursive:true});
  const project=xcode.project(pbx);
  project.parseSync();
  return {platformProjectRoot,projectName,pbx,catalog,project};
}

test('the app has one icon on the home screen and nothing that changes it',()=>{
  const {plugins}=require('../app.json').expo;
  assert.ok(!plugins.some(plugin=>/icons/i.test(plugin)));
  assert.deepEqual(require('../modules/cixu-widgets/expo-module.config.json').apple.modules.filter(name=>/icon/i.test(name)),[]);
  for (const file of fs.readdirSync(path.join(projectRoot,'src'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(projectRoot,'src',file),'utf8'),/桌面图标|CixuAppIcons/,file);
  }
});

test('WidgetKit embeds offline samples without any image files',t=>{
  const {platformProjectRoot,pbx,project}=createProject(t);
  for (const file of ['widgets/CixuWidgets.swift','widgets/WidgetViews.swift',
                     'modules/cixu-widgets/ios/SharedWidgetFile.swift']) {
    const destination=path.resolve(platformProjectRoot,'..',file);
    fs.mkdirSync(path.dirname(destination),{recursive:true});
    fs.copyFileSync(path.join(projectRoot,file),destination);
  }
  installTarget(project,require('../app.json').expo,platformProjectRoot);
  fs.writeFileSync(pbx,project.writeSync());
  const parsed=xcode.project(pbx);
  parsed.parseSync();
  const objects=parsed.hash.project.objects;
  const {target}=parsed.getTarget('com.apple.product-type.app-extension');
  const phases=target.buildPhases.map(({value})=>objects.PBXResourcesBuildPhase[value]).filter(Boolean);
  assert.equal(phases.length,1);
  const resources=phases[0].files.map(({value})=>{
    const ref=objects.PBXBuildFile[value].fileRef;
    return objects.PBXFileReference[ref].path.replaceAll('"','');
  });
  assert.deepEqual(resources,['CixuWidgetSamples.json']);
  const samples=JSON.parse(fs.readFileSync(path.join(platformProjectRoot,resources[0]),'utf8'));
  assert.ok(samples.length>=12);
  const words=new Map(require('../src/readingBook').cards.map(card=>[card.id,card.word]));
  for (const sample of samples) assert.equal(sample.word,words.get(sample.id));
});
