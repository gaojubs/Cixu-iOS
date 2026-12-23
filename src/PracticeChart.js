import React,{memo,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Animated,Easing,Platform,Pressable,StyleSheet,View,useWindowDimensions} from 'react-native';
import {Label,pressedText,SlidePicker,useTheme} from './ui';
import {feedback} from './feedback';
import {chartData,dayAt,nextDay} from './chartSelection';

const web=Platform.OS==='web';
const ease=Easing.bezier(.22,.68,.23,1);
const quick=Easing.out(Easing.cubic);
const periods=[{id:7,title:'7 天'},{id:14,title:'14 天'}];
const actions=[{name:'increment',label:'下一天'},{name:'decrement',label:'前一天'}];

function Legend({label,count,color,review=false}){
  return <View style={styles.key}>
    <View style={[styles.dot,{backgroundColor:color,opacity:review?.47:1}]}/>
    <Label style={styles.legend} adjustsFontSizeToFit numberOfLines={1}>{label+' '+count}</Label>
  </View>;
}

// Every bar moves by itself, on the UI thread. The others step back when a day
// is selected, and the bars of another period rise from the base line.
function DayBar({day,h,width,strong,focus,rise,t}){
  const strength=useRef(new Animated.Value(strong?1:.38)).current;
  const shown=useRef(strong);
  useLayoutEffect(()=>{
    if(shown.current===strong)return;
    shown.current=strong;
    const motion=Animated.timing(strength,{toValue:strong?1:.38,duration:120,easing:quick,useNativeDriver:!web});
    motion.start();
    return ()=>motion.stop();
  },[strength,strong]);
  return <Animated.View style={[styles.bar,{height:h,width,opacity:strength,transform:[
    {translateY:rise.interpolate({inputRange:[0,1],outputRange:[h*.49,0]})},
    {scaleY:rise.interpolate({inputRange:[0,1],outputRange:[.02,1]})},
  ]}]}>
    {!!day.review&&<View style={{flex:day.review,backgroundColor:t.accent,opacity:.47}}/>}
    {!!day.learn&&<View style={{flex:day.learn,backgroundColor:t.accent}}/>}
    {!day.total&&<View style={{flex:1,backgroundColor:focus?t.accent:t.subtle}}/>}
  </Animated.View>;
}
const Bar=memo(DayBar);

