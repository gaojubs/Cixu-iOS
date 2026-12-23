import React,{memo,useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Alert,Platform,View,useWindowDimensions} from 'react-native';
import * as Updates from 'expo-updates';
import {checkManually,runningVersion,updateStatus} from './updatePolicy';
import {waitForWrites} from './storage';
import {modes as hapticModes} from './feedbackPolicy';
import {feedback} from './feedback';
import {
  Button,ContentUnavailableView,ContextMenu,Form,Group,HStack,Image,Label,List,Menu,NavigationStack,
  Picker,ProgressView,RNHostView,Section,Spacer,Text,Toggle,Toolbar,ToolbarItem,useNativeState,VStack,ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityElement,accessibilityHidden,accessibilityLabel,alignmentGuide,animation,Animation,buttonBorderShape,
  buttonStyle,contentShape,contentTransition,controlSize,disabled,fixedSize,font,foregroundStyle,frame,ignoreSafeArea,labelsHidden,
  layoutPriority,lineLimit,listRowBackground,listRowInsets,listRowSeparator,
  listSectionSpacing,listStyle,menuOrder,minimumScaleFactor,monospacedDigit,navigationBarTitleDisplayMode,navigationTitle,
  opacity,padding,pickerStyle,scrollContentBackground,scrollDismissesKeyboard,searchable,shapes,tag,tint,
  createModifierWithEventListener,
} from '@expo/ui/swift-ui/modifiers';
import {Scene,useTheme} from './ui';
import {formRow,formRowBackground,hairline,listRow,ownStyles,pageEdges} from './rowStyle.ios';
import {daily,history,status} from './model';
import {libraryContentHeight,libraryIndex,previewMeaning,rowPronunciation} from './libraryData';
import {Segments,BookMenu} from './Apple';
import {SwiftMark} from './Symbols.ios';
import {DesktopIcons,hasIconAssets} from './DesktopIcons.ios';
import {WallpaperPicker} from './WallpaperPicker';
import {MovingContent} from './TabMotion.ios';
import {PracticeChart} from './PracticeChart';

const plain=buttonStyle('plain');
const stretch=frame({maxWidth:Infinity,alignment:'leading'});
const hit=contentShape(shapes.rectangle());
const clear=[listRowBackground('#00000000'),listRowSeparator('hidden')];
const viewport=[pageEdges];
const compactRow=listRowInsets({top:8,bottom:8,leading:16,trailing:16});
const listInsets=listRowInsets({top:9,bottom:9,leading:20,trailing:20});
// Starts the line under a row without text where the text of the others starts.
const underText=alignmentGuide('listRowSeparatorLeading',44);
// The line under a row of a list ends where its contents end.
const lineEnd=width=>alignmentGuide('listRowSeparatorTrailing',width-40);
const digit=monospacedDigit();
const unbounded=ignoreSafeArea({regions:'all',edges:'all'});
const small=font({textStyle:'subheadline'});
const single=[lineLimit(1),minimumScaleFactor(.75)];
const keyFor=item=>item.id;
const byState={all:'全部',new:'未学',learning:'在学',graduated:'掌握',familiar:'熟词',notebook:'单词本'};
const libraryFilters=Object.entries(byState).map(([id,title])=>({id,title}));
const schemes=[{id:'auto',title:'跟随系统'},{id:'light',title:'浅色'},{id:'dark',title:'深色'}];
const iosVersion=parseInt(String(Platform.Version),10);

function DetailArrow({t}) {
  return <Image systemName="chevron.right" size={13} color={t.muted+'a8'} modifiers={[accessibilityHidden()]}/>;
}
function numberMotion(t,value) {
  return t.lessMotion||iosVersion<17?[]:[contentTransition('numericText'),
    animation(Animation.smooth({duration:.28}),value)];
}

