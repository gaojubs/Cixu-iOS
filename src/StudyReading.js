import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Animated, Easing, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions,
} from 'react-native';
import { Fading } from './Fading';
import { fittedHeading, Glyph, Input, pressedText, Raised, textUnits, useTheme } from './ui';
import { feedback } from './feedback';
import { useBack } from './back';
import { isExamDeck } from './decks';
import { readingExamples, studyExamples, isTarget, concealedMatch, lookup, partsOfSpeech } from './dictionary';
import { spokenExample, spokenMeaning } from './spoken';
import { useTranscription } from './useTranscription';
import { useFamily } from './useFamily';
import { exampleEntry, existingWord, isNotebookWord, normalize } from './exampleWords';

const wordPattern = /([a-zÀ-ÖØ-öø-ÿĀ-ž]+(?:['’‐‑-][a-zÀ-ÖØ-öø-ÿĀ-ž]+)*)/gi;
const licenseLinks = {
  'CC BY 2.0 FR': 'https://creativecommons.org/licenses/by/2.0/fr/',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};
const ease = Easing.bezier(.22, .68, .23, 1);

// Measure the answer once, outside the flow. On insertion, offset the
// existing example by exactly that distance and settle it on the UI thread.
// Both the English text and its controls stay in place on the first frame.
function Reveal({ content, children }) {
  const [height, setHeight] = useState(0);
  const stage = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!height) return;
    const motion = Animated.timing(stage, {
      toValue: 1, duration: Math.min(265, 201 + .35 * height),
      easing: ease, useNativeDriver: Platform.OS !== 'web',
    });
    motion.start();
    return () => motion.stop();
  }, [stage, height]);
  return (
    <View>
      <Animated.View
        pointerEvents="none"
        style={[!height && styles.measuring, {
          opacity: stage.interpolate({ inputRange: [0, .55, .94, 1], outputRange: [0, 0, 1, 1] }),
        }]}
        onLayout={height ? undefined : e => setHeight(Math.max(1, e.nativeEvent.layout.height))}
      >{content}</Animated.View>
      <Animated.View style={{ transform: [{
        translateY: stage.interpolate({ inputRange: [0, 1], outputRange: [-height, 0] }),
      }] }}>{children}</Animated.View>
    </View>
  );
}

function Insert({ content, children, animate }) {
  if (!animate || !content) return <>{content}{children}</>;
  return <Reveal content={content}>{children}</Reveal>;
}

function SourceLink({ url, children }) {
  const { accent } = useTheme();
  if (!url) return <Text>{children}</Text>;
  return (
    <Text
      accessibilityRole="link"
      style={{ color: accent }}
      onPress={() => Linking.openURL(url).catch(() => Alert.alert('无法打开来源链接', url))}
    >
      {children}
    </Text>
  );
}

function Source({ source }) {
  if (typeof source === 'string') return <Text>{source}</Text>;
  if (source.kind === 'text') return <Text>{source.label}</Text>;
  if (source.kind === 'tatoeba') {
    return (
      <Text>
        Tatoeba
        {['en', 'zh'].map(lang => {
          const id = source[lang + 'Id'];
          if (!Number.isSafeInteger(id) || id < 1) return null;
          const license = source[lang + 'License'];
          return (
            <Text key={lang}>
              {' · '}
              <SourceLink url={'https://tatoeba.org/en/sentences/show/' + id}>
                {lang === 'en' ? '英文' : '译文'} {source[lang + 'Author'] || '#' + id}
              </SourceLink>
              {license ? <SourceLink url={licenseLinks[license]}>{' ' + license}</SourceLink> : null}
            </Text>
          );
        })}
      </Text>
    );
  }
  const license = source.license;
  if (source.kind === 'wiktionary' && source.language === 'zh' && source.title) {
    return (
      <Text>
        <SourceLink url={'https://zh.wiktionary.org/wiki/' + encodeURIComponent(source.title)}>
          中文维基词典贡献者 · {source.title}
        </SourceLink>
        {license ? <SourceLink url={licenseLinks[license]}>{' · ' + license}</SourceLink> : null}
      </Text>
    );
  }
  if (source.kind === 'flores') {
    const validUrl = /^https:\/\/en\.(wikinews|wikibooks|wikivoyage)\.org\/wiki\/[^\s]+$/.test(source.url);
    return (
      <Text>
        <SourceLink url="https://github.com/facebookresearch/flores/tree/main/flores200">
          FLORES-200 · NLLB Team（2022）
        </SourceLink>
        {source.split && source.line ? source.split + ' #' + source.line : null}
        {validUrl ? <SourceLink url={source.url}> · 维基原文</SourceLink> : null}
        {license ? <SourceLink url={licenseLinks[license]}>{' · ' + license}</SourceLink> : null}
      </Text>
    );
  }
  return null;
}

