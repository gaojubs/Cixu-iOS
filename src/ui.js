import React, {createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  AccessibilityInfo, Animated, Appearance, Easing, PanResponder, Platform, Pressable, StyleSheet, Text, TextInput,
  useColorScheme, View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {GlassField} from './GlassField';
import {GlassView, isLiquidGlassAvailable} from 'expo-glass-effect';
import {BlurView} from 'expo-blur';
import {SvgXml} from 'react-native-svg';
import {feedback,setFeedbackMode} from './feedback';
import {newDrag,trackDrag,settleDrag} from './pickerDrag';
import {readAppearance,palette} from './appearance';
import {readPreference, writePreference} from './preferences';
import {apple} from './Apple';
import paths from '../assets/icons.json';

const Theme = createContext(null);
const ios = Platform.OS === 'ios';
const web = Platform.OS === 'web';
const systemFamily=ios?'System':web?'system-ui, sans-serif':undefined;
const hasGlass = ios && isLiquidGlassAvailable();
export const useTheme = () => useContext(Theme);

function loadAppearance() {
  try { return readAppearance(JSON.parse(readPreference('appearance')||'{}')); }
  catch { return readAppearance(null); }
}

export function ThemeProvider({children}) {
  const [appearance,setAppearance]=useState(loadAppearance);
  const [lessMotion,setLessMotion]=useState(false);
  const [reduceGlass,setReduceGlass]=useState(false);
  const [reader,setReader]=useState(false);
  const scheme=useColorScheme();
  const insets=useSafeAreaInsets();
  const dark=appearance.scheme==='auto'?scheme==='dark':appearance.scheme==='dark';
  useLayoutEffect(()=>setFeedbackMode(appearance.haptics),[appearance.haptics]);
  // Panels, menus and the keyboard belong to UIKit. Tell it too, or a panel
  // hardly dims a page that is dark while the system is light.
  useLayoutEffect(()=>{
    if (!web) Appearance.setColorScheme(appearance.scheme==='auto'?'unspecified':appearance.scheme);
  },[appearance.scheme]);
  const setOption=(key,value)=>{
    if (key==='haptics') setFeedbackMode(value,true);
    setAppearance(prev=>!Object.hasOwn(prev,key)||prev[key]===value?prev:readAppearance({...prev,[key]:value}));
  };
  useEffect(()=>{
    try {
      const current=readPreference('appearance');
      const saved=JSON.stringify(appearance);
      if (current!==saved) writePreference('appearance',saved);
    } catch { /* Preference storage may be temporarily unavailable. */ }
  },[appearance]);
  useEffect(()=>{
    if (web) {
      const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      const transparency=globalThis.matchMedia?.('(prefers-reduced-transparency: reduce)');
      const sync=()=>{setLessMotion(!!motion?.matches);setReduceGlass(!!transparency?.matches);};
      sync();
      motion?.addEventListener?.('change',sync);
      transparency?.addEventListener?.('change',sync);
      return ()=>{
        motion?.removeEventListener?.('change',sync);
        transparency?.removeEventListener?.('change',sync);
      };
    }
    const subs=[];
    const preferences=/** @type {const} */ ([
      ['isReduceMotionEnabled','reduceMotionChanged',setLessMotion],
      ['isReduceTransparencyEnabled','reduceTransparencyChanged',setReduceGlass],
      ['isScreenReaderEnabled','screenReaderChanged',setReader],
    ]);
    for(const [query,event,update] of preferences) {
      if (!AccessibilityInfo[query]) continue;
      AccessibilityInfo[query]().then(update).catch(()=>{});
      subs.push(AccessibilityInfo.addEventListener(event,update));
    }
    return ()=>subs.forEach(sub=>sub.remove());
  },[]);
  const value={...appearance, setOption,body:systemFamily,serif:systemFamily,dark,top:insets.top,bottom:insets.bottom,lessMotion,reduceGlass,reader,
    ...palette(dark,appearance.wallpaper,reduceGlass)};
  return <Theme.Provider value={value}>{children}</Theme.Provider>;
}

export {feedback};

// Everything in a panel stands on the panel, not on the page behind it.
export function OnPanel({children}) {
  const t=useTheme();
  const value=useMemo(()=>({...t,paper:t.panel,card:t.panelCard}),[t]);
  return <Theme.Provider value={value}>{children}</Theme.Provider>;
}

// A word card or a message lies on the text of the page for a moment. It has a
// piece of the picture of its own, and hides the text below it. Glass is not
// even drawn in a view that fades in from nothing.
export function Raised({children,style=undefined}) {
  const t=useTheme();
  return <View style={[{backgroundColor:t.raised,borderColor:t.line,borderWidth:StyleSheet.hairlineWidth,
    borderRadius:22,borderCurve:'continuous',boxShadow:t.shadow},style]}>
    <View pointerEvents="none" style={styles.raised}><Scene kind="raised"/></View>
    {children}
  </View>;
}

// What is being pressed looks the same everywhere: text and rows, or a picture.
export const pressedText={opacity:.5};
const pressedTile={opacity:.7};

// A picture to choose in a list of SwiftUI. Such a list does not take a touch
// away from React Native when it starts to scroll, so a finger that has moved
// has chosen nothing.
export function Tile({onPress,style=undefined,...props}) {
  const start=useRef(null);
  return <Pressable {...props} style={({pressed})=>[style,pressed&&pressedTile]}
    onPressIn={event=>{start.current=event.nativeEvent;}} onPress={({nativeEvent:end})=>{
      const from=start.current;
      start.current=null;
      if (!from||!(Math.hypot(end.pageX-from.pageX,end.pageY-from.pageY)>9)) onPress();
    }}/>;
}

// Most waits are over before anyone could read about them. A sign that appears
// at once would only flicker.
export function Late({children}) {
  const [due,setDue]=useState(false);
  useEffect(()=>{
    const timer=setTimeout(()=>setDue(true),600);
    return ()=>clearTimeout(timer);
  },[]);
  return due?children:null;
}

// A mark that shows what was chosen. With Reduce Motion it only fades.
export function Appear({shown,style=undefined,children=null}) {
  const {lessMotion}=useTheme();
  const stage=useRef(new Animated.Value(shown?1:0)).current;
  useEffect(()=>{
    const motion=Animated.timing(stage,{toValue:shown?1:0,duration:160,easing:Easing.out(Easing.cubic),useNativeDriver:!web});
    motion.start();
    return ()=>motion.stop();
  },[stage,shown]);
  return <Animated.View pointerEvents="none" style={[style,{opacity:stage,
    transform:[{scale:lessMotion?1:stage.interpolate({inputRange:[0,1],outputRange:[.94,1]})}]}]}>{children}</Animated.View>;
}

const icons={'sunrise':'sunrise','sun.max':'sun','chart.bar':'chart','chart.xyaxis.line':'activity','book':'book',
  'slider.horizontal.3':'tune','gearshape':'tune','magnifyingglass':'search','speaker.wave.2':'volume',
  'arrow.down.doc':'download','arrow.up.doc':'upload','square.and.arrow.up':'upload','square.and.arrow.down':'download',
  'arrow.uturn.backward':'undo','arrow.counterclockwise':'restore','arrow.clockwise':'refresh','xmark':'close','xmark.circle':'close','arrow.down.circle':'download',
  'checkmark':'check','checkmark.circle':'check','plus':'plus','chevron.right':'right','chevron.left':'right',
  'chevron.down':'right','chevron.up':'right','arrow.right':'arrow','ellipsis':'grid','pencil':'edit',
  'info.circle':'info','calendar':'calendar','books.vertical':'book','doc.text':'cards',
  'leaf':'leaf','clock':'clock','waveform':'wave','circle.lefthalf.filled':'sun','rectangle.stack':'cards','tray':'archiveBox','scope':'target',
  'bookmark':'badge','arrow.up.right':'arrow','arrow.triangle.2.circlepath':'refresh','square.and.pencil':'edit',
  'clock.arrow.circlepath':'clock','arrow.up.left':'arrow','book.closed':'book',
  'plus.circle':'plus','hand.tap':'vibrate','line.3.horizontal.decrease':'tune','paintpalette':'leaf'};
/** @param {{name:any,size?:number,color?:string,weight?:import('expo-symbols').SymbolWeight,style?:any}} props */
export function Glyph({name,size=22,color,weight='regular',style=undefined}) {
  const t=useTheme(), {ink}=t;
  if (apple) return <apple.Mark {...{t,name,size,weight,style}} color={color||ink}/>;
  const base=name.replace(/\.fill$/,'');
  const rotate={'chevron.left':'180deg','chevron.down':'90deg','chevron.up':'-90deg','arrow.up.right':'-45deg','arrow.up.left':'-135deg'}[base];
  const drawing=base==='questionmark.circle'
    ?'<circle cx="12" cy="12" r="9.3"/><path d="M9 9a3.1 3.1 0 1 1 4.7 2.6Q12 12.6 12 14m0 2.7v.03"/>'
    :base==='trash'?'<path d="M3 6h18m-13 0 1-3h6l1 3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>'
    :paths[icons[base]]||paths[base]||paths.info;
  const xml='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="'+(color||ink)+'" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round">'+drawing+'</svg>';
  return <View style={[{width:size,height:size},rotate && {transform:[{rotate}]},style]}>
    <SvgXml xml={xml} width={size} height={size}/></View>;
}

// Browser previews lack Apple's compositor. Use a translucent highlight
// here only, leaving the iOS lens and its shadows entirely system-drawn.
const frost=dark=>({
  backdropFilter:'blur(22px) saturate(150%)',
  backgroundImage:dark?'linear-gradient(155deg,#5d77947d,#1e314a96)':'linear-gradient(150deg,#ffffffc9,#f4faff69)',
  boxShadow:dark?'inset 0 1px 1px #e0f4ff47,0 3px 16px #09284b24':
    'inset 0 1px 2px #ffffff,inset 0 -1px 1px #93b2db33,0 3px 15px #264f8712',
});

export function Glass({children=null,style=undefined,radius=25}) {
  const t=useTheme();
  const shape=/** @type {const} */ ({borderRadius:radius,borderCurve:'continuous'});
  return <View style={[shape,style]}>
    {t.reduceGlass ? <View pointerEvents="none" style={[StyleSheet.absoluteFill,shape,{backgroundColor:t.paper}]} /> :
      web ? <View pointerEvents="none" style={[StyleSheet.absoluteFill,shape,frost(t.dark)]}/> :
      hasGlass ? <GlassView pointerEvents="none" colorScheme={t.dark?'dark':'light'} glassEffectStyle="regular" style={[StyleSheet.absoluteFill,shape]} /> :
      !ios ? <View pointerEvents="none" style={[StyleSheet.absoluteFill,shape,{backgroundColor:t.card}]}/> :
      <BlurView pointerEvents="none" tint={t.dark?'systemThinMaterialDark':'systemThinMaterialLight'} intensity={65}
        style={[StyleSheet.absoluteFill,shape,{overflow:'hidden',backgroundColor:t.dark?'rgba(43,59,79,.72)':'rgba(255,255,255,.67)'}]}/>}
    {children}
  </View>;
}
export function IconButton({name,label,onPress,disabled=false,size=20,glass=false,color=undefined,style=undefined}) {
  const t=useTheme();
  if (apple) return <apple.IconButton {...{t,name,label,onPress,disabled,size,glass,color,style}}/>;
  const glyph=<Glyph name={name} size={size} color={color||t.ink}/>;
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
    style={({pressed})=>[styles.hit,style,{opacity:disabled?.38:1},pressed&&pressedText]}>
    {glass?<Glass style={styles.hit} radius={23}>{glyph}</Glass>:glyph}
  </Pressable>;
}
// What went wrong, and what cannot be taken back.
export const alarm=t=>t.dark?'#f7b5a3':'#a1322a';
export function Action({through=false,title,onPress,disabled=false,primary=false,style=undefined,icon=undefined,accessibilityLabel=title,color=undefined}) {
  const t=useTheme();
  if (apple) return <apple.Action {...{t,through,title,onPress,disabled,primary,style,icon,accessibilityLabel}}/>;
  color??=primary?t.buttonInk:t.ink;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel||title} disabled={disabled}
    onPress={onPress} style={({pressed})=>[styles.button,{backgroundColor:primary?t.accent:t.soft,
      opacity:disabled?.46:pressed?.83:1,transform:[{scale:pressed?.983:1}]},style]}>
    {icon && <Glyph name={icon} size={19} color={color}/>}
    <Text adjustsFontSizeToFit numberOfLines={1} style={{fontFamily:t.body,fontWeight:'600',fontSize:17,color}}>{title}</Text>
  </Pressable>;
}
// About how wide a word is, in units of its size.
export const textUnits=(word,mono=false)=>Array.from(word).reduce((sum,letter)=>
  sum+(/[^\x00-\x7f]/.test(letter)?1:mono?.61:/[mwA-Z]/.test(letter)?.84:/[iljtfr]/.test(letter)?.38:.56),0);