function Page({title,route,onSearch,onAdd=undefined,children}) {
  const t=useTheme();
  return <NavigationStack>
    <Toolbar>
      <ZStack modifiers={[navigationTitle(title),navigationBarTitleDisplayMode('inline')]}>
        <Group modifiers={[unbounded]}><RNHostView>
          <View pointerEvents="none" style={{flex:1}}><Scene/></View>
        </RNHostView></Group>
        <MovingContent route={route}>{children}</MovingContent>
      </ZStack>
      <Toolbar.Content>
        {onAdd?<ToolbarItem placement="topBarTrailing">
          <Button modifiers={[accessibilityLabel('添加或导入单词')]} onPress={onAdd}>
            <SwiftMark t={t} name="plus" color={t.ink} size={17}/>
          </Button>
        </ToolbarItem>:null}
        <ToolbarItem placement="topBarTrailing">
          <Button modifiers={[accessibilityLabel('查单词')]} onPress={onSearch}>
            <SwiftMark t={t} name="magnifyingglass" color={t.ink} size={17}/>
          </Button>
        </ToolbarItem>
      </Toolbar.Content>
    </Toolbar>
  </NavigationStack>;
}

function Empty({message,symbol,action,onPress}) {
  const t=useTheme();
  const button=<Button label={action} onPress={onPress}
    modifiers={[buttonStyle('bordered'),buttonBorderShape('capsule'),
      controlSize('large'),tint(t.accent)]}/>;
  return iosVersion>=17?<ContentUnavailableView title={message} systemImage={symbol} actions={button}
    modifiers={[...clear,frame({minHeight:208})]}/>:
    <VStack spacing={16} modifiers={[...clear,frame({minHeight:180,maxWidth:Infinity})]}>
      <Label title={message} systemImage={symbol}/>{button}
    </VStack>;
}

const wordStack=[stretch];
const wordTitle=font({textStyle:'title3',weight:'medium'});
const wordStatus=[small,layoutPriority(1),...single];

// Expo reuses this component for different items. The menu and handlers
// belong to the slot, but a tap must always resolve the last committed card.
function LibraryWord({item,style,onDetail,onSpeak}) {
  const current=useRef(item);
  useLayoutEffect(()=>{current.current=item;},[item]);
  const show=useCallback(()=>onDetail(current.current),[onDetail]);
  const menu=useMemo(()=><ContextMenu.Items>
    <Button label="朗读单词" systemImage="speaker.wave.2" onPress={()=>{feedback('select');onSpeak(current.current.word);}}/>
    <Button label="查看详情" systemImage="book" onPress={show}/>
  </ContextMenu.Items>,[onSpeak,show]);
  const kind=status(item);
  const ipa=rowPronunciation(item,style.budget-(kind==='new'?0:62));
  return <ContextMenu modifiers={style.row}>
    <ContextMenu.Trigger>
      <Button onPress={show} modifiers={style.button}>
        <HStack spacing={10} modifiers={style.stack}>
          <VStack alignment="leading" spacing={4} modifiers={wordStack}>
            <HStack spacing={9} alignment="firstTextBaseline">
              <Text modifiers={style.title}>{item.word}</Text>
              {ipa?<Text modifiers={style.ipa}>{ipa}</Text>:null}
            </HStack>
            <Text modifiers={style.subtitle}>{style.reader?item.meaning:previewMeaning(item.meaning)}</Text>
          </VStack>
          {kind!=='new'?<Text modifiers={style.status}>{byState[kind]}</Text>:null}
          {style.arrow}
        </HStack>
      </Button>
    </ContextMenu.Trigger>
    {menu}
  </ContextMenu>;
}

// The system's search field, kept in view. See SearchDrawer.swift.
const prompt='在词库中搜索单词或释义';
const searchDrawer=(query,cleared,onChange)=>ownStyles?
  createModifierWithEventListener('cixuSearchDrawer',event=>onChange(event?.text??''),{prompt,cleared}):
  searchable(query,{prompt,placement:'navigationBarDrawer',onChange});

