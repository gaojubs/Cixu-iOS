import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, Alert, Animated, AppState, BackHandler, Easing, Keyboard, Modal, PanResponder, Platform, StyleSheet, View} from 'react-native';
import {SafeAreaProvider, initialWindowMetrics} from 'react-native-safe-area-context';
import {setBackgroundColorAsync} from 'expo-system-ui';
import {say,stopVoice,warmVoice} from './src/pronunciation';
import {ratingCue} from './src/feedbackPolicy';
import {ThemeProvider, useTheme, Action, alarm, feedback, Label, Late, OnPanel, Raised, Scene} from './src/ui';
import {MainPages} from './src/Navigation';
import {apple} from './src/Apple';
import {FormSheet} from './src/Sheets';
import {usePull} from './src/useSearchPull';
import {studyPull} from './src/searchPull';
import {SearchSheet} from './src/SearchSheet';
import {Study,WordDetail} from './src/Study';
import {Finish} from './src/Finish';
import {load,dispatch} from './src/storage';
import {needsReadingUpgrade} from './src/readingUpgrade';
import {getLatest,canUndoSearchAdd,standing} from './src/model';
import {readPreference,writePreference} from './src/preferences';
import {pickWords,pickBackup,exportBackup,exportTemplate} from './src/transfer';
import {mark,next,previous,practiceMisses,progress} from './src/round';
import {studyPlan,comesToday,beginSession,loadSessions,saveSessions,refreshSessions,nextOption,actionTitle} from './src/studyPlan';
import {warmup,concealedMatch,deckCards,lookup} from './src/dictionary';
import {builtIn,deckCounts} from './src/decks';
import {exampleDeck} from './src/exampleWords';
import {useHomeWidgets} from './src/widgetBridge';
import {sheets,initial as noSheet,settled,leaving} from './src/sheetStack';
import {Preparation} from './src/preparation';
import {Guard} from './src/guard';
import {Bars} from './src/bars';
import {goBack,useBack} from './src/back';
import {ask,Questions} from './src/ask';

const web=Platform.OS==='web', android=Platform.OS==='android';

// Behind the app the window is white by day and black at night, just as the
// launch screen. iOS kept a light colour from earlier versions for every launch,
// so one at night began with a flash.
if (Platform.OS==='ios') setBackgroundColorAsync(null).catch(()=>{});

// UIKit presents the root page sheet. Within it, keep the same presentation
// and give drill-downs a direction instead of replacing the entire scene.
function SheetStage({depth,busy,back,children}) {
  const t=useTheme();
  const previous=useRef(depth);
  const x=useRef(new Animated.Value(0)).current;
  const current=useRef(null);
  current.current={depth,busy,back,lessMotion:t.lessMotion,reader:t.reader};
  useLayoutEffect(()=>{
    const from=previous.current;
    previous.current=depth;
    if (web||t.lessMotion||depth===from) {x.setValue(0);return;}
    x.setValue(depth>from?38:-18);
    const slide=Animated.timing(x,{toValue:0,duration:260,easing:Easing.out(Easing.cubic),useNativeDriver:true});
    slide.start();
    return ()=>slide.stop();
  },[depth,t.lessMotion,x]);
  const swipe=useMemo(()=>{
    const reset=()=>Animated.spring(x,{toValue:0,stiffness:470,damping:39,mass:1,useNativeDriver:true}).start();
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture:(_,g)=>Platform.OS==='ios'&&current.current.depth>1&&
        !current.current.busy&&!current.current.reader&&g.moveX-g.dx<23&&g.numberActiveTouches===1&&
        g.dx>8&&g.dx>Math.abs(g.dy)*1.6,
      onPanResponderMove:(_,g)=>{if(!current.current.lessMotion)x.setValue(Math.min(78,Math.max(0,g.dx*.44)));},
      onPanResponderRelease:(_,g)=>{
        // Settle in every case. Back may only ask about unsaved text, and then
        // this level stays.
        reset();
        if(!current.current.busy&&g.dx>15&&g.dx+g.vx*95>75){feedback('select');current.current.back();}
      },
      onPanResponderTerminate:reset,
    });
  },[x]);
  return <View style={[styles.root,{backgroundColor:t.panel}]} onAccessibilityEscape={back}>
    <Scene kind="panel"/>
    <Animated.View style={[styles.root,!apple&&styles.stage,android&&{paddingTop:t.top},{transform:[{translateX:x}]}]} {...swipe.panHandlers}>
      <OnPanel>{children}</OnPanel>
    </Animated.View>
  </View>;
}

