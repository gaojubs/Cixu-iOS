import React, {useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator, Animated, FlatList, Keyboard, PanResponder, Platform,
  Pressable, StyleSheet, useWindowDimensions, View,
} from 'react-native';
import {useTheme, Glyph, Label, pressedText, Scene} from './ui';
import {SearchField} from './SearchField';
import {lookup, normalize, search, searchLocal, warmup, notebookEntry} from './dictionary';
import {notebookIndex} from './exampleWords';
import {spokenMeaning} from './spoken';
import {useTranscription} from './useTranscription';
import {canUndoSearchAdd} from './model';
import {feedback} from './feedback';
import {takeLookup,placeLookup,moveLookup,releaseLookup,spring,arrival} from './lookupGesture';
import {hand} from './hand';
import {useBack} from './back';

const step = 30;
const web = Platform.OS === 'web';
const flush = web?null:new Animated.Value(0,{useNativeDriver:true});
const keepFocus=web?{onMouseDown:event=>event.preventDefault()}:{};
// Keep recent selections only for this session. No query log on disk.
let recentWords = [];

function NotebookButton({card,notebook}) {
  const t=useTheme();
  const {savedFor, pending, failed, busy, toggle, deck, session}=notebook;
  const word=normalize(card.word);
  const saved=savedFor(card);
  const saving=pending===word;
  const retry=failed===word;
  const undo=canUndoSearchAdd(session,saved,card.word);
  if (saved&&!undo) return <View style={styles.accessory} accessible accessibilityRole="text" {...keepFocus}
    accessibilityLiveRegion="polite" accessibilityLabel={card.word+' 已有，'+saved.deck}>
    <Label numberOfLines={1} adjustsFontSizeToFit style={[styles.saved,{color:t.muted}]}>已有</Label>
  </View>;
  return <Pressable accessibilityRole="button"
    accessibilityLabel={undo?'撤销加入 '+card.word:(retry?'重试，将 ':'将 ')+card.word+' 加入单词本'}
    accessibilityHint={undo?'撤销刚刚收录的 '+saved.word:'保存到'+deck+'，下次学新词时优先安排'}
    accessibilityState={{busy:saving,disabled:busy}} accessibilityLiveRegion="polite"
    disabled={busy} onPress={()=>toggle(card,saved)} {...keepFocus}
    style={({pressed})=>[styles.accessory,pressed&&pressedText]}>
    {saving?<ActivityIndicator size="small" color={t.accent}/>:retry?
      <Label numberOfLines={1} style={[styles.saved,{color:t.accent}]}>重试</Label>:undo?
      <View pointerEvents="none" style={styles.undo}>
        <Glyph name="arrow.uturn.backward" size={13} color={t.accent}/>
        <Label numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}
          style={[styles.saved,{color:t.accent,fontWeight:'600',flexShrink:1}]}>已有</Label>
      </View>:
      <Glyph name="plus" size={20} color={t.accent}/>}
  </Pressable>;
}

function Result({card, onPress, onSpeak, rowHeight, exact, last, notebook, stacked}) {
  const t = useTheme();
  const {meaning,note} = useMemo(()=>spokenMeaning(card),[card.word,card.meaning]);
  // The slang has a line of its own, or a long entry would push it out.
  const split = exact && !!meaning && !!note;
  const transcription = useTranscription(exact ? card : {word:''});
  return (
    <View style={[styles.result,{minHeight:rowHeight}]}>
      <Pressable accessibilityRole="button" onPress={() => onPress(card)} style={({pressed}) => [styles.entry, pressed && pressedText]}>
        <View style={[styles.resultHeading,stacked&&styles.stackedHeading]}>
          <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.72}
            style={[styles.word, exact && styles.match]}>{card.word}</Label>
          {exact && !!transcription && <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.8}
            style={[styles.phonetic,stacked&&styles.stackedPhonetic,{color:t.muted}]}>{transcription}</Label>}
        </View>
        <Label numberOfLines={exact&&!split?2:1} style={[styles.meaning, {color:exact?t.ink:t.muted}]}>
          {(split?meaning:[meaning,note].join(' ')).replace(/\s+/g, ' ').trim() || (card.lemma ? '原形 ' + card.lemma : '')}
        </Label>
        {split && <Label numberOfLines={1} style={[styles.meaning, {color:t.ink}]}>{note.replace(/\s+/g, ' ')}</Label>}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={'朗读 ' + card.word}
        onPress={() => {feedback('select');onSpeak(card.word);}} style={({pressed})=>[styles.accessory, pressed&&pressedText]}>
        <Glyph name={web?'speaker.wave.2':'speaker.wave.2.fill'} size={exact?21:18} color={exact?t.accent:t.muted}/>
      </Pressable>
      <NotebookButton {...{card,notebook}}/>
      {!last && <View pointerEvents="none" style={[styles.hairline,{backgroundColor:t.ink+'20'}]}/>}
    </View>
  );
}