function LibraryScreen({state,onDetail,onSearch,onDeck,onAdd,onBook,onSpeak}) {
  const t=useTheme();
  const {fontScale,width}=useWindowDimensions();
  const contentHeight=libraryContentHeight(fontScale);
  const [filter,setFilter]=useState('all');
  const [text,setText]=useState('');
  const query=useNativeState('');
  const [cleared,setCleared]=useState(0);
  const index=useMemo(()=>libraryIndex(state.cards,state.homeDeck),[state.cards,state.homeDeck]);
  const cards=useMemo(()=>index(filter,text),[index,filter,text]);
  function clearFilter() {
    setCleared(n=>n+1);
    query.set('');
    setText('');
    setFilter('all');
  }
  const style=useMemo(()=>({
    row:[listInsets,hairline,lineEnd(width)],button:[listRow(t)],
    budget:fontScale>1.18||t.reader?0:Math.floor((width-93)/Math.max(1,fontScale)),
    stack:[stretch,frame({minHeight:contentHeight}),hit],
    title:[wordTitle,layoutPriority(1),foregroundStyle(t.ink),...single],
    ipa:[font({textStyle:'footnote'}),foregroundStyle(t.muted),...single],
    subtitle:[small,foregroundStyle(t.muted),lineLimit(1)],
    status:[...wordStatus,foregroundStyle(t.accent)],
    arrow:<DetailArrow t={t}/>,reader:t.reader,
  }),[t.ink,t.muted,t.accent,t.dark,t.reader,contentHeight,width,fontScale]);
  const render=useCallback(({item})=><LibraryWord {...{item,style,onDetail,onSpeak}}/>,[style,onDetail,onSpeak]);
  const filtered=!!text||filter!=='all';
  return <Page {...{onSearch,onAdd}} title="词库" route={1}>
    <List modifiers={[listStyle('plain'),scrollContentBackground('hidden'),scrollDismissesKeyboard('interactively'),
      searchDrawer(query,cleared,setText),...viewport]}>
      <HStack modifiers={[...clear,listRowInsets({top:0,bottom:0,leading:20,trailing:20})]}>
        <BookMenu {...{t,state,onDeck,onBook,onAdd}}/>
        <Spacer/>
        <Text modifiers={[small,digit,foregroundStyle(t.muted),layoutPriority(1),...single,...numberMotion(t,cards.length)]}>{cards.length.toLocaleString()} 词</Text>
      </HStack>
      <Group modifiers={[...clear,listInsets]}><Segments label="学习状态" items={libraryFilters} value={filter} onChange={setFilter}/></Group>
      {cards.length?<List.ForEach data={cards} recycling overscanCount={15}
        estimatedItemSize={contentHeight} keyExtractor={keyFor}>{render}</List.ForEach>:
        <Empty symbol={text?'text.magnifyingglass':filter==='familiar'?'checkmark.circle':'book.closed'}
          action={filtered?'清除筛选':'添加或导入单词'} onPress={filtered?clearFilter:onAdd}
          message={text?'词库中没有匹配的词':filter==='all'?'这里还没有词':
          ({new:'没有未学的词',learning:'还没有在学的词',graduated:'还没有掌握的词',familiar:'还没有标记熟词',notebook:'查词时点「＋」即可收藏'})[filter]}/>}
    </List>
  </Page>;
}
export const Library=memo(LibraryScreen);

function Metric({label,value,t}) {
  return <VStack spacing={5} modifiers={[frame({maxWidth:Infinity}),accessibilityElement('combine'),
    accessibilityLabel(label+' '+value)]}>
    <Text modifiers={[font({textStyle:'title2',weight:'semibold'}),digit,foregroundStyle(t.ink),...single,
      ...numberMotion(t,parseInt(value,10))]}>{value}</Text>
    <Text modifiers={[small,foregroundStyle(t.muted),...single]}>{label}</Text>
  </VStack>;
}

function dateLabel(time,now) {
  const date=new Date(time);
  const today=new Date(now);
  const yesterday=new Date(now);
  yesterday.setDate(yesterday.getDate()-1);
  const dateText=date.toDateString()===today.toDateString()?'今天':
    date.toDateString()===yesterday.toDateString()?'昨天':
    (date.getFullYear()===today.getFullYear()?'':date.getFullYear()+' 年 ')+
      (date.getMonth()+1)+' 月 '+date.getDate()+' 日';
  return dateText+'  '+String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
}

