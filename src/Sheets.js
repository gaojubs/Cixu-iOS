import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import {alarm, IconButton, Label, useTheme} from './ui';
import {ask} from './ask';
import {readingExamples} from './dictionary';
import {Credits, DeckInput, DeckPicker, DeckRemover, FormButton, FormText, GoalInput, Group, SettingsForm, VoiceInput,
  WordFields} from './FormControls';
import {stopVoice} from './pronunciation';
import {builtIn, deckCounts, waiting} from './decks';
import {feedback} from './feedback';
import notices from '../assets/notices.json';

const titles={deck:'选择词库',add:'添加到词库',import:'导入词库',restore:'恢复备份',goal:'每日新词',
  credits:'来源与鸣谢',history:'学习记录',voice:'朗读声音'};
const apple=Platform.OS==='ios';

const editedText=(value,original)=>(value||'').trim()!==(original||'').trim();
function examplesChanged(rows,original) {
  // The editor only appends blank rows. Clearing an existing row deletes it
  // on save, while an untouched new row doesn't count as an edit.
  return rows.some(({en,zh},i)=>editedText(en,original[i]?.en)||editedText(zh,original[i]?.zh));
}
function Editor({card,commit,frame,books,editorGuard,onUnsaved}) {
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
    <WordFields {...{draft,books,onEdit,rows,updateRow,addExample}}/>
  </SheetFrame>;
}
const papers=[
  ['提取练习','Karpicke 和 Roediger','10.1126/science.1152408'],
  ['间隔学习','Cepeda 等','10.1111/j.1467-9280.2008.02209.x'],
  ['二语词汇练习','Applied Psycholinguistics','10.1017/S0272263124000706'],
];
const licenses=[
  ['examples','双语例句'],['dictionary','ECDICT 英汉词典'],['phonetics','补充的音标'],['alba','Alba 英式发音'],['book','高中词库来源'],['exams','考试词库来源'],['meaning','按意思查词的模型'],['program','程序与调度器许可'],
].filter(([id])=>notices[id]?.trim());
const summary='《十年高考阅读进阶》收录 '+require('./readingBook').count.toLocaleString('en-US')+' 个词。雅思、托福、GRE 和专八词库按公开词表整理。双语例句选自公开语料和词序原创内容。';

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
    {!apple&&<FormButton primary {...action} disabled={frame.busy||action.disabled}/>}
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
  const footer=valid?'每日上限为 1 到 200 个新词，复习不受影响。':'请输入 1 到 200 之间的整数。';
  return <SheetFrame frame={frame} action={action}>
    <Group title={apple?'':'每日上限'} footer={footer}>
      <GoalInput value={goal} onChange={change} presets={[5,10,20,30,50]} breakdown={breakdown}/>
    </Group>
    {!apple&&<FormButton primary {...action} disabled={frame.busy||action.disabled}/>}
  </SheetFrame>;
}

// The engine on Android writes the American way whatever language it is asked for.
const two=n=>String(n).padStart(2,'0');
function stamp(time) {
  const d=new Date(time);
  return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('/')+' '+[d.getHours(),d.getMinutes(),d.getSeconds()].map(two).join(':');
}
function HistoryForm({card,event,onCommit,onDetail,busy}) {
  const {dark}=useTheme();
  const item={id:card.id,eventId:event.id};
  const current=event.marked?'熟词':event.grade===1?'不认识':event.grade===2?'有点难':event.grade===4?'很轻松':'认识';
  const time=stamp(event.time);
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
        onPress={()=>ask({title:'撤销这条记录？',message:card.word+' · '+time+'\n撤销后会重新计算这个词的学习进度。',
          proceed:'撤销',dark,action:()=>onCommit({type:'undo',...item})})}/>
    </Group>
  </>;
}

function SheetFrame({frame,action=undefined,children}) {
  const t=useTheme();
  const {title,type,busy,error,onClose}=frame;
  if (apple) return <SettingsForm {...frame} action={action}>{children}</SettingsForm>;
  return <View style={{flex:1}}>
    <View style={styles.sheetHeader}>
      <IconButton name="chevron.left" onPress={onClose} label="返回" size={19} disabled={busy}/>
      <Label accessibilityRole="header" style={{fontWeight:'600',fontSize:18,flex:1,textAlign:'center'}}>{title}</Label>
      {type==='edit'?<IconButton name="checkmark" color={t.accent} label="保存" size={21}
        disabled={busy||action.disabled} onPress={action.onPress}/>:<View style={{width:44}}/>}
    </View>
    {error?<Label accessibilityRole="alert" style={{color:alarm(t),margin:15,textAlign:'center'}}>{error}</Label>:null}
    <SettingsForm busy={busy}>{children}</SettingsForm>
  </View>;
}

export function FormSheet({sheet,state,onClose,onPush,onBook,onCommit,onData,onDetail,onSpeak,busy,error,nested=false,
  editorGuard=undefined,onUnsaved=undefined,onSwipe=undefined}) {
  const t=useTheme();
  const {type,card,data,event}=sheet;
  const title=type==='edit'?(card?.id?'编辑词条':'添加单词'):titles[type];
  const frame={title,type,busy,error,onClose,nested};
  const books=useMemo(()=>['deck','import','edit'].includes(type)?[...deckCounts(state.cards)]:[],[type,state.cards]);
  function listen(text) {feedback('select');onSpeak(text);}
  function restore() {
    const message='本机的 '+state.cards.length+' 个词和 '+state.events.length+' 条评分将被替换为备份中的 '+
      data.cards.length+' 个词和 '+data.events.length+' 条评分。未导出的更改将会丢失。';
    ask({title:'替换本机词库和学习进度？',message,proceed:'恢复备份',dark:t.dark,
      action:()=>onCommit({type:'restore',backup:data})});
  }
  function remove(deck) {
    const ids=new Set(state.cards.filter(c=>c.deck===deck).map(c=>c.id));
    const learned=state.cards.filter(c=>ids.has(c.id)&&(c.schedule||c.familiar)).length;
    ask({title:'移除“'+deck+'”？',message:'这个词库的 '+ids.size+' 个词'+(learned?'和其中 '+learned+' 个词的学习记录':'')+'会从本机删除。'+
      (builtIn(deck)?'以后可以从内置词库重新加入'+(learned?'，学习记录不会恢复。':'。'):'未导出的内容无法找回。'),
      proceed:'移除',dark:t.dark,action:()=>onCommit({type:'removeDeck',deck})});
  }
  if(type==='edit')return <Editor card={card} commit={onCommit} frame={frame} books={books} {...{editorGuard,onUnsaved}}/>;
  if(type==='goal')return <GoalForm initial={state.settings.goal} {...{onCommit,frame,onSwipe}}/>;
  if(type==='import')return <ImportForm {...{data,books,onCommit,frame,onUnsaved}}/>;
  return <SheetFrame frame={frame}>
      {type==='credits'&&<Credits {...{papers,licenses,notices,summary}}/>}
      {type==='deck'&&<>
        <DeckPicker key={state.homeDeck+books.length+error} items={[['',state.cards.length],...books]} value={state.homeDeck}
          more={waiting(state.cards).map(({name,count})=>[name,count])} onChange={deck=>deck===state.homeDeck?onClose():onBook(deck)}/>
        <Group>
          <FormButton icon="plus" label="添加或导入" onPress={()=>onPush({type:'add'})}/>
          {books.length>1&&<DeckRemover decks={books} onRemove={remove}/>}
        </Group>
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
        <Group footer="Alba 在手机上朗读单词、词组和例句，不需要联网。">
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
});
