import React, {memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  Animated, Easing, FlatList, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions,
} from 'react-native';
import {
  Action, fittedHeading, Glass, Glyph, IconButton, Label, pressedText, Progress, Row, SectionTitle, SlidePicker, useTheme,
} from './ui';
import {SearchField} from './SearchField';
import {apple} from './Apple';
import {daily, history, status} from './model';
import {studyExamples, isTarget} from './dictionary';
import {libraryIndex,previewMeaning,rowPronunciation} from './libraryData';
import {actionTitle} from './studyPlan';
import {feedback} from './feedback';
import {PracticeChart} from './PracticeChart';
import {WallpaperPicker} from './WallpaperPicker';

const routes=['学习','词库','统计','设置'];
const names={all:'全部',new:'未学',learning:'在学',graduated:'掌握',familiar:'熟词',notebook:'单词本'};
const horizontal=24;
const dayNames=['日','一','二','三','四','五','六'];
const bottomSpace=t=>Math.max(14,t.bottom)+96;
const libraryFilters=Object.entries(names).map(([id,title])=>({id,title}));

export function ScreenHeader({route,children=null,sub='',onSearch}) {
  const t=useTheme();
  return <View style={[styles.heading,{paddingTop:t.top+12}]}>
    <View style={{flex:1}}>
      <Label accessibilityRole="header" style={styles.title}>{routes[route]}</Label>
      {!!sub&&<Label style={[styles.sub,{color:t.muted}]}>{sub}</Label>}
    </View>
    {children}
    {onSearch&&<IconButton name="magnifyingglass" label="查单词" onPress={onSearch} glass/>}
  </View>;
}

