import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {Glyph, IconButton, Label, Row, SectionTitle, useTheme} from './ui';
import {readingExamples} from './dictionary';
import {DeckInput, DeckPicker, FormButton, FormText, GoalInput, Group, SettingsForm, VoiceInput} from './FormControls';
import {stopVoice} from './pronunciation';
import {feedback} from './feedback';
import notices from '../assets/notices.json';

const titles={deck:'选择词库',add:'添加到词库',import:'导入词库',restore:'恢复备份',goal:'每日新词',
  credits:'来源与鸣谢',history:'学习记录',voice:'朗读声音'};
const apple=Platform.OS==='ios'?require('./FormControls'):null;
const inputMode=Platform.OS==='ios'?'padding':'height';

function Field({label,value,onChangeText,multiline=false,english=false}) {
  const t=useTheme();
  return <View style={{gap:6,marginBottom:17}}>
    <Label style={{color:t.muted,fontSize:14}}>{label}</Label>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText}
      autoCorrect={!english} autoCapitalize={english?'none':'sentences'}
      multiline={multiline} style={[styles.field,{color:t.ink,fontFamily:t.body,backgroundColor:t.soft},multiline&&{minHeight:76,textAlignVertical:'top'}]}/>
  </View>;
}
const editedText=(value,original)=>(value||'').trim()!==(original||'').trim();
function examplesChanged(rows,original) {
  // The editor only appends blank rows. Clearing an existing row deletes it
  // on save, while an untouched new row doesn't count as an edit.
  return rows.some(({en,zh},i)=>editedText(en,original[i]?.en)||editedText(zh,original[i]?.zh));
}
function Editor({card,commit,frame,books,editorGuard,onUnsaved}) {
  const t=useTheme();
  const [initial]=useState(()=>({
    draft:{...card,deck:card?.id?card.deck:'我的词库'},rows:card?readingExamples(card):[],
  }));
  const [{draft,rows},render]=useState(initial);
  // A native text change can be followed by Back before React has rendered.
  // Save and the dismissal guard must both see that final input.
  const latest=useRef(initial);
  function update(patch) {
    latest.current={...latest.current,...patch};
    render(latest.current);
  }
  useLayoutEffect(()=>{
    if (!editorGuard) return;
    const dirty=()=>['word','phonetic','meaning','deck'].some(key=>
      editedText(latest.current.draft[key],initial.draft[key]))||examplesChanged(latest.current.rows,initial.rows);
    editorGuard.current=dirty;
    return ()=>{if(editorGuard.current===dirty)editorGuard.current=null;};
  },[editorGuard,initial]);
  // Only text that would be lost keeps the panel from being swiped away.
  useEffect(()=>onUnsaved?.(!!editorGuard?.current?.()),[draft,rows,editorGuard,onUnsaved]);
  useEffect(()=>()=>onUnsaved?.(false),[onUnsaved]);
  function updateRow(i,key,value) {
    update({rows:latest.current.rows.map((row,index)=>i===index?{...row,[key]:value}:row)});
  }
  function save() {
    const {draft,rows}=latest.current;
    const result={...draft};
    if (!card?.id||examplesChanged(rows,initial.rows)) {
      result.examples=rows.map((row,i)=>{
        if (!row.source||typeof row.source!=='object') return row;
        const source={...row.source};
        for (const key of ['en','zh']) if (editedText(row[key],initial.rows[i]?.[key])) source[key+'Edited']=true;
        return {...row,source};
      }).filter(row=>row.en.trim()||row.zh?.trim());
      result.example=result.examples[0]?.en||'';
    }
    commit(result.id?{type:'edit',card:result}:{type:'import',deck:result.deck,cards:[result]});
  }
  const addExample=()=>update({rows:[...latest.current.rows,{en:'',zh:''}]});
  const onEdit=(key,value)=>update({draft:{...latest.current.draft,[key]:value}});
  const action={label:'保存',onPress:save,
    disabled:!draft.word?.trim()||!draft.meaning?.trim()||!draft.deck?.trim()};
  return <SheetFrame frame={frame} action={action}>
    {apple?<apple.WordFields {...{draft,books,onEdit,rows,updateRow,addExample}}/>:<>
    {[['word','单词'],['phonetic','音标'],['meaning','释义'],['deck','词库']].map(([key,label])=>
      <Field key={key} label={label} value={draft[key]||''} english={key==='word'||key==='phonetic'}
        onChangeText={value=>onEdit(key,value)} multiline={key==='meaning'}/>)}
    {rows.map((item,i)=><View key={i}>
      <Field label={'例句 '+(i+1)} value={item.en} english multiline onChangeText={v=>updateRow(i,'en',v)}/>
      <Field label="中文译文" value={item.zh||''} multiline onChangeText={v=>updateRow(i,'zh',v)}/>
    </View>)}
    <Pressable accessibilityRole="button" onPress={addExample} style={styles.link}>
      <Glyph name="plus" size={15} color={t.accent}/><Label style={{color:t.accent}}>添加例句</Label>
    </Pressable>
    </>}
  </SheetFrame>;
}
const papers=[
  ['提取练习','Karpicke 和 Roediger','10.1126/science.1152408'],
  ['间隔学习','Cepeda 等','10.1111/j.1467-9280.2008.02209.x'],
  ['二语词汇练习','Applied Psycholinguistics','10.1017/S0272263124000706'],
];
const licenses=[
  ['examples','双语例句'],['dictionary','ECDICT 英汉词典'],['alba','Alba 英式发音'],['book','词库来源'],['program','程序与调度器许可'],
].filter(([id])=>notices[id]?.trim());
const summary='《十年高考阅读进阶》收录 '+require('./readingBook').count.toLocaleString('en-US')+' 个词。双语例句选自公开语料和词序原创内容。';
function Sources() {
  const t=useTheme();
  const [expanded,setExpanded]=useState('');
  if (apple) return <apple.Credits {...{papers,licenses,notices,summary}}/>;
  return <>
    <Label style={styles.paragraph}>{summary}</Label>
    <SectionTitle>研究鸣谢</SectionTitle>
    {papers.map(([title,by,id])=>
      <Row key={id} label={title+' · '+by} onPress={()=>Linking.openURL('https://doi.org/'+id)}/>)}
    <SectionTitle style={{marginTop:22}}>素材与许可</SectionTitle>
    {licenses.map(([id,label])=>
      <View key={id}>
        <Row label={label} onPress={()=>setExpanded(v=>v===id?'':id)}/>
        {expanded===id&&<Label selectable style={{fontSize:13,lineHeight:21,color:t.muted}}>{notices[id]}</Label>}
      </View>)}
  </>;
}
function confirmChange(title,message,label,dark,apply) {
  if (Platform.OS==='web') {
    if (globalThis.confirm?.(title+'\n\n'+message)) apply();
    return;
  }
  Alert.alert(title,message,[
    {text:'取消',style:'cancel'},
    {text:label,style:'destructive',onPress:apply},
  ],{cancelable:true,userInterfaceStyle:dark?'dark':'light'});
}

