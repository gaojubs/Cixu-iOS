import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Animated, Easing, PanResponder, Platform,
  StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { Action, IconButton, useTheme } from './ui';
import { feedback } from './feedback';
import { studySwipe } from './studySwipe';
import * as StudyChrome from './StudyChrome';
import { getLatest, status } from './model';
import { StudyReading } from './StudyReading';
const { GradeChoice, Header, TextButton, DetailHeader } = StudyChrome;

// Track the direction during a drag, but commit only on release. A quick
// reversal back towards the centre cancels a swipe just like a short drag.
function useStudySwipe({ key, active, reduced, onKnow, onForgot }) {
  const { width } = useWindowDimensions();
  const movement = useRef(new Animated.Value(0)).current;
  const options = useRef(null);
  const selecting = useRef(null);
  const peek = useRef(false);
  const onPeekChange = useCallback(open => { peek.current = open; }, []);
  options.current = { key, active, reduced, width, onKnow, onForgot };
  useEffect(() => {
    selecting.current = null;
    movement.stopAnimation();
    movement.setValue(0);
  }, [key, movement]);

  const responder = useMemo(() => {
    let startX, startY, startKey, blocked = false;
    function returnToCentre() {
      if (!selecting.current) return;
      selecting.current = null;
      if (options.current.reduced) {
        movement.setValue(0);
      } else {
        Animated.spring(movement, {
          toValue: 0, damping: 28, stiffness: 420, mass: .64,
          overshootClamping: true, useNativeDriver: Platform.OS !== 'web',
        }).start();
      }
    }
    function eligible() {
      const current = options.current;
      return current.active && !blocked && !peek.current && current.key === selecting.current?.key;
    }
    function track(dx, dy) {
      const { position, detent } = selecting.current.swipe.move(dx, dy);
      movement.setValue(position);
      if (detent) feedback('detent');
    }
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (e, g) => {
        startKey = options.current.key;
        blocked = !options.current.active || peek.current ||
          g.numberActiveTouches !== 1 || e.nativeEvent.touches.length !== 1;
        if (blocked) returnToCentre();
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (g.numberActiveTouches !== 1) blocked = true;
        if (blocked || startKey !== options.current.key || !options.current.active || peek.current ||
            Math.abs(g.dx) < 9 || Math.abs(g.dx) <= Math.abs(g.dy) * 1.5) return false;
        // PanResponder zeros dx/dy upon grant. Keep the part before capture
        // so a quick flick and a slow drag cross the same physical point.
        startX = g.dx;
        startY = g.dy;
        return true;
      },
      onPanResponderGrant: () => {
        const { key, width } = options.current;
        movement.stopAnimation();
        selecting.current = { key, swipe: studySwipe(width) };
        track(startX, startY);
      },
      onPanResponderStart: (_, g) => {
        if (g.numberActiveTouches > 1) {
          blocked = true;
          returnToCentre();
        }
      },
      onPanResponderMove: (_, g) => {
        if (!eligible() || g.numberActiveTouches !== 1) return returnToCentre();
        track(startX + g.dx, startY + g.dy);
      },
      onPanResponderRelease: (_, g) => {
        const side = eligible() ? selecting.current.swipe.finish(startX + g.dx, startY + g.dy, g.vx) : 0;
        returnToCentre();
        if (side > 0) options.current.onKnow();
        if (side < 0) options.current.onForgot();
      },
      onPanResponderTerminate: returnToCentre,
    });
  }, [movement]);
  return { movement, onPeekChange, handlers: responder.panHandlers };
}

function Decision({ movement, reduced, onForgot, onKnow, busy }) {
  function emphasis(side) {
    // At tanh(.77) the target settles into the raised position, aligned
    // with the detent. Motion reduction keeps just the contrast change.
    const inputRange = [-1, -.64, -.51, 0, .51, .64, 1];
    const curve = values => movement.interpolate({
      inputRange, outputRange: side > 0 ? values : values.reverse(),
    });
    return {
      flex: 1,
      opacity: curve([.45, .49, .72, 1, 1, 1, 1]),
      transform: reduced ? [] : [
        { translateY: curve([.5, .5, 0, 0, -.6, -2.8, -3]) },
        { scale: curve([.965, .975, .99, 1, 1.015, 1.045, 1.05]) },
      ],
    };
  }
  return (
    <View style={styles.actions}>
      <Animated.View style={emphasis(-1)}>
        <Action title="不认识" icon="questionmark.circle" onPress={onForgot} disabled={busy} primary={false} style={styles.action} />
      </Animated.View>
      <Animated.View style={emphasis(1)}>
        <Action title="认识" icon="checkmark.circle" onPress={onKnow} disabled={busy} primary style={styles.action} />
      </Animated.View>
    </View>
  );
}

