import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated, Easing, FlatList, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions,
} from 'react-native';
import {
  Action, Card, fittedHeading, Glass, Glyph, IconButton, Label, pressedText, Progress, Row, SlidePicker, useTheme,
} from './ui';
import {Fading} from './Fading';
import {SearchField} from './SearchField';
import {apple} from './Apple';
import {daily, history, standing, status} from './model';
import {isTarget} from './dictionary';
import {dailyCard, wordOfDay} from './dailyWord';
import {readPreference, writePreference} from './preferences';
import {libraryIndex,previewMeaning,rowPronunciation} from './libraryData';
import {useRelated} from './related';
import {actionTitle} from './studyPlan';
import {feedback} from './feedback';
import {modes} from './feedbackPolicy';
import {PracticeChart} from './PracticeChart';
import {WallpaperPicker} from './WallpaperPicker';
import {expo} from '../app.json';

const routes=['学习','词库','统计','设置'];
const names={all:'全部',new:'未学',learning:'在学',graduated:'掌握',familiar:'熟词',notebook:'单词本'};
const horizontal=24;
const dayNames=['日','一','二','三','四','五','六'];
// The bar of the iPhone lies on the page. Elsewhere the page ends above it.
const bottomSpace=t=>apple?Math.max(14,t.bottom)+96:24;
const voices={alba:'Alba · 英式',us:'系统 · 美式',gb:'系统 · 英式'};
const schemes=[{id:'auto',title:'跟随系统'},{id:'light',title:'浅色'},{id:'dark',title:'深色'}];
const edges={top:14,bottom:26};
const libraryFilters=Object.entries(names).map(([id,title])=>({id,title}));

// The title and its buttons keep their place. What scrolls fades out below them.
function ScreenHeader({route,children=null,onSearch}) {
  const t=useTheme();
  return <View style={[styles.heading,{paddingTop:t.top+12}]}>
    <Label accessibilityRole="header" style={styles.title}>{routes[route]}</Label>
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

// One rare word a day, chosen at the moment this person first opens the app on
// that day. It stays until midnight, also when the app is closed in between.
function useDailyWord(now) {
  const day=new Date(now).toDateString();
  return useMemo(()=>{
    let saved=null;
    try {saved=JSON.parse(readPreference('daily-word')||'null');} catch { /* Any other word will do. */ }
    const today=wordOfDay(saved,now);
    if (today!==saved) try {writePreference('daily-word',JSON.stringify(today));} catch { /* It lasts until the app is closed. */ }
    return dailyCard(today.word);
  },[day]);
}

// One tap puts the word among the next ones to learn. After that, or if this
// person has learned it before, there is nothing left to tap.
function LearnButton({card,kind,onLearn}) {
  const t=useTheme();
  if (kind!=='open') return <View style={[styles.learn,{paddingHorizontal:0}]} accessible accessibilityLiveRegion="polite">
    <Glyph name="checkmark" size={14} color={t.muted}/>
    <Label numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.learnTitle,{color:t.muted}]}>{kind==='next'?'已加入':'已学过'}</Label>
  </View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={'把 '+card.word+' 加入学习'} accessibilityHint="学新词时优先安排"
    hitSlop={5} onPress={()=>onLearn(card)} style={({pressed})=>[styles.learn,{backgroundColor:t.soft},pressed&&pressedText]}>
    <Glyph name="plus" size={15} color={t.accent}/>
    <Label numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.learnTitle,{color:t.accent}]}>加入学习</Label>
  </Pressable>;
}