function PreviewLine({text,word,t,mini}) {
  const pieces=useMemo(()=>{
    let offset=0;
    return text.split(/([a-zA-Z]+(?:[-'’][a-zA-Z]+)*)/g).map((part,i)=>{
      const at=offset;
      offset+=part.length;
      return i%2&&isTarget(part,word,text,at)?
        <Text key={i} style={{color:t.ink,fontWeight:'600'}}>{part}</Text>:part;
    });
  },[text,word,t.ink]);
  return <Label numberOfLines={mini?2:3} style={[styles.preview,{color:t.muted}]}>{pieces}</Label>;
}

export function Home({state,plan,onStart,onEndPractice,onSearch,onDeck,onBook,onAdd,onSpeak,onRoute,now,onScroll}) {
  const t=useTheme();
  const {height,width,fontScale}=useWindowDimensions();
  const date=new Date(now);
  const mini=height<740||fontScale>1.16;
  const data=useMemo(()=>daily(state,now),[state,now]);
  const deck=state.homeDeck;
  const shift=useRef(new Animated.Value(0)).current;
  const lastPreview=useRef('');
  // Lead with whatever is ready. The other queue is one direct tap away.
  const preferred=plan[plan.preferred];
  const alternate=plan[plan.preferred==='review'?'learn':'review'];
  const option=preferred.first?preferred:alternate;
  const other=preferred.first&&alternate.first?alternate:null;
  // Either of the two may be a practice that was left halfway.
  const practice=[option,other].map(o=>o?.saved).find(r=>r?.items[r.position].practice);
  const {mode,first,context:exampleIndex}=option;
  const switchDeck=!first&&!!deck&&(data.learn+data.due)>0;
  const emptyDeck=!state.cards.length;
  const empty=emptyDeck?'还没有单词':switchDeck?'这个词库今天学完了':'今天学完了';
  const hint=emptyDeck?'添加单词，或导入自己的词库。':switchDeck?'其他词库还有词要学。':'明天再来。';
  const alternative=emptyDeck?'添加或导入单词':switchDeck?'切换词库':'查看统计';
  // Keep the progress row and the two actions still when a sentence changes
  // length. Only the word, pronunciation and example move together.
  const preview=mode+'-'+deck+'-'+(first?.id||'');
  useLayoutEffect(()=>{
    const previous=lastPreview.current;
    lastPreview.current=preview;
    if (!previous||previous===preview||t.lessMotion) {shift.setValue(0);return;}
    shift.setValue(mode==='review'?-1:1);
    const motion=Animated.timing(shift,{toValue:0,duration:212,easing:Easing.out(Easing.cubic),
      useNativeDriver:Platform.OS!=='web'});
    motion.start();
    return ()=>motion.stop();
  },[preview,shift,mode,t.lessMotion]);
  const contexts=first?studyExamples(first):[];
  const sentence=contexts.length?contexts[exampleIndex%contexts.length]:null;
  const shortDate=(date.getMonth()+1)+'月'+date.getDate()+'日';
  const goal=Math.max(1,state.settings.goal);
  const surface=width<365?18:24;
  const heading=mini?44:54;
  const previewSize=Platform.OS==='web'&&first?
    fittedHeading(first.word,Math.min(520,width-2*surface),heading,t.serif):heading;
  return <ScrollView style={styles.flex} contentContainerStyle={[styles.home,{paddingHorizontal:surface,paddingBottom:bottomSpace(t)}]}
    contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets={false}
    showsVerticalScrollIndicator={false} scrollEventThrottle={24} onScroll={onScroll}>
    <View style={[styles.heroTop,apple?{paddingTop:t.top-2,marginRight:(width<414?16:20)-surface}:{paddingTop:t.top+12}]}>
      {apple?<apple.DeckButton {...{t,state,onDeck,onBook,onAdd}}/>:<Glass radius={24} style={{maxWidth:'81%'}}>
        <Pressable onPress={onDeck} accessibilityLabel="选择学习词库" accessibilityRole="button" style={styles.deck}>
          <Glyph name="book" size={17}/><Label numberOfLines={1} style={{maxWidth:'82%',fontSize:14,fontWeight:'500'}}>{deck||'全部词库'}</Label>
          <Glyph name="chevron.down" size={12}/>
        </Pressable>
      </Glass>}
      <IconButton name="magnifyingglass" label="查单词" glass onPress={onSearch}/>
    </View>
    <View style={{minHeight:mini?20:Math.min(142,height*.16),flexGrow:1}}/>
    <View style={styles.homeContent}>
      {apple?<apple.Today t={t} date={shortDate+'  周'+dayNames[date.getDay()]} shortDate={shortDate}
        learn={data.count.learn} goal={goal} due={plan.review.left} onPress={()=>onRoute(2)}/>:
        <Pressable onPress={()=>onRoute(2)} accessibilityRole="button" accessibilityLabel="查看今天的统计" style={styles.progressLine}>
          <Label style={{fontSize:13,color:t.muted}}>新词 {data.count.learn} / {goal}</Label>
          <Progress value={Math.min(1,data.count.learn/goal)} label="今日新词进度"/>
          <Label style={{fontSize:13,color:t.muted}}>待复习 {plan.review.left}</Label>
        </Pressable>}
      <Animated.View style={{minHeight:!first?0:mini?150:186,justifyContent:'center',
        transform:[{translateX:Animated.multiply(shift,13)}],
        opacity:shift.interpolate({inputRange:[-1,0,1],outputRange:[.4,1,.4]})}}>
      <View style={[styles.heroWord,{minHeight:mini?52:64}]}>
        <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.42} style={{fontFamily:first?t.serif:t.body,
          fontSize:first?previewSize:28,fontWeight:'600',letterSpacing:first?-1.65:-.4,flexShrink:1}}>{first?.word||empty}</Label>
      </View>
      {first?<Pressable accessibilityLabel={'朗读单词 '+first.word} accessibilityRole="button"
        onPress={()=>{feedback('select');onSpeak(first.word);}} style={({pressed})=>[styles.listen,pressed&&pressedText]}>
        <Label style={{fontSize:17,color:t.muted,flexShrink:1}}>{first.phonetic||'朗读'}</Label>
        <Glyph name="speaker.wave.2.fill" color={t.accent} size={18}/>
      </Pressable>:null}
      {sentence&&<PreviewLine text={sentence.en} word={first.word} t={t} mini={mini}/>}
      {!first&&<Label style={[styles.preview,{color:t.muted}]}>{hint}</Label>}
      </Animated.View>
      <View style={{height:mini?12:22}}/>
      <Action title={first?actionTitle(option):alternative}
        icon={first?(apple?'play.fill':'arrow.right'):emptyDeck?'plus':switchDeck?'books.vertical':'chart.bar'} primary
        onPress={()=>first?onStart(mode):emptyDeck?onAdd():switchDeck?onDeck():onRoute(2)}/>
      {other&&<Action title={actionTitle(other)} style={{marginTop:10}} onPress={()=>onStart(other.mode)}/>}
      {practice&&
        <Pressable style={({pressed})=>[styles.resume,pressed&&pressedText]} accessibilityRole="button" onPress={()=>onEndPractice(practice)}>
          <Label style={{color:t.accent,fontSize:15}}>结束重练</Label>
        </Pressable>}
    </View>
  </ScrollView>;
}

const libraryKey=item=>item.id;
const rowPress=({pressed})=>pressed?styles.pressedWord:styles.wordRow;
function LibraryRow({item,onDetail,budget}) {
  const t=useTheme();
  const kind=status(item);
  const ipa=rowPronunciation(item,budget-(kind==='new'?0:62));
  return <Pressable onPress={()=>onDetail(item)} accessibilityRole="button" style={rowPress}>
    <View style={styles.wordLabels}>
      <View style={styles.baseline}>
        <Label style={[styles.wordTitle,{fontFamily:t.serif,flexShrink:1}]} numberOfLines={1}>{item.word}</Label>
        {!!ipa&&<Label style={{fontSize:13,color:t.muted,marginLeft:9,flexShrink:2}} numberOfLines={1}>{ipa}</Label>}
      </View>
      <Label style={[styles.wordGloss,{color:t.muted}]} numberOfLines={1}>{t.reader?item.meaning:previewMeaning(item.meaning)}</Label>
    </View>
    {kind!=='new'&&<Label style={{fontSize:13,color:t.accent}}>{names[kind]}</Label>}
    <View accessible={false} style={[styles.wordArrow,{borderColor:t.muted}]}/>
  </Pressable>;
}
const WordRow=memo(LibraryRow);

export function Library({state,onDetail,onSearch,onDeck,onAdd,onScroll}) {
  const t=useTheme();
  const [filter,setFilter]=useState('all');
  const [text,setText]=useState('');
  const deck=state.homeDeck;
  const list=useRef(null);
  const index=useMemo(()=>libraryIndex(state.cards,deck),[state.cards,deck]);
  const cards=useMemo(()=>index(filter,text),[index,filter,text]);
  const {fontScale,width}=useWindowDimensions();
  const budget=fontScale>1.18||t.reader?0:Math.floor((width-93)/Math.max(1,fontScale));
  const rowHeight=31+Math.ceil(28*fontScale)+Math.ceil(18*fontScale);
  const rowStyle=useMemo(()=>({height:rowHeight}),[rowHeight]);
  const layout=useCallback((_,i)=>({index:i,length:rowHeight,offset:rowHeight*i}),[rowHeight]);
  const render=useCallback(({item})=><View style={rowStyle}><WordRow item={item} budget={budget} onDetail={onDetail}/></View>,[onDetail,rowStyle,budget]);
  useEffect(()=>{list.current?.scrollToOffset({offset:0,animated:false});},[filter,text,deck]);
  return <View style={styles.flex}>
    <ScreenHeader route={1} onSearch={onSearch}><IconButton label="添加或导入单词" name="plus" onPress={onAdd} glass/></ScreenHeader>
    <View style={styles.libraryControls}>
      <Pressable accessibilityRole="button" onPress={onDeck} style={[styles.inline,{minHeight:40}]}>
        <Label numberOfLines={1} style={{fontWeight:'500',flexShrink:1}}>{deck||'全部词库'}</Label>
        <Glyph name="chevron.down" size={12}/><View style={styles.flex}/>
        <Label style={{fontSize:13,color:t.muted}}>{cards.length.toLocaleString()} 词</Label>
      </Pressable>
      <SearchField value={text} onChangeText={setText} placeholder="筛选单词或释义" clearLabel="清空筛选"/>
      <SlidePicker style={{marginTop:11}} items={libraryFilters} value={filter} onChange={setFilter} accessibilityLabel="学习状态"/>
    </View>
    <FlatList data={cards} ref={list} keyExtractor={libraryKey} getItemLayout={layout} initialNumToRender={12}
      windowSize={13} maxToRenderPerBatch={16} updateCellsBatchingPeriod={10} keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled" onScroll={onScroll} scrollEventThrottle={1}
      contentContainerStyle={{paddingHorizontal:horizontal,paddingBottom:bottomSpace(t)}}
      ListEmptyComponent={<Label style={[styles.empty,{color:t.muted}]}>{text?'词库中没有匹配的词':filter==='notebook'?'查词时点「＋」即可收藏':'这里还没有词'}</Label>}
      renderItem={render}/>
  </View>;
}

export function Stats({state,onSearch,now,onScroll,onHistory}) {
  const t=useTheme();
  const [period,setPeriod]=useState(7);
  const metrics=useMemo(()=>daily(state,now,period),[state,period,now]);
  const cards=useMemo(()=>new Map(state.cards.map(card=>[card.id,card])),[state]);
  const recent=useMemo(()=>history(state),[state]);
  const [amount,setAmount]=useState(12);
  const graduates=state.cards.filter(c=>status(c)==='graduated').length;
  const familiar=state.cards.filter(c=>status(c)==='familiar').length;
  return <ScrollView style={styles.flex} onScroll={onScroll} scrollEventThrottle={24} showsVerticalScrollIndicator={false}
    contentContainerStyle={{paddingBottom:bottomSpace(t)}}>
    <ScreenHeader route={2} onSearch={onSearch}/>
    <View style={styles.pad}>
      <View style={{marginTop:14,marginBottom:20}}>
        <PracticeChart days={metrics.week} onPeriod={setPeriod}/>
      </View>
      <View style={styles.metrics}>
        {[[metrics.streak,'连续学习'],[graduates,'已掌握'],[familiar,'熟词']].map(([value,label],i)=><View key={label} style={{gap:5}}>
          <Label style={{fontFamily:t.serif,fontSize:29}}>{value}{i===0?<Text style={{fontSize:13}}> 天</Text>:''}</Label>
          <Label style={{fontSize:13,color:t.muted}}>{label}</Label>
        </View>)}
      </View>
      <SectionTitle style={{marginTop:29}}>最近学习</SectionTitle>
      {!recent.length&&<Label style={{color:t.muted,lineHeight:23}}>学过的词会显示在这里。</Label>}
      {recent.slice(0,amount).map(e=>{
        const card=cards.get(e.cardId);
        if (!card) return null;
        const when=new Date(e.time);
        return <Pressable key={e.id} style={[styles.inline,{minHeight:56}]} accessibilityRole="button"
          onPress={()=>onHistory(card,e)}>
          <Label style={{flex:1,fontFamily:t.serif,fontSize:21}} numberOfLines={1}>{card.word}</Label>
          <Label style={{color:t.accent,fontSize:13}}>{e.marked?'熟词':e.grade===1?'不认识':e.grade===2?'有点难':e.grade===4?'很轻松':'认识'}</Label>
          <Label style={{color:t.muted,fontSize:12}}>{when.getMonth()+1}/{when.getDate()} {String(when.getHours()).padStart(2,'0')}:{String(when.getMinutes()).padStart(2,'0')}</Label>
          <Glyph name="chevron.right" size={12} color={t.muted}/>
        </Pressable>;
      })}
      {recent.length>amount&&<Action title="更早的记录" onPress={()=>setAmount(amount+30)}/>}
    </View>
  </ScrollView>;
}

export function Settings({state,onDeck,onSearch,onAdd,onData,onAbout,onGoal,onScroll}) {
  const t=useTheme();
  const compact=useWindowDimensions().height-t.top-t.bottom<630;
  const tint={true:t.accent,false:t.subtle};
  return <ScrollView style={styles.flex} onScroll={onScroll} scrollEventThrottle={24} showsVerticalScrollIndicator={false}
    contentContainerStyle={{paddingBottom:bottomSpace(t)}}>
    <ScreenHeader route={3} onSearch={onSearch}/>
    <View style={styles.pad}>
      <SectionTitle style={{marginTop:compact?8:20}}>学习</SectionTitle>
      <Row label="当前词库" icon="book" detail={state.homeDeck||'全部词库'} onPress={onDeck}/>
      <Row label="每日新词" icon="scope" detail={state.settings.goal+' 词'} onPress={onGoal}/>
      <Row label="自动朗读新单词" icon="waveform">
        <Switch accessibilityLabel="自动朗读新单词" trackColor={tint} value={t.speak} onValueChange={v=>t.setOption('speak',v)}/>
      </Row>
      <SectionTitle style={{marginTop:compact?18:32}}>外观</SectionTitle>
      <SlidePicker value={t.scheme} onChange={v=>t.setOption('scheme',v)} accessibilityLabel="显示模式"
        items={[{id:'auto',title:'跟随系统'},{id:'light',title:'浅色'},{id:'dark',title:'深色'}]}/>
      <View style={{marginTop:compact?10:14}}><WallpaperPicker t={t}/></View>
      <SectionTitle style={{marginTop:32}}>词库与数据</SectionTitle>
      <Row label="添加或导入单词" icon="plus" onPress={onAdd}/>
      <Row label="导出备份" icon="square.and.arrow.up" onPress={()=>onData('export')}/>
      <Row label="从备份恢复" icon="arrow.counterclockwise" onPress={()=>onData('restore')}/>
      <Row label="来源与鸣谢" icon="info.circle" onPress={()=>onAbout('credits')}/>
    </View>
  </ScrollView>;
}

const styles=StyleSheet.create({
  flex:{flex:1},pad:{paddingHorizontal:horizontal},
  home:{flexGrow:1,paddingHorizontal:horizontal},
  // On iPhone the search button stays where the toolbar of the other pages has it.
  heroTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
  deck:{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:15,minHeight:44},
  homeContent:{paddingTop:8,paddingBottom:5,alignSelf:'center',maxWidth:520,width:'100%'},
  heroWord:{justifyContent:'center',marginTop:4},
  listen:{alignSelf:'flex-start',flexDirection:'row',alignItems:'center',gap:12,minHeight:44,marginBottom:2},
  preview:{fontSize:17,lineHeight:24,letterSpacing:-.16},
  progressLine:{marginTop:9,minHeight:41,flexDirection:'row',alignItems:'center',gap:13},
  resume:{minHeight:54,alignItems:'center',justifyContent:'center'},
  heading:{paddingHorizontal:horizontal,paddingBottom:10,flexDirection:'row',alignItems:'center',gap:12},
  title:{fontSize:34,letterSpacing:-1,fontWeight:'600'},
  sub:{fontSize:14,marginTop:5},inline:{flexDirection:'row',alignItems:'center',gap:8},
  baseline:{flexDirection:'row',alignItems:'baseline',gap:6},
  libraryControls:{paddingHorizontal:horizontal,paddingBottom:10},
  wordRow:{flex:1,flexDirection:'row',alignItems:'center',gap:11},
  pressedWord:{flex:1,flexDirection:'row',alignItems:'center',gap:11,opacity:.5},
  wordLabels:{flex:1,gap:5},
  wordTitle:{fontSize:23,lineHeight:28,letterSpacing:-.45},
  wordGloss:{fontSize:14,lineHeight:18},
  wordArrow:{width:7,height:7,borderTopWidth:1.3,borderRightWidth:1.3,marginHorizontal:3,transform:[{rotate:'45deg'}]},
  empty:{textAlign:'center',fontSize:15,marginTop:74},
  metrics:{flexDirection:'row',alignItems:'center',justifyContent:'space-around',marginTop:20},
});