function LookupBackdrop({progress,onDismiss}) {
  // The picture of the page below turns soft. Its text does not shine through.
  return <Animated.View style={[StyleSheet.absoluteFill,{opacity:progress}]}>
    <Scene/>
    <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="收起查词"
      onPress={onDismiss}/>
  </Animated.View>;
}

// The field belongs to SwiftUI, which keeps its touches to itself. While the
// panel moves, a finger on the field has to catch it like anywhere else.
function Shield({ref}) {
  const [up,setUp]=useState(false);
  useImperativeHandle(ref,()=>setUp,[]);
  return up?<View style={StyleSheet.absoluteFill}/>:null;
}

export function SearchSheet({state, onSpeak, onDetail, onOpen, onClose, busy, notebookDeck, addFromSearch, undoSearchAdd,
  active = true, open = true, panel = undefined, shift = undefined, asked = undefined}) {
  const t = useTheme();
  const {height, width, fontScale=1} = useWindowDimensions();
  const input = useRef(null);
  const list = useRef(null);
  const selection = useRef(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(step);
  const [retry, setRetry] = useState(0);
  const [results, setResults] = useState(null);
  const [source,setSource]=useState(null);
  const [pending,setPending]=useState('');
  const [addFailed,setAddFailed]=useState('');
  const saving=useRef(false);
  const resolved=useRef(new Map());
  // The iPhone sheet stays mounted between pulls. End the undo window on
  // dismissal, not when scrolling, typing or opening a detail above it.
  const session=useMemo(()=>open?{}:null,[open]);
  const [keyboard, setKeyboard] = useState(0);
  const [header, setHeader] = useState(54);
  // How far the panel has come into the window, in points. The page below
  // moves by the same amount.
  const own = useRef(null);
  const y = shift || (own.current ||= new Animated.Value(0));
  const motion = useRef({target:0, run:null, drag:null, focus:false, timer:0}).current;
  const shield = useRef(null);
  const gesture = useRef({offset:0, listTop:0, viewport:0, content:0, inList:false, canDismiss:false, slop:0, began:0, base:0});
  const options = useRef(null);
  const term = normalize(query);
  // Freeze the ranking for the current query. Membership uses live cards,
  // so saving a reverse match cannot shift the list under the user's finger.
  const searchCards=source||state.cards;
  const local = useMemo(() => term ? searchLocal(term, searchCards, limit + 1) : [], [term, searchCards, limit]);
  const valid = results?.term === term && results.cards === searchCards;
  // An empty panel has nothing to look up. Build the index for its first row.
  const live=useMemo(()=>{
    let find;
    return item=>(find||=notebookIndex(state.cards,notebookDeck))(item);
  },[state.cards,notebookDeck]);
  // A closed panel keeps what it showed instead of following every answer.
  const membership=useRef(live);
  if (open) membership.current=live;
  const findSaved=membership.current;
  const loading = Boolean(term && (!valid || results.limit !== limit));
  const matches = valid ? results.items : local;
  const rows = useMemo(() => matches.slice(0, limit), [matches, limit]);
  const hasMore = matches.length > limit;
  const failed = valid && !results.available;
  const top = Math.max(t.top + 9, 18);
  const room = Math.max(48,height-keyboard-top-header-14-(keyboard?8:Math.max(18,t.bottom)));
  const exact = !!term && !!rows[0] && (rows[0].asked===term || normalize(rows[0].word)===term);
  const panelWidth=Math.min(590,width-(width<360?28:36));
  // Leave two full tap targets beside every result. Move the IPA below the
  // headword when the two would compete for the remaining horizontal space.
  const stacked=exact && !!rows[0].phonetic?.trim() &&
    (width<375 || (rows[0].word.length*13.5+rows[0].phonetic.length*7.5+28)*fontScale>panelWidth-111);
  // Fit whole rows above the iOS keyboard, with extra room for an exact
  // match. The search field and top inset stay fixed as the IME changes.
  const extra = exact ? Math.ceil((stacked?52:30)*Math.max(1,fontScale)) : 0;
  const minRow = Math.ceil(47*Math.max(1,fontScale)+22);
  const fits = Math.max(1,Math.floor((room-extra)/minRow));
  const fittedRow = Math.max(minRow,Math.min(minRow+10,Math.floor((room-extra)/fits)));
  const contentHeight = Math.max(1,rows.length)*fittedRow + extra + (hasMore||failed?48:0);
  const listHeight = contentHeight>room ? Math.min(room,fits*fittedRow+extra) : contentHeight;
  const fitted = {rowHeight:fittedRow, desired:Math.min(room,term ? listHeight : recentWords.length*50)};
  // The keyboard leaves together with the panel. The list keeps its size on
  // the way out.
  const shown = useRef(null);
  if (open) shown.current = fitted;
  const {rowHeight, desired} = shown.current || fitted;
  const leadHeight = rowHeight+extra;
  // The pull distance is independent of the keyboard and the number of hits.
  const travel = top + header + 18;
  // The field and the rows are one sheet that hangs above the page. The page has
  // faded out before the first row is seen, so no text ever lies on other text.
  const looks=useMemo(()=>{
    const part=(from,to)=>y.interpolate({inputRange:[from*travel,to*travel],outputRange:[0,1],extrapolate:'clamp'});
    return {
      backdrop:part(0,.8),
      sheet:t.lessMotion?{opacity:part(0,1)}:
        {transform:[{translateY:y.interpolate({inputRange:[0,travel],outputRange:[-travel,0]})}]},
      rows:part(.65,1),
    };
  },[y,travel,t.lessMotion]);
  options.current = {active, open, onOpen, onClose, session, lessMotion:t.lessMotion, travel};
  // A panel at rest stays in its place when that place moves.
  useLayoutEffect(()=>{
    if (motion.target&&!motion.run&&!motion.drag) y.setValue(travel);
  },[y,motion,travel]);

  function follow(cue) {
    const {drag} = motion;
    if (drag.from!==null&&!options.current.lessMotion) y.setValue(drag.y);
    if (cue) feedback(cue);
  }
  // A finger holds the panel, wherever it is and whatever it was doing.
  function grab({slop=0,began=0,time=0}={}) {
    const moving = !!motion.run;
    motion.drag = takeLookup({travel:options.current.travel,target:motion.target,moving,slop,began,time});
    hand.moving = true;
    shield.current?.(true);
    clearTimeout(motion.timer);
    if (!moving) return;
    const {drag} = motion;
    motion.run = null;
    y.stopAnimation(value=>{
      if (motion.drag===drag) follow(placeLookup(drag,value));
    });
    // The question for the place waits in a queue until some value is set.
    if (!web) flush.setValue(0);
  }
  function drag(dy,time) {
    if (motion.drag) follow(moveLookup(motion.drag,dy,time));
  }
  function drop(dy,time) {
    const {drag} = motion;
    // The finger may have moved on with the very event that lifts it.
    if (dy!==drag.dy) follow(moveLookup(drag,dy,time));
    const result = releaseLookup(drag,time);
    const {target,velocity,cue} = result, {open} = options.current;
    if (!target&&open) close(velocity);
    else drive(target,velocity);
    if (cue) feedback(cue);
    return !!target&&!open; // The app has to open the lookup.
  }
  // Back to what the app knows of.
  function cancel() {
    const {open} = options.current;
    if (motion.drag||!!motion.target!==open) drive(open?1:0);
  }
  // The panel goes to its place or out of sight, with the speed it has. Nobody
  // has to wait for the end: a finger can take it at any moment.
  function drive(target, velocity = 0) {
    const {travel,lessMotion} = options.current;
    const to = target?travel:0, run = {}, from = motion.drag?.y||0;
    const speed = Math.max(-2600,Math.min(2600,velocity));
    y.stopAnimation();
    clearTimeout(motion.timer);
    if (!target) motion.focus = false;
    else if (!lessMotion) motion.timer = setTimeout(askForKeyboard,arrival(to-from,speed));
    Object.assign(motion,{target,run,drag:null});
    hand.moving = true;
    shield.current?.(true);
    const ended = ({finished}) => {
      if (motion.run !== run || !finished) return;
      motion.run = null;
      hand.moving = false;
      shield.current?.(false);
      y.setValue(to);
      if (target) {askForKeyboard();return;}
      if (web) options.current.onClose();
      else park();
    };
    if (lessMotion) Animated.timing(y,{toValue:to,duration:150,useNativeDriver:!web}).start(ended);
    else Animated.spring(y,{toValue:to,velocity:speed,...spring,
      restDisplacementThreshold:.4,restSpeedThreshold:8,useNativeDriver:!web}).start(ended);
  }
  // iOS holds the main thread for a tenth of a second to bring its keyboard,
  // and the panel would stand still that long. So it is asked for once the
  // panel has arrived.
  function askForKeyboard() {
    if (!motion.focus||!motion.target||motion.drag||!options.current.open) return;
    motion.focus = false;
    input.current?.focus();
  }
  // Out of sight, it forgets what was looked up.
  function park() {
    selection.current++;
    shown.current = null;
    Object.assign(gesture.current,{offset:0,viewport:0,content:0});
    setQuery('');setResults(null);setLimit(step);setKeyboard(0);
    setSource(null);setAddFailed('');resolved.current.clear();
  }
  // The page takes touches again at once, and the keyboard leaves together
  // with the panel.
  function close(velocity = 0) {
    if (!options.current.open||!motion.target&&!motion.drag) return;
    selection.current++;
    input.current?.blur();
    drive(0,velocity);
    if (!web) options.current.onClose();
  }
  const leaving = () => !motion.target;

  // The panel is parked just outside the window. What a page does with it goes
  // through here, always to the latest drawing.
  const actions = useRef(null);
  actions.current = {grab,drag,drop,drive,cancel};
  useEffect(()=>{
    if (!panel) return;
    panel.current = {
      arriving: () => !!motion.run&&!!motion.target,
      show() {if (!motion.target||motion.drag) actions.current.drive(1);},
      grab: at => actions.current.grab(at),
      move: (dy,time) => actions.current.drag(dy,time),
      release: (dy,time) => !!motion.drag&&actions.current.drop(dy,time),
      cancel: () => actions.current.cancel(),
    };
    return ()=>{panel.current = null;};
  },[panel,motion]);

  const responder = useMemo(()=>PanResponder.create({
    onStartShouldSetPanResponderCapture: ({nativeEvent}) => {
      const data = gesture.current;
      data.slop = 0;
      data.began = nativeEvent.timestamp;
      data.inList = nativeEvent.pageY >= data.listTop && nativeEvent.pageY <= data.listTop + data.viewport;
      // A swipe that starts mid-list keeps scrolling that list, even if it reaches
      // the end. A fresh upward swipe at the end can dismiss the sheet.
      data.canDismiss = !data.inList || data.offset + data.viewport >= data.content - 2;
      // Catch a moving panel immediately, also one that was let go so shortly
      // before that touches still come here. When resting, leave taps, text
      // selection and result scrolling untouched.
      return !!motion.run && (options.current.active || !options.current.open);
    },
    onMoveShouldSetPanResponderCapture: (_, g) => {
      const data = gesture.current;
      const take = options.current.active && data.canDismiss && g.numberActiveTouches===1 &&
        (g.dy < -5 || !data.inList && g.dy > 7) && Math.abs(g.dy)>Math.abs(g.dx)*1.25;
      if (take) data.slop = g.dy;
      return take;
    },
    onPanResponderGrant: ({nativeEvent}) => {
      const {slop,began} = gesture.current;
      gesture.current.base = nativeEvent.pageY;
      actions.current.grab({slop,began,time:nativeEvent.timestamp});
    },
    onPanResponderStart: (_,g) => {
      if (g.numberActiveTouches>1&&motion.drag) actions.current.cancel();
    },
    onPanResponderMove: ({nativeEvent}, g) => {
      if (!motion.drag) return;
      if (g.numberActiveTouches!==1) {actions.current.cancel();return;}
      actions.current.drag(nativeEvent.pageY-gesture.current.base,nativeEvent.timestamp);
    },
    onPanResponderRelease: ({nativeEvent}) => {
      if (!motion.drag) return;
      if (actions.current.drop(nativeEvent.pageY-gesture.current.base,nativeEvent.timestamp)) options.current.onOpen?.('gesture');
    },
    onPanResponderTerminationRequest: () => false,
    onPanResponderTerminate: () => {if (motion.drag) actions.current.cancel();},
  }),[motion]);

  useEffect(() => {
    if (!open) {
      // The app put it away, behind a sheet that lies on top of it.
      if (motion.target) {
        y.stopAnimation();
        clearTimeout(motion.timer);
        Object.assign(motion,{target:0,run:null,drag:null,focus:false});
        hand.moving = false;
        shield.current?.(false);
        y.setValue(0);
        park();
      }
      return;
    }
    if (asked?.current) {setQuery(asked.current);asked.current = '';}
    if (web) drive(1);
    // Pushed away again before the app had opened it.
    else if (leaving()&&!motion.drag) {options.current.onClose();return;}
    motion.focus = true;
    if (!motion.run) askForKeyboard();
  }, [open]);
  useEffect(() => {
    if (!open||active) return;
    input.current?.blur();
    setSource(null);
    // The keyboard can finish hiding while the detail sheet is on top
    // and our frame listeners are detached.
    setKeyboard(0);
    selection.current++;
  }, [active,open]);
  useBack(open&&active, () => close());
  useEffect(() => () => {
    selection.current++;
    clearTimeout(motion.timer);
    Object.assign(motion,{run:null,drag:null});
    hand.moving = false;
    y.stopAnimation();
  }, [y,motion]);

  useEffect(() => {
    if (web || !active) return;
    const change = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow', e => {
      setKeyboard(Math.max(0, height - e.endCoordinates.screenY));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => { change.remove(); hide.remove(); };
  }, [height,active]);
  useEffect(() => {
    if (!term) {
      setResults(null);
      warmup();
      return;
    }
    let current = true;
    const timer = setTimeout(async () => {
      const available = await warmup();
      // Several letters can arrive while Expo is loading the asset for the
      // first time. Only inflate the dictionary pages for the last query.
      if (!current) return;
      const items = available ? await search(term, searchCards, limit + 1) : local;
      if (current) setResults({term, cards:searchCards, items, limit, available});
    }, 55);
    return () => { current = false; clearTimeout(timer); };
  }, [term, searchCards, limit, local, retry]);

  function savedFor(card) {
    const full=resolved.current.get(normalize(card.word));
    return findSaved(card)||(full&&findSaved(full));
  }
  function liveResult(card) {
    if (!card.id) return card;
    // A frozen query may still contain an id that was just undone. It is
    // now a dictionary result, including when opened or added again.
    return state.cards.find(item=>item.id===card.id) ||
      {word:card.word,meaning:card.meaning,phonetic:card.phonetic,dictionary:true};
  }
  async function toggle(card,saved) {
    if (saving.current||busy||!active||leaving()||options.current.session!==session) return;
    if (savedFor(card)!==saved || (saved&&!canUndoSearchAdd(session,saved,card.word))) return;
    const key=normalize(card.word);
    saving.current=true;
    selection.current++;
    setPending(key);
    setAddFailed('');
    try {
      if (saved) {
        if (!await undoSearchAdd(saved,card.word,session) && options.current.session===session) setAddFailed(key);
        return;
      }
      const full=await notebookEntry(liveResult(card),state.cards);
      // A short prefix match can acquire a lemma only after full lookup.
      if (options.current.session===session) resolved.current.set(key,full);
      if (!findSaved(full) && !await addFromSearch(full,card.word,session) &&
          options.current.session===session) setAddFailed(key);
    } catch {
      if (options.current.session===session) setAddFailed(key);
    } finally {
      saving.current=false;
      setPending('');
    }
  }
  const notebook={savedFor,toggle,session,pending,failed:addFailed,busy:!!busy||!!pending,deck:notebookDeck};

  async function show(card, submitted = '') {
    if ((!card && !submitted) || leaving()) return;
    const id = ++selection.current;
    if (submitted) {
      // Return can arrive before the debounced search. Do not open an
      // unrelated local substring match while the exact entry is loading.
      [card] = await search(submitted, state.cards, 1);
      if (!card || id !== selection.current) return;
    }
    card=liveResult(card);
    let full = card;
    if (card.dictionary) full = await lookup(card.word, state.cards).catch(() => null) || card;
    if (id !== selection.current || !options.current.active || leaving()) return;
    const recent={word:card.word,meaning:full.meaning,lemma:full.lemma,inferredForm:full.inferredForm};
    recentWords=[recent,...recentWords.filter(row=>normalize(row.word)!==normalize(card.word))].slice(0,3);
    input.current?.blur();
    onDetail(full);
  }
  function type(value) {
    selection.current++;
    if (normalize(value) !== term) {
      setSource(normalize(value)?state.cards:null);
      setAddFailed('');
      list.current?.scrollToOffset({offset:0, animated:false});
      gesture.current.offset = 0;
      // Two different queries can yield the same list dimensions. In that
      // case iOS will not send another layout event.
      if (!normalize(value)) gesture.current.content = gesture.current.viewport = 0;
      setLimit(step);
    }
    setQuery(value);
  }
  gesture.current.listTop = top + header + 14;
  return (
    <View style={[StyleSheet.absoluteFill, web && open && !active && styles.hidden]}
      accessibilityViewIsModal={active} accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'yes' : 'no-hide-descendants'}
      onAccessibilityEscape={() => close()}
      pointerEvents={active ? 'auto' : 'none'} {...responder.panHandlers}>
      <LookupBackdrop progress={looks.backdrop} onDismiss={()=>close()}/>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill,looks.sheet]}>
      <View pointerEvents="box-none" style={[styles.content,{marginTop:top,width:panelWidth}]}>
        <View onLayout={e=>setHeader(e.nativeEvent.layout.height)}>
          <SearchField embedded ref={input} value={query} onChangeText={type}
            accessibilityLabel="英文单词或中文释义" placeholder="查单词或中文释义"
            onSubmit={text=>show(null,normalize(text))} onEscape={()=>close()}/>
          <Shield ref={shield}/>
        </View>
        <Animated.View pointerEvents="box-none" style={[styles.body,{height:desired,opacity:looks.rows}]}>
          {!term ? recentWords.map(card=>
            <View key={card.word} style={styles.recentRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={'重新查询 '+card.word}
                style={({pressed})=>[styles.recent,pressed&&pressedText]}
                onPress={()=>{feedback('select');type(card.word);input.current?.focus();}}>
                <Glyph name="clock.arrow.circlepath" size={16} color={t.muted}/>
                <Label numberOfLines={1} style={styles.recentWord}>{card.word}</Label>
                <Glyph name="arrow.up.left" size={15} color={t.muted}/>
              </Pressable>
              <NotebookButton {...{card,notebook}}/>
            </View>) :
            <FlatList ref={list} data={rows} style={styles.list} initialNumToRender={8}
              extraData={exact} keyExtractor={item=>item.id?'card-'+item.id:'entry-'+normalize(item.word)}
              keyboardShouldPersistTaps="always" keyboardDismissMode="none"
              contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets={false}
              bounces={false} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
              onLayout={e=>{gesture.current.viewport=e.nativeEvent.layout.height;}}
              onContentSizeChange={(_,h)=>{gesture.current.content=h;}}
              onScroll={e=>{gesture.current.offset=e.nativeEvent.contentOffset.y;}}
              renderItem={({item,index})=><Result card={item} rowHeight={index?rowHeight:leadHeight}
                exact={index===0&&exact} stacked={!index&&stacked} last={index===rows.length-1}
                onPress={show} onSpeak={onSpeak} notebook={notebook}/>}
              ListEmptyComponent={loading?<ActivityIndicator style={styles.waiting} size="small" color={t.muted}/>:
                <Label accessibilityLiveRegion="polite" style={[styles.empty,{color:t.muted}]}>
                  {failed?'离线词典暂时不可用':'没有找到匹配的词条'}
                </Label>}
              ListFooterComponent={failed?
                <Pressable accessibilityRole="button" onPress={()=>{setResults(null);setRetry(n=>n+1);}} style={({pressed})=>[styles.more,pressed&&pressedText]}>
                  <Label style={[styles.moreText,{color:t.accent}]}>重新加载词典</Label>
                </Pressable> : hasMore?
                <Pressable accessibilityRole="button" disabled={loading} style={({pressed})=>[styles.more,pressed&&pressedText]} onPress={()=>setLimit(limit+step)}>
                  <Label style={[styles.moreText,{color:t.accent}]}>{loading?'正在查词…':'显示更多'}</Label>
                </Pressable>:null}/>
          }
        </Animated.View>
      </View>
      </Animated.View>
    </View>
  );
}