function DailyWord({card,kind,size,mini,onOpen,onLearn,onSpeak}) {
  const t=useTheme();
  const open=()=>onOpen(card);
  return <View style={styles.daily}>
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={'今日推荐 '+card.word+'，'+card.meaning}
      accessibilityHint="查看词条" style={({pressed})=>pressed&&pressedText}>
      <Label style={[styles.caption,{color:t.muted}]}>今日推荐</Label>
      <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.42} style={{fontFamily:t.serif,fontSize:size,
        fontWeight:'600',letterSpacing:-1.65}}>{card.word}</Label>
    </Pressable>
    <View style={styles.sound}>
      <Pressable accessibilityLabel={'朗读单词 '+card.word} accessibilityRole="button"
        onPress={()=>{feedback('select');onSpeak(card.word);}} style={({pressed})=>[styles.listen,pressed&&pressedText]}>
        <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.7} style={{fontSize:17,color:t.muted,flexShrink:1}}>{card.phonetic}</Label>
        <Glyph name="speaker.wave.2.fill" color={t.accent} size={18}/>
      </Pressable>
      <LearnButton {...{card,kind,onLearn}}/>
    </View>
    <Pressable onPress={open} accessible={false} style={({pressed})=>pressed&&pressedText}>
      <Label numberOfLines={1} style={styles.gloss}>{card.meaning}</Label>
      <PreviewLine text={card.example} word={card.word} t={t} mini={mini}/>
    </Pressable>
  </View>;
}

export function Home({state,plan,onStart,onEndPractice,onSearch,onDeck,onBook,onAdd,onSpeak,onRoute,onWord,onLearn,now,onScroll,horizon=null}) {
  const t=useTheme();
  const {height,width,fontScale}=useWindowDimensions();
  const date=new Date(now);
  const mini=height<740||fontScale>1.16;
  const data=useMemo(()=>daily(state,now),[state,now]);
  const word=useDailyWord(now);
  const {kind}=useMemo(()=>standing(state,word.word),[state,word]);
  const deck=state.homeDeck;
  // Lead with whatever is ready. The other queue is one direct tap away.
  const preferred=plan[plan.preferred];
  const alternate=plan[plan.preferred==='review'?'learn':'review'];
  const option=preferred.first?preferred:alternate;
  const other=preferred.first&&alternate.first?alternate:null;
  // Either of the two may be a practice that was left halfway.
  const practice=[option,other].map(o=>o?.saved).find(r=>r?.items[r.position].practice);
  const {mode,first}=option;
  const switchDeck=!first&&!!deck&&(data.learn+data.due)>0;
  const emptyDeck=!state.cards.length;
  const empty=emptyDeck?'还没有单词':switchDeck?'这个词库今天学完了':'今天学完了';
  const hint=emptyDeck?'选一个内置词库，或导入自己的单词。':switchDeck?'其他词库还有词要学。':'明天再来。';
  const alternative=emptyDeck?'选择词库':switchDeck?'切换词库':'查看统计';
  const shortDate=(date.getMonth()+1)+'月'+date.getDate()+'日';
  const goal=Math.max(1,state.settings.goal);
  const surface=width<365?18:24;
  const heading=mini?44:54;
  const size=Platform.OS==='web'?fittedHeading(word.word,Math.min(520,width-2*surface),heading,t.serif):heading;
  // The picture ends where the text begins. Once the day is done there is less
  // text, so the shade sinks with it and uncovers the rest of the picture.
  const placed=useRef(false);
  function place({nativeEvent:{layout:{y}}}) {
    if (!horizon) return;
    if (!placed.current||t.lessMotion) horizon.setValue(y);
    else Animated.timing(horizon,{toValue:y,duration:460,easing:Easing.inOut(Easing.cubic),
      useNativeDriver:Platform.OS!=='web'}).start();
    placed.current=true;
  }
  // The page keeps still under the finger. Only very large text needs to scroll.
  const [tall,setTall]=useState(false);
  const room=useRef({box:0,content:0});
  function measure(size) {
    const {box,content}=Object.assign(room.current,size);
    if (box&&content) setTall(content>box+1);
  }
  return <ScrollView style={styles.flex} contentContainerStyle={[styles.home,{paddingHorizontal:surface,paddingBottom:bottomSpace(t)}]}
    contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets={false} scrollEnabled={tall} bounces={false}
    alwaysBounceVertical={false} overScrollMode="never" onLayout={e=>measure({box:e.nativeEvent.layout.height})}
    onContentSizeChange={(_,content)=>measure({content})}
    showsVerticalScrollIndicator={false} scrollEventThrottle={24} onScroll={onScroll}>
    <View style={[styles.heroTop,apple?{paddingTop:t.top-2,marginRight:(width<414?16:20)-surface}:{paddingTop:t.top+12}]}>
      {apple?<apple.DeckButton {...{t,state,onDeck,onBook,onAdd}}/>:<Glass radius={24} style={{maxWidth:'81%'}}>
        <Pressable onPress={onDeck} accessibilityLabel="选择学习词库" accessibilityRole="button"
          style={({pressed})=>[styles.deck,pressed&&pressedText]}>
          <Glyph name="book" size={17}/><Label numberOfLines={1} style={{maxWidth:'82%',fontSize:14,fontWeight:'500'}}>{deck||'全部词库'}</Label>
          <Glyph name="chevron.down" size={12}/>
        </Pressable>
      </Glass>}
      <IconButton name="magnifyingglass" label="查单词" glass onPress={onSearch}/>
    </View>
    <View style={{minHeight:mini?20:Math.min(142,height*.16),flexGrow:1}}/>
    <View style={styles.homeContent} onLayout={place}>
      {apple?<apple.Today t={t} date={shortDate+'  周'+dayNames[date.getDay()]} shortDate={shortDate}
        learn={data.count.learn} goal={goal} due={plan.review.left} onPress={()=>onRoute(2)}/>:
        <Pressable onPress={()=>onRoute(2)} accessibilityRole="button" accessibilityLabel="查看今天的统计" style={styles.progressLine}>
          <Label style={{fontSize:13,color:t.muted}}>新词 {data.count.learn} / {goal}</Label>
          <Progress value={Math.min(1,data.count.learn/goal)} label="今日新词进度"/>
          <Label style={{fontSize:13,color:t.muted}}>待复习 {plan.review.left}</Label>
        </Pressable>}
      {emptyDeck?<View style={styles.done}>
        <Label accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.6} style={styles.doneTitle}>{empty}</Label>
        <Label style={[styles.preview,{color:t.muted}]}>{hint}</Label>
      </View>:<>
        {!first&&<View style={styles.finished}>
          <Glyph name="checkmark.circle" size={18} color={t.accent}/>
          <Label accessibilityRole="header" style={styles.finishedTitle}>{empty}</Label>
          <Label style={{fontSize:15,color:t.muted}}>{hint}</Label>
        </View>}
        <DailyWord card={word} onOpen={onWord} {...{kind,size,mini,onLearn,onSpeak}}/>
      </>}
      <View style={{height:mini?12:22}}/>
      <Action through title={first?actionTitle(option):alternative}
        icon={first?(apple?'play.fill':'arrow.right'):emptyDeck||switchDeck?'books.vertical':'chart.bar'} primary
        onPress={()=>first?onStart(mode):emptyDeck||switchDeck?onDeck():onRoute(2)}/>
      {other&&<Action through title={actionTitle(other)} style={{marginTop:10}} onPress={()=>onStart(other.mode)}/>}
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