export function Stats({state,now,onSearch,onHistory,onHome}) {
  const t=useTheme();
  const {width,fontScale}=useWindowDimensions();
  const narrow=width<365||fontScale>1.2;
  const [period,setPeriod]=useState(7);
  const metrics=useMemo(()=>daily(state,now,period),[state,now,period]);
  const {cardMap,graduated,familiar}=useMemo(()=>{
    const cardMap=new Map();
    let graduated=0,familiar=0;
    for (const card of state.cards) {
      cardMap.set(card.id,card);
      if (status(card)==='graduated') graduated++;
      if (card.familiar) familiar++;
    }
    return {cardMap,graduated,familiar};
  },[state.cards]);
  const records=useMemo(()=>history(state).filter(item=>cardMap.has(item.cardId)),[state,cardMap]);
  const hasActivity=metrics.week.some(d=>d.learn||d.review);
  const queue=[metrics.learn?'待学 '+metrics.learn+' 词':'',metrics.due?'待复习 '+metrics.due+' 词':''].filter(Boolean).join(' · ');
  const render=useCallback(({item})=>{
    const card=cardMap.get(item.cardId);
    const answer=item.marked?'熟词':({1:'不认识',2:'有点难',3:'认识',4:'很轻松'})[item.grade];
    return <Button modifiers={[listRow(t),listInsets,hairline,lineEnd(width)]} onPress={()=>onHistory(card,item)}>
      <HStack spacing={10} modifiers={[stretch,frame({minHeight:49}),hit]}>
        <VStack alignment="leading" spacing={4} modifiers={[stretch]}>
          <Text modifiers={[font({textStyle:'title3',weight:'medium'}),foregroundStyle(t.ink),...single]}>{card.word}</Text>
          <Text modifiers={[font({textStyle:'footnote'}),digit,foregroundStyle(t.muted),...single]}>{dateLabel(item.time,now)}</Text>
        </VStack>
        <Text modifiers={[small,foregroundStyle(t.accent),layoutPriority(1),...single]}>{answer}</Text>
        <DetailArrow t={t}/>
      </HStack>
    </Button>;
  },[cardMap,onHistory,now,width,t.muted,t.accent,t.ink,t.dark]);
  return <Page title="统计" route={2} onSearch={onSearch}>
    <List modifiers={[listStyle('plain'),scrollContentBackground('hidden'),...viewport]}>
      <VStack spacing={20} modifiers={[...clear,listRowInsets({top:6,bottom:14,leading:20,trailing:20})]}>
        <RNHostView matchContents={{vertical:true}}>
          <PracticeChart days={metrics.week} onPeriod={setPeriod} emptyText={false}/>
        </RNHostView>
        {hasActivity?null:<VStack spacing={15} modifiers={[frame({maxWidth:Infinity,minHeight:narrow?160:212})]}>
          <SwiftMark t={t} name="chart.bar" size={36}/>
          <Text modifiers={[font({textStyle:'headline'}),foregroundStyle(t.ink)]}>最近 {period} 天没有练习</Text>
          {queue?<Text modifiers={[small,foregroundStyle(t.muted)]}>{'全部词库 · '+queue}</Text>:null}
          <Button label="去学习" onPress={onHome} modifiers={[
            buttonStyle('bordered'),buttonBorderShape('capsule'),
            controlSize('large'),tint(t.accent)]}/>
        </VStack>}
        <HStack modifiers={[padding({top:8})]}>
          <Metric t={t} label="连续学习" value={metrics.streak+' 天'}/>
          <Metric t={t} label="已掌握" value={String(graduated)}/>
          <Metric t={t} label="熟词" value={String(familiar)}/>
        </HStack>
      </VStack>
      {records.length?<Text modifiers={[font({textStyle:'title3',weight:'semibold'}),foregroundStyle(t.ink),
        ...clear,listRowInsets({top:12,bottom:4,leading:20,trailing:20})]}>最近学习</Text>:null}
      {records.length?<List.ForEach data={records} estimatedItemSize={Math.max(49,Math.ceil(41*fontScale)+4)} keyExtractor={keyFor}>{render}</List.ForEach>:
        null}
    </List>
  </Page>;
}

