import {useEffect,useState} from 'react';
import {Keyboard,Platform,useWindowDimensions} from 'react-native';

// How much of the window the keyboard covers, from the bottom. A page that
// comes while the keyboard is open knows it from its first drawing. What is not
// in use does not listen, and nothing covers it.
export function useKeyboard(active=true) {
  const {height}=useWindowDimensions();
  const cover=area=>area?Math.max(0,height-area.screenY):0;
  const [covered,setCovered]=useState(()=>cover(Keyboard.metrics?.()));
  useEffect(()=>{
    if (Platform.OS==='web'||!active) return;
    const change=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillChangeFrame':'keyboardDidShow',
      event=>setCovered(cover(event.endCoordinates)));
    const hide=Keyboard.addListener('keyboardDidHide',()=>setCovered(0));
    return ()=>{change.remove();hide.remove();setCovered(0);};
  },[height,active]);
  return covered;
}