// The time in which a second tap still belongs to a double tap. Buttons that
// change their meaning in place ignore it.
const doubleTap=350;

// Study and the pages lie on top of each other. The pages keep their place, so
// leaving a group does not build the four of them again.
function StudyLayer({visible,covered,cover,children}) {
  const t=useTheme();
  const last=useRef(null);
  const [settled,setSettled]=useState(visible);
  if (visible) last.current=children;
  useEffect(()=>{
    const fade=Animated.timing(cover,{toValue:visible?1:0,duration:t.lessMotion?0:visible?190:160,
      easing:Easing.out(Easing.cubic),useNativeDriver:Platform.OS!=='web'});
    fade.start();
    const rest=setTimeout(()=>{
      if (!visible) last.current=null;
      setSettled(visible);
    },doubleTap);
    return ()=>{fade.stop();clearTimeout(rest);};
  },[visible,cover,t.lessMotion]);
  if (!visible&&!settled) return null;
  return <>
    <Animated.View style={[StyleSheet.absoluteFill,{opacity:cover}]} pointerEvents={visible?'auto':'none'}
      accessibilityElementsHidden={!visible} importantForAccessibility={visible&&!covered?'auto':'no-hide-descendants'}>
      {last.current}
    </Animated.View>
    {/* The second half of a double tap must not reach the page that appears. */}
    {visible!==settled&&<View collapsable={false} style={StyleSheet.absoluteFill}/>}
  </>;
}

function Toast({text}) {
  const t=useTheme();
  const [shown,setShown]=useState(text);
  const alpha=useRef(new Animated.Value(0)).current;
  if (text&&text!==shown) setShown(text);
  useEffect(()=>{
    const fade=Animated.timing(alpha,{toValue:text?1:0,duration:text?220:160,
      easing:Easing.out(Easing.cubic),useNativeDriver:Platform.OS!=='web'});
    fade.start(({finished})=>{if (finished&&!text) setShown('');});
    return ()=>fade.stop();
  },[alpha,text]);
  if (!shown) return null;
  return <Animated.View pointerEvents="none" style={[styles.toast,{bottom:t.bottom+(apple?56:74),opacity:alpha},
    !t.lessMotion&&{transform:[{translateY:alpha.interpolate({inputRange:[0,1],outputRange:[9,0]})}]}]}>
    <Raised style={{paddingVertical:13,paddingHorizontal:18}}>
      <Label accessibilityLiveRegion="polite" style={{fontSize:14}}>{shown}</Label>
    </Raised>
  </Animated.View>;
}

function Broken({title,onPress,children=null}) {
  return <View style={styles.loading}>
    <Label accessibilityRole="alert" style={styles.hint}>这一页没有正常打开。</Label>
    <Action title={title} primary onPress={onPress}/>
    {children}
  </View>;
}