function Attribution({ rows, onMore }) {
  const { body, muted, accent, lessMotion } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  function toggle() {
    if (!expanded) feedback('select');
    setExpanded(!expanded);
    Animated.timing(turn, {
      toValue: expanded ? 0 : 1, duration: lessMotion ? 0 : 160,
      easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
    }).start();
  }
  const credited=rows.some(row=>row.source);
  if (!credited && !onMore) return null;
  return (
    <View style={styles.attribution}>
      <View style={styles.references}>
      {onMore ? <Pressable onPress={onMore} style={({pressed})=>[styles.more,pressed&&pressedText]} accessibilityRole="button">
        <Text style={[styles.caption, { color: accent, fontFamily: body }]}>完整词条</Text>
        <Glyph name="chevron.right" size={12} color={accent} />
      </Pressable> : null}
      {credited ? <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={({ pressed }) => [styles.disclosure, pressed && pressedText]}
        onPress={toggle}
      >
        <Text style={[styles.caption, { fontFamily: body, color: muted }]}>例句出处</Text>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
          <Glyph name="chevron.down" size={11} color={muted} />
        </Animated.View>
      </Pressable>:null}
      </View>
      {expanded ? <Animated.View style={{ opacity: turn }}>{rows.map(({ source }, index) => source ? (
        <Text key={index} style={[styles.source, { color: muted, fontFamily: body }]}>
          {rows.length > 1 ? '例句 ' + (index + 1) + '　' : null}
          <Source source={source} />
          {source.zhSimplified ? ' · 繁体转简体' : null}
          {source.enEdited || source.zhEdited ? ' · 已编辑' : null}
        </Text>
      ) : null)}</Animated.View> : null}
    </View>
  );
}

function Definition({ meaning, note, compact, detail }) {
  const { ink, muted, body, serif } = useTheme();
  const { fontScale } = useWindowDimensions();
  const lines = meaning.split(/\r?\n/);
  const senses = lines.map(line => line.match(/^(adj|adv|n|v|vt|vi|prep|conj|pron|det|num|aux|art)\.\s*(.+)$/));
  const dense = compact || detail;
  const textStyle = [styles.definition, dense && styles.definitionCompact, { fontFamily: body, color: ink }];
  // Only align complete dictionary entries. Free-form notes, phrases and
  // accessibility-size text keep their original wrapping and line breaks.
  if (fontScale > 1.25 || !senses.every(Boolean)) {
    return <Text style={[textStyle, { paddingTop: dense ? 7 : 12 }]}>{[meaning, note].filter(Boolean).join('\n')}</Text>;
  }
  const column = Math.ceil((Math.max(...senses.map(row => row[1].length)) * 8.5 + 7) * fontScale);
  return (
    <View style={{ paddingTop: dense ? 7 : 12, gap: 4 }}>
      {senses.map(([, part, gloss], index) => (
        <View key={index} accessible accessibilityLabel={lines[index]} style={styles.sense}>
          <Text style={[styles.pos, { minWidth: column, fontFamily: serif, color: muted }]}>{part}.</Text>
          <Text style={[textStyle, { flex: 1 }]}>{gloss}</Text>
        </View>
      ))}
      {note ? <Text style={textStyle}>{note}</Text> : null}
    </View>
  );
}

