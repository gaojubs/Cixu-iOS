const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {readAppearance,wallpaperNames}=require('../src/appearance');
const {iconNames,iconKey,selectIcon}=require('../src/iconPolicy');

test('legacy combinations converge without losing the display, speech and haptic settings',()=>{
  for (const theme of ['meadow','backrooms','verdantia','scp']) {
    for (const material of Object.keys(iconNames)) {
      for (const scheme of ['dark','light','auto']) {
        const expected={scheme,haptics:'gentle',speak:true,voice:'gb'};
        const previous={...expected,theme,material};
        expected.wallpaper='ice';
        const result=readAppearance(previous);
        assert.deepEqual(result,expected);
        assert.deepEqual(readAppearance(result),result);
        assert.equal(previous.theme,theme);
      }
    }
  }
  for (const prefs of [null,{}, {scheme:'bad',haptics:false,voice:'unknown',speak:1}]) {
    assert.deepEqual(readAppearance(prefs),{wallpaper:'ice',scheme:'auto',haptics:'distinct',voice:'alba',speak:false});
  }
});

test('wallpapers round-trip independently and unsupported artwork falls back to ice',()=>{
  const prefs={scheme:'dark',haptics:'off',speak:true,voice:'us'};
  assert.deepEqual(Object.keys(wallpaperNames),['ice','tide','dawn','frost','iris']);
  for(const wallpaper of Object.keys(wallpaperNames)) {
    const previous={...prefs,wallpaper};
    assert.deepEqual(readAppearance({...previous,theme:'meadow',material:'woodcut'}),previous);
    assert.deepEqual(readAppearance(JSON.parse(JSON.stringify(previous))),previous);
  }
  for(const wallpaper of ['default','scp','constructor','__proto__',null,['tide'],{},true,0]) {
    assert.deepEqual(readAppearance({...prefs,wallpaper}),{...prefs,wallpaper:'ice'});
  }
});

test('native controls and tab labels use system symbols independently of the launcher icon',()=>{
  const src=file=>fs.readFileSync(require.resolve('../src/'+file),'utf8');
  const symbols=src('Symbols.ios.js');
  const names=new Set([...fs.readFileSync(require.resolve('sf-symbols-typescript/dist/index.d.ts'),'utf8')
    .matchAll(/\| '([^']+)'/g)].map(match=>match[1]));
  const tabs=symbols.match(/const tabs=\[(.+?)\]/)[1].replaceAll("'","").split(',');
  assert.equal(new Set(tabs).size,4);
  for (const name of tabs) assert.ok(names.has(name),name);
  assert.match(symbols,/<Image systemName=\{name\}/);
  assert.match(symbols,/<SymbolView name=\{name\}/);
  assert.doesNotMatch(src('DesktopIcons.ios.js'),/setOption/);
  assert.doesNotMatch(src('Navigation.ios.js'),/assetName|t\.material/);
  for (const file of ['ui.js','Apple.ios.js','Pages.js','NativeScreens.ios.js','Sheets.js','Symbols.ios.js']) {
    const source=src(file);
    assert.doesNotMatch(source,/assets\/pictures|MaterialControl|MaterialInk|SymbolPaths|materialStyle|MaterialSample|t\.(theme|material)\b/);
    for (const m of source.matchAll(/(?:systemName|systemImage|icon|name)="([\w.]+)"/g)) assert.ok(names.has(m[1]),file+': '+m[1]);
  }
});

test('five UIKit names and nil restore agree with the bridge and every change is read back',async()=>{
  const swift=fs.readFileSync(require.resolve('../modules/cixu-widgets/ios/CixuAppIconsModule.swift'),'utf8');
  let name='',changes=[];
  const ios={readIcon:async()=>({supported:'yes',current:name}),changeIcon:async v=>{changes.push(v); name=v;}};
  assert.equal(iconKey(''), 'classic');
  assert.equal(iconKey('Other'),undefined);
  for(const key of [...Object.keys(iconNames),'classic','classic']) {
    if(iconNames[key]) assert.ok(swift.includes('"'+iconNames[key]+'"'));
    assert.equal(await selectIcon(ios,key),key);
    assert.equal(iconKey(name),key);
  }
  assert.deepEqual(changes,[...Object.keys(iconNames).filter(x=>x!=='classic').map(x=>iconNames[x]),'']);
});

test('unavailable, refused or unconfirmed changes cannot create a false selection',async()=>{
  let changes=0;
  const ios={readIcon:async()=>({supported:'no',current:''}),changeIcon:async()=>{changes++;}};
  await assert.rejects(selectIcon(null,'plush'));
  await assert.rejects(selectIcon(ios,'toString'));
  await assert.rejects(selectIcon(ios,'plush'));
  assert.equal(changes,0);
  ios.readIcon=async()=>({supported:'yes',current:''});
  await assert.rejects(selectIcon(ios,'plush'),/confirm/);
  assert.equal(changes,1);
  ios.changeIcon=async()=>{throw Error('busy');};
  await assert.rejects(selectIcon(ios,'plush'),/busy/);
});

test('gradient stops use offsets that react-native-svg accepts on iOS',()=>{
  // ".65" parses in browsers but becomes 0 natively, cutting a hard edge
  // across the backdrop. Keep the leading zero.
  const source=fs.readFileSync(require.resolve('../src/GlassField.js'),'utf8');
  const offsets=[...source.matchAll(/offset="([^"]*)"/g)].map(m=>m[1]);
  assert.ok(offsets.length>20);
  for (const offset of offsets) assert.match(offset,/^\d+(?:\.\d+)?%?$/,offset);
});
