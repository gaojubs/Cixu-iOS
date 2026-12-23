import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Alert,AppState,Text as Caption,View} from 'react-native';
import {Image} from 'expo-image';
import {requireOptionalNativeModule} from 'expo';
import {DisclosureGroup,HStack,RNHostView,Spacer,Text,VStack} from '@expo/ui/swift-ui';
import {font,foregroundStyle,frame,lineLimit,listRowInsets,listRowSeparator,minimumScaleFactor} from '@expo/ui/swift-ui/modifiers';
import {feedback} from './feedback';
import {Mark} from './Symbols.ios';
import {formDisclosure} from './rowStyle.ios';
import {Appear,Tile} from './ui';
import {iconKey,selectIcon} from './iconPolicy';

const desktopIcons = {
  classic: {title:'现代', art:require('../assets/launcher/classic.webp')},
  plush: {title:'软绒', art:require('../assets/launcher/plush.webp')},
  celadon: {title:'瓷釉', art:require('../assets/launcher/celadon.webp')},
  chrome: {title:'拉丝', art:require('../assets/launcher/chrome.webp')},
  woodcut: {title:'刻印', art:require('../assets/launcher/woodcut.webp')},
  midnight: {title:'夜光', art:require('../assets/launcher/midnight.webp')},
};

const native=requireOptionalNativeModule('CixuAppIcons');
export const hasIconAssets=!!native;

export function DesktopIcons({t,modifiers,label}) {
  const [status,setStatus]=useState(null);
  const [pending,setPending]=useState('');
  const [narrow,setNarrow]=useState(false);
  const [open,setOpen]=useState(false);
  const lock=useRef(false);
  const request=useRef(0);
  const refresh=useCallback(async()=>{
    if (lock.current||!native) return;
    const id=++request.current;
    try {
      const result=await native.readIcon();
      if (id===request.current) setStatus(result);
    } catch {
      if (id===request.current) setStatus({supported:'no'});
    }
  },[]);
  useEffect(()=>{
    refresh();
    const sub=AppState.addEventListener('change',s=>{if(s==='active') refresh();});
    return ()=>{sub.remove();request.current++;};
  },[refresh]);
  const current=iconKey(status?.current);
  const available=status?.supported==='yes';
  async function select(key) {
    if (lock.current||!available||current===key) return;
    lock.current=true;
    request.current++;
    setPending(key);
    try {
      await selectIcon(native,key);
      feedback('select');
    } catch {
      Alert.alert('桌面图标未更换','请让词序保持在前台后重试。如果在 AltStore 设置过自定义图标，请先恢复默认图标。');
    } finally {
      lock.current=false;
      await refresh();
      setPending('');
    }
  }
  if (!available) return null;
  return <DisclosureGroup modifiers={[formDisclosure(t),...modifiers]} isExpanded={open}
    onIsExpandedChange={next=>{if (next) feedback('select');setOpen(next);}}>
    <DisclosureGroup.Label><HStack spacing={8} modifiers={[frame({minHeight:32})]}>
      {label}
      <Spacer minLength={4}/>
      <Text modifiers={[font({textStyle:'subheadline'}),foregroundStyle(t.muted),lineLimit(1),minimumScaleFactor(.8)]}>
        {pending?'切换中…':desktopIcons[current]?.title||'自定义'}
      </Text>
    </HStack></DisclosureGroup.Label>
    <VStack modifiers={[listRowInsets({top:2,bottom:10,leading:12,trailing:12}),listRowSeparator('hidden','top')]}>
    <RNHostView matchContents={{vertical:true}}>
      <View collapsable={false} style={{width:'100%',flexDirection:'row',flexWrap:'wrap',paddingVertical:3,rowGap:8}}
        onLayout={event=>setNarrow(event.nativeEvent.layout.width<270)}>
        {Object.entries(desktopIcons).map(([id,{title,art}])=>{
          const checked=id===current;
          const busy=pending===id;
          const off=!available||!!pending;
          return <Tile key={id} accessibilityLabel={title+'桌面图标'} accessibilityRole="radio"
            accessibilityState={{checked,busy,disabled:off}} disabled={off}
            onPress={()=>select(id)} style={{width:narrow?'33.33%':'16.66%',alignItems:'center',
              minHeight:44,justifyContent:'center',gap:5}}>
            <View pointerEvents="none" style={{width:'82%',maxWidth:49,aspectRatio:1}}>
              <Image source={art} contentFit="cover" style={{width:'100%',height:'100%',borderRadius:10,borderCurve:'continuous'}}/>
              <Appear shown={busy||checked} style={{position:'absolute',right:-3,bottom:-3,width:19,height:19,
                borderRadius:10,backgroundColor:t.accent,alignItems:'center',justifyContent:'center',borderColor:t.card,borderWidth:1.5}}>
                {busy?<ActivityIndicator size="small" color={t.buttonInk} style={{transform:[{scale:.62}]}}/>:
                  <Mark name="checkmark" t={t} size={11} color={t.buttonInk} weight="bold"/>}
              </Appear>
            </View>
            <Caption maxFontSizeMultiplier={1.25} numberOfLines={1} adjustsFontSizeToFit
              style={{fontSize:12,lineHeight:17,color:checked?t.accent:t.muted,fontWeight:checked?'600':'400'}}>{title}</Caption>
          </Tile>;
        })}
      </View>
    </RNHostView>
    </VStack>
  </DisclosureGroup>;
}
