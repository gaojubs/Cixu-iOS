import {DynamicColorIOS} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {buttonStyle,createModifier,listRowBackground,listRowSeparatorTint} from '@expo/ui/swift-ui/modifiers';
import {palette} from './appearance';

// Expo Go does not contain the modifiers of this app. The system's own do there.
export const ownStyles=!!requireOptionalNativeModule('CixuWarmup');
const plain=buttonStyle('plain');

// SwiftUI keeps the line of a row that is already there when the colour changes.
// This one changes by itself.
export const hairline=listRowSeparatorTint(DynamicColorIOS({light:palette(false).line,dark:palette(true).line}));

// Rows of a form keep their card behind them, also while one is pressed.
export const formRowBackground=t=>listRowBackground(t.card);
// Rows of a list lie on the page itself, rows of a form on a card.
const row=(t,fill)=>ownStyles?createModifier('cixuRow',{pressed:t.pressed,fill}):plain;
export const listRow=t=>row(t,'#00000000');
export const formRow=t=>row(t,t.card);
// What scrolls ends at the bars instead of showing through them.
export const pageEdges=createModifier('cixuEdgeFade',{top:14,bottom:26});
// The first card of a small panel lies right below its title, clear of the edge.
const gap=8;
export const panelEdges=createModifier('cixuEdgeFade',{top:gap,bottom:0});
export const panelMargin=createModifier('cixuPanelMargin',{top:gap});
export const formDisclosure=t=>createModifier('cixuDisclosure',
  {pressed:t.pressed,fill:t.card,arrow:t.muted+'a8',still:t.lessMotion});
