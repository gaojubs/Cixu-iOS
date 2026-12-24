'use strict';
const {normalizedMode}=require('./feedbackPolicy');

const wallpaperNames=Object.freeze({ice:'冰蓝',tide:'潮汐',dawn:'朝霞',frost:'雪岭',iris:'流光'});

// Keep appearance preferences independent from icon names and the study store.
function readAppearance(input) {
  const v=input||{};
  return {
    wallpaper:typeof v.wallpaper==='string'&&Object.hasOwn(wallpaperNames,v.wallpaper)?v.wallpaper:'ice',
    scheme:['light','dark','auto'].includes(v.scheme)?v.scheme:'auto',
    haptics:normalizedMode(v.haptics),
    speak:v.speak===true,
    voice:['alba','us','gb'].includes(v.voice)?v.voice:'alba',
  };
}

// Every wallpaper brings its colours: green water, a red dawn, a violet ribbon.
// First by day, then at night. They are chosen on the pictures themselves
// (scripts/build-wallpapers.py), so text can be read on any part of them. The
// veil is what lies between the text of the home page and its picture. It has
// the tone of the soft picture, so the pages look like one place.
const themes={
  ice:[{veil:'#e0eaff',paper:'#e4eef9',panel:'#ebf4fc',raised:'#fafdff',ink:'#0f1d2b',muted:'#405061',accent:'#0058ba',buttonInk:'#ffffff'},
    {veil:'#0c1a38',paper:'#1c2937',panel:'#253341',raised:'#3b4958',ink:'#f5faff',muted:'#c6d4e4',accent:'#8bceff',buttonInk:'#0f2336'}],
  tide:[{veil:'#e1fbec',paper:'#e3f1eb',panel:'#eaf5f1',raised:'#fafdfc',ink:'#0b201a',muted:'#3e544c',accent:'#006b4a',buttonInk:'#ffffff'},
    {veil:'#183a2c',paper:'#192c26',panel:'#233630',raised:'#394d46',ink:'#f4fbf8',muted:'#c4d8d1',accent:'#7edcb6',buttonInk:'#0a281f'}],
  dawn:[{veil:'#ffe4e1',paper:'#f6eae8',panel:'#faf0ee',raised:'#fffcfb',ink:'#261715',muted:'#5c4947',accent:'#ad2529',buttonInk:'#ffffff'},
    {veil:'#43242a',paper:'#322321',panel:'#3d2d2b',raised:'#544341',ink:'#fef7f7',muted:'#dfcecb',accent:'#ffada5',buttonInk:'#301b19'}],
  frost:[{veil:'#e0ebfd',paper:'#e8ecf9',panel:'#eff2fc',raised:'#fbfcff',ink:'#161b2b',muted:'#484e61',accent:'#3551bb',buttonInk:'#ffffff'},
    {veil:'#21314d',paper:'#222736',panel:'#2c3141',raised:'#424758',ink:'#f7f9ff',muted:'#ccd2e4',accent:'#afc4ff',buttonInk:'#1b2036'}],
  iris:[{veil:'#efe3fd',paper:'#efeaf6',panel:'#f4f0fa',raised:'#fdfcff',ink:'#1f1827',muted:'#524a5c',accent:'#7339bd',buttonInk:'#ffffff'},
    {veil:'#372746',paper:'#2b2433',panel:'#352e3d',raised:'#4b4454',ink:'#faf8fd',muted:'#d6cfdf',accent:'#d5b4ff',buttonInk:'#261d31'}],
};
// Behind all text there is the picture, softened. A card is a clear sheet of
// glass on it: lighter than the page, with the colours of the picture in it. A
// panel over the page has the picture again, so the text of the page never
// shows through. What is raised above everything for a moment works the same.
const glass=[
  {card:'#ffffff99',panelCard:'#ffffffa8',soft:'12',subtle:'26',line:'1f',pressed:'14',shadow:['2e','1f']},
  {card:'#e6ecff1b',panelCard:'#e6ecff20',soft:'1b',subtle:'36',line:'1f',pressed:'22',shadow:['7a','5c']},
];
const cache=new Map();
function palette(dark,wallpaper='ice',solid=false) {
  const id=Object.hasOwn(themes,wallpaper)?wallpaper:'ice', key=id+dark+solid;
  if (!cache.has(key)) {
    const colors=themes[id][dark?1:0], {card,panelCard,shadow,...lines}=glass[dark?1:0];
    const shade=dark?'#000000':colors.ink;
    cache.set(key,{...colors,
      // Reduce Transparency: the same steps without a picture behind them.
      card:solid?(dark?colors.panel:'#ffffff'):card,panelCard:solid?(dark?colors.raised:'#ffffff'):panelCard,
      ...Object.fromEntries(Object.entries(lines).map(([name,alpha])=>[name,colors.ink+alpha])),
      shadow:'0 10px 30px '+shade+shadow[0]+',0 1px 4px '+shade+shadow[1]});
  }
  return cache.get(key);
}
module.exports={readAppearance,wallpaperNames,palette};