export function fittedHeading(word,width,maximum,family) {
  return Math.min(maximum,Math.max(24,width/Math.max(1,textUnits(word,/mono|menlo/i.test(family)))));
}

export function Label({children,style=undefined,...rest}) {
  const t=useTheme();
  return <Text {...rest} style={[{fontFamily:t.body,color:t.ink,fontSize:16},style]}>{children}</Text>;
}
// Android also colours the handles beside the caret, and draws what is selected
// just as strong as it is told to.
export function Input({style=undefined,...rest}) {
  const t=useTheme();
  return <TextInput placeholderTextColor={t.muted} keyboardAppearance={t.dark?'dark':'light'} cursorColor={t.accent}
    selectionHandleColor={t.accent} selectionColor={ios?t.accent:t.accent+'40'} {...rest}
    style={[{fontFamily:t.body,color:t.ink},style]}/>;
}
export function Row({label,detail=undefined,onPress=undefined,icon=undefined,children=null,style=undefined,disabled=false,arrow=true}) {
  const t=useTheme();
  if (apple&&!children) return <apple.Row {...{t,label,detail,onPress,icon,style,disabled}}/>;
  const content=<>
    {icon&&<Glyph name={icon} size={20} color={t.muted}/>}
    <Label style={[detail==null?{flex:1}:{flexGrow:1},{fontSize:16}]}>{label}</Label>
    {detail!=null&&<Label numberOfLines={1} style={{flexShrink:1,color:t.muted,fontSize:14}}>{detail}</Label>}
    {children}
  </>;
  if (!onPress) return <View style={[styles.row,style]}>{content}</View>;
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
    style={({pressed})=>[styles.row,style,disabled&&{opacity:.4},pressed&&pressedText]}>
    {content}
    {arrow&&<Glyph name="chevron.right" size={14} color={t.muted}/>}
  </Pressable>;
}