const styles=StyleSheet.create({
  hidden:{opacity:0},
  content:{alignSelf:'center'},
  body:{marginTop:14,overflow:'hidden'},
  list:{flex:1,paddingHorizontal:5},
  result:{flexDirection:'row',alignItems:'center'},
  hairline:{position:'absolute',bottom:0,left:7,right:6,height:StyleSheet.hairlineWidth},
  entry:{flex:1,minWidth:0,paddingVertical:10,paddingLeft:7,paddingRight:6,gap:4,justifyContent:'center',alignSelf:'stretch'},
  resultHeading:{flexDirection:'row',alignItems:'baseline',gap:9},
  stackedHeading:{flexDirection:'column',alignItems:'stretch',gap:2},
  stackedPhonetic:{maxWidth:'100%'},
  word:{fontSize:19,fontWeight:'500',letterSpacing:-.25,flexShrink:1},
  match:{fontSize:26,fontWeight:'600',letterSpacing:-.65},
  phonetic:{fontSize:15,flexShrink:2,maxWidth:'46%'},
  saved:{fontSize:13,fontWeight:'500'},
  undo:{width:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:2},
  meaning:{fontSize:15,lineHeight:21},
  accessory:{height:48,width:44,alignItems:'center',justifyContent:'center',flexShrink:0},
  recentRow:{height:50,flexDirection:'row',alignItems:'center',paddingRight:5},
  // Under the magnifier and the text of the field above.
  recent:{height:50,flex:1,flexDirection:'row',alignItems:'center',paddingLeft:19,paddingRight:15,gap:14},
  recentWord:{fontSize:17,flex:1},
  empty:{textAlign:'center',paddingHorizontal:10,paddingVertical:18,fontSize:16},
  waiting:{marginTop:23},
  more:{minHeight:48,alignItems:'center',justifyContent:'center'},
  moreText:{fontSize:16,fontWeight:'500'},
});
