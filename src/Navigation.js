import React,{memo,useCallback,useDeferredValue,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Animated,Easing,Keyboard,Platform,Pressable,StyleSheet,View,useWindowDimensions} from 'react-native';
import {Appear,feedback,Glyph,Label,pressedText,Scene,useTheme} from './ui';
import {Home,Library,Settings,Stats} from './Pages';
import {usualHorizon} from './GlassField';
import {useSearchPull} from './useSearchPull';

const tabs=[['学习','rectangle.stack'],['词库','book.closed'],['统计','chart.bar'],['设置','gearshape']];
const pages=[memo(Home),memo(Library),memo(Stats),memo(Settings)];
const useNativeDriver=Platform.OS!=='web';
const barHeight=64;

// The bar has no ground of its own. The picture goes on behind it, and what
// scrolls has faded out before it gets there.
function Tab({title,name,chosen,onPress}) {
  const t=useTheme();
  const color=chosen?t.accent:t.muted;
  return <Pressable accessibilityRole="tab" accessibilityState={{selected:chosen}} accessibilityLabel={title}
    onPress={onPress} style={({pressed})=>[styles.tab,pressed&&!chosen&&pressedText]}>
    <View style={styles.mark}>
      <Appear shown={chosen} style={[styles.chosen,{backgroundColor:t.soft}]}/>
      <Glyph name={name} size={22} color={color}/>
    </View>
    <Label numberOfLines={1} maxFontSizeMultiplier={1.3} style={{fontSize:12,fontWeight:chosen?'600':'500',color}}>{title}</Label>
  </Pressable>;
}

// The pages lie on top of each other. A new one appears over the old one, and
// nothing on a page switches to another one.
export function MainPages({route,setRoute,onSearch,panel,shift,state,plan,now,...actions}) {
  const t=useTheme();
  const {height}=useWindowDimensions();
  const atTop=useRef(true);
  // Home moves the light of its picture along with its text.
  const horizon=useRef(new Animated.Value(usualHorizon(height))).current;
  // With less motion the lookup fades in over a page that stays in its place.
  const moved=t.lessMotion?undefined:shift;
  const light=useMemo(()=>moved?Animated.add(horizon,moved):horizon,[horizon,moved]);
  const pulled=moved&&{transform:[{translateY:moved}]};
  const pull=useSearchPull({panel,route,atTop,onSearch});
  const latest=useRef(null);
  latest.current=index=>{
    if (index===route) return;
    feedback('select');
    Keyboard.dismiss();
    setRoute(index);
  };
  const go=useCallback(index=>latest.current(index),[]);
  const onHomeScroll=useCallback(e=>{atTop.current=e.nativeEvent.contentOffset.y<2;},[]);

  const opacity=useRef(tabs.map((_,i)=>new Animated.Value(i===route?1:0))).current;
  const before=useRef(route);
  useLayoutEffect(()=>{
    const from=before.current;
    before.current=route;
    if (from===route) return;
    opacity.forEach((value,i)=>{if (i!==route) value.setValue(i===from?1:0);});
    const motion=Animated.timing(opacity[route],{toValue:1,duration:t.lessMotion?0:170,easing:Easing.out(Easing.quad),useNativeDriver});
    motion.start(({finished})=>{if (finished) opacity[from].setValue(0);});
    return ()=>motion.stop();
  },[route]);

  // The other pages are built one by one while nothing else happens, so that the
  // first tap on a tab is answered as fast as every later one.
  const [built,setBuilt]=useState([route]);
  useEffect(()=>{
    const next=built.includes(route)?tabs.findIndex((_,i)=>!built.includes(i)):route;
    if (next<0) return;
    const timer=setTimeout(()=>setBuilt(old=>[...old,next]),next===route?0:350);
    return ()=>clearTimeout(timer);
  },[built,route]);
  // The page in view follows every change at once. The three behind it catch
  // up in a render of their own, which gives way to a touch.
  const live=useMemo(()=>({state,plan,now}),[state,plan,now]);
  const later=useDeferredValue(live);

  return <View style={[styles.fill,{backgroundColor:t.paper}]} {...pull}>
    {pages.map((Page,i)=>{
      const current=i===route;
      if (!current&&!built.includes(i)) return null;
      return <Animated.View key={i} style={[StyleSheet.absoluteFill,{opacity:opacity[i],zIndex:current?1:0}]}
        pointerEvents={current?'auto':'none'} accessibilityElementsHidden={!current}
        importantForAccessibility={current?'auto':'no-hide-descendants'}>
        <Scene kind={i===0?'home':'page'} horizon={i===0?light:undefined}/>
        <Animated.View style={[styles.page,{marginBottom:barHeight+t.bottom},pulled]}>
          <Page {...(current?live:later)} {...actions} onSearch={onSearch} onRoute={go}
            {...(i===0?{horizon,onScroll:onHomeScroll}:null)}/>
        </Animated.View>
      </Animated.View>;
    })}
    <View accessibilityRole="tablist" style={[styles.bar,{height:barHeight+t.bottom,paddingBottom:t.bottom}]}>
      {tabs.map(([title,name],i)=><Tab key={name} {...{title,name}} chosen={i===route} onPress={()=>go(i)}/>)}
    </View>
  </View>;
}
const styles=StyleSheet.create({
  fill:{flex:1},
  page:{flex:1,width:'100%',maxWidth:700,alignSelf:'center'},
  bar:{position:'absolute',left:0,right:0,bottom:0,zIndex:2,flexDirection:'row',justifyContent:'center',paddingHorizontal:10},
  tab:{flex:1,maxWidth:150,alignItems:'center',justifyContent:'center',gap:3},
  mark:{width:58,height:31,alignItems:'center',justifyContent:'center'},
  chosen:{position:'absolute',top:0,left:0,right:0,bottom:0,borderRadius:16},
});