// The other words that belong to this one, each with its own page.
function Family({ rows, onWord }) {
  const { ink, muted, body, serif } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // Large text needs the whole width for the word.
  const stacked = fontScale > 1.25;
  // The meanings start in one column behind the longest word.
  const longest = Math.max(...rows.map(row => textUnits(row.word)));
  const column = Math.min(longest * 17 * fontScale, Math.min(730, width) * .4);
  return (
    <View style={styles.family}>
      <Text accessibilityRole="header" style={[styles.caption, { fontFamily: body, color: muted }]}>派生词</Text>
      {rows.map((row, index) => (
        <Pressable key={row.word} onPress={() => onWord(row)} accessibilityRole="button"
          accessibilityLabel={row.word + '，' + row.part + ' ' + row.meaning} accessibilityHint="查看词条"
          style={({ pressed }) => [styles.relative, pressed && pressedText]}>
          <Text style={[styles.pos, { width: 38 * fontScale, fontFamily: serif, color: muted }]}>
            {row.part === rows[index - 1]?.part ? '' : row.part}
          </Text>
          <View style={stacked ? styles.fill : styles.relativeText}>
            <Text numberOfLines={1} accessibilityLanguage="en-US"
              style={[styles.relativeWord, !stacked && { minWidth: column }, { fontFamily: serif, color: ink }]}>{row.word}</Text>
            <Text numberOfLines={1} style={[styles.relativeGloss, !stacked && styles.fill, { fontFamily: body, color: muted }]}>{row.meaning}</Text>
          </View>
          <Glyph name="chevron.right" size={11} color={muted} />
        </Pressable>
      ))}
    </View>
  );
}

function Sentence({ text, headword, concealed, onWord, compact, lookedUp = null }) {
  const { ink, accent, serif } = useTheme();
  let cursor = 0;
  return (
    <Text accessibilityLanguage="en-US" style={[styles.sentence, compact && styles.sentenceCompact, { fontFamily: serif, color: ink }]}>
      {text.split(wordPattern).map((token, index, parts) => {
        const offset = cursor;
        cursor += token.length;
        if (index % 2 === 0) return token;
        // In a browser a tappable word is an atomic inline element. Bind
        // trailing punctuation to it without changing the lookup token.
        const suffix=Platform.OS==='web'?parts[index+1]?.match(/^[.,;:!?]+/)?.[0]:'';
        if (suffix) {
          parts[index+1]=parts[index+1].slice(suffix.length);
          cursor+=suffix.length;
        }
        const target = isTarget(token, headword, text, offset);
        const locked = concealedMatch(token, concealed, text, offset);
        return (
          <Text
            key={index}
            style={[target && { color: accent, fontWeight: '600' }, offset === lookedUp && styles.lookedUp,
              offset === lookedUp && { textDecorationColor: accent }]}
            suppressHighlighting={!!locked}
            accessibilityRole={locked ? undefined : 'button'}
            onPress={locked ? undefined : event => onWord(token, event.nativeEvent, offset)}
          >
            {token}{suffix}
          </Text>
        );
      })}
    </Text>
  );
}

