import React,{useSyncExternalStore} from 'react';
import {Modal,Pressable,StyleSheet,View} from 'react-native';
import {Action,alarm,Label,Raised,useTheme} from './ui';

// The dialog of Android knows only the colours it was built with. This one
// follows the theme, and asks in the same words as on the iPhone.
let open=null;
const readers=new Set();
function show(question) {
  open=question;
  for (const read of readers) read();
}
const subscribe=read=>{readers.add(read);return ()=>readers.delete(read);};
export const ask=show;

export function Questions() {
  const t=useTheme();
  const question=useSyncExternalStore(subscribe,()=>open);
  if (!question) return null;
  const {title,message,cancel='取消',proceed,action}=question;
  const close=()=>show(null);
  return <Modal visible transparent animationType={t.lessMotion?'none':'fade'} onRequestClose={close}
    statusBarTranslucent navigationBarTranslucent>
    <View style={styles.page}>
      <Pressable accessible={false} importantForAccessibility="no" onPress={close} style={[StyleSheet.absoluteFill,styles.shade]}/>
      <Raised style={styles.card}>
        <Label accessibilityRole="header" style={styles.title}>{title}</Label>
        <Label style={[styles.message,{color:t.muted}]}>{message}</Label>
        <View style={styles.choices}>
          <Action title={cancel} onPress={close} style={{flex:1}}/>
          <Action title={proceed} color={alarm(t)} onPress={()=>{close();action();}} style={{flex:1}}/>
        </View>
      </Raised>
    </View>
  </Modal>;
}
const styles=StyleSheet.create({
  page:{flex:1,alignItems:'center',justifyContent:'center',padding:26},
  shade:{backgroundColor:'#0007'},
  card:{width:'100%',maxWidth:380,borderRadius:28,paddingHorizontal:20,paddingTop:22,paddingBottom:18},
  title:{fontSize:19,lineHeight:27,fontWeight:'600'},
  message:{fontSize:15,lineHeight:23,marginTop:7},
  choices:{flexDirection:'row',gap:10,marginTop:20},
});
