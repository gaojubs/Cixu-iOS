import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator, Animated, FlatList, Keyboard, PanResponder, Platform,
  Pressable, StyleSheet, useWindowDimensions, View,
} from 'react-native';
import {useTheme, Glyph, Label, pressedText, Scene} from './ui';
import {SearchField} from './SearchField';
import {lookup, normalize, search, searchLocal, warmup, notebookEntry} from './dictionary';
import {notebookIndex} from './exampleWords';
import {canUndoSearchAdd} from './model';
import {feedback} from './feedback';
import {lookupDrag,moveLookup,releaseLookup} from './lookupGesture';

const step = 30;
const web = Platform.OS === 'web';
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
  const phonetic = card.phonetic?.trim();
  const transcription = phonetic && (phonetic.startsWith('[')||phonetic.startsWith('/') ? phonetic : '/'+phonetic+'/');
  return (
    <View style={[styles.result,{minHeight:rowHeight}]}>
      <Pressable accessibilityRole="button" onPress={() => onPress(card)} style={({pressed}) => [styles.entry, pressed && pressedText]}>
        <View style={[styles.resultHeading,stacked&&styles.stackedHeading]}>
          <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.72}
            style={[styles.word, exact && styles.match]}>{card.word}</Label>
          {exact && !!transcription && <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.8}
            style={[styles.phonetic,stacked&&styles.stackedPhonetic,{color:t.muted}]}>{transcription}</Label>}
        </View>
        <Label numberOfLines={exact?2:1} style={[styles.meaning, {color:exact?t.ink:t.muted}]}>
          {card.meaning?.replace(/\s+/g, ' ') || (card.lemma ? '原形 ' + card.lemma : '')}
        </Label>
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
  // A page of its own, as solid as the one it covers. Nothing shines through.
  return <Animated.View style={[StyleSheet.absoluteFill,{opacity:progress}]}>
    <Scene/>
    <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="收起查词"
      onPress={onDismiss}/>
  </Animated.View>;
}

