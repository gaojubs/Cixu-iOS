import {useEffect,useLayoutEffect,useRef} from 'react';

// What the back key or gesture of Android leaves: always the layer that came
// last. While a panel is open the system tells only that panel, and otherwise
// only the app. Both ask here.
const layers=[];
export function goBack() {
  const top=layers[layers.length-1];
  top?.current();
  return !!top;
}
export function useBack(active,leave) {
  const latest=useRef(leave);
  useLayoutEffect(()=>{latest.current=leave;});
  useEffect(()=>{
    if (!active) return;
    layers.push(latest);
    return ()=>{layers.splice(layers.indexOf(latest),1);};
  },[active]);
}
