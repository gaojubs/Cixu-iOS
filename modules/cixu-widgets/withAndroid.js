const {mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {
  AndroidConfig:{Manifest},withAndroidColors,withAndroidColorsNight,withAndroidManifest,withAndroidStyles,
  withAppBuildGradle,withDangerousMod,withGradleProperties,
}=require('expo/config-plugins');
const {palette}=require('../../src/appearance');

// What the Android project needs and app.json has no words for.
const properties={
  // Every phone since about 2017. The other kinds of processor would make the
  // package three times as large. For one of them see README.md.
  reactNativeArchitectures:'arm64-v8a',
  // Smaller to download. The phone unpacks these libraries once.
  'expo.useLegacyPackaging':'true',
};
// The backup of the phone takes 25 MB of an app or nothing at all. The dictionary
// alone is larger, and the app makes that copy again whenever it is missing.
const leaveOut='<exclude domain="file" path="cixu-dictionary/"/>';
const backups={
  cixu_backup:`<full-backup-content>${leaveOut}</full-backup-content>`,
  cixu_extraction:`<data-extraction-rules><cloud-backup>${leaveOut}</cloud-backup>`+
    `<device-transfer>${leaveOut}</device-transfer></data-extraction-rules>`,
};
const gradle=[
  // ONNX Runtime reads its models right out of the package.
  "\nandroid.androidResources.noCompress 'onnx', 'bin'\n",
  // Otherwise the libraries contain the folders of whoever builds them.
  `
[gradle.gradleUserHomeDir, rootDir.parentFile].collect { it.path.replace('\\\\', '/') }.findAll { !it.contains(' ') }.each {
  android.defaultConfig.externalNativeBuild.cmake.cppFlags('-fmacro-prefix-map=' + it + '=.')
}
`,
];

const set=(list,name,value)=>{
  const found=list.find(item=>item.$.name===name);
  if (found) found._=value;else list.push({$:{name},_:value});
};
const windowColor=dark=>config=>{
  const {resources}=config.modResults;
  set(resources.color??=[],'window',palette(dark).paper);
  return config;
};

module.exports=function withAndroid(config) {
  // The window has the tone of the first page before anything is drawn. Without
  // this the launch screen shows the drawing of the empty project.
  config=withAndroidColors(config,windowColor(false));
  config=withAndroidColorsNight(config,windowColor(true));
  config=withAndroidStyles(config,config=>{
    for (const name of ['AppTheme','Theme.App.SplashScreen']) {
      // There is none yet when Expo only wants to know what the project would be.
      const style=config.modResults.resources.style?.find(item=>item.$.name===name);
      if (style) set(style.item??=[],'android:windowBackground','@color/window');
    }
    // The picture goes on behind the buttons at the lower edge. The system would
    // put an almost solid strip there. BarsModule.kt colours the buttons.
    const theme=config.modResults.resources.style?.find(item=>item.$.name==='AppTheme');
    if (theme) set(theme.item,'android:enforceNavigationBarContrast','false');
    return config;
  });
  config=withDangerousMod(config,['android',config=>{
    const folder=join(config.modRequest.platformProjectRoot,'app/src/main/res/xml');
    mkdirSync(folder,{recursive:true});
    for (const [name,rules] of Object.entries(backups)) writeFileSync(join(folder,name+'.xml'),rules+'\n');
    return config;
  }]);
  // Only single words and sentences are played, never behind another app.
  config=withAndroidManifest(config,config=>{
    const app=Manifest.getMainApplicationOrThrow(config.modResults);
    app.$['android:fullBackupContent']='@xml/cixu_backup';
    app.$['android:dataExtractionRules']='@xml/cixu_extraction';
    if (app.service) app.service=app.service.filter(({$})=>$['android:name']!=='expo.modules.audio.service.AudioControlsService');
    return config;
  });
  config=withGradleProperties(config,config=>{
    for (const [key,value] of Object.entries(properties)) {
      config.modResults=config.modResults.filter(item=>item.key!==key);
      config.modResults.push({type:'property',key,value});
    }
    return config;
  });
  return withAppBuildGradle(config,config=>{
    for (const lines of gradle) if (!config.modResults.contents.includes(lines)) config.modResults.contents+=lines;
    return config;
  });
};
