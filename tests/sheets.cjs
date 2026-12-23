'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sheets,initial,settled,repeated,leaving}=require('../src/sheetStack');

const deck={type:'deck'},goal={type:'goal'},add={type:'add'},edit={type:'edit'},credits={type:'credits'};
const run=(steps,state=initial)=>steps.reduce((old,[at,type,extra])=>sheets(old,{type,at,...extra}),state);
const top=state=>state.stack.at(-1)?.type;

test('rapid taps on a settings row open one panel, which can be opened again afterwards',()=>{
  const tapped=run([[0,'open',{panel:deck}],[70,'open',{panel:deck}],[140,'open',{panel:deck}],[230,'open',{panel:deck}]]);
  assert.deepEqual(tapped.stack,[deck]);
  const swiped=run([[4000,'gone',{id:tapped.id}]],tapped);
  assert.equal(swiped.phase,'idle');
  const again=run([[4300,'open',{panel:deck}]],swiped);
  assert.equal(again.phase,'open');
  assert.deepEqual(again.stack,[deck]);
});

test('a swipe takes every level away, however deep, and reports only once',()=>{
  const nested=run([[0,'open',{panel:deck}],[900,'push',{panel:add}],[2000,'push',{panel:edit}]]);
  assert.equal(nested.stack.length,3);
  const swiped=run([[3000,'close',{id:nested.id}],[3400,'gone',{id:nested.id}]],nested);
  assert.deepEqual([swiped.phase,swiped.stack.length],['idle',0]);
  assert.equal(run([[3410,'gone',{id:nested.id}]],swiped),swiped);
});

test('a row tapped while a panel is leaving waits for it, and the last row wins',()=>{
  const closing=run([[0,'open',{panel:deck}],[3000,'back'],[3090,'open',{panel:goal}],[3200,'open',{panel:credits}]]);
  assert.equal(closing.phase,'closing');
  assert.deepEqual(closing.stack,[]);
  // A second tap on the same row is not another request.
  assert.equal(run([[3300,'open',{panel:credits}]],closing),closing);
  const shown=run([[3650,'gone',{id:closing.id}]],closing);
  assert.deepEqual([shown.phase,top(shown)],['open','credits']);
  assert.notEqual(shown.id,closing.id);
  // The late report of the first panel must not take the second one away.
  assert.equal(run([[3700,'gone',{id:closing.id}],[3710,'close',{id:closing.id}]],shown),shown);
});

test('a panel that UIKit never showed, or whose report was lost, does not block the next tap',()=>{
  const lost=run([[0,'open',{panel:deck}]]);
  assert.equal(run([[settled-1,'open',{panel:goal}]],lost),lost);
  const asked=run([[settled+1,'open',{panel:goal}]],lost);
  assert.equal(asked.phase,'closing');
  // App.js sends this from a timer when nothing else has.
  const shown=run([[settled+1+leaving,'gone',{id:asked.id}]],asked);
  assert.deepEqual([shown.phase,top(shown)],['open','goal']);
});

test('a row tapped before SwiftUI has reported the end of a swipe opens its panel',()=>{
  const open=run([[0,'open',{panel:deck}]]);
  const tapped=run([[1000,'open',{panel:goal}]],open);
  assert.deepEqual([tapped.phase,tapped.waiting],['closing',goal]);
  const shown=run([[1470,'gone',{id:open.id}]],tapped);
  assert.deepEqual([shown.phase,shown.stack],['open',[goal]]);
});

test('double taps inside a panel neither open two levels nor close two',()=>{
  let state=run([[0,'open',{panel:deck}],[180,'push',{panel:add}]]);
  assert.equal(state.stack.length,1,'the second half of the tap that opened it');
  state=run([[1000,'push',{panel:add}],[1120,'push',{panel:edit}],[1000+repeated,'push',{panel:add}]],state);
  assert.deepEqual(state.stack,[deck,add]);
  state=run([[2000,'back'],[2130,'back']],state);
  assert.deepEqual([state.phase,state.stack.length],['open',1]);
  assert.equal(run([[2000+repeated,'back']],state).phase,'closing');
});

test('a saved edit and a chosen file are never taken for a double tap',()=>{
  const editing=run([[0,'open',{panel:add}],[1000,'push',{panel:edit}]]);
  assert.equal(run([[1100,'back',{force:true,id:editing.id}]],editing).stack.length,1);
  assert.equal(run([[1100,'back',{force:true,id:editing.id+1}]],editing),editing);
  const file={type:'import',data:{}};
  assert.equal(top(run([[1100,'push',{panel:file,force:true}]],editing)),'import');
  assert.equal(top(run([[0,'push',{panel:file,force:true}]])),'import');
  assert.equal(run([[0,'push',{panel:file}]]),initial);
});

// Taps, swipes and lost reports in any order. Whatever happened, a row that is
// tapped once must end up showing its own panel.
test('no order of events leaves a row that cannot be opened',()=>{
  let seed=20261222;
  const random=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%n;};
  const panels=[deck,goal,add,credits,edit];
  for (let round=0;round<4000;round++) {
    let state=initial,at=0,closingSince=0;
    const step=action=>{
      const next=sheets(state,{...action,at});
      if (next.phase==='closing'&&(state.phase!=='closing'||state.id!==next.id)) closingSince=at;
      state=next;
    };
    const wait=ms=>{
      at+=ms;
      if (state.phase==='closing'&&at-closingSince>=leaving) step({type:'gone',id:state.id});
    };
    for (let i=random(14);i>=0;i--) {
      wait([15,90,250,600,1700][random(5)]);
      const id=state.id-random(2);
      step([{type:'open',panel:panels[random(5)]},{type:'open',panel:panels[random(5)]},{type:'push',panel:panels[random(5)]},
        {type:'back'},{type:'close'},{type:'close',id},{type:'gone',id}][random(7)]);
      assert.equal(state.stack.length>0,state.phase==='open');
    }
    // Let a panel that was still waiting arrive, then tap a row as if it is gone.
    wait(leaving);
    wait(settled+1);
    step({type:'open',panel:goal});
    if (state.phase==='closing') wait(leaving);
    assert.deepEqual([state.phase,top(state)],['open','goal']);
  }
});