function WordPeek({ result, cards, onDetail, onDismiss, addFromExample, notebookDeck, busy }) {
  const { ink, muted, accent, soft, serif, body, lessMotion } = useTheme();
  const entrance=useRef(new Animated.Value(lessMotion?1:0)).current;
  useEffect(()=>{
    if(lessMotion){entrance.setValue(1);return;}
    const animation=Animated.timing(entrance,{toValue:1,duration:210,easing:ease,useNativeDriver:Platform.OS!=='web'});
    animation.start();
    return ()=>animation.stop();
  },[entrance,lessMotion]);
  const [height, setHeight] = useState(156);
  const { x, y, bounds, item, token, message, row, offset } = result;
  const [saving,setSaving]=useState(false);
  const [added,setAdded]=useState(false);
  const [failed,setFailed]=useState(false);
  // The iPhone asks for a missing meaning in a dialog, the others in the card.
  const [asking,setAsking]=useState(false);
  const [meaning,setMeaning]=useState('');
  const [room,setRoom]=useState(Infinity);
  useEffect(()=>{
    if (!asking) return;
    const shown=Keyboard.addListener('keyboardDidShow',e=>setRoom(e.endCoordinates.screenY));
    const hidden=Keyboard.addListener('keyboardDidHide',()=>setRoom(Infinity));
    return ()=>{shown.remove();hidden.remove();};
  },[asking]);
  const lock=useRef(false);
  const entry=useMemo(()=>exampleEntry(item,token,row),[item,token,row]);
  const existing=useMemo(()=>existingWord(cards,entry.word,token,notebookDeck),[cards,entry,token,notebookDeck]);
  const saved=!!existing||added;
  const status=added?'已加入单词本':existing&&isNotebookWord(existing)?'已在单词本':existing?'词库已有':
    saving?'正在加入…':failed?'重试加入':entry.meaning||asking?'加入单词本':'补充释义并加入';
  const subtitle=normalize(entry.word)!==normalize(token)?'原形 '+entry.word:existing?.deck||notebookDeck;
  const disabled=!!busy||saved||saving;
  async function save(meaning) {
    if (disabled||lock.current||!meaning?.trim()) return;
    lock.current=true;
    setSaving(true);
    setFailed(false);
    try {
      const success=await addFromExample({...entry,meaning:meaning.trim()},token,offset);
      setAdded(success);
      setFailed(!success);
    } finally {
      setSaving(false);
      lock.current=false;
    }
  }
  function add() {
    if (entry.meaning) return save(entry.meaning);
    if (Platform.OS!=='ios') return asking?save(meaning):setAsking(true);
    Alert.prompt(token,'离线词典没有释义，填写后将连同例句加入单词本。',[
      {text:'取消',style:'cancel'},{text:'加入',onPress:save},
    ],'plain-text');
  }
  // Wider than the text below it on both sides, so that no line looks out from
  // behind the card. Its own text continues the column of the page.
  const width = Math.min(440, bounds.width - 16);
  const left = Math.max(8, Math.min(x - width / 2, bounds.width - width - 8));
  const above = y > height + 28;
  const bottom = Math.min(bounds.height, room - bounds.top);
  const top = Math.max(4, Math.min(above ? y - height - 20 : y + 22, bottom - height - (asking ? 12 : 4)));
  const pos = item && partsOfSpeech(item);
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={onDismiss}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="收起查词" onPress={onDismiss} />
      <Animated.View style={{position:'absolute',left,top,width,opacity:entrance,
        transformOrigin:[x-left,above?'100%':0,0],transform:[{scale:entrance.interpolate({inputRange:[0,1],outputRange:[.94,1]})}]}}
        onLayout={e=>setHeight(e.nativeEvent.layout.height)}>
        <Raised style={styles.peek}>
          <View style={styles.peekTop}>
            <Text numberOfLines={1} style={[styles.peekWord, { fontFamily: serif, color: ink }]}>{item?.word || token}</Text>
            {pos ? <Text numberOfLines={1} style={[styles.peekPos, { color: muted, fontFamily: body }]}>{pos}</Text> : null}
            {item || existing ? (
              <Pressable accessibilityRole="button" accessibilityLabel={'查看 ' + (existing||item).word + ' 的完整词条'}
                disabled={busy||saving} onPress={() => onDetail(existing||item)}
                style={({pressed})=>[styles.peekJump,pressed&&pressedText]}>
                <Glyph name="arrow.up.right" size={18} color={accent} />
              </Pressable>
            ) : null}
          </View>
          <ScrollView style={{maxHeight:Math.max(24,bounds.height-112)}} bounces={false}>
            <Text numberOfLines={4} style={[styles.peekGloss, { color: ink, fontFamily: body }]}>{item?.meaning || existing?.meaning || message}</Text>
          </ScrollView>
          {asking&&!saved?<Input autoFocus value={meaning} onChangeText={setMeaning} accessibilityLabel={token+' 的释义'}
            placeholder="填写释义" returnKeyType="done" submitBehavior="submit" onSubmitEditing={add}
            style={[styles.peekInput,{backgroundColor:soft}]}/>:null}
          <Pressable accessibilityRole={saved?'text':'button'} accessibilityLabel={status}
            accessibilityHint={saved?existing?.deck:'保存到'+notebookDeck+'，后续学新词时优先安排'}
            accessibilityState={{disabled,busy:saving}} accessibilityLiveRegion="polite"
            disabled={disabled} onPress={add} style={({pressed})=>[styles.peekAdd,pressed&&pressedText]}>
            <Glyph name={saved?'checkmark':'plus'} size={17} color={saved?muted:accent}/>
            <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}
              style={[styles.caption,{fontFamily:body,color:saved?muted:accent,fontWeight:'600'}]}>{status}</Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.25}
              style={[styles.peekDeck,{fontFamily:body,color:muted}]}>{subtitle}</Text>
          </Pressable>
        </Raised>
      </Animated.View>
    </View>
  );
}