// Rows with a fine line between them.
export function Lined({children}) {
  const t=useTheme();
  return React.Children.toArray(children).map((child,i)=><React.Fragment key={i}>
    {i>0&&<View style={{height:StyleSheet.hairlineWidth,backgroundColor:t.line}}/>}
    {child}
  </React.Fragment>);
}
// Rows that belong together lie on one clear sheet.
export function Card({title='',footer='',children,style=undefined}) {
  const t=useTheme();
  return <View style={[{marginBottom:22},style]}>
    {!!title&&<Label accessibilityRole="header" style={[styles.cardNote,{color:t.muted,fontWeight:'600',marginBottom:8}]}>{title}</Label>}
    <View style={[styles.card,{backgroundColor:t.card}]}>
      <Lined>{children}</Lined>
    </View>
    {!!footer&&<Label style={[styles.cardNote,{color:t.muted,lineHeight:20,marginTop:8}]}>{footer}</Label>}
  </View>;
}

// The picture behind a page, a panel or a card. The first page shows it as it
// is, down to where its text begins. Everywhere else it is soft.
/** @param {{kind?:import('./GlassField').Kind,horizon?:any}} props */
export function Scene({kind='page',horizon=undefined}) {
  const t=useTheme();
  const paper=kind==='raised'?t.raised:kind==='panel'?t.panel:kind==='home'&&!t.reduceGlass?t.veil:t.paper;
  return <GlassField dark={t.dark} solid={t.reduceGlass} wallpaper={t.wallpaper} reducedMotion={t.lessMotion}
    top={kind==='home'?t.top:0} {...{kind,horizon,paper}}/>;
}

