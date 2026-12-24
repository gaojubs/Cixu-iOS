'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {takeLookup,placeLookup,moveLookup,releaseLookup,arrival}=require('../src/lookupGesture');

const travel=134;
const closed={travel,target:0},open={travel,target:1};
// Moves a finger by `dy` in even steps, `speed` in points per millisecond.
function pull(drag,to,speed=.1) {
  const from=drag.dy,start=drag.path[drag.path.length-1].time,cues=[];
  const steps=Math.max(1,Math.round(Math.abs(to-from)/speed/16));
  let time=start;
  for (let i=1;i<=steps;i++) {
    time=start+i*Math.abs(to-from)/speed/steps;
    const cue=moveLookup(drag,from+(to-from)*i/steps,time);
    if (cue) cues.push(cue);
  }
  return {time,cues};
}

test('the lookup starts without a jump and moves exactly as far as the finger',()=>{
  for (const [at,from,sign] of [[closed,0,1],[open,travel,-1]]) for (const slop of [0,8*sign,30*sign]) {
    const drag=takeLookup({...at,slop});
    assert.equal(drag.y,from);
    for (let dy=0;dy<=travel;dy+=1.5) {
      moveLookup(drag,dy*sign,dy);
      assert.ok(Math.abs(drag.y-(from+dy*sign))<1e-9);
    }
  }
});

test('a long pull never stops moving, and there is nothing beyond out of sight',()=>{
  const drag=takeLookup(closed);
  let last=0,step=Infinity;
  for (let dy=1;dy<900;dy++) {
    moveLookup(drag,dy,dy);
    assert.ok(drag.y>last);
    assert.ok(drag.y-last<=step+1e-9);
    step=drag.y-last;last=drag.y;
  }
  assert.ok(last>travel+80&&last<travel+180);
  moveLookup(drag,-60,1000);
  assert.equal(drag.y,0);
});

test('caught anywhere, it goes on from the very place where it was',()=>{
  for (const target of [0,1]) for (const at of [0,12,67,134,170,230]) {
    const drag=takeLookup({travel,target,moving:true});
    assert.equal(moveLookup(drag,9,16),undefined);
    assert.equal(drag.from,null);
    drag.dy=0;
    placeLookup(drag,at);
    assert.ok(Math.abs(drag.y-at)<1e-6,at+' '+drag.y);
    // What the finger did before the place was known is not lost.
    const late=takeLookup({travel,target,moving:true});
    moveLookup(late,20,16);
    placeLookup(late,30);
    assert.ok(Math.abs(late.y-50)<1e-9);
  }
});

test('a touch that does not move lets it go on to where it was going',()=>{
  for (const target of [0,1]) for (const at of [5,60,110]) {
    const drag=takeLookup({travel,target,moving:true});
    assert.equal(releaseLookup(drag,10).target,target);
    placeLookup(drag,at);
    moveLookup(drag,3,20);
    assert.deepEqual(releaseLookup(drag,400),{target,velocity:0,cue:null});
  }
});

test('one tick at the threshold that counts, however much the hand trembles',()=>{
  for (const [at,sign,line] of [[closed,1,55],[open,-1,51]]) {
    const drag=takeLookup(at);
    assert.deepEqual(pull(drag,(line-2)*sign).cues,[]);
    assert.deepEqual(pull(drag,(line+2)*sign).cues,['detent']);
    for (const dy of [line-6,line+4,line-9,line+1]) assert.deepEqual(pull(drag,dy*sign).cues,[]);
    const {time}=pull(drag,(line-3)*sign);
    assert.equal(releaseLookup(drag,time+200).target,1-at.target);
    pull(drag,(line-20)*sign);
    assert.equal(releaseLookup(drag,1e6).target,at.target);
  }
});

test('a flick decides by its direction, a finger that rested has no speed',()=>{
  for (const [at,sign] of [[closed,1],[open,-1]]) {
    const flick=takeLookup(at),{time}=pull(flick,40*sign,1);
    const {target,velocity,cue}=releaseLookup(flick,time);
    assert.equal(target,1-at.target);
    assert.ok(Math.abs(velocity-1000*sign)<1);
    assert.equal(cue,'select');
    assert.equal(releaseLookup(flick,time+150).target,at.target);
    assert.equal(releaseLookup(flick,time+150).velocity,0);
    // Far enough, but on the way back.
    const back=takeLookup(at);
    pull(back,120*sign,.5);
    assert.equal(releaseLookup(back,pull(back,80*sign,.6).time).target,at.target);
    // Too short to mean anything.
    const nudge=takeLookup(at);
    assert.equal(releaseLookup(nudge,pull(nudge,12*sign,2).time).target,at.target);
  }
});

test('past its place it leaves the finger with the speed that can be seen',()=>{
  const drag=takeLookup(closed),{time}=pull(drag,360,1);
  const {target,velocity}=releaseLookup(drag,time);
  assert.equal(target,1);
  assert.ok(velocity>50&&velocity<550);
});

test('the keyboard waits for the panel, but not for the end of its spring',()=>{
  const still=arrival(140,0),flicked=arrival(60,2200);
  assert.ok(still>250&&still<400,String(still));
  assert.ok(flicked>60&&flicked<still,String(flicked));
  assert.equal(arrival(0,0),0);
});