export function Library({state,onDetail,onSearch,onDeck,onAdd}) {
  const t=useTheme();
  const [filter,setFilter]=useState('all');
  const [text,setText]=useState('');
  const deck=state.homeDeck;
  const list=useRef(null);
  const index=useMemo(()=>libraryIndex(state.cards,deck),[state.cards,deck]);
  const close=useRelated(text);
  const cards=useMemo(()=>index(filter,text,close),[index,filter,text,close]);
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
      <Pressable accessibilityRole="button" onPress={onDeck} style={({pressed})=>[styles.inline,{minHeight:44},pressed&&pressedText]}>
        <Label numberOfLines={1} style={{fontWeight:'500',flexShrink:1}}>{deck||'全部词库'}</Label>
        <Glyph name="chevron.down" size={12}/><View style={styles.flex}/>
        <Label style={{fontSize:13,color:t.muted}}>{cards.length.toLocaleString()} 词</Label>
      </Pressable>
      <SearchField value={text} onChangeText={setText} placeholder="筛选单词或释义" clearLabel="清空筛选"/>
      <SlidePicker style={{marginTop:11}} items={libraryFilters} value={filter} onChange={setFilter} accessibilityLabel="学习状态"/>
    </View>
    <Fading {...edges} style={styles.flex}><FlatList data={cards} ref={list} keyExtractor={libraryKey} getItemLayout={layout} initialNumToRender={12}
      windowSize={13} maxToRenderPerBatch={16} updateCellsBatchingPeriod={10} keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{paddingHorizontal:horizontal,paddingBottom:bottomSpace(t)}}
      ListEmptyComponent={<><Label style={[styles.empty,{color:t.muted}]}>{text?(deck?'“'+deck+'”':'词库')+'里没有匹配的词':filter==='notebook'?'查词时点「＋」即可收藏':'这里还没有词'}</Label>
        {!!text&&<Action title="查整本词典" style={{marginTop:20}} onPress={()=>onSearch('library',text.trim())}/>}</>}
      renderItem={render}/></Fading>
  </View>;
}