function AppContent() {
  const t=useTheme();
  const [state,setState]=useState(null);
  const [route,setRoute]=useState(0);
  const [sessions,setSessions]=useState([]);
  const round=sessions[0]||null;
  function setRound(value) {
    setSessions(old=>{
      const group=typeof value==='function'?value(old[0]):value;
      return group?[group,...old.slice(1)]:old.slice(1);
    });
  }
  const [studying,setStudying]=useState(false);
  const [sheet,setSheet]=useState(noSheet);
  const sheetNow=useRef(noSheet);
  const [search,setSearch]=useState(false);
  const panel=useRef(null);
  // How far the lookup has been pulled into the window. The page goes along.
  const shift=useRef(web?undefined:new Animated.Value(0,{useNativeDriver:true})).current;
  // What the library could not find, for the whole dictionary to look up.
  const asked=useRef('');
  const cover=useRef(new Animated.Value(0)).current;
  const [now,setNow]=useState(Date.now);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [loadError,setLoadError]=useState('');
  const [foreground,setForeground]=useState(true);
  const writing=useRef(false);
  const newest=useRef(null); // The records React was last given, drawn or not.
  const editorGuard=useRef(null);
  const [unsaved,setUnsaved]=useState(false);
  const onSwipe=useRef(null); // Saves what was chosen in a panel that is swiped away.
  const announcement=useRef(null);
  const blockedUntil=useRef(0);
  const continueAfter=useRef(0);
  const familiarAfter=useRef(0);
  const spelling=useRef(null); // The word that was left halfway in this group.
  const lastTransfer=useRef(-Infinity);
  const {stack}=sheet;
  const activeSheet=stack[stack.length-1];
  const showing=!!activeSheet||search;
  const item=studying?round?.items[round.position]:null;
  const current=item?state?.cards.find(c=>c.id===item.id):null;
  const plan=useMemo(()=>state&&(!studying||!current)?studyPlan(state,sessions,now):null,
    [state,sessions,studying,current,now]);
  const more=studying&&round&&!current?nextOption(plan,round):null;
  const hidden=current&&!round?.pending?current.word:null;

  const renew=useCallback(records=>{newest.current=records;setState(records);},[]);
  const notify=useCallback(text=>{
    clearTimeout(announcement.current);
    setMessage(text);
    announcement.current=setTimeout(()=>setMessage(''),3100);
  },[]);
  // A panel hides the page and the message at the bottom of it.
  const report=useCallback(text=>{
    if (sheetNow.current.phase==='open') setError(text);else notify(text);
  },[notify]);
  const speak=useCallback(async word=>{
    try {
      await say(word,t.voice);
    } catch { report('暂时无法朗读，请稍后重试。'); }
  },[report,t.voice]);
  function silence(){stopVoice();}
  useEffect(()=>{void warmVoice(t.voice).catch(()=>{});},[t.voice]);
  const initialize=useCallback(async()=>{
    setLoadError('');
    try {
      let snapshot=await load();
      let saved;
      try {saved=JSON.parse(readPreference('round')||'null');} catch {notify('本组位置无法读取，已答过的词仍保留学习记录。');}
      let active=loadSessions(snapshot,saved);
      if (needsReadingUpgrade(snapshot)) {
        try {
          snapshot=await dispatch({type:'upgradeReading',expectedRevision:snapshot.revision,
            protectedIds:active.flatMap(r=>r.items.map(item=>item.id))});
          active=active.map(r=>({...r,revision:snapshot.revision}));
        } catch {
          snapshot=await load();
          active=loadSessions(snapshot,saved);
          if (needsReadingUpgrade(snapshot)) notify('词库更新未完成，保留原词库，下次启动重试。');
        }
      }
      setSessions(active);
      renew(snapshot);
      setNow(Date.now());
      void warmup().catch(()=>{});
    } catch(e) {setLoadError(e.message||'无法读取本机词库');}
  },[notify,renew]);
  // The place in a group is written synchronously, so let the next card appear
  // first. The answers themselves are already in the database by then.
  const place=useRef({text:undefined,saved:undefined,timer:undefined});
  const savePlace=useCallback(()=>{
    const {current}=place;
    clearTimeout(current.timer);
    if (current.text===current.saved) return;
    try {writePreference('round',current.text);current.saved=current.text;}
    catch {notify('本组位置未保存，已答过的词仍保留学习记录。');}
  },[notify]);
  useEffect(()=>{
    initialize();
    const timer=setInterval(()=>setNow(Date.now()),45000);
    const listener=AppState.addEventListener('change',nextState=>{
      const visible=nextState==='active';
      setForeground(visible);
      if (visible) setNow(Date.now());else {savePlace();silence();}
    });
    return ()=>{clearInterval(timer);clearTimeout(announcement.current);listener.remove();silence();};
  },[initialize,savePlace]);
  useLayoutEffect(()=>{
    if (!state) return;
    const {current}=place;
    clearTimeout(current.timer);
    current.text=saveSessions(sessions);
    current.timer=setTimeout(savePlace,0);
  },[sessions,state,savePlace]);
  useEffect(()=>{
    if (current&&t.speak&&!round.pending) speak(current.word);
  },[current?.id,round?.position,t.speak,studying,speak]);
  // Taps can arrive faster than React renders. Decide on the ref, and answer
  // only a tap that did something.
  const move=useCallback(action=>{
    const next=sheets(sheetNow.current,{...action,at:performance.now()});
    if (next===sheetNow.current) return false;
    sheetNow.current=next;
    setSheet(next);
    return true;
  },[]);
  // A slow first render must not use up the time that a panel gets to arrive.
  useLayoutEffect(()=>{sheetNow.current={...sheetNow.current,at:performance.now()};},[sheet.phase,sheet.id]);
  // UIKit says when a sheet has gone. Do not wait for that word for ever.
  useEffect(()=>{
    if (sheet.phase!=='closing') return;
    const timer=setTimeout(()=>move({type:'gone',id:sheet.id}),apple?leaving:0);
    return ()=>clearTimeout(timer);
  },[sheet.phase,sheet.id,move]);
  // A finger on a page proves that no settled sheet is in front of it.
  const covered=useCallback(()=>{
    const {phase,at}=sheetNow.current;
    return phase==='open'&&performance.now()-at<settled;
  },[]);
  function show(type,sheet) {
    if (!move({type,panel:sheet})) return;
    feedback('select');Keyboard.dismiss();setError('');
  }
  const open=sheet=>show('open',sheet); // From a page or the search results.
  const push=sheet=>show('push',sheet); // From inside the panel.
  function quiet() {
    Keyboard.dismiss();silence();setError('');
  }
  function swiped() {
    quiet();onSwipe.current?.();
  }
  function back(force=false) {
    if (move({type:'back',force})) quiet();
  }
  function close() {
    if (writing.current) return;
    if (activeSheet?.type==='edit'&&editorGuard.current?.())
      ask({title:'放弃更改？',message:'词条中还有未保存的内容。',cancel:'继续编辑',proceed:'放弃更改',dark:t.dark,action:()=>back(true)});
    else back();
  }
  function closeSearch() {
    quiet();setSearch(false);
  }
  const secret=card=>!card||hidden&&(concealedMatch(card.word,hidden)||card.lemma&&concealedMatch(card.lemma,hidden));
  function detail(card) {if (!secret(card)) open({type:'detail',card});}
  function related(card) {if (!secret(card)) push({type:'detail',card});}
  // The word of the day may be in a list of this person's already.
  async function dailyEntry(card) {
    const full=await lookup(card.word,state.cards).catch(()=>null);
    return full?.id?full:{...card,meaning:full?.meaning||card.meaning};
  }
  async function recommended(card) {actions.current.detail(await dailyEntry(card));}
  // What its page shows is what gets learned.
  const choosing=useRef(false);
  async function learnDaily(card) {
    if (choosing.current) return;
    choosing.current=true;
    try {
      const {word,phonetic,meaning,example,examples}=await dailyEntry(card);
      await actions.current.learnNext({word,phonetic,meaning,example,examples});
    } finally {choosing.current=false;}
  }
  function learnNext(card) {
    return write({type:'learnNext',card,deck:notebookDeck},updated=>{
      if (updated===state) return;
      feedback('save');
      const {card:kept}=standing(updated,card.word);
      const today=comesToday(updated,refreshSessions(sessions,updated,{type:'learnNext',card}),kept.id);
      notify('已加入“'+kept.deck+'”，'+(today?'学新词时优先安排':'之后几天优先安排'));
    });
  }
  const openSearch=useCallback((source=undefined,query='')=>{
    if (hidden||search||covered()||writing.current) {panel.current?.cancel();return;}
    asked.current=query;
    panel.current?.show(); // It is on its way before React has drawn anything.
    move({type:'close'});
    if (source!=='gesture') feedback('select');
    setSearch(true);
  },[hidden,search,covered,move]);
  const cardPull=usePull({panel,onSearch:openSearch,
    allows:g=>studyPull(g,{ready:!!round?.pending&&!showing,top:t.top})});
  useLayoutEffect(()=>cardPull.cancel,[cardPull,studying]);
  async function write(action,onSaved) {
    // A control of an earlier drawing, such as a panel on its way out, was
    // tapped twice. What it asks for is already saved.
    if (writing.current||newest.current!==state) return false;
    writing.current=true;setError('');
    // A save takes a few milliseconds. Dim the controls only for a slow one,
    // or every answer makes them flicker.
    const slow=setTimeout(()=>setBusy(true),250);
    try {
      const updated=await dispatch({...action,expectedRevision:state.revision});
      renew(updated);setNow(Date.now());
      if (updated!==state) setSessions(old=>studying?
        (old.length>1?[old[0],...refreshSessions(old.slice(1),updated,action)]:old):
        refreshSessions(old,updated,action));
      onSaved(updated);
      return true;
    } catch(e) {
      // SQLite can report an error after the commit. Go on from what is stored,
      // or every later save would be refused as out of date.
      const stored=await load().catch(()=>null);
      if (stored&&stored.revision!==newest.current.revision) {
        setSessions(refreshSessions(sessions,stored,action));
        renew(stored);setStudying(false);
        report('学习记录已重新载入，请再试一次。');
      } else report(e.message);
      return false;
    } finally {clearTimeout(slow);writing.current=false;setBusy(false);}
  }
  const notebookDeck=state&&exampleDeck(state.homeDeck,studying?round?.deck:undefined);
  function notebookChanged(updated,cue='save') {
    // Quick additions and their undo never rebuild the group in progress.
    if (updated.revision!==state.revision) {
      if (studying) setRound(previous=>previous&&{...previous,revision:updated.revision});
      feedback(cue);
    }
  }
  async function addToNotebook(type,card,token,offset=undefined,session=undefined) {
    if (concealedMatch(token,hidden,card.example,offset) ||
        concealedMatch(card.word,hidden,card.example,offset)) return false;
    return write({type,card,token,deck:notebookDeck,session},notebookChanged);
  }
  const addFromExample=(card,token,offset)=>addToNotebook('addFromExample',card,token,offset);
  const addFromSearch=(card,token,session)=>addToNotebook('addFromSearch',card,token,undefined,session);
  function undoSearchAdd(card,token,session) {
    if (!canUndoSearchAdd(session,card,token) || sessions.some(r=>r.items.some(entry=>entry.id===card.id))) return false;
    return write({type:'undoSearchAdd',card,token,session},updated=>notebookChanged(updated,'undo'));
  }
  function commit(action) {
    // These two stay in place and would act on the result before, or back.
    const again=action.type==='undo'||action.type==='familiar';
    if (again&&performance.now()<blockedUntil.current) return;
    // A slow save ends the panel it came from, never one opened since.
    const {phase,id}=sheetNow.current,from=phase==='open'?id:null;
    write(action,updated=>{
      if (again) blockedUntil.current=performance.now()+doubleTap;
      if (action.type==='import'&&updated.cards.length===state.cards.length) {
        setError('这个词库里已有相同的词。');
        return;
      }
      if (updated!==state) {
        const removed=['undo','delete','reset','removeDeck'].includes(action.type)||action.type==='familiar'&&!action.value;
        feedback(removed?'undo':action.type==='homeDeck'?'select':action.type==='regrade'?'change':'save');
      }
      // The list shows at once what is left.
      if (action.type==='removeDeck') return;
      if (action.type==='import') notify('已添加 '+(updated.cards.length-state.cards.length)+' 个词');
      if (action.type==='addDeck') notify('已加入“'+action.deck+'”，共 '+deckCounts(updated.cards).get(action.deck).toLocaleString()+' 个词');
      if (action.type==='restore') notify('已恢复 '+updated.cards.length+' 个词');
      if (action.type==='edit'||activeSheet?.type==='detail'&&action.type!=='delete') {
        if (action.type==='edit'&&move({type:'back',force:true,id:from})) quiet();
        return;
      }
      move({type:'close',id:from});
      // Close the editor and the old detail, leaving the query underneath.
      // A list that was still being read has nothing to do with a search
      // opened since.
      if (!search||from!==null&&action.type!=='import'&&action.type!=='delete') closeSearch();
      else if (from!==null) quiet();
    });
  }
  // The lists that come with the app wait in the dictionary until one is
  // chosen for the first time.
  const reading=useRef(false);
  async function chooseDeck(name) {
    const deck=builtIn(name);
    if (!deck||deckCounts(state.cards).has(name)) {commit({type:'homeDeck',deck:name});return;}
    if (reading.current||writing.current) return;
    reading.current=true;
    try {
      const cards=await deckCards(deck.id);
      actions.current.commit({type:'addDeck',deck:name,cards});
    } catch {report('这个词库暂时无法打开，请重试。');}
    finally {reading.current=false;}
  }
  async function transfer(kind) {
    // A second tap would open another picker or share sheet over the first.
    const now=performance.now();
    if (writing.current||now-lastTransfer.current<800) return;
    lastTransfer.current=now;
    setError('');
    try {
      if (kind==='export') return void (await exportBackup(state)&&notify('备份已保存'));
      if (kind==='template') return void (await exportTemplate()&&notify('模板已保存'));
      const data=kind==='restore'?await pickBackup():await pickWords();
      if (data) move({type:'push',panel:{type:kind,data},force:true});
    } catch(e) {report(e.message);}
  }
  function begin(mode) {
    if (writing.current) return;
    const groups=beginSession(state,sessions,mode);
    if (!groups) {setNow(Date.now());notify('当前词库暂时没有可练习的词。');return;}
    spelling.current=null;
    feedback('start');Keyboard.dismiss();setSessions(groups);setStudying(true);
  }
  useHomeWidgets({state,sessions,theme:t.wallpaper,now,foreground,onOpen:link=>{
    // Keep a draft or pending import intact when opening from the Home Screen.
    if (writing.current||showing) return;
    if (link.type==='study') {
      if (studying) return;
      const choice=studyPlan(state,sessions);
      if (choice[choice.preferred].first) begin(choice.preferred);
      else setRoute(state.cards.length?2:1);
      return;
    }
    if (link.type==='word') {
      const selected=state.cards.find(c=>c.id===link.id);
      if (selected) {
        if (!studying) setRoute(1);
        detail(selected);
        return;
      }
      notify('这条词已不在当前词库中。');
    }
    // Preserve the interrupted group for the next visit.
    if (studying) {silence();setStudying(false);}
    setRoute(link.type==='stats'?2:1);
  }});
  function leave() {
    const finished=round?.position===round?.items.length;
    // On the last card 返回首页 appears where 继续 was.
    if (writing.current||finished&&performance.now()<blockedUntil.current) return;
    silence();setStudying(false);
    // Preserve a revealed answer, even on the last card. Only Continue
    // consumes an ordinary rating, including after a cold restart. A second
    // tap must not take the group that waits behind the finished one.
    if (finished) setSessions(old=>old[0]===round?old.slice(1):old);
    setRoute(0);
  }
  function continueStudy() {
    if(writing.current||!round.pending||performance.now()<continueAfter.current) return;
    silence();
    const upcoming=next(round);
    feedback(upcoming.position===upcoming.items.length?'complete':'next');
    // 认识 of a word that was not read yet appears where 继续 was.
    setRound(upcoming);blockedUntil.current=performance.now()+doubleTap;
  }
  function respond(grade) {
    if (!current||writing.current||performance.now()<blockedUntil.current||search||covered()) return;
    if (grade===0&&performance.now()<familiarAfter.current) return;
    if (move({type:'close'})) silence(); // Nothing can be in front of this card.
    const pending=round.pending;
    // Acknowledge the accepted finger action without waiting on storage.
    // Only celebrate the final familiar mark once the write is durable.
    const cue=ratingCue(grade,!!pending,round.position===round.items.length-1);
    if (cue!=='complete') feedback(cue);
    const after=updated=>{
      if (cue==='complete') feedback('complete');
      const rated=mark(round,updated,grade);
      if (grade===0) {
        silence();setRound(next(rated));
      } else setRound(rated);
      // The Continue button replaces Know at the same coordinates, and the
      // correction replaces Forgot. A second tap from the same double tap must
      // not dismiss the answer, change it, or mark the next word.
      blockedUntil.current=performance.now()+doubleTap;
      continueAfter.current=performance.now()+(grade===3&&!pending?doubleTap:150);
    };
    if (item.practice&&grade!==0) {after(state);return;}
    let action;
    if (grade===0) action={type:'familiar',id:current.id,value:true,learning:!item.practice,
      replaceEventId:item.practice?undefined:pending?.eventId};
    else if (pending) action={type:'regrade',id:current.id,eventId:pending.eventId,grade};
    else action={type:'rate',id:current.id,grade};
    write(action,after);
  }
  function undo() {
    if (!round || writing.current || performance.now()<blockedUntil.current) return;
    const answer=round.pending||round.answers[round.answers.length-1];
    if (!answer) return;
    feedback('undo');
    const back=revision=>{
      silence();setRound(previous(round,revision));
      blockedUntil.current=performance.now()+150;
      // A card has 熟词 where the finish page has this button. Tapping it again
      // to go further back must not mark the word.
      if (round.position===round.items.length) familiarAfter.current=performance.now()+600;
    };
    if (answer.practice&&answer.grade!==0) {back(state.revision);return;}
    write(answer.grade===0?{type:'familiar',id:answer.id,value:false}:
      {type:'undo',id:answer.id,eventId:answer.eventId},updated=>back(updated.revision));
  }
  function renderSheet() {
    if (!activeSheet) return null;
    if (activeSheet.type!=='detail')
      return <FormSheet key={stack.length+'-'+activeSheet.type} sheet={activeSheet} state={state} nested={stack.length>1} {...{editorGuard,onSwipe}} onUnsaved={setUnsaved}
        onClose={close} onData={transfer} onPush={push} onBook={chooseDeck} onDetail={related} onSpeak={speak} onCommit={commit} busy={busy} error={error}/>;
    const selected=activeSheet.card;
    const card=selected.id?state.cards.find(c=>c.id===selected.id):selected;
    if (!card) return <Action title="返回" onPress={close}/>;
    const id=card.id;
    const editing=!studying;
    return <>
      {error?<Label accessibilityRole="alert" style={{padding:12,textAlign:'center',color:alarm(t)}}>{error}</Label>:null}
      <WordDetail key={stack.length+'-'+(id||card.word)} {...{state,card,busy,notebookDeck,addFromExample}} nested={stack.length>1} onSpeak={speak} onDetail={related}
        onClose={close} protectedWord={hidden}
        onEdit={editing?()=>push({type:'edit',card}):undefined}
        onFamiliar={editing?()=>commit({type:'familiar',id,value:!card.familiar}):undefined}
        onRegrade={grade=>commit({type:getLatest(state,id)?'regrade':'rate',id,grade})}
        onUndo={()=>commit({type:'undo',id})} onReset={()=>commit({type:'reset',id})}
        onDelete={()=>commit({type:'delete',id})}/>
    </>;
  }
  // Opening or dismissing lookup should not ask SwiftUI to reconcile the
  // TabView, all of its lists and their embedded views. Keep callbacks live
  // without capturing an old sheet, a suspended round or an old revision.
  const actions=useRef(null);
  useLayoutEffect(()=>{actions.current={openSearch,begin,open,commit,detail,recommended,learnDaily,learnNext,transfer,chooseDeck};});
  // The clock and tab selection should not invalidate every recycled cell.
  const pageActions=useMemo(()=>({
    onEndPractice:group=>setSessions(old=>old.filter(r=>r!==group||!r.items[r.position]?.practice)),
    onSearch:(source,query)=>actions.current.openSearch(source,query),onStart:(...args)=>actions.current.begin(...args),
    onDeck:()=>actions.current.open({type:'deck'}),onBook:deck=>actions.current.chooseDeck(deck),
    onAdd:()=>actions.current.open({type:'add'}),onDetail:card=>actions.current.detail(card),onWord:card=>actions.current.recommended(card),onLearn:card=>actions.current.learnDaily(card),
    onGoal:()=>actions.current.open({type:'goal'}),
    onHistory:(card,event)=>actions.current.open({type:'history',card,event}),
    onAbout:type=>actions.current.open({type}),onData:kind=>actions.current.transfer(kind),
  }),[]);
  const live=useMemo(()=>!state?null:
    <MainPages {...{state,route,setRoute,plan,now,panel,shift}} {...pageActions} onSpeak={speak}/>,
    [state,route,plan,now,shift,speak,pageActions]);
  // Every answer changes the records. While a group covers the pages, leave
  // them as they are, and bring them up to date once when it ends.
  const pages=useRef(live);
  if (!studying) pages.current=live;
  useEffect(()=>{
    if (!android) return;
    const key=BackHandler.addEventListener('hardwareBackPress',goBack);
    return ()=>key.remove();
  },[]);
  useBack(route!==0,()=>setRoute(0));
  useBack(studying,leave);
  useBack(!!activeSheet,close);
  return <View collapsable={false} style={[styles.root,{backgroundColor:t.paper}]}>
    <Bars dark={t.dark} scheme={t.scheme}/>
    {state&&<Preparation state={state} idle={route===0&&!studying&&!search&&sheet.phase==='idle'&&foreground}/>}
    {!state?<View style={styles.loading}>
      <Scene kind="home"/>
      {loadError?<><Label style={styles.hint}>{loadError}</Label><Action title="重新打开词库" primary onPress={initialize}/></>:
        <Late><ActivityIndicator color={t.accent}/><Label style={{marginTop:14,color:t.muted}}>正在打开词库…</Label></Late>}
    </View>:<Animated.View style={[styles.root,{opacity:cover.interpolate({inputRange:[0,.99,1],outputRange:[1,1,0]})}]}
      pointerEvents={studying?'none':'auto'} accessibilityElementsHidden={studying}
      importantForAccessibility={studying||search?'no-hide-descendants':'auto'}>{pages.current}</Animated.View>}
    {state&&<StudyLayer visible={studying} covered={search} cover={cover}><View style={styles.root} {...cardPull.panHandlers}>
      <Scene kind="reading"/>
      <Animated.View style={[styles.study,shift&&!t.lessMotion&&{transform:[{translateY:shift}]}]}>
        {current?<Study {...{state,busy,notebookDeck,addFromExample}} card={current} {...progress(round)}
          exampleIndex={item.context??(item.retry?1:0)} revealed={!!round.pending} lastGrade={round.pending?.grade}
          onBack={leave} onUndo={undo} onSpeak={speak} onDetail={detail} onKnow={()=>respond(3)} onForgot={()=>respond(1)}
          onFamiliar={()=>respond(0)} onRate={respond} onContinue={continueStudy}/>:
          <Finish {...{round,state,busy}} unfinished={spelling} onHome={leave} onMore={()=>begin(more.mode)} moreTitle={more?actionTitle(more):''}
            onPractice={()=>{if (writing.current) return;feedback('start');setRound(practiceMisses(round));blockedUntil.current=performance.now()+doubleTap;}} onUndo={undo} onDetail={detail} onSpeak={speak}/>}
      </Animated.View>
    </View></StudyLayer>}
    {!web&&state&&<SearchSheet {...{panel,shift}} open={search} {...{state,busy,notebookDeck,addFromSearch,undoSearchAdd,asked}} onSpeak={speak}
      onDetail={detail} onOpen={openSearch} onClose={closeSearch} active={search&&!activeSheet}/>}
    <Toast text={activeSheet?'':message}/>
    {apple?<apple.PanelSheet key={sheet.id} {...{t,state,stack}} open={!!activeSheet} locked={busy||unsaved}
      onLeave={()=>{if (move({type:'close',id:sheet.id})) swiped();}} onGone={()=>{
        // SwiftUI may report the end of a swipe before its beginning.
        const early=sheetNow.current.phase==='open';
        if (move({type:'gone',id:sheet.id})&&early) swiped();
      }}>
      <SheetStage depth={stack.length} busy={busy} back={close}>
        <Guard resetKey={stack.length} fallback={()=><Broken title="返回" onPress={()=>back(true)}/>}>{renderSheet()}</Guard>
      </SheetStage>
    </apple.PanelSheet>:(web?showing:activeSheet)&&<Modal visible transparent={web&&search} presentationStyle={web&&search?'overFullScreen':'pageSheet'}
      animationType={web&&search||t.lessMotion?'none':'slide'} onRequestClose={goBack} statusBarTranslucent navigationBarTranslucent>
      {web&&search&&<SearchSheet {...{state,busy,notebookDeck,addFromSearch,undoSearchAdd,asked}} onSpeak={speak} onDetail={detail} onOpen={openSearch} onClose={closeSearch} active={!activeSheet}/>}
      {activeSheet&&<>
        <SheetStage depth={stack.length} busy={busy} back={close}>
          {renderSheet()}
        </SheetStage>
        <Toast text={message}/>
      </>}
    </Modal>}
    <Questions/>
  </View>;
}

// Start again from what is stored. If that fails too, the group that was open
// may be the reason: forget its position, never an answer.
function restart(retry,failed) {
  if (failed>1) try {writePreference('round',null);} catch { /* Try without it. */ }
  retry();
}
export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <ThemeProvider><Guard fallback={(retry,failed)=><Broken title="重新打开" onPress={()=>restart(retry,failed)}>
      <Action title="导出备份" style={{marginTop:10}} onPress={()=>load().then(exportBackup).catch(e=>Alert.alert('无法导出备份',e.message))}/>
    </Broken>}><AppContent/></Guard></ThemeProvider>
  </SafeAreaProvider>;
}
const styles=StyleSheet.create({
  root:{flex:1},stage:{width:'100%',maxWidth:700,alignSelf:'center'},study:{width:'100%',maxWidth:680,alignSelf:'center',flex:1},
  loading:{flex:1,alignItems:'center',justifyContent:'center',paddingHorizontal:24},
  hint:{textAlign:'center',marginBottom:18},toast:{position:'absolute',alignSelf:'center',maxWidth:'92%'},
});
