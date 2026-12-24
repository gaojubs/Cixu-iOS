'use strict';

// The share sheet of the iPhone also saves a file on the phone.
async function save(uri, name, mimeType) {
  const sharing = require('expo-sharing');
  if (!await sharing.isAvailableAsync()) throw new Error('设备当前无法打开分享菜单。');
  await sharing.shareAsync(uri, {mimeType});
}
module.exports = {save};