function ImportForm({data,books,onCommit,frame,onUnsaved}) {
  const [deck,setDeck]=useState(data.deck||'我的词库');
  // The chosen file would have to be found again.
  useEffect(()=>{onUnsaved?.(true);return ()=>onUnsaved?.(false);},[onUnsaved]);
  const {filename,cards,errors}=data;
  const warning=errors.length?errors.length+' 条格式错误，将跳过。\n'+errors.slice(0,3).join('\n'):'';
  const action={label:'导入 '+cards.length+' 个词',disabled:!cards.length||!deck.trim(),
    onPress:()=>onCommit({type:'import',cards,deck})};
  return <SheetFrame frame={frame} action={action}>
    <Group title="导入到词库" footer="可以填写新词库名。同一词库中的重复单词会自动跳过。">
      <DeckInput value={deck} onChange={setDeck} books={books}/>
    </Group>
    <Group title="导入预览" footer={warning}>
      <FormText text={filename+' · '+cards.length+' 条有效词条'}/>
      {cards.slice(0,4).map((c,i)=><FormText key={i} title={c.word} text={c.meaning}/>)}
    </Group>
    {!apple&&<Group><FormButton primary {...action} disabled={frame.busy||action.disabled}/></Group>}
  </SheetFrame>;
}

function GoalForm({initial,onCommit,frame,onSwipe}) {
  const [goal,setGoal]=useState(String(initial));
  // The confirmation tap may arrive in the same render as a native edit.
  const latest=useRef(goal);
  const change=value=>{latest.current=value;setGoal(value);};
  const allowed=n=>Number.isInteger(n)&&n>=1&&n<=200;
  const count=Number(goal),valid=allowed(count);
  const groups=Math.ceil(count/5);
  const breakdown=!valid?'':groups===1?'1 组，共 '+count+' 词':
    '共 '+groups+' 组，'+(count%5?'最后一组 '+count%5+' 词':'每组 5 词');
  const action={label:'保存',disabled:!valid,onPress:()=>{
    const amount=Number(latest.current);
    if (!frame.busy&&allowed(amount)) onCommit({type:'settings',settings:{goal:amount}});
  }};
  // The other panels save a choice at once. Here it must not get lost when
  // the panel is swiped away instead of confirmed.
  useEffect(()=>{
    if (!onSwipe) return;
    onSwipe.current=()=>{
      const amount=Number(latest.current);
      if (allowed(amount)&&amount!==initial) onCommit({type:'settings',settings:{goal:amount}});
    };
    return ()=>{onSwipe.current=null;};
  });
  const footer=valid?(apple?'':breakdown+'。')+'每日上限为 1 到 200 个新词，复习不受影响。':'请输入 1 到 200 之间的整数。';
  return <SheetFrame frame={frame} action={action}>
    <Group title={apple?'':'每日上限'} footer={footer}>
      <GoalInput value={goal} onChange={change} presets={[5,10,20,30,50]} breakdown={breakdown}/>
    </Group>
    {!apple&&<Group><FormButton primary {...action} disabled={frame.busy||action.disabled}/></Group>}
  </SheetFrame>;
}

