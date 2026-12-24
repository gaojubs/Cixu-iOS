import React,{useEffect} from 'react';
import {requireOptionalNativeModule} from 'expo';
import {StatusBar} from 'expo-status-bar';

const bars=requireOptionalNativeModule('CixuBars');

// The same goes for the buttons at the lower edge and for the launch screen.
export function Bars({dark,scheme}) {
  useEffect(()=>{bars?.setDark(dark).catch(()=>{});},[dark]);
  useEffect(()=>{bars?.setScheme(scheme).catch(()=>{});},[scheme]);
  return <StatusBar style={dark?'light':'dark'}/>;
}
