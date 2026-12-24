'use strict';

const { requireOptionalNativeModule } = require('expo');
const { edition } = require('../assets/meaning.json');

const native = requireOptionalNativeModule('CixuMeaning');
let ready;

// The rows of numbers belong to one edition of the dictionary. With another one
// they would point to the wrong words, so the search does without them.
function prepare() {
  return ready ||= native ? native.prepare().then(found => found === edition, () => false) : Promise.resolve(false);
}

// The words that come closest to a Chinese text: rank → {place, value}. The
// value is about 1 for the same meaning. "others" are ranks to judge as well.
async function nearest(text, limit, others = []) {
  if (!await prepare()) return null;
  const list = await native.nearest(text, limit, others), found = new Map();
  for (let i = 0; i < list.length; i += 3) found.set(list[i], { place: list[i + 1], value: list[i + 2] });
  return found;
}

module.exports = { nearest: native ? nearest : null, prepare };
