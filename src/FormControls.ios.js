import React from 'react';
import {useWindowDimensions} from 'react-native';
import {isLiquidGlassAvailable} from 'expo-glass-effect';
import {SwiftMark} from './Symbols.ios';
import {formDisclosure,formRow,formRowBackground,panelEdges,panelMargin} from './rowStyle.ios';
import {
  Button, DisclosureGroup, Form, Host, HStack, Image, Label, Link, Menu,
  NavigationStack, Picker, Section, Spacer, Stepper, Text, TextField,
  Toolbar, ToolbarItem, useNativeState, VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits, accessibilityHidden, accessibilityHint, accessibilityLabel, accessibilityValue,
  animation, Animation, autocorrectionDisabled, buttonStyle, contentShape, contentTransition, disabled, fixedSize, font,
  foregroundStyle, frame, keyboardType, labelsHidden, labelStyle,
  lineLimit, lineSpacing, listRowBackground, listRowInsets, listRowSeparator, listSectionSpacing, opacity,
  monospacedDigit, navigationBarTitleDisplayMode, navigationTitle, onSubmit, pickerStyle, scrollContentBackground,
  scrollDismissesKeyboard, shapes, submitLabel, tag, textFieldStyle,
  textInputAutocapitalization, textSelection, tint,
} from '@expo/ui/swift-ui/modifiers';
import {useTheme} from './ui';
import {feedback} from './feedback';
import {sectionTitle} from './Apple';

// The newer system fills the confirming button with the accent colour.
const filled=isLiquidGlassAvailable();
const subhead=font({textStyle:'subheadline'});
const iconOnly=labelStyle('iconOnly');
const noFill=listRowBackground('#00000000');
const clearRow=[noFill,listRowSeparator('hidden')];
const stretch=frame({maxWidth:Infinity,alignment:'leading'});
const compactInsets=listRowInsets({top:7,bottom:7,leading:16,trailing:16});
const multiline=[lineLimit(),fixedSize({horizontal:false,vertical:true})];

// One SwiftUI host owns the navigation bar, form, focus and keyboard insets.
// Keep the action in the toolbar even while the number pad is on screen.
export function SettingsForm({children,busy,title='',type='',nested=false,onClose=undefined,action=undefined,error=''}) {
  const t=useTheme();
  const {height}=useWindowDimensions();
  const close=nested?'返回':'关闭';
  const small=['goal','voice','deck','add'].includes(type);
  const idle=busy||!!action?.disabled;
  return <Host style={{flex:1}} colorScheme={t.dark?'dark':'light'} seedColor={t.accent}>
    <NavigationStack>
      <Toolbar>
        <Form modifiers={[navigationTitle(title),navigationBarTitleDisplayMode('inline'),
          scrollContentBackground('hidden'),scrollDismissesKeyboard('interactively'),
          panelEdges,...(small?[panelMargin]:[]),
          listSectionSpacing(height<750?'compact':'default'),tint(t.accent),disabled(busy)]}>
          {error?<Text modifiers={[...clearRow,foregroundStyle(t.dark?'#ffb5ae':'#ac3027'),...multiline]}>{error}</Text>:null}
          {children}
        </Form>
        <Toolbar.Content>
          <ToolbarItem placement={nested?'topBarLeading':'cancellationAction'}>
            <Button label={close} systemImage={nested?'chevron.left':'xmark'} onPress={onClose}
              modifiers={[iconOnly,accessibilityLabel(close),tint(t.ink),disabled(busy)]}/>
          </ToolbarItem>
          {action?<ToolbarItem placement="confirmationAction">
            <Button onPress={action.onPress} modifiers={[...(filled?[buttonStyle('glassProminent')]:[]),
              accessibilityLabel(action.label),tint(t.accent),disabled(idle)]}>
              <Image systemName="checkmark" color={!filled?undefined:idle?t.muted:t.buttonInk}/>
            </Button>
          </ToolbarItem>:null}
        </Toolbar.Content>
      </Toolbar>
    </NavigationStack>
  </Host>;
}

