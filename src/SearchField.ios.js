import React, {useImperativeHandle, useLayoutEffect, useRef} from 'react';
import {View, useWindowDimensions} from 'react-native';
import {Button, Host, HStack, Image, Text, TextField, useNativeState} from '@expo/ui/swift-ui';
import {
  accessibilityHidden, accessibilityLabel as label, autocorrectionDisabled, buttonStyle,
  contentShape, disabled, font, foregroundStyle, frame, onSubmit as submit, opacity,
  shapes, submitLabel, textFieldStyle, textInputAutocapitalization,
} from '@expo/ui/swift-ui/modifiers';
import {Glass, useTheme} from './ui';

/** @param {import('./SearchField.types').SearchFieldProps} props */
export function SearchField({
  ref, value, onChangeText, placeholder, accessibilityLabel = placeholder,
  clearLabel = '清空搜索', onSubmit, onEscape, embedded = false, style,
}) {
  const t = useTheme();
  const {fontScale} = useWindowDimensions();
  const height = Math.max(embedded ? 54 : 45, Math.ceil(24 * fontScale + 16));
  const field = useRef(null);
  const text = useNativeState(value);
  const sent = useRef(value);

  // SwiftUI owns the editing buffer, including marked text from Chinese IMEs.
  // Only write from JS for an explicit replacement, never on each keystroke.
  useLayoutEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    text.set(value);
  }, [text, value]);

  function changed(next) {
    sent.current = next;
    onChangeText(next);
  }
  function clear() {
    text.set('');
    changed('');
  }
  function focus() { return field.current?.focus().catch(() => {}); }
  function blur() { return field.current?.blur().catch(() => {}); }
  useImperativeHandle(ref, () => ({focus, blur, clear}));

  const empty = !value;
  const hit = [frame({width:44, height:44}), contentShape(shapes.rectangle())];
  const input = (
    <Host style={{height}} alignment="center" ignoreSafeArea="all"
      seedColor={t.accent} colorScheme={t.dark ? 'dark' : 'light'}>
      <HStack spacing={0} alignment="center" modifiers={[frame({height})]}>
        <Image systemName="magnifyingglass" size={embedded?20:17} color={t.muted}
          modifiers={[...hit, accessibilityHidden()]} onPress={focus}/>
        <TextField ref={field} text={text} axis="horizontal"
          onTextChange={changed} modifiers={[
            textFieldStyle('plain'), textInputAutocapitalization('never'), autocorrectionDisabled(),
            font({textStyle:embedded?'title3':'body'}),
            foregroundStyle(t.ink), label(accessibilityLabel), submitLabel('search'),
            frame({minWidth:0, maxWidth:Infinity, alignment:'leading'}),
            submit(() => onSubmit?.(text.get())),
          ]}>
          {/* The system's grey for a hint is too faint on a picture. */}
          <TextField.Placeholder><Text modifiers={[foregroundStyle(t.muted)]}>{placeholder}</Text></TextField.Placeholder>
        </TextField>
        <Button onPress={clear} modifiers={[
          buttonStyle('plain'), label(clearLabel), disabled(empty), accessibilityHidden(empty), opacity(empty ? 0 : .76),
        ]}>
          <Image systemName="xmark.circle.fill" size={embedded?19:17} color={t.muted} modifiers={hit}/>
        </Button>
      </HStack>
    </Host>
  );
  const surface = embedded
    ? <Glass radius={height/2} style={[{paddingHorizontal:5},style]}>{input}</Glass>
    : <Glass radius={18} style={[{marginTop:9}, style]}>{input}</Glass>;
  return onEscape ? <View onAccessibilityEscape={onEscape}>{surface}</View> : surface;
}
