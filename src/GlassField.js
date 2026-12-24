import React,{memo,useEffect,useRef,useState} from 'react';
import {Animated,Easing,Platform,StyleSheet,useWindowDimensions,View} from 'react-native';
import {Image} from 'expo-image';
import {picture} from './wallpapers';

// Core Animation blends this one on the GPU. expo-linear-gradient paints in
// software, and again whenever a sheet makes the window lay itself out.
/** @param {{colors:string[],locations?:number[],angle?:number,style?:import('react-native').StyleProp<import('react-native').ViewStyle>}} props */
export function Wash({colors,locations=undefined,angle=180,style=StyleSheet.absoluteFill}) {
  const stops=colors.map((color,i)=>color+(locations?' '+locations[i]*100+'%':''));
  return <View pointerEvents="none" style={[style,{backgroundImage:'linear-gradient('+[angle+'deg',...stops].join(', ')+')'}]}/>;
}
const alpha=value=>Math.round(value*255).toString(16).padStart(2,'0');

// Where the text of the home page begins when nobody has measured it yet.
export const usualHorizon=height=>height*.53;
// How much of the page's own colour lies over the picture below that line, and
// behind the name of the word list at the top. The picture stays visible.
const veil=[[0,0],[.2,.07],[.42,.27],[.66,.56],[.86,.74],[1,.8]];
const top=[[0,.6],[.5,.5],[.78,.2],[1,0]];

// The picture rises and sinks with what is written below it: more of it can be
// seen once the words of the day are done. Only a layer moves, nothing is drawn.
function HomeLight({paper,horizon,top:above}) {
  const {height}=useWindowDimensions();
  const rise=Math.min(200,height*.21), whole=rise+height*1.2;
  return <>
    <Wash colors={top.map(([,a])=>paper+alpha(a))} locations={top.map(([at])=>at)}
      style={{position:'absolute',top:0,left:0,right:0,height:above+112}}/>
    <Animated.View style={{position:'absolute',left:0,right:0,top:-rise,height:whole,
      transform:[{translateY:horizon??usualHorizon(height)}]}}>
      <Wash colors={[...veil.map(([,a])=>paper+alpha(a)),paper+alpha(.8)]}
        locations={[...veil.map(([at])=>at*rise/whole),1]}/>
    </Animated.View>
  </>;
}

// One picture for the whole screen. It has the size of the screen wherever it
// is shown, so it keeps still while a panel is dragged. A small card that lies
// above everything shows a part of it.
function Art({id,dark,kind,paper,onReady}) {
  const {width,height}=useWindowDimensions();
  const {source,shade}=picture(id,dark,kind!=='home');
  const card=kind==='raised';
  return <>
    <Image source={source} cachePolicy="memory-disk" contentFit="cover" accessible={false}
      contentPosition={card?{top:'17%',left:0}:'top'} onLoad={onReady} onError={onReady}
      style={card?StyleSheet.absoluteFill:{position:'absolute',top:0,left:0,width:'100%',height:Math.max(width,height)}}/>
    {shade>0&&<View style={[StyleSheet.absoluteFill,{backgroundColor:paper,opacity:shade}]}/>}
  </>;
}

// Text to read for longer, a panel and a card are calmer than a page, and each
// of them is a step lighter than what it lies on.
const calm={reading:.3,panel:.4,raised:.62};

// Keep the last decoded image until the next one is ready. A rapid change
// unmounts the superseded layer and cancels its completion callback.
function Layer({id,dark,kind,paper,entering,commit}) {
  const opacity=useRef(new Animated.Value(entering?0:1)).current;
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    if (!entering) {opacity.setValue(1);return;}
    if (!ready) return;
    const fade=Animated.timing(opacity,{toValue:1,duration:270,easing:Easing.out(Easing.cubic),
      useNativeDriver:Platform.OS!=='web'});
    fade.start(({finished})=>{if (finished) commit(id);});
    return ()=>fade.stop();
  },[opacity,commit,entering,id,ready]);
  return <Animated.View style={[StyleSheet.absoluteFill,{opacity}]}>
    <Art {...{id,dark,kind,paper}} onReady={()=>setReady(true)}/>
  </Animated.View>;
}

/** @typedef {'home'|'page'|'reading'|'panel'|'raised'} Kind */
/** @param {{dark:boolean,solid:boolean,kind:Kind,wallpaper:string,paper:string,reducedMotion:boolean,top?:number,
 *   horizon?:import('react-native').Animated.Value}} props `paper` is the colour of the page, panel or card. */
function Field({dark,solid,kind,wallpaper,paper,reducedMotion,top:above=0,horizon=undefined}) {
  const [visible,commit]=useState(wallpaper);
  const changing=visible!==wallpaper&&!reducedMotion&&!solid;
  useEffect(()=>{
    if (solid||reducedMotion) commit(wallpaper);
  },[wallpaper,reducedMotion,solid]);
  const props={dark,kind,paper,commit};
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden
    style={[StyleSheet.absoluteFill,{backgroundColor:paper,overflow:'hidden'}]}>
    {changing&&<Layer key={visible} id={visible} entering={false} {...props}/>}
    {!solid&&<Layer key={wallpaper} id={wallpaper} entering={changing} {...props}/>}
    {!solid&&calm[kind]>0&&<View style={[StyleSheet.absoluteFill,{backgroundColor:paper,opacity:calm[kind]}]}/>}
    {!solid&&kind==='home'&&<HomeLight {...{paper,horizon}} top={above}/>}
  </View>;
}
export const GlassField=memo(Field);
