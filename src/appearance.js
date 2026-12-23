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

// The surfaces from back to front: the page, a card on it, a panel over the
// page, a card on that, and what is raised above everything for a moment. All of
// them are opaque. At night each step is about nine units of lightness (L*), as
// in iOS; by day a panel stands out from the dimmed page and a raised one by its
// shadow. A page must stay darker than its cards from top to bottom.
const light={
  paper:'#ebf1f8',card:'#ffffff',panel:'#ebf1f8',panelCard:'#ffffff',raised:'#ffffff',
  ink:'#102137',muted:'#435871',accent:'#065bc2',buttonInk:'#ffffff',
  soft:'#18467912',subtle:'#1d4b7c26',line:'#10213720',pressed:'#10213716',
  shadow:'0 10px 30px #17355c33,0 1px 4px #17355c26',
};
const dark={
  paper:'#1d2736',card:'#2e3c4f',panel:'#273446',panelCard:'#394960',raised:'#3e4f66',
  ink:'#f4f9ff',muted:'#c0d0e4',accent:'#8acbff',buttonInk:'#082641',
  soft:'#d5edff1d',subtle:'#cee5ff38',line:'#f4f9ff20',pressed:'#f4f9ff24',
  shadow:'0 12px 34px #0000007a,0 1px 4px #0000005c',
};
module.exports={readAppearance,wallpaperNames,palette:isDark=>isDark?dark:light};