export function SearchSheet({state, onSpeak, onDetail, onClose, busy, notebookDeck, addFromSearch, undoSearchAdd,
  active = true, open = true, panel = undefined}) {
  const t = useTheme();
  const {height, width, fontScale=1} = useWindowDimensions();
  const input = useRef(null);
  const list = useRef(null);
  const closeRequested = useRef(false);
  const transition = useRef(null);
  const selection = useRef(0);
  const hasShown = useRef(false);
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
  const [frozen, setFrozen] = useState(null);
  const progress = useRef(new Animated.Value(0)).current;
  const gesture = useRef({offset:0, listTop:0, viewport:0, content:0, canDismiss:false, drag:null, pull:null});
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
  const exact = !!term && !!rows[0] && normalize(rows[0].word)===term;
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
  const rowHeight = frozen?.rowHeight ?? Math.max(minRow,Math.min(minRow+10,Math.floor((room-extra)/fits)));
  const leadHeight = rowHeight+extra;
  const contentHeight = Math.max(1,rows.length)*rowHeight + extra + (hasMore||failed?48:0);
  const listHeight = contentHeight>room ? Math.min(room,fits*rowHeight+extra) : contentHeight;
  const desired = frozen?.desired ?? Math.min(room,term ? listHeight : recentWords.length*50);
  // The pull distance is independent of the keyboard and the number of hits.
  const travel = frozen?.travel ?? (top + header + 18);
  // The same native value drives the entire presentation. The page below is
  // gone before the first row appears, so no text ever lies on other text.
  // Clamp all alphas during the field's small elastic overpull.
  const motion=useMemo(()=>{
    const map=(inputRange,outputRange)=>progress.interpolate({inputRange,outputRange,extrapolate:'clamp'});
    const stops=[0,1,1+10/travel];
    return {
      material:map([0,.5],[0,1]),
      field:[{translateY:map(stops,[-travel,0,10])},
        {scale:map([0,.48,.92],[.96,.982,1])}],
      resultsOpacity:map([0,.5,.95],[0,0,1]),
      resultsY:map(stops,[-35,0,5]),
    };
  },[progress,travel]);
  options.current = {active, open, onClose, session, lessMotion:t.lessMotion, travel, desired, rowHeight};

  function freezeLayout() {
    // Keyboard dismissal and late search results must not change the distance
    // under the finger or resize the list while it is leaving the screen.
    const {travel, desired, rowHeight} = options.current;
    if (desired) setFrozen({travel, desired, rowHeight});
  }

  function track(drag,dy) {
    const cue=moveLookup(drag,dy);
    if (drag.start!=null&&!options.current.lessMotion) progress.setValue(drag.value);
    if (cue) feedback(cue);
  }

  function commitDrag(drag,dy,vy) {
    const {commit,cue}=releaseLookup(drag,dy,vy);
    if (cue) feedback(cue);
    return commit;
  }

  function settle(dismiss, vy = 0, preview = false) {
    if (closeRequested.current && !preview) return;
    const ticket = {dismiss};
    transition.current = ticket;
    gesture.current.drag = null;
    if (dismiss && !preview) {
      freezeLayout();
      closeRequested.current = true;
      selection.current++;
    }
    // Gesture velocity is points/ms. The native spring operates in units of
    // progress/second, so an interrupted flick picks up at release speed.
    const travel = Math.max(1,options.current.travel);
    const target = {toValue:dismiss?0:1,useNativeDriver:!web};
    const animation = options.current.lessMotion ? Animated.timing(progress,{...target,duration:0}) :
      Animated.spring(progress,{...target,velocity:Math.max(-9,Math.min(9,vy*1000/travel)),
        stiffness:690,damping:47,mass:1,overshootClamping:true,
        restDisplacementThreshold:.9/travel,restSpeedThreshold:28/travel});
    animation.start(({finished}) => {
      if (transition.current !== ticket) return;
      transition.current = null;
      if (!finished || gesture.current.drag || preview) return;
      if (!dismiss) {
        setFrozen(null);
        if (!hasShown.current && options.current.active && !closeRequested.current) {
          hasShown.current = true;
          input.current?.focus();
        }
      }
      else if (options.current.active) {
        // Delay keyboard dismissal until the panel actually leaves. A finger
        // that catches it mid-flight keeps the insertion point and keyboard.
        input.current?.blur();
        options.current.onClose();
      }
    });
  }

  // A single layer is parked just outside the iPhone window. The same
  // native transform handles a partial pull, a cancelled pull and opening.
  useEffect(()=>{
    if (!panel) return;
    panel.current = {
      begin() {
        if (options.current.open) return;
        transition.current = null;
        const pull = lookupDrag(false,options.current.travel);
        gesture.current.pull = pull;
        progress.stopAnimation(value=>{
          if (gesture.current.pull !== pull || pull.released) return;
          pull.start = value;
          track(pull,pull.dy);
        });
      },
      move(dy) {
        const pull = gesture.current.pull;
        if (pull&&!pull.released) track(pull,dy);
      },
      release(dy,vy) {
        const pull = gesture.current.pull;
        if (!pull||pull.released) return false;
        pull.released=true;
        // The handoff must use the displayed speed, not the finger's raw
        // speed past the elastic stop, or a long pull snaps further away.
        const commit=commitDrag(pull,dy,vy);
        pull.velocity = pull.value>=1?Math.min(0,vy):vy*pull.travel/pull.length;
        if (commit) return true;
        gesture.current.pull = null;
        settle(true,pull.velocity,true);
        return false;
      },
      cancel() {
        if (!gesture.current.pull) return;
        gesture.current.pull = null;
        settle(true,0,true);
      },
    };
    return ()=>{panel.current = null;};
  },[panel,progress]);

  const responder = useMemo(()=>PanResponder.create({
    onStartShouldSetPanResponderCapture: event => {
      const data = gesture.current;
      const y = event.nativeEvent.pageY;
      data.initialDy=0;
      const inList = y >= data.listTop && y <= data.listTop + data.viewport;
      // A swipe that starts mid-list keeps scrolling that list, even if it reaches
      // the end. A fresh upward swipe at the end can dismiss the sheet.
      data.canDismiss = !inList || data.offset + data.viewport >= data.content - 2;
      // Catch a moving panel immediately, including during dismissal. When
      // resting, leave taps, text selection and result scrolling untouched.
      return !!transition.current && options.current.active;
    },
    onMoveShouldSetPanResponderCapture: (_, g) => {
      const take=options.current.active && gesture.current.canDismiss && g.numberActiveTouches===1 &&
        (g.dy < -5 || !!transition.current && g.dy > 5) && Math.abs(g.dy)>Math.abs(g.dx)*1.25;
      // PanResponder zeroes dy at grant, sometimes losing most of a fast swipe.
      if (take) gesture.current.initialDy=g.dy;
      return take;
    },
    onPanResponderGrant: () => {
      const leaving = closeRequested.current;
      transition.current = null;
      closeRequested.current = false;
      freezeLayout();
      const drag = lookupDrag(true,options.current.travel);
      drag.leaving = leaving;
      drag.initialDy=drag.dy=gesture.current.initialDy||0;
      gesture.current.drag = drag;
      // The native driver reports its position asynchronously. Retain the
      // latest movement while waiting and discard callbacks from old drags.
      progress.stopAnimation(value => {
        if (gesture.current.drag !== drag) return;
        drag.start = value;
        track(drag,drag.dy);
      });
    },
    onPanResponderStart: (_,g) => {
      if (g.numberActiveTouches>1&&gesture.current.drag) settle(false);
    },
    onPanResponderMove: (_, g) => {
      const drag = gesture.current.drag;
      if (!drag) return;
      if (g.numberActiveTouches!==1) {settle(false);return;}
      track(drag,drag.initialDy+g.dy);
    },
    onPanResponderRelease: (_, g) => {
      const drag = gesture.current.drag;
      if (drag) settle(commitDrag(drag,drag.initialDy+g.dy,g.vy),g.vy);
    },
    onPanResponderTerminate: () => {if (gesture.current.drag) settle(false);},
  }),[progress]);

  useEffect(() => {
    if (!open) {
      transition.current = null;
      closeRequested.current = false;
      hasShown.current = false;
      gesture.current.offset = 0;
      gesture.current.drag = gesture.current.pull = null;
      selection.current++;
      progress.setValue(0);
      gesture.current.viewport = gesture.current.content = 0;
      setQuery('');setResults(null);setFrozen(null);setLimit(step);setKeyboard(0);
      setSource(null);setAddFailed('');resolved.current.clear();
      return;
    }
    if (!active) {
      input.current?.blur();
      setSource(null);
      // The keyboard can finish hiding while the detail sheet is on top
      // and our frame listeners are detached.
      setKeyboard(0);
      selection.current++;
      return;
    }
    // A word can open while the panel is leaving. Bring the panel back after
    // it, rather than leave it half gone and deaf to every touch.
    if (hasShown.current&&!closeRequested.current) return;
    closeRequested.current = false;
    const pull = gesture.current.pull;
    gesture.current.pull = null;
    settle(false,pull?.velocity||0);
  }, [active,open]);
  useEffect(() => () => {
    selection.current++;
    transition.current = null;
    gesture.current.drag = null;
    progress.stopAnimation();
  }, [progress]);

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
    if (saving.current||busy||!active||closeRequested.current||options.current.session!==session) return;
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
    if ((!card && !submitted) || closeRequested.current) return;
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
    if (id !== selection.current || !options.current.active || closeRequested.current) return;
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
      onAccessibilityEscape={() => settle(true)}
      pointerEvents={active ? 'auto' : 'none'} {...responder.panHandlers}>
      <LookupBackdrop progress={motion.material} onDismiss={()=>settle(true)}/>
      <View pointerEvents="box-none" style={[styles.content,{marginTop:top,width:panelWidth}]}>
        <Animated.View style={{transform:motion.field}} onLayout={e=>setHeader(e.nativeEvent.layout.height)}>
          <SearchField embedded ref={input} value={query} onChangeText={type}
            accessibilityLabel="英文单词或中文释义" placeholder="查单词或中文释义"
            onSubmit={text=>show(null,normalize(text))} onEscape={()=>settle(true)}/>
        </Animated.View>
        <Animated.View pointerEvents="box-none" style={[styles.body,{height:desired,opacity:motion.resultsOpacity,
          transform:[{translateY:motion.resultsY}]}]}>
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