export function Group({title='',footer='',children}) {
  const t=useTheme();
  return <Section header={title?sectionTitle(t,title):undefined} modifiers={[formRowBackground(t)]}
    footer={footer?<Text modifiers={[foregroundStyle(t.muted),...multiline]}>{footer}</Text>:undefined}>{children}</Section>;
}

export function FormButton({label,icon=undefined,onPress,primary=false,destructive=false,disabled:inactive=false}) {
  const t=useTheme();
  const modifiers=[disabled(inactive),foregroundStyle(destructive?(t.dark?'#ffa098':'#d92d20'):t.accent)];
  if (primary) modifiers.push(font({textStyle:'body',weight:'semibold'}));
  return <Button role={destructive?'destructive':'default'} onPress={onPress} modifiers={[formRow(t),...modifiers]}>
    {icon?<Label title={label} icon={<SwiftMark t={t} name={icon} size={18}/>}/>
      :<Text modifiers={[frame({maxWidth:Infinity})]}>{label}</Text>}
  </Button>;
}

// One of several rows. An inline Picker says nothing when the ticked row is
// tapped again, gives no sign of the touch and reads out its own name for each.
function Choice({label,note,spoken,chosen,onPress,adding=false}) {
  const t=useTheme();
  return <Button onPress={onPress} modifiers={[formRow(t),accessibilityLabel(spoken),
    ...(chosen?[accessibilityAddTraits(['isSelected'])]:[])]}>
    <HStack spacing={8} modifiers={[stretch]}>
      <Text modifiers={[foregroundStyle(t.ink),...multiline]}>
        {label}<Text modifiers={[foregroundStyle(t.muted),subhead,monospacedDigit()]}>{' · '+note}</Text>
      </Text>
      <Spacer minLength={4}/>
      <Image systemName={adding&&!chosen?'plus':'checkmark'} size={16} color={t.accent} modifiers={[accessibilityHidden(),opacity(chosen||adding?1:0),
        ...(t.lessMotion?[]:[animation(Animation.easeOut({duration:.16}),chosen)])]}/>
    </HStack>
  </Button>;
}

const voices=[['alba','Alba','英式'],['us','系统语音','美式'],['gb','系统语音','英式']];
export function VoiceInput({value,onChange}) {
  return <>{voices.map(([id,source,voice])=><Choice key={id} label={source} note={voice} spoken={source+'，'+voice}
    chosen={id===value} onPress={()=>{if (id===value) return;feedback('select');onChange(id);}}/>)}</>;
}

export function FormText({title='',text,large=false}) {
  const t=useTheme();
  if (!title) return <Text modifiers={multiline}>{text}</Text>;
  return <VStack alignment="leading" spacing={5} modifiers={[stretch]}>
    <Text modifiers={[font(large?{textStyle:'title',weight:'semibold'}:{textStyle:'headline'}),...multiline]}>{title}</Text>
    <Text modifiers={[foregroundStyle(t.muted),...(large?multiline:[subhead,lineLimit(2)])]}>{text}</Text>
  </VStack>;
}

export function DeckPicker({items,more,value,onChange}) {
  // The tick follows the finger. The deck itself changes once it is saved.
  const [chosen,setChosen]=React.useState(value);
  const row=adding=>([id,count])=><Choice key={id} label={id||'全部词库'} note={count.toLocaleString()+' 词'}
    spoken={(adding?'加入“'+id+'”':id||'全部词库')+'，共 '+count+' 个词'} chosen={id===chosen} adding={adding}
    onPress={()=>{setChosen(id);onChange(id);}}/>;
  return <>
    <Group>{items.map(row(false))}</Group>
    {more.length?<Group title="内置词库">{more.map(row(true))}</Group>:null}
  </>;
}

export function DeckRemover({decks,onRemove}) {
  const t=useTheme();
  return <Menu modifiers={[formRow(t),foregroundStyle(t.accent)]}
    label={<Label title="移除词库" icon={<SwiftMark t={t} name="trash" size={18}/>}/>}>
    {decks.map(([name])=><Button key={name} label={name} role="destructive" onPress={()=>onRemove(name)}/>)}
  </Menu>;
}

// The system's grey for a hint is too faint on a picture.
function Hint({text}) {
  const t=useTheme();
  return <TextField.Placeholder><Text modifiers={[foregroundStyle(t.muted)]}>{text}</Text></TextField.Placeholder>;
}

