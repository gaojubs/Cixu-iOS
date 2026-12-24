import React, {useRef, useState} from 'react';
import {KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Action, alarm, Card, Glyph, Input, Label, Lined, pressedText, Row, useTheme} from './ui';
import {feedback} from './feedback';
import {Fading} from './Fading';

// Metro selects FormControls.ios.js on iPhone. Android and the web share these.
export function SettingsForm({children,busy}) {
  const t=useTheme();
  return <KeyboardAvoidingView behavior="height" style={{flex:1}}><Fading top={14} style={{flex:1}}>
    <ScrollView keyboardShouldPersistTaps="handled" pointerEvents={busy?'none':'auto'} showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:18,paddingTop:12,paddingBottom:Math.max(t.bottom+20,48)}}>
      {children}
    </ScrollView>
  </Fading></KeyboardAvoidingView>;
}
export const Group=Card;

// One of several. The tick follows the finger.
function Choice({label,note,chosen,onPress,adding=false}) {
  const t=useTheme();
  return <Pressable accessibilityRole="radio" accessibilityState={{checked:chosen}} onPress={onPress}
    style={({pressed})=>[styles.choice,pressed&&pressedText]}>
    <Label style={{flex:1,fontWeight:chosen?'600':'400'}}>{label}</Label>
    <Label style={{fontSize:14,color:t.muted,fontVariant:['tabular-nums']}}>{note}</Label>
    <View style={{width:18}}>{(adding||chosen)&&<Glyph name={adding&&!chosen?'plus':'checkmark'} color={t.accent} size={18}/>}</View>
  </Pressable>;
}

const voices=[['alba','Alba','英式'],['us','系统语音','美式'],['gb','系统语音','英式']];
export function VoiceInput({value,onChange}) {
  return <Lined>{voices.map(([id,source,voice])=><Choice key={id} label={source} note={voice} chosen={id===value}
    onPress={()=>{if (id===value) return;feedback('select');onChange(id);}}/>)}</Lined>;
}

export function FormButton({label,icon=undefined,onPress,disabled=false,primary=false,destructive=false}) {
  const t=useTheme();
  if (primary) return <Action title={label} primary disabled={disabled} onPress={onPress}/>;
  if (!destructive) return <Row icon={icon} label={label} arrow={false} onPress={onPress} disabled={disabled}/>;
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({pressed})=>[styles.button,disabled&&{opacity:.4},pressed&&pressedText]}>
    <Label style={{color:alarm(t)}}>{label}</Label>
  </Pressable>;
}

export function FormText({title='',text,large=false}) {
  const t=useTheme();
  return <View style={styles.text}>
    {!!title&&<Label style={large?{fontFamily:t.serif,fontSize:30,fontWeight:'600'}:{fontWeight:'600'}}>{title}</Label>}
    <Label numberOfLines={title&&!large?2:undefined} style={{fontSize:15,lineHeight:23,color:large||!title?t.ink:t.muted}}>{text}</Label>
  </View>;
}

export function DeckPicker({items,more=[],value,onChange}) {
  // The deck itself changes once it is saved.
  const [chosen,setChosen]=useState(value);
  const row=adding=>([id,count])=><Choice key={id} label={id||'全部词库'} note={count.toLocaleString()+' 词'}
    chosen={id===chosen} adding={adding} onPress={()=>{setChosen(id);onChange(id);}}/>;
  return <>
    <Card>{items.map(row(false))}</Card>
    {more.length>0&&<Card title="内置词库">{more.map(row(true))}</Card>}
  </>;
}

export function DeckRemover({decks,onRemove}) {
  const [open,setOpen]=useState(false);
  return <Lined>
    <Row icon="trash" label="移除词库" arrow={false} onPress={()=>setOpen(!open)}/>
    {open&&decks.map(([name])=><Row key={name} label={name} onPress={()=>onRemove(name)}/>)}
  </Lined>;
}

export function DeckInput({label='导入到词库',value,onChange,books}) {
  const t=useTheme();
  const [open,setOpen]=useState(false);
  return <Lined>
    <Input accessibilityLabel={label} placeholder="词库名" value={value} onChangeText={onChange}
      autoCorrect={false} autoCapitalize="none" style={styles.input}/>
    {books.length>0&&<Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)}
      style={({pressed})=>[styles.choice,pressed&&pressedText]}>
      <Label style={{color:t.accent}}>{open?'收起已有词库':'选取已有词库'}</Label>
    </Pressable>}
    {open&&books.map(([name,count])=><Choice key={name} label={name} note={count.toLocaleString()+' 词'} chosen={name===value}
      onPress={()=>{onChange(name);setOpen(false);}}/>)}
  </Lined>;
}

function Entry({label,placeholder=label,value,onChange,english=false,multi=false,next=undefined,style=undefined,...props}) {
  return <Input accessibilityLabel={label} placeholder={placeholder} value={value||''} onChangeText={onChange}
    autoCorrect={!english} autoCapitalize={english?'none':'sentences'} multiline={multi}
    {...next&&{returnKeyType:'next',submitBehavior:'submit',onSubmitEditing:()=>next.current?.focus()}} style={[styles.input,style]} {...props}/>;
}

