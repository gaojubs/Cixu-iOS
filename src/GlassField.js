import React,{memo,useEffect,useId,useRef,useState} from 'react';
import {Animated,Easing,Platform,StyleSheet,useWindowDimensions,View} from 'react-native';
import {Image} from 'expo-image';
import {getWallpaper} from './wallpapers';
import Svg,{Defs,G,LinearGradient,Path,RadialGradient,Rect,Stop} from 'react-native-svg';
import {palette} from './appearance';

// Core Animation blends this one on the GPU. expo-linear-gradient paints in
// software, and again whenever a sheet makes the window lay itself out.
/** @param {{colors:string[],locations?:number[],angle?:number,style?:import('react-native').StyleProp<import('react-native').ViewStyle>}} props */
export function Wash({colors,locations=undefined,angle=180,style=StyleSheet.absoluteFill}) {
  const stops=colors.map((color,i)=>color+(locations?' '+locations[i]*100+'%':''));
  return <View pointerEvents="none" style={[style,{backgroundImage:'linear-gradient('+[angle+'deg',...stops].join(', ')+')'}]}/>;
}

// The picture of the home page. Draw it once per appearance, independently of
// the gesture, scroll and study timers.
// UIKit paints it on the main thread, so paint a quarter of the pixels and let
// the GPU enlarge the soft light. The extra two per cent hide its outer edge.
/** @type {import('react-native').ViewStyle} */
const canvas=Platform.OS==='ios'?
  {position:'absolute',left:'24.5%',top:'24.5%',width:'51%',height:'51%',transform:[{scale:2}]}:StyleSheet.absoluteFill;
