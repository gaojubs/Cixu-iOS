import React, {useMemo, useRef, useState} from 'react';
import {Animated, Easing, Keyboard, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions} from 'react-native';
import {feedback, Glass, Glyph, Label, Scene, useTheme} from './ui';
import {Home, Library, Settings, Stats} from './Pages';

const tabs=[['学习','rectangle.stack',Home],['词库','book.closed',Library],['统计','chart.bar',Stats],['设置','gearshape',Settings]];
const driver=Platform.OS!=='web';
function Dock({route,onChoose}) {
  const t=useTheme();
  const [hover,setHover]=useState(null);
  const [width,setWidth]=useState(0);
  const {width:screen}=useWindowDimensions();
  const barWidth=Math.min(screen-44,430);
  const step=width/tabs.length;
  const lens=useRef(new Animated.Value(0)).current;
  const active=hover??route;
  const info=useRef(null);
  info.current={onChoose,route,step,left:(screen-width)/2};
  function at(x) {
    const {left,step}=info.current;
    return Math.max(0,Math.min(3,Math.floor((x-left)/step)));
  }
  const handlers=useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponderCapture:(_,g)=>Math.abs(g.dx)>6&&Math.abs(g.dx)>Math.abs(g.dy),
    onPanResponderGrant:(_,g)=>setHover(at(g.moveX)),
    onPanResponderMove:(_,g)=>setHover(at(g.moveX)),
    onPanResponderRelease:(_,g)=>{
      const i=at(g.moveX);
      setHover(null);
      if (i!==info.current.route) info.current.onChoose(i);
    },
    onPanResponderTerminate:()=>setHover(null),
  }),[]);
  React.useEffect(()=>{
    Animated.timing(lens,{toValue:active*step,duration:t.lessMotion?0:hover===null?260:110,
      easing:Easing.out(Easing.cubic),useNativeDriver:driver}).start();
  },[active,hover,t.lessMotion,step]);
  return <View pointerEvents="box-none" style={[styles.dock,{bottom:Math.max(13,t.bottom-6)}]}>
    <Glass radius={33} style={{width:barWidth,padding:5}}>
      <View style={styles.tabs} {...handlers.panHandlers} onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
        {!!width&&<Animated.View pointerEvents="none" style={[styles.lens,{backgroundColor:t.soft,width:step,
          transform:[{translateX:lens}]}]}/>}
        {tabs.map(([title,name],i)=><Pressable key={name} accessibilityRole="tab" accessibilityState={{selected:route===i}}
          accessibilityLabel={title} onPress={()=>onChoose(i)} style={styles.tab}>
          <Glyph name={name} size={21} weight={i===active?'semibold':'regular'} color={i===active?t.accent:t.muted}/>
          <Label style={{fontSize:11,fontWeight:i===active?'600':'400',color:i===active?t.accent:t.muted}}>{title}</Label>
        </Pressable>)}
      </View>
    </Glass>
  </View>;
}

