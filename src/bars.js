import React from 'react';
import {StatusBar} from 'expo-status-bar';

// What the system writes over a page: dark by day and light at night.
/** @param {{dark:boolean,scheme?:string}} props */
export const Bars=({dark})=><StatusBar style={dark?'light':'dark'}/>;
