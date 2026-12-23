'use strict';

// One physical event per decision, independent of React renders, animation
// completion callbacks and network or storage latency.
const modes=[
  {id:'off',title:'关闭'},
  {id:'gentle',title:'轻'},
  {id:'standard',title:'标准'},
  {id:'distinct',title:'强'},
];
const defaultMode='distinct';
const normalizedMode=value=>modes.some(m=>m.id===value)?value:defaultMode;
const cues={
  //                     gentle       standard      distinct
  select:                [null,        'selection',  'selection'],
  detent:                ['selection', 'selection',  'light'],
  start:                 ['selection', 'light',      'medium'],
  next:                  [null,        'selection',  'light'],
  know:                  ['selection', 'light',      'rigid'],
  miss:                  ['soft',      'soft',       'soft'],
  familiar:              ['light',     'medium',     'heavy'],
  change:                ['selection', 'light',      'medium'],
  undo:                  ['selection', 'soft',       'medium'],
  save:                  ['selection', 'light',      'rigid'],
  complete:              ['light',     'medium',     'success'],
};
const samples=['know','miss','complete'];

function ratingCue(grade,correcting,last) {
  if (grade===0) return last?'complete':'familiar';
  if (correcting) return 'change';
  return grade===3?'know':'miss';
}

// Use a monotonic clock. Never queue a delayed vibration, even if the user
// interrupts the gesture, switches to another screen, or puts the phone away.
function createFeedback(driver,isActive,now) {
  let mode=defaultMode,last='',at=-Infinity;
  function play(event='select',preview=false) {
    if (mode==='off'||!Object.hasOwn(cues,event)||!isActive()) return;
    const index=modes.findIndex(m=>m.id===mode)-1;
    const pulse=cues[event][index];
    if (!pulse) return;
    const time=now(),elapsed=time-at;
    const threshold=last==='detent' && ['know','miss','select'].includes(event);
    const guard=event==='complete'?65:preview?75:threshold?135:last==='complete'?220:
      event==='detent'?65:event===last?85:52;
    if (elapsed>=0 && elapsed<guard) return;
    at=time;
    last=event;
    try {
      const result=pulse==='selection'?driver.selectionAsync():
        pulse==='success'?driver.notificationAsync('success'):driver.impactAsync(pulse);
      result?.catch(()=>{});
    } catch {
      // Haptics are optional. An unavailable generator must never eat a tap.
    }
  }
  function configure(value,preview=false) {
    const next=normalizedMode(value);
    if (next===mode) return;
    mode=next;
    if (preview) play('know',true);
  }
  return {play,configure};
}
module.exports={createFeedback,normalizedMode,modes,defaultMode,ratingCue,samples};
