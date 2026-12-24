'use strict';

const {requireOptionalNativeModule} = require('expo');
const {File} = require('expo-file-system');
const dialog = requireOptionalNativeModule('CixuSave');

// The share sheet of Android has no place on the phone itself, so ask for one.
// Says whether the file is there now.
async function save(uri, name, mimeType) {
  try { return await dialog.save(uri, name, mimeType); }
  catch { throw new Error('文件没有保存成功，请换个位置重试。'); }
  finally { new File(uri).delete(); }
}
module.exports = {save};
