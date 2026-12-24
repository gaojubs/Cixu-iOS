import {useLayoutEffect,useMemo,useRef} from 'react';
import {PanResponder,useWindowDimensions} from 'react-native';
import {useTheme} from './ui';
import {searchPull} from './searchPull';

// A pull down moves the lookup, which follows the finger. `allows` tells
// whether a movement is one. While the lookup is on its way in, but does not
// take touches yet, any finger on the page holds it. On its way out the page is
// free again, and only another pull catches it.
export function usePull({panel,allows,onSearch}) {
  const latest=useRef(null);
  latest.current={allows,onSearch};
  return useMemo(()=>{
    let pulling=false,slop=0,began=0,base=0;
    const cancel=()=>{
      if (pulling) panel.current?.cancel();
      pulling=false;
    };
    const {panHandlers}=PanResponder.create({
      onStartShouldSetPanResponderCapture:event=>{
        slop=0;
        began=event.nativeEvent.timestamp;
        return event.nativeEvent.touches.length<2&&!!panel.current?.arriving();
      },
      onMoveShouldSetPanResponder:(_,g)=>{
        if (!latest.current.allows(g)) return false;
        slop=g.dy;
        return true;
      },
      onPanResponderGrant:({nativeEvent})=>{
        pulling=true;
        base=nativeEvent.pageY;
        panel.current?.grab({slop,began,time:nativeEvent.timestamp});
      },
      onPanResponderStart:(_,g)=>{if (g.numberActiveTouches>1) cancel();},
      onPanResponderMove:({nativeEvent},g)=>{
        if (g.numberActiveTouches!==1) cancel();
        else if (pulling) panel.current?.move(nativeEvent.pageY-base,nativeEvent.timestamp);
      },
      onPanResponderRelease:({nativeEvent})=>{
        if (!pulling) return;
        pulling=false;
        const dy=nativeEvent.pageY-base;
        // The browser has no panel that waits above the page.
        if (panel.current?panel.current.release(dy,nativeEvent.timestamp):slop+dy>64) latest.current.onSearch('gesture');
      },
      onPanResponderTerminationRequest:()=>false,
      onPanResponderReject:cancel,
      onPanResponderTerminate:cancel,
    });
    return {panHandlers,cancel};
  },[panel]);
}

// `atTop` tells whether the home page is at its top.
export function useSearchPull({panel,route,atTop,onSearch}) {
  const t=useTheme();
  const {height,width}=useWindowDimensions();
  const {panHandlers,cancel}=usePull({panel,onSearch,
    allows:g=>searchPull(g,{route,height,top:t.top,bottom:t.bottom,reader:t.reader,atTop:atTop.current})});
  useLayoutEffect(()=>cancel,[cancel,route,width,height,t.reader,t.lessMotion]);
  return panHandlers;
}
