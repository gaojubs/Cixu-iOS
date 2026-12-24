import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Button, Group, Host, HStack, Menu, RoundedRectangle, Section, Text, VStack } from '@expo/ui/swift-ui';
import { SwiftMark } from './Symbols.ios';
import {
  Animation, accessibilityElement, accessibilityHidden, accessibilityHint, accessibilityLabel, accessibilityValue,
  animation, background, buttonStyle, contentShape, disabled, dynamicTypeSize, font,
  foregroundStyle, frame, glassEffect, lineLimit, minimumScaleFactor, monospacedDigit,
  opacity, shapes,
} from '@expo/ui/swift-ui/modifiers';
import { Action, SlidePicker, useTheme } from './ui';

const supportsGlass = isLiquidGlassAvailable();
const fitLabel = [lineLimit(1), minimumScaleFactor(.7)];
const gradeOptions = [{ id: 1, title: '不认识' }, { id: 3, title: '认识' }];

// The label owns the hit area. A frame outside a SwiftUI Button only affects
// layout and would leave the space beside the title unresponsive.
function ButtonLabel({ title, symbol, color, bounds }) {
  const t=useTheme();
  return (
    <HStack spacing={5} modifiers={[frame(bounds), contentShape(shapes.rectangle())]}>
      {symbol ? (
        <SwiftMark t={t} name={symbol} size={17} color={color}/>
      ) : null}
      <Text modifiers={[
        font({ textStyle: 'body', weight: 'medium' }),
        foregroundStyle(color), ...fitLabel,
      ]}>{title}</Text>
    </HStack>
  );
}

// Keep the title centred independently of the number of trailing actions.
// Every round button of the app has the 44 pt of one in the system's toolbar.
function toolSurface(t) {
  return [
    frame({width:44,height:44}),
    supportsGlass&&!t.reduceGlass
      ? glassEffect({glass:{variant:'regular',interactive:true},shape:'circle'})
      : background(t.soft,shapes.circle()),
    contentShape(shapes.circle()),
  ];
}
const leftTools=frame({width:92,alignment:'leading'});
const rightTools=frame({width:92,alignment:'trailing'});
const centre=[font({textStyle:'headline'}),...fitLabel,frame({maxWidth:Infinity})];
const plain=buttonStyle('plain');

export function DetailHeader({card,nested,onClose,onEdit,onDelete,onReset,busy}) {
  const t=useTheme();
  const surface=toolSurface(t);
  const hasMenu=Boolean(card.id&&onEdit&&onDelete);
  const side=hasMenu?96:44;
  // In the place of the system's toolbar, which the other panels have. It
  // keeps 4 points more on the wide phones, from the side and from the top.
  const wide=useWindowDimensions().width<414?0:4;
  return <Host style={[styles.detailHeader,{marginHorizontal:16+wide,marginTop:wide}]} alignment="center" colorScheme={t.dark?'dark':'light'}
    seedColor={t.accent} ignoreSafeArea="all">
    <HStack spacing={5} modifiers={[dynamicTypeSize({max:'xxLarge'})]}>
      <HStack modifiers={[frame({width:side,alignment:'leading'})]}>
        <Button onPress={onClose} modifiers={[plain,accessibilityLabel(nested?'返回':'关闭'),disabled(!!busy)]}>
          <Group modifiers={surface}><SwiftMark t={t} name={nested?'chevron.left':'xmark'} color={t.ink} size={18}/></Group>
        </Button>
      </HStack>
      <Text modifiers={[...centre,foregroundStyle(t.ink)]}>{card.deck}</Text>
      <HStack spacing={8} modifiers={[frame({width:side,alignment:'trailing'}),disabled(!!busy)]}>
        {onEdit?<Button onPress={onEdit} modifiers={[plain,accessibilityLabel(card.id?'编辑':'加入词库')]}>
          <Group modifiers={surface}><SwiftMark t={t} name={card.id?'square.and.pencil':'plus'} color={t.ink} size={19}/></Group>
        </Button>:null}
        {hasMenu?<Menu label={<Group modifiers={surface}><SwiftMark t={t} name="ellipsis" size={19} color={t.ink}/></Group>}
          modifiers={[plain,accessibilityLabel('更多词条操作')]}>
          {card.schedule?<Button label="重置为新词" systemImage="arrow.counterclockwise" onPress={onReset}/>:null}
          <Section><Button label="删除词条" systemImage="trash" role="destructive" onPress={onDelete}/></Section>
        </Menu>:null}
      </HStack>
    </HStack>
  </Host>;
}