export function Stats({state,onSearch,now,onHistory}) {
  const t=useTheme();
  const [period,setPeriod]=useState(7);
  const metrics=useMemo(()=>daily(state,now,period),[state,period,now]);
  const cards=useMemo(()=>new Map(state.cards.map(card=>[card.id,card])),[state]);
  const recent=useMemo(()=>history(state),[state]);
  const [amount,setAmount]=useState(12);
  const graduates=state.cards.filter(c=>status(c)==='graduated').length;
  const familiar=state.cards.filter(c=>status(c)==='familiar').length;
  return <View style={styles.flex}>
    <ScreenHeader route={2} onSearch={onSearch}/>
    <Fading {...edges} style={styles.flex}><ScrollView showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:horizontal,paddingBottom:bottomSpace(t)}}>
      <View style={{marginTop:8,marginBottom:20}}>
        <PracticeChart days={metrics.week} onPeriod={setPeriod}/>
      </View>
      <View style={styles.metrics}>
        {[[metrics.streak,'连续学习'],[graduates,'已掌握'],[familiar,'熟词']].map(([value,label],i)=><View key={label} style={{gap:5}}>
          <Label style={{fontFamily:t.serif,fontSize:29}}>{value}{i===0?<Text style={{fontSize:13}}> 天</Text>:''}</Label>
          <Label style={{fontSize:13,color:t.muted}}>{label}</Label>
        </View>)}
      </View>
      <Label accessibilityRole="header" style={styles.section}>最近学习</Label>
      {!recent.length&&<Label style={{color:t.muted,lineHeight:23}}>学过的词会显示在这里。</Label>}
      {recent.slice(0,amount).map(e=>{
        const card=cards.get(e.cardId);
        if (!card) return null;
        const when=new Date(e.time);
        return <Pressable key={e.id} style={({pressed})=>[styles.inline,{minHeight:56},pressed&&pressedText]} accessibilityRole="button"
          onPress={()=>onHistory(card,e)}>
          <Label style={{flex:1,fontFamily:t.serif,fontSize:21}} numberOfLines={1}>{card.word}</Label>
          <Label style={{color:t.accent,fontSize:13}}>{e.marked?'熟词':e.grade===1?'不认识':e.grade===2?'有点难':e.grade===4?'很轻松':'认识'}</Label>
          <Label style={{color:t.muted,fontSize:12}}>{when.getMonth()+1}/{when.getDate()} {String(when.getHours()).padStart(2,'0')}:{String(when.getMinutes()).padStart(2,'0')}</Label>
          <Glyph name="chevron.right" size={12} color={t.muted}/>
        </Pressable>;
      })}
      {recent.length>amount&&<Action title="更早的记录" style={{marginTop:14}} onPress={()=>setAmount(amount+30)}/>}
    </ScrollView></Fading>
  </View>;
}

