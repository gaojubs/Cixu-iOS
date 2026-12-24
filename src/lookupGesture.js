'use strict';

// All distances are points, and `y` is how far the lookup has come into the
// window: 0 is out of sight, `travel` is its place. It moves exactly as far as
// the finger. Past its place it gives way less and less, but never stops.
const give=.55, stretch=180;
function elastic(raw,travel) {
  const extra=raw-travel;
  return extra>0?travel+stretch*(1-1/(extra*give/stretch+1)):Math.max(0,raw);
}
function unstretched(y,travel) {
  const extra=Math.min(stretch*.95,y-travel);
  return extra>0?travel+(1/(1-extra/stretch)-1)*stretch/give:y;
}

// `target` is where the lookup stays or goes without this finger. `slop` is
// what the finger moved before anyone knew that it pulls: the lookup starts
// from where it is, without a jump. One that moves has to report where it was
// caught, so its place is unknown for a moment.
function takeLookup({travel,target,moving=false,slop=0,began=0,time=0}) {
  const line=moving?travel/2:target?travel-Math.min(86,travel*.38):Math.min(55,travel*.45);
  const drag={travel,target,line,slop,from:null,dy:0,reach:0,y:0,armed:false,ticked:false,
    path:slop?[{time:began,dy:-slop},{time,dy:0}]:[{time,dy:0}]};
  if (!moving) placeLookup(drag,target?travel:0);
  return drag;
}
function placeLookup(drag,y) {
  drag.from=unstretched(y,drag.travel);
  drag.y=y;
  // No tick for a line that the lookup had crossed before it was caught.
  drag.armed=drag.ticked=drag.target?y<drag.line:y>=drag.line;
  return moveLookup(drag,drag.dy);
}

function moveLookup(drag,dy,time=undefined) {
  drag.dy=dy;
  drag.reach=Math.max(drag.reach,Math.abs(dy+drag.slop));
  if (time!==undefined) {
    drag.path.push({time,dy});
    while (drag.path.length>2&&time-drag.path[0].time>70) drag.path.shift();
  }
  if (drag.from===null) return;
  drag.y=elastic(drag.from+dy,drag.travel);
  // The threshold that is felt is the one that counts. A hand that trembles
  // keeps it, but going back a little gives it up.
  const past=drag.target?drag.line-drag.y:drag.y-drag.line;
  drag.armed=past>=(drag.armed?-11:0);
  if (drag.armed&&!drag.ticked) {
    drag.ticked=true;
    return 'detent';
  }
}

// Points per millisecond over the last moments. A finger that rested
// before it was lifted has no speed.
function speed({path},time) {
  const last=path[path.length-1];
  const first=path.find(at=>last.time-at.time<=70);
  if (time-last.time>60||last.time-first.time<4) return 0;
  return (last.dy-first.dy)/(last.time-first.time);
}

// Where the lookup goes when the finger lifts, and how fast it is then, in
// points per second. A touch that did not move only held it up for a moment.
function releaseLookup(drag,time) {
  const v=speed(drag,time);
  const {target,line,travel,from,y}=drag;
  if (drag.reach<5) return {target,velocity:0,cue:null};
  if (from===null) return {target:drag.dy>0?1:0,velocity:v*1000,cue:null};
  let next=drag.armed?1-target:target;
  const heading=v>.3?1:v<-.3?0:null;
  if (heading===target) next=target;
  // A flick has to be a movement, and has to lead somewhere.
  else if (heading!==null&&drag.reach>=14) next=y+v*120>=line?1:0;
  const slope=y>travel?give*(1-(y-travel)/stretch)**2:y>0?1:0;
  return {target:next,velocity:v*slope*1000,cue:next!==target&&!drag.ticked?'select':null};
}

// The spring that brings the lookup to its place, and after how many
// milliseconds the eye takes it for arrived.
const spring={stiffness:400,damping:39,mass:1};
function arrival(distance,velocity) {
  const dt=1/240;
  let x=-distance,v=velocity,last=0;
  for (let i=1;i<=240;i++) {
    v-=(spring.stiffness*x+spring.damping*v)*dt;
    x+=v*dt;
    if (Math.abs(x)>1) last=i;
  }
  return Math.round(last*dt*1000);
}

module.exports={takeLookup,placeLookup,moveLookup,releaseLookup,spring,arrival};
