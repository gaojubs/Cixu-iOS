const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {readAppearance,wallpaperNames}=require('../src/appearance');

test('legacy combinations converge without losing the display, speech and haptic settings',()=>{
  for (const theme of ['meadow','backrooms','verdantia','scp']) {
    for (const material of ['classic','plush','woodcut','midnight']) {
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
  assert.doesNotMatch(src('Navigation.ios.js'),/assetName|t\.material/);
  for (const file of ['ui.js','Apple.ios.js','Pages.js','NativeScreens.ios.js','Sheets.js','Symbols.ios.js']) {
    const source=src(file);
    assert.doesNotMatch(source,/assets\/pictures|MaterialControl|MaterialInk|SymbolPaths|materialStyle|MaterialSample|t\.(theme|material)\b/);
    for (const m of source.matchAll(/(?:systemName|systemImage|icon|name)="([\w.]+)"/g)) assert.ok(names.has(m[1]),file+': '+m[1]);
  }
});

test('every wallpaper has a tall picture and a soft one for day and night',()=>{
  const source=fs.readFileSync(require.resolve('../src/wallpapers.js'),'utf8');
  for (const id of Object.keys(wallpaperNames)) for (const kind of ['tall','day','night']) {
    const file='../assets/wallpapers/'+id+'-'+kind+'.webp';
    assert.ok(source.includes("require('"+file+"')"),file);
    assert.ok(fs.statSync(require.resolve(file)).size>1000,file);
  }
});