// The icon responds to the thumb, not a timer claiming audio is playing.
// Speech may be offline, unavailable or interrupted by another tap.
function Listen({ label, onPress, pronunciation = null, sentence = false, iconOnly = false }) {
  const { accent, muted, body, lessMotion } = useTheme();
  const pressure = useRef(new Animated.Value(0)).current;
  useEffect(() => () => pressure.stopAnimation(), [pressure]);
  function press(down) {
    if (lessMotion) return;
    const config = { toValue: down ? 1 : 0, useNativeDriver: Platform.OS !== 'web' };
    if (down) Animated.timing(pressure, { ...config, duration: 78, easing: Easing.out(Easing.quad) }).start();
    else Animated.spring(pressure, { ...config, mass: .5, stiffness: 455, damping: 21 }).start();
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
      onPress={() => { feedback('select'); onPress(); }}
      style={({ pressed }) => [sentence ? styles.sentenceAudio : styles.pronunciation, iconOnly && styles.listenOnly,
        pressed && pressedText]}
    >
      {pronunciation ? <Text style={[styles.phonetic, { color: muted }]}>{pronunciation}</Text> : null}
      <Animated.View style={!lessMotion && { transform: [{
        scale: pressure.interpolate({ inputRange: [0, 1], outputRange: [1, .8] }),
      }] }}>
        <Glyph name={sentence ? 'waveform' : 'speaker.wave.2.fill'} size={sentence ? 18 : 20} color={accent} />
      </Animated.View>
      {sentence && !iconOnly ? <Text style={[styles.caption, { color: accent, fontFamily: body }]}>听例句</Text> : null}
    </Pressable>
  );
}

function ExampleSwitch({ active, total, onPress }) {
  const { body, accent, muted, subtle, lessMotion } = useTheme();
  const position = useRef(new Animated.Value(active)).current;
  useEffect(() => {
    if (lessMotion) { position.setValue(active); return; }
    const slide = Animated.spring(position, {
      toValue: active, stiffness: 465, damping: 29, mass: .65,
      overshootClamping: true, useNativeDriver: Platform.OS !== 'web',
    });
    slide.start();
    return () => slide.stop();
  }, [active, lessMotion, position]);
  return (
    <Pressable
      accessibilityLabel={'换一句，当前第 ' + (active + 1) + ' 句，共 ' + total + ' 句'}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.switchExample, pressed && pressedText]}
    >
      <Text style={[styles.counter, { color: muted, fontFamily: body }]}>
        <Text style={{ color: accent, fontWeight: '600' }}>{active + 1}</Text> / {total}
      </Text>
      {total <= 6 ? (
        <View style={styles.pages} accessible={false}>
          {Array.from({ length: total }, (_, i) =>
            <View key={i} style={[styles.dot, { backgroundColor: subtle }]}/>)}
          <Animated.View style={[styles.marker, { backgroundColor: accent,
            transform: [{ translateX: Animated.multiply(position, 10) }] }]}/>
        </View>
      ) : <Glyph name="arrow.triangle.2.circlepath" size={16} color={muted} />}
    </Pressable>
  );
}

function Headword({ card, onSpeak, detail, compact }) {
  const { ink, serif } = useTheme();
  const { width } = useWindowDimensions();
  const pronunciation = useTranscription(card);
  const fullPhrase = card.word.length > 19;
  const normal = Math.min(compact ? 46 : detail ? 54 : 71, width * (detail ? .136 : .16));
  // The web preview ignores adjustsFontSizeToFit. Leave long entries free
  // to wrap there, and size the heading for narrow phones and mono fonts.
  const size = fullPhrase ? 36 : fittedHeading(card.word,Math.min(730,width)-48,normal,serif);
  return (
    <View>
      <Text
        accessibilityRole="header"
        accessibilityLanguage="en-US"
        adjustsFontSizeToFit={!fullPhrase}
        minimumFontScale={.44}
        numberOfLines={fullPhrase || Platform.OS === 'web' ? undefined : 1}
        style={{ fontFamily: serif, fontSize: size, fontWeight:'600', letterSpacing: -size * .038, color: ink }}
      >
        {card.word}
      </Text>
      <Listen label={'朗读 ' + card.word + (pronunciation ? ' ' + pronunciation : '')}
        pronunciation={pronunciation} onPress={() => onSpeak(card.word)}/>
    </View>
  );
}

