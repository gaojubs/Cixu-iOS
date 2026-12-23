'use strict';

// One panel at a time, and never a lasting belief in one that nobody can see.
//
// Each presentation has an id. However a sheet is closed, only the report that
// it has left the screen ("gone") ends it, and a timer stands in for a report
// that never comes. A panel asked for in between waits for that moment.
const settled=800;   // The sheet covers the whole page by then.
const repeated=320;  // The second half of a double tap.
const leaving=2000;  // Longer than a sheet needs to arrive and leave again.

const initial={stack:[],phase:'idle',id:0,at:0,popped:false,waiting:null};
const same=(a,b)=>a.type===b.type&&a.event===b.event&&a.data===b.data&&
  (a.card===b.card||!!a.card&&!!b.card&&(a.card.id||a.card.word)===(b.card.id||b.card.word));
const show=(panel,at,id)=>({...initial,stack:[panel],phase:'open',id,at});

function sheets(state,action) {
  const {stack,phase,id,waiting}=state;
  const now=action.at,age=now-state.at;
  // A late save, or the report of a sheet that has already been replaced.
  if (action.id!==undefined&&action.id!==id) return state;
  switch (action.type) {
    // A control on a page. No finger reaches one through a settled sheet, so
    // that sheet is on its way out, or it never arrived.
    case 'open':
      if (phase==='idle') return show(action.panel,now,id);
      if (phase==='open'&&age<settled||waiting&&same(waiting,action.panel)) return state;
      return {...state,stack:[],phase:'closing',at:phase==='closing'?state.at:now,waiting:action.panel};
    // A row inside the sheet. A chosen file (force) may find no sheet at all.
    case 'push':
      if (phase!=='open') return action.force?sheets(state,{...action,type:'open'}):state;
      if (same(stack[stack.length-1],action.panel)||!action.force&&age<repeated) return state;
      return {...state,stack:stack.concat(action.panel),at:now,popped:false};
    case 'back':
      if (phase!=='open'||!action.force&&state.popped&&age<repeated) return state;
      if (stack.length>1) return {...state,stack:stack.slice(0,-1),at:now,popped:true};
      return {...state,stack:[],phase:'closing',at:now};
    case 'close':
      return phase==='open'?{...state,stack:[],phase:'closing',at:now}:state;
    case 'gone':
      if (phase==='idle') return state;
      return waiting?show(waiting,now,id+1):{...initial,id:id+1};
    default: return state;
  }
}

module.exports={sheets,initial,settled,repeated,leaving};
