'use strict';

// A pull from the top of a page, or anywhere on the home page while it is at
// its top, opens the lookup. Before PanResponder grants a gesture, x0/y0 are
// still zero, so recover the origin. The home page has nothing else that moves,
// and answers at once. Pages only change through the tab bar.
function searchPull(g,{route,height,top,bottom,atTop,reader}) {
  const y=g.moveY-g.dy;
  if (reader||g.numberActiveTouches!==1||y>height-Math.max(87,bottom+65)) return false;
  const free=route===0&&atTop;
  if (g.dy<=(free?7:10)||g.dy<=Math.abs(g.dx)*(free?1.2:1.5)) return false;
  return free||y<top+92;
}

// The same on a card, once its answer is shown.
function studyPull(g,{ready,top}) {
  return !!ready&&g.numberActiveTouches===1&&g.moveY-g.dy<top+106&&g.dy>8&&g.dy>Math.abs(g.dx)*1.4;
}

module.exports={searchPull,studyPull};