export function StudyReading({
  card, state, revealed, detail = false, protectedWord, onSpeak, onDetail,
  notebookDeck, addFromExample, busy,
  onPeekChange, exampleIndex = 0, reduceMotion, scrollRef, children, direction = 0, inset = 0,
}) {
  const { body, muted, accent } = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const box = useRef(null);
  const ownScroll = useRef(null);
  const scroll = scrollRef || ownScroll;
  const request = useRef(0);
  const [peek, setPeek] = useState(null);
  const [exampleStep, setExampleStep] = useState(0);
  const rows = useMemo(() => {
    if (!detail) return studyExamples(card);
    const own = readingExamples(card), slang = spokenExample(card.word);
    return slang && !own.some(row => row.en === slang.en) ? [...own, slang] : own;
  }, [card, detail]);
  const slang = useMemo(() => detail ? spokenMeaning(card) : null, [card, detail]);
  const active = rows.length ? (exampleIndex + exampleStep) % rows.length : 0;
  const displayed = detail ? rows : rows.slice(active, active + 1);
  const concealed = protectedWord || (!revealed ? card.word : '');
  const family = useFamily(card);
  const relatives = useMemo(() => family.filter(row => !concealedMatch(row.word, protectedWord)), [family, protectedWord]);
  // Only an example that was chosen for one sense picks it out of an entry.
  // Without one, and in the exam lists, show them all.
  const meaning = detail || !displayed.length || isExamDeck(card.deck) ? card.meaning : displayed[0].sense || card.meaning.trim().match(/^[^。\n]+。?/)?.[0] || card.meaning;
  const animate = !reduceMotion && !detail;
  const atStart = useRef(revealed);
  const resumed = useRef(revealed);
  const entry = useRef(direction).current;
  const revealMotion = animate && !resumed.current;
  const exampleMotion = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!animate) exampleMotion.setValue(1);
    return () => exampleMotion.stopAnimation();
  }, [animate, exampleMotion]);
  const opacity = useRef(new Animated.Value(animate ? 0 : 1)).current;

  useEffect(() => {
    if (!animate) {
      opacity.setValue(1);
      return;
    }
    const animation = Animated.timing(opacity, { toValue: 1, duration: 208, easing: ease, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => animation.stop();
  }, [animate, opacity]);

  function dismissPeek() {
    request.current++;
    setPeek(null);
  }

  useBack(!!peek, dismissPeek);
  useEffect(() => {
    onPeekChange?.(!!peek);
    return () => onPeekChange?.(false);
  }, [peek, onPeekChange]);

  useEffect(() => {
    dismissPeek();
    if (revealed && !atStart.current) scroll.current?.scrollTo({ y: 0, animated: !reduceMotion });
    if (!revealed) resumed.current = false;
    atStart.current = revealed;
    return () => { request.current++; };
  }, [revealed, concealed, reduceMotion, scroll]);

  async function inspect(token, event, row, offset) {
    const sentence=row.en;
    if (concealedMatch(token, concealed, sentence, offset)) return;
    const { pageX, pageY } = event;
    const serial = ++request.current;
    let item;
    let message = '离线词典未收录这个词';
    try { item = await lookup(token, state.cards); }
    catch { message = '暂时无法读取离线词典'; }
    if (request.current !== serial) return;
    if (concealed && item && (concealedMatch(item.word, concealed, sentence, offset) ||
      (item.lemma && concealedMatch(item.lemma, concealed, sentence, offset)))) return;
    box.current?.measureInWindow((left, top, width, visibleHeight) => {
      if (request.current !== serial || width < 40 || visibleHeight < 40) return;
      feedback('select');
      setPeek({
        token, item, message, row, offset,
        x: Number.isFinite(pageX) ? pageX - left : width / 2,
        y: Number.isFinite(pageY) ? pageY - top : visibleHeight / 2,
        bounds: { top, width, height: visibleHeight - inset },
      });
    });
  }

  function showDetail(item) {
    dismissPeek();
    onDetail(item);
  }

  async function showRelative({ word, meaning: gloss }) {
    const serial = ++request.current;
    const item = await lookup(word, state.cards).catch(() => null);
    if (request.current === serial) showDetail(item || { word, meaning: gloss, dictionary: true });
  }

  function changeExample() {
    dismissPeek();
    feedback('select');
    if (animate) {
      exampleMotion.setValue(0);
      Animated.timing(exampleMotion, {
        toValue: 1, duration: 185, easing: ease, useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
    setExampleStep(step => step + 1);
  }

  const compact = height < 660 || fontScale>1.25;
  const paddingTop = detail ? 13 : compact ? 15 : Math.min(82, (height - 390) * .135);
  const canExpand=!detail&&(rows.length>1||meaning!==card.meaning||relatives.length>0);
  return (
    <View ref={box} style={styles.reading} collapsable={false} onLayout={dismissPeek}>
      <Fading top={detail ? 20 : 0} bottom={detail ? 0 : 20} style={styles.reading}><ScrollView
        ref={scroll}
        contentContainerStyle={[styles.paper, { paddingTop, paddingBottom: 28 + inset }]}
        showsVerticalScrollIndicator={false}
        directionalLockEnabled
        contentInsetAdjustmentBehavior="never"
        onScrollBeginDrag={dismissPeek}
      >
        <Animated.View style={{
          opacity: opacity.interpolate({ inputRange: [0, 1], outputRange: [.42, 1] }),
          transform: [
            { translateX: opacity.interpolate({ inputRange: [0, 1], outputRange: [entry * 16, 0] }) },
            { translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [entry ? 0 : 8, 0] }) },
          ],
        }}>
          <Headword card={card} onSpeak={onSpeak} detail={detail} compact={compact} />
          <Insert animate={revealMotion} content={revealed ? <Definition meaning={slang ? slang.meaning : meaning} note={slang?.note} compact={compact} detail={detail} /> : null}>
            {detail && card.lemma && card.lemma !== card.word ? (
              <View style={styles.root}>
                <Text style={[styles.caption, { fontFamily: body, color: muted }]}>原形　{card.lemma}</Text>
                {card.rootMeaning && card.rootMeaning !== card.meaning ? (
                  <Text style={[styles.translation, { fontFamily: body, color: muted }]}>{card.rootMeaning}</Text>
                ) : null}
              </View>
            ) : null}
            {detail && relatives.length ? <Family rows={relatives} onWord={showRelative} /> : null}
            <Animated.View style={{
              opacity: exampleMotion.interpolate({ inputRange: [0, 1], outputRange: [.55, 1] }),
              transform: [{ translateX: exampleMotion.interpolate({ inputRange: [0, 1], outputRange: [9, 0] }) }],
            }}>
              {displayed.map((row, index) => (
                <View key={detail ? index : 'study'} style={detail ? styles.detailExample : compact ? styles.exampleCompact : styles.example}>
                  {detail ? (
                    <View style={styles.usageLine}>
                      <Text style={[styles.usage, { fontFamily: body, color: accent }]}>
                        {rows.length > 1 ? <Text style={[styles.ordinal, { color: muted }]}>{String(index + 1).padStart(2, '0')}　</Text> : null}
                        {row.usage || '例句'}
                      </Text>
                      <Listen sentence iconOnly label="朗读例句" onPress={() => onSpeak(row.en)}/>
                    </View>
                  ) : null}
                  <Sentence text={row.en} headword={card.word} concealed={concealed}
                    onWord={(token,event,offset)=>inspect(token,event,row,offset)} compact={compact}
                    lookedUp={peek?.row === row ? peek.offset : null} />
                  <Insert animate={revealMotion} content={revealed && !(protectedWord && card.fromExample) && (row.zh || (!detail && row.usage)) ? (
                    <Text style={[styles.translation, compact && styles.translationCompact, { fontFamily: body, color: muted }]}>
                      {!detail&&row.usage ? <Text style={{ color: accent, fontWeight: '600' }}>{row.usage}{row.zh ? '　' : ''}</Text> : null}
                      {row.zh}
                    </Text>
                  ) : null}>
                    {!detail ? (
                      <View style={[styles.exampleControls, compact && styles.controlsCompact]}>
                        <Listen sentence label="朗读例句" onPress={() => onSpeak(row.en)}/>
                        {rows.length > 1 ? <ExampleSwitch active={active} total={rows.length} onPress={changeExample}/> : null}
                      </View>
                    ) : null}
                    {!detail && revealed ? <Attribution key={active} rows={displayed} onMore={canExpand?()=>showDetail(card):undefined}/> : null}
                  </Insert>
                </View>
              ))}
            </Animated.View>
            {detail && revealed ? <Attribution rows={displayed}/> : null}
            {children}
          </Insert>
        </Animated.View>
      </ScrollView></Fading>
      {peek ? <WordPeek result={peek} cards={state.cards} onDetail={showDetail} onDismiss={dismissPeek}
        {...{addFromExample,notebookDeck,busy}} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  reading: { flex: 1 },
  paper: { paddingHorizontal: 24 },
  measuring: { position: 'absolute', top: 0, left: 0, right: 0 },
  pronunciation: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 13 },
  phonetic: { flexShrink: 1, fontSize: 18, lineHeight: 26, letterSpacing: .15 },
  sense: { flexDirection: 'row', alignItems: 'baseline', columnGap: 6 },
  definition: { fontSize: 22, lineHeight: 33, fontWeight: '500', letterSpacing: -.15 },
  definitionCompact: { fontSize: 19, lineHeight: 29 },
  pos: { fontSize: 16, lineHeight: 24, fontStyle: 'italic', fontWeight: '500' },
  example: { marginTop: 27 },
  exampleCompact: { marginTop: 12 },
  detailExample: { marginTop: 15 },
  root: { marginTop: 14 },
  fill: { flex: 1 },
  family: { marginTop: 18 },
  relative: { flexDirection: 'row', alignItems: 'center', minHeight: 44, columnGap: 6 },
  relativeText: { flex: 1, flexDirection: 'row', alignItems: 'baseline', columnGap: 12 },
  relativeWord: { flexShrink: 0, fontSize: 18, lineHeight: 25, fontWeight: '500', letterSpacing: -.2 },
  relativeGloss: { fontSize: 15, lineHeight: 22 },
  exampleControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, columnGap: 16 },
  sentenceAudio: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 7 },
  // The symbol, not its larger target, ends at the edge of the text.
  listenOnly: { width: 44, justifyContent: 'center', marginRight: -13 },
  switchExample: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 44, minWidth: 62, paddingLeft: 10 },
  counter: { fontSize: 14, lineHeight: 21, fontVariant: ['tabular-nums'] },
  pages: { flexDirection: 'row', gap: 6, paddingHorizontal: 2 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  marker: { position: 'absolute', top: 0, left: 0, width: 8, height: 4, borderRadius: 2 },
  sentence: { fontSize: 21, lineHeight: 32, letterSpacing: -.2 },
  sentenceCompact: { fontSize: 18, lineHeight: 25 },
  controlsCompact: { marginTop: 2 },
  translationCompact: { fontSize: 15, lineHeight: 22, paddingTop: 6 },
  translation: { fontSize: 16, lineHeight: 25, paddingTop: 9 },
  usageLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  usage: { flex: 1, fontSize: 16, lineHeight: 23, fontWeight: '600' },
  ordinal: { fontSize: 13, fontWeight: '500', fontVariant: ['tabular-nums'] },
  more: { flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  references: { flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',columnGap:15 },
  attribution: { marginTop: 4 },
  disclosure: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  caption: { fontSize: 14, lineHeight: 21, fontWeight: '500' },
  source: { fontSize: 13, lineHeight: 20, marginBottom: 6 },
  // The word that the open card explains.
  lookedUp: { textDecorationLine: 'underline' },
  peek: { paddingHorizontal: 16, paddingTop: 5, paddingBottom: 3 },
  peekAdd: {flexDirection:'row',alignItems:'center',gap:5,minHeight:44,marginTop:3},
  peekInput: {fontSize:16,minHeight:46,borderRadius:14,paddingHorizontal:13,paddingVertical:8,marginTop:9},
  peekDeck: {flex:1,marginLeft:6,textAlign:'right',fontSize:12,lineHeight:18},
  peekTop: { flexDirection: 'row', alignItems: 'center', minHeight: 42 },
  peekWord: { fontSize: 21, fontWeight:'600', letterSpacing: -.3, flexShrink: 1 },
  peekPos: { marginLeft: 9, fontSize: 13, flexShrink: 1 },
  peekJump: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto', marginRight: -13 },
  peekGloss: { fontSize: 15, lineHeight: 22 },
});