function Bars({rows,ceiling,selected,choose,summary,t,compact,focus,grow}){
  const width=useRef(0);
  const touch=useRef(null);
  const cursor=useRef(new Animated.Value(0)).current;
  const [size,setSize]=useState(0);
  const count=rows.length;
  const height=compact?114:142;
  const line=useMemo(()=>Animated.multiply(focus,.52),[focus]);
  const rise=useRef(new Animated.Value(grow?0:1)).current;
  useLayoutEffect(()=>{
    const motion=Animated.timing(rise,{toValue:1,duration:220,easing:ease,useNativeDriver:!web});
    motion.start();
    return ()=>motion.stop();
  },[rise]);
  function cancel(){
    if(touch.current?.moving)choose(touch.current.before,false);
    touch.current=null;
  }
  // Hold the horizontal responder from touch-down. A vertical scroll can
  // terminate immediately, before any date or haptic is committed.
  function scrub({nativeEvent:e},end=false){
    const drag=touch.current;
    if(!drag)return;
    if(e.touches.length>1){cancel();return;}
    const dx=e.pageX-drag.x,dy=e.pageY-drag.y;
    if(!drag.moving){
      if(Math.abs(dy)>5&&Math.abs(dx)<Math.abs(dy)*1.25){cancel();return;}
      drag.moving=Math.abs(dx)>5;
      if(!drag.moving&&!end)return;
    }
    const index=dayAt(drag.start+dx,width.current,count,drag.hover);
    if(index>=0&&index!==drag.hover){
      drag.hover=index;
      choose(!drag.moving&&index===drag.before?-1:index);
    }
    if(end)touch.current=null;
  }
  const wasVisible=useRef(false);
  useLayoutEffect(()=>{
    if(selected<0||!size){wasVisible.current=false;return;}
    const toValue=(selected+.5)*size/count;
    if(t.lessMotion||!wasVisible.current){
      cursor.setValue(toValue);
      wasVisible.current=true;
      return;
    }
    const motion=Animated.timing(cursor,{toValue,duration:92,easing:Easing.out(Easing.cubic),useNativeDriver:!web});
    motion.start();
    return ()=>motion.stop();
  },[cursor,selected,count,size,t.lessMotion]);
  const adjust=name=>choose(nextDay(selected,count,name));
  const spoken=rows[selected]||summary;
  const spokenValue=spoken.title+'，共 '+spoken.total+' 次，新词 '+spoken.learn+'，复习 '+spoken.review;
  const keyboard=web?{'aria-valuenow':selected+1,'aria-valuemin':0,'aria-valuemax':count,
    'aria-valuetext':spokenValue,onKeyDown:e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      adjust(e.key==='ArrowRight'?'increment':'decrement');
    }else if(e.key==='Escape')choose(-1);
  }}:{};
  const step=size/count;
  return <View style={[styles.plot,{height:height+42}]}>
      <View style={[styles.grow,web&&{touchAction:'pan-y'}]} testID="practice-chart-plot"
        onLayout={e=>{width.current=e.nativeEvent.layout.width;setSize(width.current);}}
        onStartShouldSetResponder={e=>!t.reader&&e.nativeEvent.touches.length===1}
        onResponderGrant={({nativeEvent:e})=>{
          touch.current={x:e.pageX,y:e.pageY,start:e.locationX,before:selected,hover:-1,moving:false};
        }}
        onResponderStart={e=>{if(e.nativeEvent.touches.length>1)cancel();}}
        onResponderTerminationRequest={e=>!touch.current||!touch.current.moving&&
          Math.abs(e.nativeEvent.pageY-touch.current.y)>Math.abs(e.nativeEvent.pageX-touch.current.x)}
        onResponderMove={e=>scrub(e)} onResponderRelease={e=>scrub(e,true)} onResponderTerminate={cancel}
        accessible focusable role={web?'slider':undefined} accessibilityRole="adjustable" accessibilityLabel={'近 '+count+' 天练习次数'}
        accessibilityHint="上下轻扫切换日期，轻点两下切换总览"
        onAccessibilityTap={()=>choose(selected<0?count-1:-1)}
        accessibilityValue={{min:0,max:count,now:selected+1,text:spokenValue}}
        accessibilityActions={actions} onAccessibilityAction={e=>adjust(e.nativeEvent.actionName)} {...keyboard}>
        <View pointerEvents="none" style={[styles.columns,{height}]}>
          {[0,.5,1].map(f=><View key={f} style={[styles.grid,{top:f*height,backgroundColor:t.ink}]}/>)}
          {size>0&&<Animated.View style={[styles.guide,{backgroundColor:t.accent,
            opacity:line,transform:[{translateX:cursor}]}]}/>}
          {rows.map((day,i)=>{
            const focused=i===selected;
            const h=day.total?Math.max(3,day.total/ceiling*height):2;
            const show=count===7||step>=27||i%2===1;
            return <View style={styles.column} key={day.day}>
              <Bar {...{day,h,rise,t}} width={count===7?'47%':'57%'} focus={focused} strong={selected<0||focused}/>
              {show&&<Label numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.day,
                {fontWeight:focused?'700':'400',color:focused?t.accent:t.muted}]}>{day.axis}</Label>}
            </View>;
          })}
        </View>
      </View>
    <View pointerEvents="none" style={[styles.scale,{height:height+20}]}>
      {[ceiling,ceiling/2,0].map(n=><Label key={n} maxFontSizeMultiplier={1.15}
        style={[styles.tick,{color:t.muted}]}>{n}</Label>)}
    </View>
  </View>;
}