function Continue({ lastGrade, onContinue, onRate, busy }) {
  const missed = lastGrade === 1;
  const label = missed ? '改为认识' : '改为不认识';
  return (
    <View style={styles.actions}>
      <TextButton
        title={label}
        correction
        accessibilityLabel={missed ? '改为认识' : '改为不认识'}
        disabled={busy}
        onPress={() => onRate(missed ? 3 : 1)}
      />
      <View style={styles.next}>
        <Action title="继续" icon="arrow.right" onPress={onContinue} disabled={busy} primary style={styles.action} />
      </View>
    </View>
  );
}

function DockTransition({ reduced, children }) {
  const stage = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { stage.setValue(1); return; }
    const motion = Animated.timing(stage, {
      toValue: 1, duration: 165, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
    });
    motion.start();
    return () => motion.stop();
  }, [stage, reduced]);
  return <Animated.View style={{
    opacity: stage.interpolate({ inputRange: [0, 1], outputRange: [.74, 1] }),
    transform: [{ translateY: stage.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }],
  }}>{children}</Animated.View>;
}

export function Study({
  state, card, mode, index, total, revealed, lastGrade, exampleIndex = 0, onBack, onUndo,
  canUndo, onFamiliar, onRate, onSpeak, onDetail, onKnow, onForgot, onContinue, busy,
  notebookDeck, addFromExample,
}) {
  const { top, bottom, muted, body, lessMotion: reduced } = useTheme();
  const { height } = useWindowDimensions();
  const title = mode === 'retry' ? '重练错词' : mode === 'review' ? '复习' : mode === 'learn' ? '学新词' : '练习';
  const completed = revealed ? index + 1 : index;
  const teachGesture = height >= 680 && !revealed && !index && !state.events.length;
  const key = card.id + '/' + index + '/' + exampleIndex;
  const previousIndex = useRef(index);
  const direction = Math.sign(index - previousIndex.current);
  useEffect(() => { previousIndex.current = index; }, [index]);
  const { movement, handlers, onPeekChange } = useStudySwipe({
    key, active: !revealed && !busy, reduced, onKnow, onForgot,
  });
  const displacement = movement.interpolate({
    inputRange: [-1, -.64, 0, .64, 1], outputRange: [-24, -19, 0, 19, 24],
  });
  return (
    <View
      style={[styles.page, { paddingTop: Math.max(top, 8), paddingBottom: Math.max(bottom, 18) }]}
      onAccessibilityEscape={onBack}
    >
      <Header {...{ card, index, total, title, completed, revealed, onBack, onUndo, canUndo, onFamiliar, busy, reduced }} />
      <View style={styles.body} {...handlers}>
        <Animated.View style={[styles.fill, !reduced && { transform: [{ translateX: displacement }] }]}>
          <StudyReading
            key={key}
            {...{ state, card, revealed, exampleIndex, onSpeak, onDetail, onPeekChange, notebookDeck, addFromExample, busy }}
            reduceMotion={reduced} direction={direction}
          />
        </Animated.View>
      </View>
      <View style={styles.dock}>
        {teachGesture ? (
          <Text style={[styles.gestureTip, { color: muted, fontFamily: body }]}>左滑不认识，右滑认识</Text>
        ) : null}
        <DockTransition key={revealed ? 'answer' : 'question'} reduced={reduced}>
          {revealed
            ? <Continue {...{ lastGrade, onContinue, onRate, busy }} />
            : <Decision {...{ movement, reduced, onKnow, onForgot, busy }} />}
        </DockTransition>
      </View>
    </View>
  );
}

function cardStatus(card) {
  const kind = status(card);
  if (kind === 'familiar') return '熟词 · 已停止复习';
  if (kind === 'graduated') return '已掌握';
  if (kind === 'new') return '新词';
  const due = card.schedule.due;
  if (due <= Date.now()) return '待复习';
  const day = new Date(due);
  return '下次复习　' + (day.getMonth() + 1) + ' 月 ' + day.getDate() + ' 日';
}

function confirmChange(card, kind, action, dark) {
  const deleting=kind==='delete';
  Alert.alert(deleting?'删除「'+card.word+'」？':'重新学习「'+card.word+'」？',
    deleting?'这个词和所有学习记录都会被删除。':'这个词的学习记录会被清除，重新作为新词学习。',
    [{text:'取消',style:'cancel'},{text:deleting?'删除':'重置',style:'destructive',onPress:action}],
    {userInterfaceStyle:dark?'dark':'light'});
}

