import React from 'react';
import {StyleSheet,Text,View} from 'react-native';
import {Image} from 'expo-image';
import {feedback} from './feedback';
import {Appear,Tile} from './ui';
import {picture,wallpapers} from './wallpapers';

export function WallpaperPicker({t}) {
  return <View collapsable={false} style={{width:'100%'}}>
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="背景">
      {wallpapers.map(({id,title})=>{
        const checked=id===t.wallpaper;
        return <Tile key={id} accessibilityRole="radio" accessibilityLabel={title+'背景'}
          aria-checked={checked} accessibilityState={{checked}} onPress={()=>{
            if (checked) return;
            feedback('select');
            t.setOption('wallpaper',id);
          }}
          style={styles.choice}>
          <View pointerEvents="none" style={styles.preview}>
            <View style={[styles.crop,{backgroundColor:t.soft}]}>
              <Image source={picture(id,t.dark,false).source} contentFit="cover" contentPosition="top" accessible={false}
                enforceEarlyResizing allowDownscaling style={StyleSheet.absoluteFill}/>
            </View>
            <Appear shown={checked} style={[StyleSheet.absoluteFill,styles.ring,{borderColor:t.accent}]}/>
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.5} adjustsFontSizeToFit
            style={[styles.name,{fontFamily:t.body,fontWeight:checked?'600':'400',color:checked?t.accent:t.muted}]}>
            {title}
          </Text>
        </Tile>;
      })}
    </View>
    {t.reduceGlass&&<Text style={{fontSize:13,color:t.muted,marginTop:8,textAlign:'center'}}>
      已开启降低透明度，背景暂时隐藏
    </Text>}
  </View>;
}

const styles=StyleSheet.create({
  row:{width:'100%',flexDirection:'row',justifyContent:'center'},
  choice:{flex:1,minWidth:44,minHeight:44,maxWidth:88,alignItems:'center',gap:3},
  preview:{width:'96%',maxWidth:67,aspectRatio:.85,padding:4},
  crop:{flex:1,borderRadius:11,borderCurve:'continuous',overflow:'hidden'},
  ring:{borderRadius:15,borderCurve:'continuous',borderWidth:2},
  name:{fontSize:12,lineHeight:17},
});