function HistoryForm({card,event,onCommit,onDetail,busy}) {
  const {dark}=useTheme();
  const item={id:card.id,eventId:event.id};
  const current=event.marked?'熟词':event.grade===1?'不认识':event.grade===2?'有点难':event.grade===4?'很轻松':'认识';
  const time=new Date(event.time).toLocaleString('zh-CN');
  return <>
    <Group footer={time+' · '+current}>
      <FormText title={card.word} text={card.meaning} large/>
      <FormButton icon="book" label="查看完整词条" onPress={()=>onDetail(card)}/>
    </Group>
    <Group title="修改这次结果">
      {[1,3].map(grade=><FormButton key={grade} icon={grade===1?'questionmark.circle':'checkmark.circle'} label={grade===1?'改为不认识':'改为认识'} disabled={busy||grade===event.grade}
        onPress={()=>onCommit({type:'regrade',...item,grade})}/>)}
    </Group>
    <Group>
      <FormButton destructive label="撤销这条记录" disabled={busy}
        onPress={()=>confirmChange('撤销这条记录？',card.word+' · '+time+'\n撤销后会重新计算这个词的学习进度。','撤销',dark,
          ()=>onCommit({type:'undo',...item}))}/>
    </Group>
  </>;
}

function SheetFrame({frame,action=undefined,children}) {
  const t=useTheme();
  const {title,type,busy,error,onClose}=frame;
  if (apple) return <SettingsForm {...frame} action={action}>{children}</SettingsForm>;
  const freeform=type==='edit'||type==='credits';
  return <View style={{flex:1}}>
    <View style={styles.sheetHeader}>
      <IconButton name="chevron.left" onPress={onClose} label="返回" size={19} disabled={busy}/>
      <Label accessibilityRole="header" style={{fontWeight:'600',fontSize:18,flex:1,textAlign:'center'}}>{title}</Label>
      {type==='edit'?<IconButton name="checkmark" color={t.accent} label="保存" size={21} disabled={busy}
        onPress={action.onPress}/>:<View style={{width:44}}/>}
    </View>
    {error?<Label accessibilityRole="alert" style={{color:t.dark?'#f7b5a3':'#a1322a',margin:15,textAlign:'center'}}>{error}</Label>:null}
    {freeform?<KeyboardAvoidingView behavior={inputMode} style={{flex:1}}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
        contentContainerStyle={{paddingHorizontal:24,paddingTop:19,paddingBottom:Math.max(t.bottom+20,48)}}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>:<SettingsForm busy={busy}>{children}</SettingsForm>}
  </View>;
}