export function DeckInput({value,onChange,books,label='导入到词库'}) {
  const text=useNativeState(value);
  return <>
    <TextField text={text} onTextChange={onChange} modifiers={[
      accessibilityLabel(label),autocorrectionDisabled(),textInputAutocapitalization('never'),submitLabel('done'),
    ]}><Hint text="词库名"/></TextField>
    {books.length>0&&<Menu label="选取已有词库" systemImage="books.vertical">
      {books.map(([name])=><Button key={name} label={name} systemImage={name===value?'checkmark':undefined}
        onPress={()=>{text.set(name);onChange(name);}}/>)}
    </Menu>}
  </>;
}

// Let SwiftUI keep marked text while editing Chinese. Never feed state from
// an earlier render back into a live field or its insertion point will jump.
function Entry({label,value,onChange,english=false,multi=false,headline=false,
  field=undefined,next=undefined,placeholder=label}) {
  const text=useNativeState(value||'');
  const t=useTheme();
  return <TextField ref={field} text={text} onTextChange={onChange}
    axis={multi?'vertical':'horizontal'} modifiers={[
      accessibilityLabel(label),textFieldStyle('plain'),foregroundStyle(t.ink),
      textInputAutocapitalization(english?'never':'sentences'),
      ...(english?[autocorrectionDisabled()]:[]),
      font(headline?{textStyle:'title2',weight:'semibold'}:{textStyle:'body'}),
      ...(multi?[lineLimit({min:2,max:8})]:[
        submitLabel(next?'next':'done'),
        ...(next?[onSubmit(()=>next.current?.focus())]:[]),
      ]),
    ]}><Hint text={placeholder}/></TextField>;
}

export function WordFields({draft,books,onEdit,rows,updateRow,addExample}) {
  const phonetic=React.useRef(null);
  const meaning=React.useRef(null);
  return <>
    <Group>
      <Entry label="单词" value={draft.word} english headline next={phonetic} onChange={v=>onEdit('word',v)}/>
      <Entry label="音标" placeholder="音标（选填）" value={draft.phonetic} english
        field={phonetic} next={meaning} onChange={v=>onEdit('phonetic',v)}/>
      <Entry label="释义" value={draft.meaning} multi field={meaning} onChange={v=>onEdit('meaning',v)}/>
    </Group>
    <Group title="词库">
      <DeckInput label="词库" value={draft.deck} books={books} onChange={v=>onEdit('deck',v)}/>
    </Group>
    {rows.map((item,i)=><Group title={'例句 '+(i+1)} key={i}>
      <Entry label={'例句 '+(i+1)} placeholder="英文例句" value={item.en} english multi onChange={v=>updateRow(i,'en',v)}/>
      <Entry label={'例句 '+(i+1)+' 的中文译文'} placeholder="中文译文（选填）" value={item.zh}
        multi onChange={v=>updateRow(i,'zh',v)}/>
    </Group>)}
    <Button label="添加例句" systemImage="plus.circle" modifiers={[noFill]} onPress={addExample}/>
  </>;
}

export function Credits({papers,licenses,notices,summary}) {
  const t=useTheme();
  const [expanded,setExpanded]=React.useState('');
  return <>
    <Text modifiers={[...clearRow,subhead,foregroundStyle(t.muted),...multiline,lineSpacing(3)]}>{summary}</Text>
    <Group title="研究鸣谢">
      {papers.map(([title,by,id])=><Link key={id} destination={'https://doi.org/'+id}
        modifiers={[buttonStyle('plain'),compactInsets]}>
        <HStack spacing={10} modifiers={[stretch,contentShape(shapes.rectangle())]}>
          <VStack spacing={3} alignment="leading" modifiers={[stretch]}>
            <Text modifiers={[foregroundStyle(t.ink)]}>{title}</Text>
            <Text modifiers={[foregroundStyle(t.muted),subhead,...multiline]}>{by}</Text>
          </VStack>
          <Image systemName="arrow.up.right" size={14} color={t.muted} modifiers={[accessibilityHidden()]}/>
        </HStack>
      </Link>)}
    </Group>
    <Group title="素材与许可">
      {licenses.map(([id,label])=><DisclosureGroup key={id} modifiers={[formDisclosure(t)]} isExpanded={expanded===id}
        onIsExpandedChange={open=>{
          if (open) feedback('select');
          setExpanded(previous=>open?id:previous===id?'':previous);
        }}>
        <DisclosureGroup.Label><Text modifiers={[foregroundStyle(t.ink),...multiline]}>{label}</Text></DisclosureGroup.Label>
        <Text modifiers={[subhead,foregroundStyle(t.muted),...multiline,textSelection(true),lineSpacing(3)]}>
          {notices[id]}
        </Text>
      </DisclosureGroup>)}
    </Group>
  </>;
}