export function Progress({value,label}) {
  const t=useTheme();
  if (apple) return <apple.Progress {...{t,value,label}}/>;
  return <View style={{flex:1,height:3,backgroundColor:t.subtle,borderRadius:3}}>
    <View style={{height:3,backgroundColor:t.accent,borderRadius:3,width:(value*100)+'%'}}/>
  </View>;
}

export function SlidePicker(props) {
  const t=useTheme();
  if (apple) return <apple.SlidePicker t={t} {...props}/>;
  return <VisualPicker {...props}/>;
}
function VisualPicker({items,value,onChange,style,accessibilityLabel}) {
  const t=useTheme();
  const width=useRef(1);
  const [size,setSize]=useState(0);
  const [hover,setHover]=useState(null);
  const x=useRef(new Animated.Value(0)).current;
  const lastWidth=useRef(0);
  const latest=useRef(null);
  const start=useRef({i:0,offset:0});
  const selected=Math.max(0,items.findIndex(i=>i.id===value));
  const current=hover??selected;
  // All labels follow a larger system font together, as far as the longest one
  // still has a margin inside the lens.
  const room=size?Math.max(1,(size/items.length-14)/(14*Math.max(...items.map(item=>item.title.length)))):undefined;
  latest.current={items,onChange,selected,reduced:t.lessMotion};
  const responder=React.useMemo(()=>{
    let drag=null,initial=0;
    function cancel(){
      drag=null;
      setHover(null);
    }
    function move(dx){
      if (!drag) return;
      const sample=trackDrag(drag,dx);
      if (sample.tick) {feedback('detent');setHover(drag.index);}
      x.setValue(latest.current.reduced?drag.index*drag.step:sample.x);
    }
    return PanResponder.create({
      onStartShouldSetPanResponder:()=>false,
      onMoveShouldSetPanResponderCapture:(_,g)=>{
        if(g.numberActiveTouches!==1||Math.abs(g.dx)<=5||Math.abs(g.dx)<=Math.abs(g.dy)*1.25)return false;
        initial=g.dx;
        return true;
      },
      onPanResponderGrant:()=>{
        const {i,offset}=start.current;
        const {items}=latest.current;
        drag=newDrag(width.current,items.length,i,offset);
        setHover(i);
        move(initial);
      },
      onPanResponderStart:(_,g)=>{if (g.numberActiveTouches>1) cancel();},
      onPanResponderMove:(_,g)=>{
        if(g.numberActiveTouches!==1){cancel();return;}
        move(initial+g.dx);
      },
      onPanResponderRelease:(_,g)=>{
        if(!drag)return;
        const {items,onChange,selected}=latest.current;
        const ticked=drag.ticked;
        const i=settleDrag(drag,initial+g.dx,selected);
        cancel();
        if (items[i]&&i!==selected) {
          if (!ticked) feedback('select');
          onChange(items[i].id);
        }
      },
      onPanResponderTerminate:cancel,
    });
  },[x]);
  useLayoutEffect(()=>{
    if(!size||hover!=null)return;
    const target=selected*size/items.length;
    const resized=lastWidth.current!==size;
    lastWidth.current=size;
    if (t.lessMotion||resized) {x.setValue(target);return;}
    const release=Animated.spring(x,{toValue:target,mass:.72,stiffness:535,damping:34,
      useNativeDriver:!web,overshootClamping:true});
    release.start();
    return ()=>release.stop();
  },[selected,size,items.length,t.lessMotion,hover,x]);
  return <View collapsable={false} style={[styles.picker,{backgroundColor:t.soft},style]} accessibilityLabel={accessibilityLabel}
    onLayout={e=>{const w=e.nativeEvent.layout.width;width.current=Math.max(1,w);setSize(w);}} {...responder.panHandlers}>
    {size>0&&<Animated.View pointerEvents="none" style={{position:'absolute',left:3,top:3,bottom:3,
      width:size/items.length-6,transform:[{translateX:x}]}}><View style={{flex:1,borderRadius:17,borderCurve:'continuous',backgroundColor:t.dark?t.ink+'33':t.raised}}/></Animated.View>}
    {items.map((item,i)=><Pressable key={item.id} accessibilityRole="radio" accessibilityState={{checked:value===item.id}}
      accessibilityLabel={item.title} style={[styles.choice,{width:`${100/items.length}%`}]}
      onTouchStart={({nativeEvent:{locationX}})=>{
        // Embedded SwiftUI rows can have a different window origin. Keep
        // the entire gesture in the touched segment's coordinate space.
        const step=width.current/items.length;
        start.current={i,offset:i*step+(Number.isFinite(locationX)?Math.min(step,Math.max(0,locationX)):step/2)};
      }}
      onPress={()=>{if(value!==item.id){feedback('select');onChange(item.id);}}}>
      <View pointerEvents="none" style={{alignItems:'center',width:'100%'}}>
        <Label numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={room} style={{fontSize:14,color:i===current?t.ink:t.muted,fontWeight:i===current?'600':'400'}}>{item.title}</Label>
      </View>
    </Pressable>)}
  </View>;
}
const styles=StyleSheet.create({
  button:{minHeight:54,paddingHorizontal:18,paddingVertical:12,borderRadius:27,borderCurve:'continuous',overflow:'hidden',
    flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7},
  hit:{height:44,width:44,justifyContent:'center',alignItems:'center'},
  raised:{position:'absolute',top:0,left:0,right:0,bottom:0,borderRadius:22,borderCurve:'continuous',overflow:'hidden'},
  row:{flexDirection:'row',minHeight:54,alignItems:'center',gap:13},
  card:{borderRadius:22,borderCurve:'continuous',paddingHorizontal:16,overflow:'hidden'},
  cardNote:{fontSize:14,paddingHorizontal:4},
  picker:{flexDirection:'row',borderRadius:20,borderCurve:'continuous',minHeight:45,alignItems:'stretch'},
  choice:{minWidth:0,flexGrow:0,flexShrink:0,alignItems:'center',justifyContent:'center',minHeight:45,paddingVertical:5},
});
