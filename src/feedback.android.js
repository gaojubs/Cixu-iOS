import {AppState,Platform} from 'react-native';
import {performAndroidHapticsAsync} from 'expo-haptics';
import {createFeedback} from './feedbackPolicy';

// The short taps that the maker of the phone tuned for its motor. They also
// follow the switch for vibrations in the settings of the system. A pattern of
// one's own lasts longer and feels like a call.
const taps={selection:'clock-tick',soft:'context-click',light:'context-click',medium:'virtual-key',rigid:'virtual-key',
  heavy:'long-press',success:Number(Platform.Version)>=30?'confirm':'long-press'};
const tap=kind=>performAndroidHapticsAsync(taps[kind]);
const engine=createFeedback({selectionAsync:()=>tap('selection'),impactAsync:tap,notificationAsync:tap},
  ()=>AppState.currentState==='active',()=>performance.now());
export const feedback=engine.play;
export const setFeedbackMode=engine.configure;