const countMotion=Animation.smooth({duration:.28});
export function GoalInput({value,onChange,presets,breakdown}) {
  const t=useTheme();
  const {fontScale,width}=useWindowDimensions();
  const large=fontScale>1.3||width<340;
  const menu=large||fontScale>1.14||width<360;
  const text=useNativeState(value);
  const field=React.useRef(null);
  const [manual,setManual]=React.useState(!presets.includes(Number(value)));
  const choose=n=>{
    if (n==='custom') {
      setManual(true);
      field.current?.focus().catch(()=>{});
      return;
    }
    setManual(false);
    field.current?.blur().catch(()=>{});
    if (Number(n)!==Number(value)) feedback('select');
    text.set(String(n));
    onChange(String(n));
  };
  const edit=raw=>{
    const digits=raw.replace(/[^0-9]/g,'').slice(0,3);
    if (raw!==digits) text.set(digits);
    onChange(digits);
  };
  const stepper=<Stepper label="调整上限" min={1} max={200} step={1} value={Math.max(1,Math.min(200,Number(value)))}
    onValueChange={choose} modifiers={[...(large?[]:[labelsHidden()]),accessibilityLabel('调整每日新词上限'),
      accessibilityValue(breakdown?value+' 个新词':'请输入 1 到 200 之间的整数')]}/>;
  return <>
    <VStack alignment="leading" spacing={3} modifiers={[stretch]}>
      <HStack spacing={8}>
        <HStack spacing={5} alignment="firstTextBaseline">
        {/* A text field is as wide as its placeholder. Keep the unit next to the number. */}
        <TextField ref={field} text={text} placeholder={value||'1–200'} maxLength={3} onTextChange={edit}
          onFocusChange={focused=>setManual(focused)} modifiers={[
            keyboardType('ascii-capable-number-pad'),textFieldStyle('plain'),monospacedDigit(),
            font({textStyle:'title',weight:'semibold'}),foregroundStyle(breakdown?t.ink:t.dark?'#ffb5ae':'#ac3027'),
            fixedSize({horizontal:true,vertical:false}),frame({minWidth:30,minHeight:44,alignment:'leading'}),
            accessibilityLabel('每日新词上限'),
            accessibilityHint('可输入 1 到 200 之间的整数'),
          ]}/>
        <Text modifiers={[subhead,foregroundStyle(t.muted),accessibilityHidden()]}>个新词</Text>
        </HStack>
        <Spacer minLength={8}/>
        {!large?stepper:null}
      </HStack>
      <Text modifiers={[subhead,foregroundStyle(t.muted),monospacedDigit(),...multiline,
        ...(t.lessMotion?[]:[contentTransition('numericText'),animation(countMotion,Number(value)||0)])]}>
        {breakdown||'每组 5 个新词'}
      </Text>
    </VStack>
    {large?stepper:null}
    <Picker label="快捷选择" selection={manual||!presets.includes(Number(value))?'custom':String(Number(value))}
      onSelectionChange={choose} modifiers={[pickerStyle(menu?'menu':'segmented'),...(menu?[]:[labelsHidden()]),
        accessibilityLabel('选择每日新词上限')]}>
      {presets.map(n=><Text key={n} modifiers={[tag(String(n)),accessibilityLabel('每天 '+n+' 个新词')]}>{String(n)}</Text>)}
      <Text modifiers={[tag('custom')]}>自定</Text>
    </Picker>
  </>;
}