export function Header({
  card, index, total, title, completed, revealed, onBack, onUndo, canUndo, onFamiliar, busy, reduced,
}) {
  const t=useTheme();
  const { ink, muted, accent, dark } = t;
  const progress = index * 2 + Number(revealed);
  const surface=toolSurface(t);
  return (
    // The round buttons stay in the line of the toolbar on the other pages.
    <Host
      style={styles.header}
      alignment="top"
      colorScheme={dark ? 'dark' : 'light'}
      seedColor={accent}
      ignoreSafeArea="all"
    >
      <VStack spacing={10} modifiers={[dynamicTypeSize({ max: 'xLarge' })]}>
        <HStack spacing={4} modifiers={[disabled(!!busy)]}>
          <HStack modifiers={[leftTools]}>
            <Button onPress={onBack} modifiers={[plain,accessibilityLabel('结束本轮，返回')]}>
              <Group modifiers={surface}><SwiftMark t={t} name="chevron.left" color={ink} size={19}/></Group>
            </Button>
          </HStack>
          <VStack spacing={1} modifiers={[frame({maxWidth:Infinity})]}>
            <Text modifiers={[...centre,foregroundStyle(ink)]}>{title}</Text>
            <Text modifiers={[
              font({textStyle:'caption',weight:'medium'}),monospacedDigit(),
              foregroundStyle(muted),...fitLabel,accessibilityHidden(),
            ]}>{(index+1)+' / '+total}</Text>
          </VStack>
          <HStack spacing={4} modifiers={[rightTools]}>
          <Button
            onPress={onUndo}
            modifiers={[
              // Nothing to take back on the first card: no faint disc either.
              buttonStyle('plain'), disabled(!canUndo), opacity(canUndo ? 1 : 0),
              accessibilityLabel(revealed?'撤回本次选择':'撤回，回到上一个词'),
            ]}
          >
            <Group modifiers={surface}><SwiftMark t={t} name="arrow.uturn.backward" color={ink} size={18}/></Group>
          </Button>
          <Button
            onPress={onFamiliar}
            modifiers={[
              buttonStyle('plain'), accessibilityLabel('将 ' + card.word + ' 标为熟词'),
              accessibilityHint('以后不再复习，可在词库恢复学习'),
            ]}
          >
            <Text modifiers={[
              font({ textStyle: 'subheadline', weight: 'medium' }), foregroundStyle(accent),
              frame({width:44,height:44,alignment:'trailing'}),contentShape(shapes.rectangle()),
            ]}>熟词</Text>
          </Button>
          </HStack>
        </HStack>
        <HStack spacing={5} modifiers={[
          frame({ maxWidth: Infinity }), accessibilityElement('ignore'), accessibilityLabel('本轮进度'),
          accessibilityValue('第 ' + (index + 1) + ' 个，共 ' + total + ' 个，已答 ' + completed + ' 个'),
          ...(reduced ? [] : [animation(Animation.smooth({ duration: .23 }), progress)]),
        ]}>
          {Array.from({ length: total }, (_, slot) => (
            <RoundedRectangle key={slot} cornerRadius={1.5} modifiers={[
              frame({ height: 3 }), frame({ maxWidth: Infinity }), foregroundStyle(accent),
              opacity(slot < completed ? 1 : slot === index ? .42 : .14),
            ]}/>
          ))}
        </HStack>
      </VStack>
    </Host>
  );
}

export function TextButton({
  title, onPress, disabled: inactive, color = undefined, accessibilityLabel: label = title, correction = false,
}) {
  const { accent, dark } = useTheme();
  return (
    <Host
      style={correction ? styles.correction : undefined}
      matchContents={!correction}
      alignment="center"
      colorScheme={dark ? 'dark' : 'light'}
      ignoreSafeArea="all"
    >
      <Button
        onPress={onPress}
        modifiers={[
          buttonStyle('plain'), dynamicTypeSize({ max: 'xxxLarge' }),
          accessibilityLabel(label), disabled(!!inactive), opacity(inactive ? .4 : 1),
        ]}
      >
        <ButtonLabel
          title={title} symbol={correction ? 'arrow.uturn.backward' : undefined}
          color={color || accent}
          bounds={correction ? { maxWidth: Infinity, minHeight: 54 } : { minWidth: 44, minHeight: 44 }}
        />
      </Button>
    </Host>
  );
}

export function GradeChoice({ selectedGrade, hasRating, busy, onRegrade }) {
  if (gradeOptions.some(option => option.id === selectedGrade)) {
    return (
      <SlidePicker
        items={gradeOptions}
        value={selectedGrade}
        accessibilityLabel="修改上次结果"
        tick={false}
        disabled={busy}
        onChange={grade => { if (!busy && grade !== selectedGrade) onRegrade(grade); }}
      />
    );
  }
  // A segmented Picker always has a selection. New words must start neutral.
  return (
    <View style={styles.firstChoice}>
      {gradeOptions.map(({ id, title }) => (
        <View key={id} style={styles.option}>
          <Action
            title={title}
            icon={id===1?'questionmark.circle':'checkmark.circle'}
            style={styles.firstButton}
            accessibilityLabel={(hasRating ? '改为' : '记录为') + title}
            disabled={busy}
            onPress={() => onRegrade(id)}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { marginHorizontal: 24, height: 70, alignSelf: 'stretch' },
  detailHeader: { height: 52, alignSelf:'stretch' },
  correction: { flex: 1, height: 57 },
  firstChoice: { flexDirection: 'row', gap: 10 },
  firstButton: { minHeight: 48 },
  option: { flex: 1 },
});
