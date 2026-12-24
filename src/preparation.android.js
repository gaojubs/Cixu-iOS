import {useEffect,useRef} from 'react';
import {steps} from './headStart';
import {hand} from './hand';

// Navigation.js builds the pages ahead. Only the words are left, and they are
// got ready while the home page is at rest.
export function Preparation({idle,state}) {
  const done=useRef(0);
  const cards=useRef(state.cards);
  cards.current=state.cards;
  useEffect(()=>{
    if (!idle||done.current>=steps.length) return;
    let timer;
    const next=()=>{
      if (hand.moving) {timer=setTimeout(next,400);return;}
      try {steps[done.current](cards.current);} catch { /* It is only a head start. */ }
      if (++done.current<steps.length) timer=setTimeout(next,30);
    };
    timer=setTimeout(next,1400);
    return ()=>clearTimeout(timer);
  },[idle]);
  return null;
}
