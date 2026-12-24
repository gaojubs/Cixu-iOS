'use strict';

const {Platform} = require('react-native');
const {backupOf,validateBackup} = require('./model');
const importer = globalThis.WordImporter;

async function pickFile(backup) {
  if (Platform.OS === 'web') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = backup ? '.json' : '.json,.csv,.tsv,.txt';
    const file = await new Promise(resolve => {
      input.onchange = () => resolve(input.files?.[0] || null);
      input.oncancel = () => resolve(null);
      input.click();
    });
    return file ? {filename:file.name,text:await file.text()} : null;
  }

  const picker = require('expo-document-picker');
  const {File} = require('expo-file-system');
  // Files providers assign different UTIs to CSV/TSV; use the shared parser
  // for validation after a single local copy has been made.
  const selection = await picker.getDocumentAsync({multiple:false,type:'*/*',copyToCacheDirectory:true});
  if (selection.canceled) return null;
  const asset = selection.assets[0];
  const copy = new File(asset.uri);
  try {
    const text = await copy.text();
    // Android writes this sign for all that it cannot read, and goes on.
    if (text.includes('\uFFFD')) throw new Error('This is not UTF-8');
    return {filename:asset.name,text};
  } catch {
    throw new Error(backup ? '无法读取这个文件，请选择词序导出的 JSON 备份。' :
      '无法读取这个文件的文字编码，请在表格软件中另存为 CSV UTF-8 后再导入。');
  } finally {
    try { copy.delete(); } catch { /* The system empties this folder as well. */ }
  }
}

function parseFileJSON(text) {
  try { return JSON.parse(text.replace(/^\uFEFF/,'')); }
  catch { throw new Error('文件中的 JSON 格式有误。'); }
}

async function pickWords() {
  const file = await pickFile(false);
  if (!file) return null;
  const {filename,text} = file;
  let deck = filename.replace(/\.[^.]+$/,'').trim() || '我的词库';
  if (/\.json$/i.test(filename) || /^\s*\{/.test(text)) {
    const data = parseFileJSON(text);
    if (data?.format === 'lexiloop-backup') throw new Error('这是完整备份，请在设置里点「从备份恢复」。');
    if (typeof data?.deck === 'string' && data.deck.trim()) deck = data.deck.trim();
  }
  const parsed = importer.parse(text,filename);
  return {...parsed,filename,deck};
}

async function pickBackup() {
  const file = await pickFile(true);
  if (!file) return null;
  return validateBackup(parseFileJSON(file.text));
}

async function saveFile(filename,text,mimeType) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text],{type:mimeType}));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
    return;
  }
  const {File,Paths} = require('expo-file-system');
  const target = new File(Paths.cache,filename);
  target.create({overwrite:true});
  await target.write(text);
  return require('./save').save(target.uri,filename,mimeType);
}

function exportBackup(state) {
  const today = new Date();
  const date = [today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
  return saveFile('词序备份-'+date+'.json',JSON.stringify(backupOf(state)),'application/json');
}
function exportTemplate() {
  return saveFile('词序-词库模板.csv','\uFEFF单词,释义,音标,例句,例句译文\r\nrecall,回忆；想起,/rɪˈkɔːl/,The witness could recall the route the car had taken but not its number plate.,目击者记得汽车经过的路线，却想不起车牌号。\r\n','text/csv');
}

module.exports = {pickWords,pickBackup,exportBackup,exportTemplate};