function WordActions({ card, state, onFamiliar, onRegrade, onUndo, onReset, onDelete, busy, onConfirmLayout }) {
  const { ink, muted, body, dark } = useTheme();
  const [confirmation, setConfirmation] = useState(null);
  const latest = getLatest(state, card.id);
  const hasRating = !!latest && !latest.marked;
  const remove = confirmation === 'delete';
  const warning = dark ? '#ffd3bc' : '#9d392d';
  function confirm() {
    setConfirmation(null);
    if (remove) onDelete();
    else onReset();
  }
  return (
    <View style={styles.history}>
      <View style={styles.status}>
        <Text style={[styles.stateLabel, { color: ink, fontFamily: body }]}>{cardStatus(card)}</Text>
        <TextButton
          title={card.familiar ? '恢复学习' : '标为熟词'}
          accessibilityLabel={card.familiar ? '取消熟词标记，恢复学习' : '标为熟词，停止复习'}
          onPress={onFamiliar}
          disabled={busy}
        />
      </View>
      {!card.familiar && (
        <>
          <Text style={[styles.note, { color: muted, fontFamily: body }]}>{hasRating ? '上次结果' : '认识这个词吗？'}</Text>
          <GradeChoice selectedGrade={latest?.grade} {...{ hasRating, busy, onRegrade }} />
        </>
      )}
      {Platform.OS==='ios' ? (
        hasRating && !card.familiar ? <View style={styles.links}>
          <TextButton title="撤销上次结果" onPress={onUndo} disabled={busy}/>
        </View> : null
      ) : confirmation ? (
        <View style={styles.confirmation} onLayout={onConfirmLayout}>
          <Text accessibilityRole="alert" style={[styles.message, { fontFamily: body, color: ink }]}>
            {remove
              ? '删除 ' + card.word + ' 和它的全部学习记录？'
              : '清除 ' + card.word + ' 的全部学习记录，重新作为新词学习？'}
          </Text>
          <View style={styles.links}>
            <TextButton title="取消" disabled={busy} onPress={() => setConfirmation(null)} />
            <TextButton title={remove ? '确认删除' : '确认重置'} disabled={busy} color={warning} onPress={confirm} />
          </View>
        </View>
      ) : (
        <View style={styles.links}>
          {hasRating && !card.familiar ? <TextButton title="撤销上次结果" onPress={onUndo} disabled={busy} /> : null}
          {card.schedule ? <TextButton title="重置为新词" disabled={busy} onPress={() => setConfirmation('reset')} /> : null}
          <TextButton title="删除词条" color={warning} disabled={busy} onPress={() => setConfirmation('delete')} />
        </View>
      )}
    </View>
  );
}

export function WordDetail({
  state, card, onSpeak, onDetail, onFamiliar, onUndo, onRegrade, onReset, onEdit,
  onDelete, busy, onClose, protectedWord, nested=false, notebookDeck, addFromExample,
}) {
  const { body, ink, muted, bottom, lessMotion, dark } = useTheme();
  const reading = useRef(null);
  const key = card.id || card.word;
  return (
    <View style={[styles.page, { paddingTop: 12 }]} onAccessibilityEscape={onClose}>
      {Platform.OS==='ios'?<DetailHeader {...{card,nested,onClose,onEdit,busy}}
        onReset={()=>confirmChange(card,'reset',onReset,dark)}
        onDelete={onDelete?()=>confirmChange(card,'delete',onDelete,dark):undefined}/>:<View style={styles.detailHeader}>
        <IconButton name="chevron.left" size={19} color={ink} label="返回" onPress={onClose} />
        <Text numberOfLines={1} style={[styles.deck, { color: muted, fontFamily: body }]}>{card.deck}</Text>
        {onEdit ? <TextButton title={card.id ? '编辑' : '加入词库'} disabled={busy} onPress={onEdit} /> : null}
      </View>}
      <StudyReading
        key={key}
        detail
        revealed
        reduceMotion
        scrollRef={reading}
        inset={Math.max(10, bottom)}
        {...{ card, state, onSpeak, onDetail, protectedWord, notebookDeck, addFromExample, busy }}
      >
        {card.id && onFamiliar ? (
          <WordActions
            {...{ card, state, onFamiliar, onRegrade, onUndo, onReset, onDelete, busy }}
            onConfirmLayout={() => reading.current?.scrollToEnd({ animated: !lessMotion })}
          />
        ) : null}
      </StudyReading>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { flex: 1, ...Platform.select({ web: { touchAction: 'pan-y' } }) },
  page: { flex: 1, width: '100%', maxWidth: 730, alignSelf: 'center' },
  dock: { paddingHorizontal: 24, paddingVertical: 8 },
  gestureTip: { fontSize: 13, lineHeight: 21, textAlign: 'center', marginBottom: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  action: { minHeight: 57 },
  next: { flex: 1.45 },
  detailHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: 10, paddingRight: 24, gap: 8 },
  deck: { flex: 1, fontSize: 14, lineHeight: 23 },
  history: { marginTop: 20 },
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  stateLabel: { fontSize: 16, fontWeight: '500', lineHeight: 24 },
  note: { fontSize: 13, marginTop: 14, marginBottom: 9 },
  links: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', columnGap: 14, marginTop: 4 },
  confirmation: { marginTop: 19 },
  message: { fontSize: 16, lineHeight: 24 },
});