function RowLabel({t,title,icon}) {
  return <Label title={title} icon={<SwiftMark t={t} name={icon} size={19}/>}
    modifiers={[foregroundStyle(t.ink),layoutPriority(1),...single]}/>;
}

// A setting that is changed once needs a row, not a permanent row of buttons.
// The whole row opens the menu, like the rows around it that open a panel. The
// menu grows out of its label, so that shows only the value. The name stays.
function MenuRow({t,label,icon,items,value,onChange}) {
  const current=items.find(item=>item.id===value)?.title||'';
  const row=part=><HStack spacing={8} modifiers={[stretch,frame({minHeight:32}),hit]}>
    <HStack modifiers={[layoutPriority(1),opacity(part==='name'?1:0)]}><RowLabel t={t} title={label} icon={icon}/></HStack>
    <Spacer minLength={4}/>
    <HStack spacing={8} modifiers={[opacity(part==='name'?0:1)]}>
      <Text modifiers={[small,foregroundStyle(t.muted),...single]}>{current}</Text>
      <Image systemName="chevron.up.chevron.down" size={12} color={t.muted+'a8'}/>
    </HStack>
  </HStack>;
  return <ZStack modifiers={[compactRow]}>
    <HStack modifiers={[accessibilityHidden()]}>{row('name')}</HStack>
    <Menu modifiers={[plain,menuOrder('fixed'),accessibilityLabel(label+'，'+current)]} label={row('value')}>
      <Picker label={label} selection={value} onSelectionChange={next=>{if (next!==value) onChange(next);}}
        modifiers={[pickerStyle('inline'),labelsHidden()]}>
        {items.map(item=><Text key={item.id} modifiers={[tag(item.id)]}>{item.title}</Text>)}
      </Picker>
    </Menu>
  </ZStack>;
}

function ChoiceRow({label,icon,detail='',onPress,t,disclosure=true,busy=false}) {
  return <Button onPress={onPress} modifiers={[formRow(t),compactRow,disabled(busy)]}>
    <HStack spacing={8} modifiers={[stretch,frame({minHeight:32}),hit]}>
      <RowLabel t={t} title={label} icon={icon}/>
      <Spacer minLength={4}/>
      {busy?<ProgressView modifiers={[controlSize('small'),tint(t.accent)]}/>:null}
      {detail?<Text modifiers={[small,foregroundStyle(t.muted),...single]}>{detail}</Text>:null}
      {disclosure?<DetailArrow t={t}/>:null}
    </HStack>
  </Button>;
}

function UpdateRow({t}) {
  const native=Updates.useUpdates();
  const [manual,setManual]=useState('idle');
  const status=updateStatus(native,manual);
  const progress=native.downloadProgress;
  const text={
    checking:'检查中…',downloading:progress>0?'下载中 '+Math.floor(progress*100)+'%':'下载中…',
    current:'已是最新',failed:'重试',ready:'已就绪',restarting:'正在重启…',
    idle:'',
  };
  async function reload() {
    setManual('restarting');
    try {
      await waitForWrites();
      await Updates.reloadAsync();
    } catch {
      setManual('ready');
      Alert.alert('暂时无法重启','请完全退出词序后重新打开，已下载的更新会自动应用。');
    }
  }
  async function press() {
    if (status==='ready') {
      Alert.alert('应用更新','现在重新打开词序，或等下次启动时自动应用。',[
        {text:'稍后',style:'cancel'},{text:'现在重启',onPress:reload},
      ]);
      return;
    }
    if (['checking','downloading','restarting'].includes(status)) return;
    setManual('checking');
    try {setManual(await checkManually(Updates));}
    catch {setManual('failed');}
  }
  return <ChoiceRow t={t} icon="arrow.down.circle" onPress={press} disclosure={false}
    busy={['checking','downloading','restarting'].includes(status)}
    label={status==='ready'?'应用更新':status==='failed'?'更新检查失败':'检查更新'} detail={text[status]}/>;
}

