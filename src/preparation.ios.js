import React,{useEffect,useRef,useState} from 'react';
import {StyleSheet,View} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {Group,Host,RNHostView} from '@expo/ui/swift-ui';
import {presentationDetents} from '@expo/ui/swift-ui/modifiers';
import {readingExamples,searchLocal} from './dictionary';
import {inflection} from './exampleWords';
import {sentenceAudio} from './sentenceAudio';
import {FormSheet} from './Sheets';

const native=requireOptionalNativeModule('CixuWarmup');
const wait=time=>new Promise(resolve=>setTimeout(resolve,time));
const sample={type:'goal'};
const ignore=()=>{};
const sheet=[presentationDetents(['large'])];

// The first visit to a page, the first panel, the first keyboard, the first
// word page and the first letter of a search each used to hold up the very tap
// that asked for them. Build them in small steps while the home page is at
// rest. None of it is visible, and whatever fails here is built on demand.
const views=native?[
  // 统计 comes first. It is the smallest, and builds what the other lists share.
  ()=>native.prepareTab(2),()=>native.prepareTab(3),()=>native.prepareTab(1),
  // The keyboard brings libraries of its own. Swift then looks up again what it
  // knew about a type, so the panel, with most of the types, comes after it.
  ()=>native.prepareKeyboard(),
  // One panel has a form, a text field, both kinds of picker and a title bar.
  // It lies in what a sheet puts around its content once it opens.
  async(_,show)=>{show(true);await wait(350);show(false);return true;},
]:[];
const data=[
  cards=>readingExamples(cards.find(card=>!card.examples)),
  ...Array.from('abcdefghijklmnopqrstuvwxyz',letter=>()=>inflection(letter)),
  cards=>searchLocal('~',cards,1),
  ()=>sentenceAudio(''),
];
const total=views.length+data.length;

export function Preparation({idle,state}) {
  const done=useRef(0);
  const latest=useRef(state);
  latest.current=state;
  const [form,setForm]=useState(false);
  useEffect(()=>{
    if (!idle||done.current>=total) return;
    let timer,live=true,misses=0;
    async function next() {
      const at=done.current,view=at<views.length;
      let ready=!view;
      try {
        if (view) ready=await views[at](latest.current.cards,setForm);
        else data[at-views.length](latest.current.cards);
      } catch { /* It is only a head start. */ }
      if (ready||++misses>4) {done.current++;misses=0;}
      if (live&&done.current<total) timer=setTimeout(next,!ready?900:view?120:30);
    }
    timer=setTimeout(next,700);
    return ()=>{live=false;clearTimeout(timer);setForm(false);};
  },[idle]);
  if (!form) return null;
  return <View pointerEvents="none" style={styles.unseen} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Host style={styles.page}><Group modifiers={sheet}><RNHostView><View collapsable={false} style={styles.page}>
      <FormSheet sheet={sample} state={state} busy={false} error=""
        {...{onClose:ignore,onPush:ignore,onCommit:ignore,onData:ignore,onDetail:ignore,onSpeak:ignore}}/>
    </View></RNHostView></Group></Host>
  </View>;
}
const styles=StyleSheet.create({
  unseen:{position:'absolute',top:0,left:0,right:0,bottom:0,opacity:0},
  page:{flex:1},
});