export function MainPages({route,setRoute,onSearch,...props}) {
  const t=useTheme();
  const {width}=useWindowDimensions();
  const offset=useRef(new Animated.Value(0)).current;
  const [peek,setPeek]=useState(null);
  const [visited,remember]=useState([route]);
  const scroll=useRef([0,0,0,0]);
  const motion=useRef(null);
  const state=useRef(null);
  const base=useRef(0);
  const dragAxis=useRef('');
  const pull=useRef(new Animated.Value(0)).current;
  const preview=useRef(null);
  const cancel=()=>{
    motion.current?.stop();
    motion.current=null;
  };
  function showPreview(tab) {
    if (preview.current===tab) return;
    preview.current=tab;
    setPeek(tab);
    if (tab!==null) remember(old=>old.includes(tab)?old:[...old,tab]);
  }
  function choose(tab,viaSwipe=false) {
    if(tab===route&&!viaSwipe) return;
    cancel();
    Keyboard.dismiss();
    const sign=Math.sign(tab-route);
    if(sign) showPreview(tab);
    const move=Animated.timing(offset,{toValue:-sign*width,duration:t.lessMotion?0:viaSwipe?235:290,
      easing:Easing.bezier(.18,.75,.22,1),useNativeDriver:driver});
    motion.current=move;
    move.start(({finished})=>{
      if (!finished) return;
      motion.current=null;
      if (sign) {feedback();setRoute(tab);}
      offset.setValue(0);
      showPreview(null);
    });
  }
  state.current={route,width,choose,onSearch,top:t.top};
  const handlers=useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponder:(_,g)=>{
      const {route,top}=state.current;
      if (g.numberActiveTouches!==1||motion.current) return false;
      if (g.dy>10 && g.dy>Math.abs(g.dx)*1.6 && (g.y0<top+91||scroll.current[route]<2)) {
        dragAxis.current='y';return true;
      }
      if (Math.abs(g.dx)>11&&Math.abs(g.dx)>Math.abs(g.dy)*1.45) {
        dragAxis.current='x';return true;
      }
      return false;
    },
    onPanResponderGrant:()=>{base.current=state.current.route;},
    onPanResponderMove:(_,g)=>{
      const {width}=state.current;
      if (dragAxis.current==='y') {
        pull.setValue(Math.min(1,Math.max(0,g.dy/110)));
        return;
      }
      const direction=Math.sign(g.dx);
      const dest=base.current-direction;
      const valid=direction!==0&&dest>=0&&dest<tabs.length;
      showPreview(valid?dest:null);
      offset.setValue(valid?Math.max(-width,Math.min(g.dx,width)):g.dx*.12);
    },
    onPanResponderRelease:(_,g)=>{
      if(dragAxis.current==='y') {
        if(g.dy>81||(g.dy>24&&g.vy>.5))state.current.onSearch();
        Animated.timing(pull,{toValue:0,duration:180,useNativeDriver:driver}).start();
      } else {
        const pass=Math.abs(g.dx)>28||(Math.abs(g.dx)>15&&Math.abs(g.vx)>.46);
        const target=base.current-Math.sign(g.dx);
        state.current.choose(pass&&target>=0&&target<tabs.length&&g.dx*g.vx>=-7?target:base.current,true);
      }
      dragAxis.current='';
    },
    onPanResponderTerminate:()=>{pull.setValue(0);state.current.choose(base.current,true);dragAxis.current='';},
  }),[]);
  return <View style={styles.stage}>
    <View style={styles.stage} {...handlers.panHandlers}>
      {tabs.map(([,name,Page],i)=>{
        if (!visited.includes(i)&&i!==route&&i!==peek) return null;
        const current=i===route,shown=current||i===peek;
        const position=current?offset:Animated.add(offset,(i<route?-1:1)*width);
        return <Animated.View key={name} accessibilityElementsHidden={!current} importantForAccessibility={current?'auto':'no-hide-descendants'}
          pointerEvents={current?'auto':'none'} style={[StyleSheet.absoluteFill,!shown&&{display:'none'},
            {transform:[{translateX:position}]}]}>
          <Scene home={i===0}/>
          <View style={styles.width}>
            <Page {...props} onSearch={onSearch} onRoute={choose}
              onScroll={e=>{scroll.current[i]=Math.max(0,e.nativeEvent.contentOffset.y);}}/>
          </View>
        </Animated.View>;
      })}
      <Animated.View pointerEvents="none" style={[styles.pull,{top:t.top,opacity:pull,
        transform:[{translateY:pull.interpolate({inputRange:[0,1],outputRange:[-38,29]})}]}]}>
        <Glass radius={24} style={styles.indicator}><Glyph name="magnifyingglass" color={t.accent} size={21}/></Glass>
      </Animated.View>
    </View>
    <Dock route={route} onChoose={choose}/>
  </View>;
}
const styles=StyleSheet.create({
  stage:{flex:1,overflow:'hidden'},
  width:{flex:1,width:'100%',maxWidth:700,alignSelf:'center'},
  dock:{position:'absolute',left:0,right:0,alignItems:'center'},
  tabs:{height:55,flexDirection:'row',alignItems:'center'},
  tab:{flex:1,height:'100%',alignItems:'center',justifyContent:'center',gap:4},
  lens:{height:'100%',position:'absolute',left:0,borderRadius:27,borderCurve:'continuous'},
  pull:{position:'absolute',alignSelf:'center'},
  indicator:{alignItems:'center',justifyContent:'center',width:46,height:46},
});
