import {useEffect,useRef,useState} from 'react';
import {Linking} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {widgetSnapshot,widgetRound} from './widgetSnapshot';
import {widgetLink} from './widgetLinks';

const bridge=requireOptionalNativeModule('CixuWidgets');

export function useHomeWidgets({state,sessions,theme,now,foreground,onOpen}) {
  const [request,setRequest]=useState(null);
  const last=useRef('');
  const date=new Date(now);
  const day=date.toDateString()+':'+date.getTimezoneOffset();
  useEffect(()=>{
    if (!bridge) return;
    let live=true,received=false;
    function receive(url) {
      const link=widgetLink(url);
      if (link&&live) {received=true;setRequest(link);}
    }
    const sub=Linking.addEventListener('url',e=>receive(e.url));
    Linking.getInitialURL().then(url=>{if(!received)receive(url);}).catch(()=>{});
    return ()=>{live=false;sub.remove();};
  },[]);
  useEffect(()=>{
    if (!request||!state||!foreground) return;
    setRequest(null);
    onOpen(request);
  },[request,state,foreground,onOpen]);

  useEffect(()=>{
    if (!bridge||!state) return;
    // Rebuild once for a grade/undo, a scene change, a day boundary or a
    // background transition. Never send the event history or the database.
    function send() {
      try {
        const round=widgetRound(sessions);
        const excluded=round?.items.slice(round.position).map(item=>item.id)
          .filter(id=>/^book-\d{8}$/.test(id))??[];
        const json=JSON.stringify({...widgetSnapshot(state,round,Date.now()),theme,excluded});
        if(json===last.current) return;
        last.current=json;
        const retry=()=>{if(last.current===json)last.current='';};
        bridge.sync(json).then(ok=>{if(!ok)retry();}).catch(retry);
      } catch {last.current='';}
    }
    // Nobody can see a widget from inside the app. Wait for a pause between
    // answers, but always send before the app leaves the screen.
    if (!foreground) {send();return;}
    const timer=setTimeout(send,2500);
    return ()=>clearTimeout(timer);
  },[state,sessions,theme,day,foreground]);
}