export function WordFields({draft,books,onEdit,rows,updateRow,addExample}) {
  const phonetic=useRef(null);
  const meaning=useRef(null);
  return <>
    <Card>
      <Entry label="单词" value={draft.word} english next={phonetic} style={styles.headline} onChange={v=>onEdit('word',v)}/>
      <Entry label="音标" placeholder="音标（选填）" value={draft.phonetic} english ref={phonetic} next={meaning}
        onChange={v=>onEdit('phonetic',v)}/>
      <Entry label="释义" value={draft.meaning} multi ref={meaning} onChange={v=>onEdit('meaning',v)}/>
    </Card>
    <Card title="词库"><DeckInput label="词库" value={draft.deck} books={books} onChange={v=>onEdit('deck',v)}/></Card>
    {rows.map((item,i)=><Card title={'例句 '+(i+1)} key={i}>
      <Entry label={'例句 '+(i+1)} placeholder="英文例句" value={item.en} english multi onChange={v=>updateRow(i,'en',v)}/>
      <Entry label={'例句 '+(i+1)+' 的中文译文'} placeholder="中文译文（选填）" value={item.zh} multi onChange={v=>updateRow(i,'zh',v)}/>
    </Card>)}
    <Card><Row icon="plus" label="添加例句" arrow={false} onPress={addExample}/></Card>
  </>;
}

export function Credits({papers,licenses,notices,summary}) {
  const t=useTheme();
  const [expanded,setExpanded]=useState('');
  const small={fontSize:14,lineHeight:22,color:t.muted};
  return <>
    <Label style={[small,styles.summary]}>{summary}</Label>
    <Card title="研究鸣谢">
      {papers.map(([title,by,id])=><Pressable key={id} accessibilityRole="link" onPress={()=>Linking.openURL('https://doi.org/'+id).catch(()=>{})}
        style={({pressed})=>[styles.choice,styles.paper,pressed&&pressedText]}>
        <View style={{flex:1}}><Label>{title}</Label><Label style={small}>{by}</Label></View>
        <Glyph name="arrow.up.right" size={15} color={t.muted}/>
      </Pressable>)}
    </Card>
    <Card title="素材与许可">
      {licenses.map(([id,label])=><View key={id}>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:expanded===id}} style={({pressed})=>[styles.choice,pressed&&pressedText]}
          onPress={()=>{if (expanded!==id) feedback('select');setExpanded(expanded===id?'':id);}}>
          <Label style={{flex:1}}>{label}</Label>
          <Glyph name={expanded===id?'chevron.up':'chevron.down'} size={14} color={t.muted}/>
        </Pressable>
        {expanded===id&&<Label selectable style={[small,styles.notice]}>{notices[id]}</Label>}
      </View>)}
    </Card>
  </>;
}

export function GoalInput({value,onChange,presets,breakdown}) {
  const t=useTheme();
  return <View style={{paddingVertical:14,gap:14}}>
    <View style={{flexDirection:'row',alignItems:'center'}}>
      <Input accessibilityLabel="每天最多学习的新词数" value={value} keyboardType="number-pad" selectTextOnFocus
        onChangeText={v=>onChange(v.replace(/[^0-9]/g,'').slice(0,3))} style={[styles.input,styles.goal]}/>
      <Label style={{fontSize:14,color:t.muted,flexShrink:1}}>{breakdown}</Label>
    </View>
    <View style={{flexDirection:'row',gap:7}}>
      {presets.map(n=>{
        const chosen=Number(value)===n;
        return <Pressable key={n} onPress={()=>{if (chosen) return;feedback('select');onChange(String(n));}} accessibilityRole="button"
          accessibilityState={{selected:chosen}} style={({pressed})=>[styles.preset,{backgroundColor:chosen?t.accent:t.soft},pressed&&pressedText]}>
          <Label style={{color:chosen?t.buttonInk:t.ink,fontWeight:chosen?'600':'400'}}>{n}</Label>
        </Pressable>;
      })}
    </View>
  </View>;
}

const styles=StyleSheet.create({
  choice:{flexDirection:'row',alignItems:'center',gap:12,minHeight:54},
  button:{minHeight:54,justifyContent:'center'},
  text:{gap:4,paddingVertical:13},
  input:{fontSize:17,minHeight:54,paddingVertical:10,paddingHorizontal:0},
  headline:{fontSize:24,fontWeight:'600'},
  summary:{marginHorizontal:4,marginBottom:22},
  paper:{paddingVertical:9},
  notice:{paddingBottom:16},
  goal:{flex:1,fontSize:34,fontWeight:'600',minHeight:52,paddingVertical:0},
  preset:{flex:1,minHeight:44,borderRadius:15,alignItems:'center',justifyContent:'center'},
});