function Ice({dark}) {
  const {height,fontScale}=useWindowDimensions();
  const compact=height<740||fontScale>1.16;
  const prefix='ice'+useId().replace(/[^a-z0-9]/gi,'');
  const paint=name=>'url(#'+prefix+name+')';
  const {paper}=palette(dark);
  const color=(day,night)=>dark?night:day;
  const horizon='M-40 335 C77 347 135 296 206 209 C265 137 289 63 440 44';
  return <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill,{backgroundColor:paper,overflow:'hidden'}]}>
    <View style={canvas}><Svg width="100%" height="100%" viewBox="0 0 402 874" preserveAspectRatio="none" focusable={false}>
      <Defs>
        <LinearGradient id={prefix+'sky'} x1="4%" y1="0%" x2="94%" y2="87%">
          <Stop offset="0" stopColor={color('#b6ddfa','#355781')}/>
          <Stop offset="0.43" stopColor={color('#e0f6ff','#29475e')}/>
          <Stop offset="0.73" stopColor={color('#d4deff','#39486f')}/>
          <Stop offset="1" stopColor={paper}/>
        </LinearGradient>
        <RadialGradient id={prefix+'pool'} cx="47%" cy="50%" rx="53%" ry="50%">
          <Stop offset="0" stopColor={color('#489ef3','#3072bb')} stopOpacity=".84"/>
          <Stop offset="0.66" stopColor={color('#5bbcfb','#348bd3')} stopOpacity=".46"/>
          <Stop offset="1" stopColor={color('#92d3ff','#4184ca')} stopOpacity="0"/>
        </RadialGradient>
        <LinearGradient id={prefix+'sheet'} x1="10%" y1="4%" x2="67%" y2="84%">
          <Stop offset="0" stopColor={color('#ffffff','#a6d6ff')} stopOpacity=".06"/>
          <Stop offset="0.35" stopColor={color('#ecffff','#9fecff')} stopOpacity=".38"/>
          <Stop offset="0.61" stopColor={color('#fcffff','#87cfff')} stopOpacity=".06"/>
          <Stop offset="0.81" stopColor={color('#85aaff','#4f78d9')} stopOpacity=".35"/>
          <Stop offset="1" stopColor={color('#8badff','#5979ca')} stopOpacity="0"/>
        </LinearGradient>
        <RadialGradient id={prefix+'glint'} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={color('#ffffff','#87eaff')} stopOpacity={dark?.57:.92}/>
          <Stop offset="0.42" stopColor={color('#edffff','#71dcff')} stopOpacity={dark?.25:.61}/>
          <Stop offset="1" stopColor={color('#ccffff','#8ad6ff')} stopOpacity="0"/>
        </RadialGradient>
        <LinearGradient id={prefix+'bevel'} x1="7%" y1="26%" x2="86%" y2="100%">
          <Stop offset="0" stopColor={color('#689def','#478dda')} stopOpacity=".12"/>
          <Stop offset="0.37" stopColor={color('#508bdf','#2961bc')} stopOpacity=".46"/>
          <Stop offset="0.49" stopColor={color('#8deaff','#68dbf2')} stopOpacity=".67"/>
          <Stop offset="0.6" stopColor={color('#faffff','#bae3ff')} stopOpacity=".68"/>
          <Stop offset="0.82" stopColor={color('#99afff','#7998f4')} stopOpacity=".25"/>
          <Stop offset="1" stopColor={paper} stopOpacity="0"/>
        </LinearGradient>
        <LinearGradient id={prefix+'rim'} x1="0%" y1="50%" x2="100%" y2="50%">
          <Stop offset="0" stopColor="#ffffff" stopOpacity="0"/>
          <Stop offset="0.39" stopColor="#ffffff" stopOpacity=".94"/>
          <Stop offset="0.59" stopColor="#daf9ff" stopOpacity=".32"/>
          <Stop offset="0.85" stopColor="#ffffff"/>
          <Stop offset="1" stopColor="#ffffff" stopOpacity=".12"/>
        </LinearGradient>
        <LinearGradient id={prefix+'veil'} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor={paper} stopOpacity=".14"/>
          <Stop offset="0.28" stopColor={paper} stopOpacity="0"/>
          <Stop offset="0.62" stopColor={paper} stopOpacity={compact?.74:.56}/>
          <Stop offset="0.83" stopColor={paper} stopOpacity=".94"/>
          <Stop offset="1" stopColor={paper}/>
        </LinearGradient>
        <LinearGradient id={prefix+'base'} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor={paper} stopOpacity="0"/>
          <Stop offset="0.65" stopColor={color('#cbe7ff','#395270')} stopOpacity=".28"/>
          <Stop offset="1" stopColor={color('#afccfb','#416398')} stopOpacity=".58"/>
        </LinearGradient>
      </Defs>
      <G transform={compact?'scale(1 0.59)':undefined}>
        <Rect width={402} height={442} fill={paint('sky')}/>
        <Rect x={-132} y={25} width={561} height={357} fill={paint('pool')}/>
        <Rect x={-170} y={88} width={487} height={136} transform="rotate(-27 76 156)" fill={paint('glint')} fillOpacity=".63"/>
        <Path d={horizon+' L440 -10 H-40 Z'} fill={paint('sheet')}/>
        <Rect x={114} y={85} width={292} height={88} transform="rotate(-43 260 129)" fill={paint('glint')}/>
        <Path d={horizon+' L440 55 C332 72 305 162 209 241 C123 312 88 362 -40 360 Z'} fill={paint('bevel')}/>
        <Rect x={100} y={185} width={328} height={40} transform="rotate(-45 264 205)" fill={paint('glint')} fillOpacity=".64"/>
        <Path d={horizon} fill="none" stroke={paint('rim')} strokeWidth={1.6}/>
        <Path d="M-16 349 C145 350 239 189 278 145 C319 99 340 74 420 58 C335 84 317 114 283 152 C224 224 136 364 -16 349Z"
          fill={paint('rim')} fillOpacity={dark?.34:.61}/>
        <Rect width={402} height={444} fill={paint('veil')}/>
      </G>
      <Rect y={535} width={402} height={339} fill={paint('base')} fillOpacity=".95"/>
    </Svg></View>
  </View>;
}

