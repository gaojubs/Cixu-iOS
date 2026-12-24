'use strict';

const { requireOptionalNativeModule } = require('expo');
const { Asset } = require('expo-asset');
const pack = requireOptionalNativeModule('CixuPack');

// Android leaves the files of the app inside its package. This gives a function
// that writes one of them into a file, or a part of it, and says how many bytes
// that were. While developing they come from the computer, so there is none.
function packed(asset) {
  const { uri } = Asset.fromModule(asset);
  if (!pack || /^https?:/.test(uri)) return null;
  const name = uri.split('/').pop().replace(/\.\w+$/, '');
  return (file, start = 0, length = 0) => pack.extract(name, start, length, file.uri);
}
module.exports = { packed };