// Scope a selection to this particular calendar window. Background updates
// can refresh today's totals without disturbing the selected date.
// A page with its own message for an empty period turns off emptyText.
export function PracticeChart({days,onPeriod,emptyText=true}){
  const t=useTheme();
  const {width,fontScale}=useWindowDimensions();
  const narrow=width<360||fontScale>1.23;
  const {summary,rows,ceiling}=useMemo(()=>chartData(days),[days]);
  const [selected,setSelected]=useState(-1);
  const current=useRef(-1);
  const range=days.length+'-'+days[days.length-1].day;
  useLayoutEffect(()=>{current.current=-1;setSelected(-1);},[range]);
  const value=rows[selected]||summary;
  const focused=selected>=0;
  const focus=useRef(new Animated.Value(0)).current;
  useLayoutEffect(()=>{
    const motion=Animated.timing(focus,{toValue:focused?1:0,duration:160,easing:quick,useNativeDriver:!web});
    motion.start();
    return ()=>motion.stop();
  },[focus,focused]);
  // The chart is simply there at first. Only another period makes it move.
  const settled=useRef(false);
  useLayoutEffect(()=>{settled.current=true;},[]);
  function choose(i,tick=true){
    if(i===current.current)return;
    current.current=i;
    if(tick)feedback('select');
    setSelected(i);
  }
  const picker=useMemo(()=><SlidePicker items={periods} value={days.length} onChange={onPeriod}
    accessibilityLabel="统计时段" style={narrow?styles.full:styles.picker}/>,[days.length,onPeriod,narrow]);
  return <View collapsable={false} style={styles.full}>
    {narrow&&picker}
    <View style={[styles.header,narrow&&styles.stackedHeader]}>
      <Label style={[styles.period,{color:t.muted}]} numberOfLines={1} adjustsFontSizeToFit>{value.title}</Label>
      {!narrow&&picker}
    </View>
    {summary.total?<>
      <View pointerEvents="none" style={[styles.amount,narrow&&styles.stackedAmount]}>
        <Label style={styles.total} numberOfLines={1} adjustsFontSizeToFit>{value.total}</Label>
        <Label style={{fontSize:16,color:t.muted,fontWeight:'500'}} numberOfLines={1}>次练习</Label>
      </View>
      <View style={styles.legendRow}>
        <Legend label="新词" count={value.learn} color={t.accent}/>
        <Legend label="复习" count={value.review} color={t.accent} review/>
        <Animated.View style={[styles.reset,{opacity:focus}]} pointerEvents={focused?'auto':'none'}
          accessibilityElementsHidden={!focused} importantForAccessibility={focused?'auto':'no-hide-descendants'}>
          <Pressable accessibilityRole="button" accessibilityLabel="返回统计总览" disabled={!focused}
            onPress={()=>choose(-1)} style={({pressed})=>[styles.resetButton,pressed&&pressedText]}>
            <Label style={{fontSize:15,fontWeight:'500',color:t.accent}}>总览</Label>
          </Pressable>
        </Animated.View>
      </View>
      <Bars key={range} {...{rows,ceiling,selected,choose,summary,t,focus}} compact={narrow}
        grow={settled.current&&!t.lessMotion}/>
    </>:emptyText?
      <Label style={{fontSize:16,color:t.muted,paddingVertical:28,textAlign:'center'}}>近 {days.length} 天还没有练习</Label>:null}
  </View>;
}

const styles=StyleSheet.create({
  full:{width:'100%'},grow:{flex:1},picker:{width:148},
  // The date and the control share a line. The number has the next one.
  header:{flexDirection:'row',alignItems:'center',gap:12,minHeight:44},
  stackedHeader:{minHeight:0,marginTop:8},
  period:{flex:1,fontSize:14},
  amount:{flexDirection:'row',alignItems:'baseline',gap:5,marginTop:-8},
  stackedAmount:{marginTop:1},
  total:{fontVariant:['tabular-nums'],fontSize:36,letterSpacing:-1,fontWeight:'600',flexShrink:1},
  legendRow:{flexDirection:'row',alignItems:'center',gap:18,minHeight:44,marginBottom:5},
  key:{flexDirection:'row',alignItems:'center',gap:6,flexShrink:1},
  dot:{height:9,width:9,borderRadius:5},
  legend:{fontSize:14,fontVariant:['tabular-nums'],flexShrink:1},
  reset:{marginLeft:'auto'},
  resetButton:{minHeight:44,minWidth:44,alignItems:'flex-end',justifyContent:'center'},
  plot:{flexDirection:'row',gap:9},
  columns:{marginTop:10,flexDirection:'row'},
  grid:{position:'absolute',left:0,right:0,height:StyleSheet.hairlineWidth,opacity:.17},
  guide:{position:'absolute',top:-4,bottom:0,left:-.5,width:1},
  column:{flex:1,alignItems:'center',justifyContent:'flex-end'},
  bar:{maxWidth:28,borderTopLeftRadius:5,borderTopRightRadius:5,borderBottomLeftRadius:1.5,
    borderBottomRightRadius:1.5,borderCurve:'continuous',overflow:'hidden'},
  day:{position:'absolute',top:'100%',marginTop:8,fontSize:12,fontVariant:['tabular-nums']},
  scale:{alignItems:'flex-end',justifyContent:'space-between',minWidth:19},
  tick:{fontSize:12,lineHeight:19,fontVariant:['tabular-nums']},
});