const versionLine=[font({textStyle:'footnote'}),digit,lineLimit(),fixedSize({horizontal:false,vertical:true})];

export function Settings({state,onDeck,onSearch,onAdd,onData,onAbout,onGoal}) {
  const t=useTheme();
  const version=useMemo(()=>runningVersion(Updates,__DEV__,require('../app.json').expo.version),[]);
  const {height,fontScale}=useWindowDimensions();
  const compact=height-t.top-t.bottom<842 || fontScale>1.05;
  const rowBackground=formRowBackground(t);
  return <Page title="设置" route={3} onSearch={onSearch}>
    <Form modifiers={[scrollContentBackground('hidden'),listSectionSpacing(compact?'compact':'default'),tint(t.accent),...viewport]}>
      <Section title="学习" modifiers={[rowBackground]}>
        <ChoiceRow t={t} label="当前词库" icon="book" detail={state.homeDeck||'全部词库'} onPress={onDeck}/>
        <ChoiceRow t={t} label="每日新词" icon="scope" detail={state.settings.goal+' 词'} onPress={onGoal}/>
      </Section>
      <Section title="声音与触感" modifiers={[rowBackground]}>
        <ChoiceRow t={t} label="朗读声音" icon="speaker.wave.2" detail={{alba:'Alba · 英式',us:'系统 · 美式',gb:'系统 · 英式'}[t.voice]} onPress={()=>onAbout('voice')}/>
        <Toggle isOn={t.speak} onIsOnChange={v=>t.setOption('speak',v)} modifiers={[compactRow,frame({minHeight:32})]}>
          <RowLabel t={t} title="自动朗读新单词" icon="waveform"/>
        </Toggle>
        <MenuRow t={t} label="触感反馈" icon="hand.tap" items={hapticModes} value={t.haptics} onChange={v=>t.setOption('haptics',v)}/>
      </Section>
      <Section title="外观" modifiers={[rowBackground]}>
        <MenuRow t={t} label="显示模式" icon="circle.lefthalf.filled" items={schemes} value={t.scheme}
          onChange={v=>{feedback('select');t.setOption('scheme',v);}}/>
        <VStack modifiers={[stretch,listRowInsets({top:9,bottom:9,leading:12,trailing:12}),underText]}>
          <RNHostView matchContents={{vertical:true}}>
            <WallpaperPicker t={t}/>
          </RNHostView>
        </VStack>
        {hasIconAssets?<DesktopIcons t={t} modifiers={[compactRow]} label={<RowLabel t={t} title="桌面图标" icon="app"/>}/>:null}
      </Section>
      <Section title="词库与数据" modifiers={[rowBackground]}>
        <ChoiceRow t={t} label="添加或导入单词" icon="plus" onPress={onAdd}/>
        <ChoiceRow t={t} label="导出备份" icon="square.and.arrow.up" disclosure={false} onPress={()=>onData('export')}/>
        <ChoiceRow t={t} label="从备份恢复" icon="arrow.counterclockwise" disclosure={false} onPress={()=>onData('restore')}/>
      </Section>
      <Section title="关于词序" modifiers={[rowBackground]} footer={
        <VStack alignment="leading" spacing={4} modifiers={[stretch,foregroundStyle(t.muted),padding({bottom:8})]}>
          <Text modifiers={versionLine}>{'版本 '+version.installed+(!__DEV__&&Updates.isEnabled?'（'+version.update+'）':'')}</Text>
        </VStack>}>
        <ChoiceRow t={t} label="来源与鸣谢" icon="info.circle" onPress={()=>onAbout('credits')}/>
        {!__DEV__&&Updates.isEnabled?<UpdateRow t={t}/>:null}
      </Section>
    </Form>
  </Page>;
}