export function FormSheet({sheet,state,onClose,onPush,onCommit,onData,onDetail,onSpeak,busy,error,nested=false,
  editorGuard=undefined,onUnsaved=undefined,onSwipe=undefined}) {
  const t=useTheme();
  const {type,card,data,event}=sheet;
  const title=type==='edit'?(card?.id?'编辑词条':'添加单词'):titles[type];
  const frame={title,type,busy,error,onClose,nested};
  const books=useMemo(()=>{
    const counts=new Map();
    if (type==='deck'||type==='import'||type==='edit') for (const c of state.cards) counts.set(c.deck,(counts.get(c.deck)||0)+1);
    return [...counts];
  },[type,state.cards]);
  function listen(text) {feedback('select');onSpeak(text);}
  function restore() {
    const warning='本机的 '+state.cards.length+' 个词和 '+state.events.length+' 条评分将被替换为备份中的 '+
      data.cards.length+' 个词和 '+data.events.length+' 条评分。未导出的更改将会丢失。';
    confirmChange('替换本机词库和学习进度？',warning,'恢复备份',t.dark,()=>onCommit({type:'restore',backup:data}));
  }
  if(type==='edit')return <Editor card={card} commit={onCommit} frame={frame} books={books} {...{editorGuard,onUnsaved}}/>;
  if(type==='goal')return <GoalForm initial={state.settings.goal} {...{onCommit,frame,onSwipe}}/>;
  if(type==='import')return <ImportForm {...{data,books,onCommit,frame,onUnsaved}}/>;
  return <SheetFrame frame={frame}>
      {type==='credits'&&<Sources/>}
      {type==='deck'&&<>
        <DeckPicker key={error||'deck'} items={[['',state.cards.length],...books]} value={state.homeDeck}
          onChange={deck=>deck===state.homeDeck?onClose():onCommit({type:'homeDeck',deck})}/>
        <Group><FormButton icon="plus" label="添加或导入" onPress={()=>onPush({type:'add'})}/></Group>
      </>}
      {type==='add'&&<>
        <Group>
          <FormButton icon="square.and.pencil" label="手动添加单词" onPress={()=>onPush({type:'edit'})}/>
        </Group>
        <Group footer="支持 CSV、TSV、JSON。">
          <FormButton icon="arrow.down.doc" label="从文件导入" onPress={()=>onData('import')}/>
          <FormButton icon="doc.text" label="保存词库模板" onPress={()=>onData('template')}/>
        </Group>
      </>}
      {type==='restore'&&<>
        <Group title="备份内容" footer="恢复后会替换本机的词库和进度。">
          <FormText text={data.cards.length+' 个词 · '+data.events.length+' 条评分'}/>
          <FormButton icon="square.and.arrow.up" label="先导出本机备份" onPress={()=>onData('export')} disabled={busy}/>
        </Group>
        <Group>
          <FormButton destructive label="确认恢复备份" onPress={restore} disabled={busy}/>
        </Group>
      </>}
      {type==='voice'&&<>
        <Group footer="Alba 没有收录的内容会用系统英式语音朗读。">
          <VoiceInput value={t.voice} onChange={v=>{stopVoice();t.setOption('voice',v);}}/>
        </Group>
        <Group title="试听">
          <FormButton label="illustrate" icon="speaker.wave.2" onPress={()=>listen('illustrate')}/>
          <FormButton label="听一条例句" icon="waveform" onPress={()=>listen('The workflow is illustrated in the following chart.')}/>
        </Group>
      </>}
      {type==='history'&&<HistoryForm card={card} event={event} onCommit={onCommit} onDetail={onDetail} busy={busy}/>}
  </SheetFrame>;
}
const styles=StyleSheet.create({
  sheetHeader:{flexDirection:'row',alignItems:'center',paddingHorizontal:11,paddingTop:12,minHeight:60},
  field:{borderRadius:16,fontSize:17,minHeight:46,paddingHorizontal:15,paddingVertical:12},
  link:{flexDirection:'row',alignItems:'center',gap:7,minHeight:50,marginBottom:9},
  paragraph:{lineHeight:24,fontSize:15,marginBottom:19},
});