export function Settings({state,onDeck,onSearch,onAdd,onData,onAbout,onGoal}) {
  const t=useTheme();
  const toggle={trackColor:{true:t.accent,false:t.subtle},thumbColor:t.speak?t.buttonInk:t.dark?t.muted:t.raised,ios_backgroundColor:t.subtle};
  return <View style={styles.flex}>
    <ScreenHeader route={3} onSearch={onSearch}/>
    <Fading {...edges} style={styles.flex}><ScrollView showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:18,paddingTop:12,paddingBottom:bottomSpace(t)}}>
      <Card title="学习">
        <Row label="当前词库" icon="book" detail={state.homeDeck||'全部词库'} onPress={onDeck}/>
        <Row label="每日新词" icon="scope" detail={state.settings.goal+' 词'} onPress={onGoal}/>
      </Card>
      <Card title="声音与触感">
        <Row label="朗读声音" icon="speaker.wave.2" detail={voices[t.voice]} onPress={()=>onAbout('voice')}/>
        <Row label="自动朗读新单词" icon="waveform">
          <Switch accessibilityLabel="自动朗读新单词" {...toggle} value={t.speak} onValueChange={v=>t.setOption('speak',v)}/>
        </Row>
        <View style={styles.setting}>
          <Row label="触感反馈" icon="hand.tap"/>
          <SlidePicker items={modes} value={t.haptics} onChange={v=>t.setOption('haptics',v)} accessibilityLabel="触感反馈"/>
        </View>
      </Card>
      <Card title="外观">
        <View style={styles.setting}>
          <Row label="显示模式" icon="circle.lefthalf.filled"/>
          <SlidePicker items={schemes} value={t.scheme} onChange={v=>t.setOption('scheme',v)} accessibilityLabel="显示模式"/>
        </View>
        <View style={styles.wallpapers}><WallpaperPicker t={t}/></View>
      </Card>
      <Card title="词库与数据">
        <Row label="添加或导入单词" icon="plus" onPress={onAdd}/>
        <Row label="导出备份" icon="square.and.arrow.up" arrow={false} onPress={()=>onData('export')}/>
        <Row label="从备份恢复" icon="arrow.counterclockwise" arrow={false} onPress={()=>onData('restore')}/>
      </Card>
      <Card title="关于词序" footer={'版本 '+expo.version} style={{marginBottom:0}}>
        <Row label="来源与鸣谢" icon="info.circle" onPress={()=>onAbout('credits')}/>
      </Card>
    </ScrollView></Fading>
  </View>;
}

const styles=StyleSheet.create({
  flex:{flex:1},
  home:{flexGrow:1,paddingHorizontal:horizontal},
  // On iPhone the search button stays where the toolbar of the other pages has it.
  heroTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
  deck:{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:15,minHeight:44},
  homeContent:{paddingTop:8,paddingBottom:5,alignSelf:'center',maxWidth:520,width:'100%'},
  daily:{paddingTop:6},caption:{fontSize:14,lineHeight:19,fontWeight:'500'},
  gloss:{fontSize:17,lineHeight:24,fontWeight:'500',marginBottom:3},
  done:{paddingTop:10},doneTitle:{fontSize:28,lineHeight:38,fontWeight:'600',letterSpacing:-.4,marginBottom:3},
  finished:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',columnGap:7,rowGap:2,paddingTop:10,paddingBottom:4},
  finishedTitle:{fontSize:17,lineHeight:24,fontWeight:'600',letterSpacing:-.2},
  sound:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:14,marginBottom:2},
  listen:{flexShrink:1,flexDirection:'row',alignItems:'center',gap:12,minHeight:44},
  learn:{flexShrink:0,flexDirection:'row',alignItems:'center',gap:5,minHeight:36,paddingHorizontal:14,borderRadius:18,borderCurve:'continuous'},
  learnTitle:{fontSize:15,fontWeight:'600'},
  preview:{fontSize:17,lineHeight:24,letterSpacing:-.16},
  progressLine:{marginTop:9,minHeight:41,flexDirection:'row',alignItems:'center',gap:13},
  resume:{minHeight:54,alignItems:'center',justifyContent:'center'},
  heading:{paddingHorizontal:horizontal,paddingBottom:10,flexDirection:'row',alignItems:'center',gap:12},
  title:{flex:1,fontSize:32,letterSpacing:-.9,fontWeight:'600'},
  section:{fontSize:20,fontWeight:'600',letterSpacing:-.35,marginTop:29,marginBottom:9},
  setting:{paddingBottom:14},wallpapers:{paddingTop:12,paddingBottom:10},
  inline:{flexDirection:'row',alignItems:'center',gap:8},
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
