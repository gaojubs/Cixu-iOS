// Fallback for the web preview. Metro resolves StudyChrome.ios.js on iPhone.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Glass, Glyph, useTheme } from './ui';

function Progress({ index, completed, total, reduced }) {
  const { accent } = useTheme();
  const position = completed + (completed === index ? .32 : 0);
  const level = useRef(new Animated.Value(position)).current;
  useEffect(() => {
    const transition = Animated.timing(level, {
      toValue: position, duration: reduced ? 0 : 230, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    });
    transition.start();
    return () => transition.stop();
  }, [level, position, reduced]);
  return (
    <View style={styles.progress} accessible={false}>
      {Array.from({ length: total }, (_, slot) => (
        <Animated.View key={slot} style={{
          height: 3, flex: 1, borderRadius: 1.5, backgroundColor: accent,
          opacity: level.interpolate({ inputRange: [slot, slot + 1], outputRange: [.14, 1], extrapolate: 'clamp' }),
        }}/>
      ))}
    </View>
  );
}

export function Header({ card, index, total, title, completed, revealed, onBack, onUndo, canUndo, onFamiliar, busy, reduced }) {
  const { body, ink, muted, accent } = useTheme();
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="结束本轮，返回"
          onPress={onBack}
          disabled={busy}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Glyph name="chevron.left" size={19} color={ink} />
          <Text maxFontSizeMultiplier={1.25} style={[styles.title, { color: ink, fontFamily: body }]}>{title}</Text>
        </Pressable>
        <Text
          accessibilityLabel={'第 ' + (index + 1) + ' 个，共 ' + total + ' 个'}
          style={[styles.counter, { color: muted }]}
          adjustsFontSizeToFit
          numberOfLines={1}
          maxFontSizeMultiplier={1.25}
        >
          {index + 1} / {total}
        </Text>
        <Pressable
          accessibilityLabel={revealed?'撤回本次选择':'撤回，回到上一个词'}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || !canUndo }}
          disabled={!canUndo || busy}
          onPress={onUndo}
          style={({ pressed }) => [styles.undo, (!canUndo || busy) && styles.disabled, pressed && styles.pressed]}
        >
          <Glyph name="arrow.uturn.backward" size={15} color={accent} />
          <Text style={[styles.link, { color: accent, fontFamily: body }]} maxFontSizeMultiplier={1.2}>{revealed?'撤回':'上一个'}</Text>
        </Pressable>
        <Pressable
          accessibilityLabel={'将 ' + card.word + ' 标为熟词，以后不再复习'}
          accessibilityRole="button"
          disabled={busy}
          onPress={onFamiliar}
          style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
        >
          <View style={[styles.known, { borderColor: accent }]}>
            <Text style={[styles.knownLabel, { color: accent, fontFamily: body }]} maxFontSizeMultiplier={1.2}>熟词</Text>
          </View>
        </Pressable>
      </View>
      <Progress {...{ index, completed, total, reduced }} />
    </View>
  );
}

export function TextButton({ title, onPress, disabled, color = undefined, accessibilityLabel = title, correction = false }) {
  const { accent, body } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.textButton, correction && styles.correction, disabled && styles.disabled, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
    >
      {correction ? <Glyph name="arrow.uturn.backward" size={15} color={accent} /> : null}
      <Text style={[styles.link, { color: color || accent, fontFamily: body }]}>{title}</Text>
    </Pressable>
  );
}

export function GradeChoice({ selectedGrade, hasRating, busy, onRegrade }) {
  const { ink, accent, subtle, body } = useTheme();
  return (
    <Glass radius={18} style={styles.choice}>
      <View style={styles.choiceRow}>
        {[1, 3].map(grade => {
          const selected = selectedGrade === grade;
          const label = grade === 1 ? '不认识' : '认识';
          return (
            <Pressable
              key={grade}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={selected ? label : (hasRating ? '改为' : '记录为') + label}
              disabled={busy || selected}
              onPress={() => onRegrade(grade)}
              style={({ pressed }) => [
                styles.gradeButton, selected && { backgroundColor: subtle }, pressed && styles.pressed,
              ]}
            >
              {selected ? <Glyph name="checkmark" size={14} color={accent} /> : null}
              <Text style={[styles.stateLabel, { color: selected ? accent : ink, fontFamily: body }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 22 },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginLeft: -8, marginRight: -6, minHeight: 52 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 6, gap: 5 },
  title: { fontSize: 16, fontWeight: '600' },
  counter: { flex: 1, fontSize: 14, textAlign: 'center', fontVariant: ['tabular-nums'], paddingHorizontal: 3 },
  undo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 44, paddingHorizontal: 7 },
  link: { fontSize: 15, lineHeight: 23, fontWeight: '500' },
  icon: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44 },
  known: { borderRadius: 16, width: 44, height: 31, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  knownLabel: { fontSize: 15, fontWeight: '500' },
  progress: { flexDirection: 'row', gap: 5, marginTop: 5 },
  correction: { flexDirection: 'row', flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 5 },
  disabled: { opacity: .36 },
  pressed: { opacity: .55 },
  textButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', paddingVertical: 6 },
  stateLabel: { fontSize: 16, fontWeight: '500', lineHeight: 24 },
  choice: { overflow: 'hidden' },
  choiceRow: { flexDirection: 'row', padding: 4 },
  gradeButton: { flex: 1, minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, borderRadius: 14 },
});
