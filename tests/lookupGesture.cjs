'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {lookupDrag,moveLookup,releaseLookup}=require('../src/lookupGesture');

function touch(closing=false,start=closing?1:0) {
  return {...lookupDrag(closing,120),start};
}

test('opening and dismissing each give one threshold cue despite tremor or re-crossing',()=>{
  for (const closing of [false,true]) {
    const drag=touch(closing);
    const cross=closing?-46:62, sign=closing?-1:1;
    const cues=[-10,0,3,-2,2,-6,-23,0,5].map(delta=>{
      const cue=moveLookup(drag,cross+delta*sign);
      assert.equal(drag.armed,delta>-10);
      return cue;
    });
    assert.deepEqual(cues.filter(Boolean),['detent']);
    assert.deepEqual(releaseLookup(drag,cross,0),{commit:true,cue:null});
  }
});

test('a finger can reverse after either detent and short accidental pulls stay silent',()=>{
  for (const closing of [false,true]) {
    const sign=closing?-1:1;
    const drag=touch(closing);
    assert.equal(moveLookup(drag,84*sign),'detent');
    assert.equal(releaseLookup(drag,70*sign,-.55*sign).commit,false);
    const slow=touch(closing);
    assert.equal(moveLookup(slow,84*sign),'detent');
    assert.deepEqual(releaseLookup(slow,21*sign,0),{commit:false,cue:null});
    assert.deepEqual(releaseLookup(touch(closing),13*sign,1.9*sign),{commit:false,cue:null});
    assert.deepEqual(releaseLookup(touch(closing),24*sign,.17*sign),{commit:false,cue:null});
  }
});

test('fast flick supplies a selection only when no detent was felt, including a late native position',()=>{
  for (const closing of [false,true]) {
    const sign=closing?-1:1;
    const drag=lookupDrag(closing,120);
    assert.equal(moveLookup(drag,23*sign),undefined);
    assert.deepEqual(releaseLookup(drag,23*sign,.75*sign),{commit:true,cue:'select'});
    assert.deepEqual(releaseLookup(lookupDrag(closing,120),80*sign,.75*sign),{commit:true,cue:'detent'});
    const pulled=touch(closing);
    assert.equal(moveLookup(pulled,77*sign),'detent');
    assert.deepEqual(releaseLookup(pulled,80*sign,1.24*sign),{commit:true,cue:null});
  }
});

test('interrupted spring continues at its actual position and an outward pull has bounded elastic travel',()=>{
  const opening=touch(false,.25),closing=touch(true,.75);
  assert.equal(moveLookup(opening,7),undefined);
  assert.equal(moveLookup(closing,0),undefined);
  assert.equal(opening.value,.25);
  assert.equal(closing.value,.75);
  assert.equal(moveLookup(opening,32),'detent');
  assert.equal(moveLookup(closing,-16),'detent');
  for (const travel of [90,120,153,210]) {
    const drag=lookupDrag(false,travel);
    drag.start=0;
    let last=0;
    for (let dy=7;dy<680;dy+=3) {
      moveLookup(drag,dy);
      assert.ok(drag.value>last || !last);
      assert.ok((drag.value-1)*travel<10);
      last=drag.value;
    }
    assert.ok(drag.value>1);
    assert.equal(releaseLookup(drag,3,0).commit,false);
    assert.equal(drag.value,0);
  }
});

test('a tap beside a panel that is leaving lets it go; a tap or a pull on any other panel keeps it',()=>{
  const release=(leaving,start,dy)=>releaseLookup({...touch(true,start),leaving},dy,0).commit;
  assert.equal(release(true,.6,0),true);     // Tapped on its way out.
  assert.equal(release(false,.6,0),false);   // Tapped on its way in.
  assert.equal(release(true,.6,20),false);   // Caught and pulled down again.
  assert.equal(release(true,.6,-30),true);   // Caught and pushed up.
});
