import React,{cloneElement} from 'react';
import {Platform,View} from 'react-native';
import {requireNativeView,requireOptionalNativeModule} from 'expo';

const Native=Platform.OS==='ios'&&requireOptionalNativeModule('CixuWarmup')?requireNativeView('CixuWarmup'):null;

// What scrolls in here fades at the edges of its area. Cut off, it would look
// as if it went on below something that nobody can see.
/** @param {{top?:number,bottom?:number,style?:any,children:any}} props */
export function Fading({top=0,bottom=0,style=undefined,children}) {
  if (Native) return <Native {...{top,bottom,style}}>{children}</Native>;
  // Android fades a list by itself, on a side where there is more of it.
  if (Platform.OS==='android') return <View style={style}>{cloneElement(children,{fadingEdgeLength:{start:top,end:bottom}})}</View>;
  const mask='linear-gradient(180deg, transparent, #000 '+top+'px, #000 calc(100% - '+bottom+'px), transparent)';
  return <View style={[style,Platform.OS==='web'&&{maskImage:mask}]}>{children}</View>;
}
