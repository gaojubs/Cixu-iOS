'use strict';

// All distances are screen points. The opening gesture begins after the
// page has recognised a vertical pull. Keep that small dead zone outside
// the actual travel, so a stationary finger never moves a caught sheet.
const inset=7;
const extension=10;
function lookupDrag(closing,travel) {
  const length=closing?travel:Math.max(104,Math.min(132,travel));
  const threshold=closing?Math.min(86,travel*.38):55;
  return {closing,travel,length,threshold,start:null,dy:closing?0:inset,
    value:closing?1:0,distance:0,peak:0,armed:false,ticked:false};
}

// The native animation can return its starting position a frame after
// touchdown. Keep the latest displacement but never buzz for a stale frame.
function moveLookup(drag,dy) {
  drag.dy=dy;
  if (drag.start==null) return;
  const {closing,travel,length,threshold,start}=drag;
  const distance=closing?(1-start)*length-dy:start*length+dy-inset;
  drag.distance=distance;
  drag.peak=Math.max(distance,drag.peak);
  const raw=closing?1-distance/length:distance/length;
  // A long pull should keep moving under the finger. Let the field travel
  // at most ten extra points, with diminishing resistance on the way back.
  const extra=(raw-1)*length;
  drag.value=closing?Math.max(0,Math.min(Math.max(1,start),raw)):
    extra>0?1+extension*extra/(extra+30)/travel:Math.max(0,raw);

  // The real and tactile thresholds are identical. A little hand tremor
  // keeps the action armed, but dragging back far enough disarms it.
  const eligible=closing?dy < -5:dy > 12;
  const slack=Math.min(11,threshold*.22);
  drag.armed=eligible && distance >= threshold-(drag.armed?slack:0);
  if (drag.armed&&!drag.ticked) {
    drag.ticked=true;
    return 'detent';
  }
}

function releaseLookup(drag,dy,vy=0) {
  // A tap beside a panel that is already on its way out lets it go. Only a
  // finger that moves has caught it.
  if (drag.leaving&&Math.abs(dy)<5) return {commit:true,cue:null};
  if (drag.start==null) drag.start=drag.closing?1:0;
  const tick=moveLookup(drag,dy);
  const {closing,armed,distance,peak,threshold,ticked}=drag;
  const forward=closing?-vy:vy;
  // Velocity alone is too noisy at finger lift. Require actual retreat
  // before cancelling a latched pull, or sustained movement for a flick.
  const retreat=forward < -.36 && peak-distance>5;
  const flick=(closing?-dy:dy)>14 && forward>.27 &&
    distance+Math.min(closing?92:55,forward*90)>=threshold;
  const commit=!retreat&&(armed||flick);
  return {commit,cue:tick||(commit&&!ticked?'select':null)};
}

module.exports={lookupDrag,moveLookup,releaseLookup};