// The art occupies the space above today's progress. On short phones or
// with larger type the image fades earlier, before the first line of text.
function Photograph({art,dark,onReady}) {
  const {width,height,fontScale}=useWindowDimensions();
  const {paper}=palette(dark);
  const compact=height<740||fontScale>1.16;
  const extra=Math.max(0,fontScale-1)*135;
  const header=Math.max(height*.27,Math.min(height*.51,height-(compact?411:462)-extra));
  // The summit is one fifth of the way down the square image. Extend
  // its clear sky under the status bar so the deck button clears the peak.
  const sky=art.id==='frost'?Math.max(0,Math.min(header*.26,header*.46-width*.20)):0;
  const hue=dark?art.dark:art.light;
  return <View style={[StyleSheet.absoluteFill,{backgroundColor:paper}]}>
    <View style={{height:header,opacity:dark?.77:1,overflow:'hidden'}}>
      {sky>0&&<Wash angle={90} colors={['#7b90d2','#869ad7']}/>}
      <Image source={art.source} cachePolicy="memory-disk" contentFit="cover" accessible={false}
        contentPosition={art.id==='dawn'?'center':'top'} allowDownscaling style={[StyleSheet.absoluteFill,{top:sky}]}
        onLoad={onReady} onError={onReady}/>
      <Wash locations={[0,.28,.5,.7,.87,1]}
        colors={[paper+(dark?'a6':'75'),paper+'10',paper+'00',paper+'55',paper+'d7',paper]}/>
    </View>
    <Wash colors={[hue+'00',hue+'44']} style={styles.reflection}/>
  </View>;
}

// Everywhere else text and controls lie on the page. Nothing with an edge is
// behind them, only some of the picture's colour that is gone before the middle.
function Tint({art,dark}) {
  const hue=dark?art.dark:art.light;
  return <Wash colors={(dark?['33','1d','09','00']:['66','3a','12','00']).map(alpha=>hue+alpha)} locations={[0,.16,.33,.5]}/>;
}

// Keep the last decoded image until the next one is ready. A rapid change
// unmounts the superseded layer and cancels its completion callback.
function Layer({id,entering,commit,dark,home}) {
  const art=getWallpaper(id);
  const alpha=useRef(new Animated.Value(entering?0:1)).current;
  const photo=home&&!!art.source;
  const [ready,setReady]=useState(!photo);
  useEffect(()=>{
    if (!entering) {alpha.setValue(1);return;}
    if (!ready) return;
    const fade=Animated.timing(alpha,{toValue:1,duration:270,easing:Easing.out(Easing.cubic),
      useNativeDriver:Platform.OS!=='web'});
    fade.start(({finished})=>{if (finished) commit(id);});
    return ()=>fade.stop();
  },[alpha,commit,entering,id,ready]);
  return <Animated.View style={[StyleSheet.absoluteFill,{opacity:alpha}]}>
    {!home?<Tint {...{art,dark}}/>:photo?<Photograph {...{art,dark}} onReady={()=>setReady(true)}/>:<Ice dark={dark}/>}
  </Animated.View>;
}

/** @param {{dark:boolean,solid:boolean,home:boolean,wallpaper:string,reducedMotion:boolean}} props */
function Field({dark,solid,home,wallpaper,reducedMotion}) {
  const [visible,commit]=useState(wallpaper);
  const changing=visible!==wallpaper&&!reducedMotion&&!solid;
  useEffect(()=>{
    if (solid||reducedMotion) commit(wallpaper);
  },[wallpaper,reducedMotion,solid]);
  const props={dark,home,commit};
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden
    style={[StyleSheet.absoluteFill,{backgroundColor:palette(dark).paper}]}>
    {changing&&<Layer key={visible} id={visible} entering={false} {...props}/>}
    {!solid&&<Layer key={wallpaper} id={wallpaper} entering={changing} {...props}/>}
  </View>;
}
const styles=StyleSheet.create({reflection:{position:'absolute',top:'64%',left:0,right:0,bottom:0}});
export const GlassField=memo(Field);
