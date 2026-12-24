import {Alert,Platform} from 'react-native';

/** One question before something that cannot be taken back.
 * @param {{title:string,message:string,cancel?:string,proceed:string,dark:boolean,action:()=>void}} question */
export function ask({title,message,cancel='取消',proceed,dark,action}) {
  if (Platform.OS==='web') {
    if (globalThis.confirm?.(title+'\n\n'+message)) action();
    return;
  }
  Alert.alert(title,message,[{text:cancel,style:'cancel'},{text:proceed,style:'destructive',onPress:action}],
    {userInterfaceStyle:dark?'dark':'light'});
}
export const Questions=()=>null;
