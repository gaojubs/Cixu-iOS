import {Asset} from 'expo-asset';
import {createAudioPlayer, setAudioModeAsync} from 'expo-audio';
import {File, FileMode, Paths} from 'expo-file-system';
import * as Speech from 'expo-speech';
import {sentenceAudio} from './sentenceAudio';

/** @type {Record<string, number[]>} */
const index = require('../assets/Alba.json');
const words = {
  id:'words', asset:require('../assets/Alba.db'),
  size:Object.values(index).reduce((end,[start,length]) => Math.max(end,start + length),0),
};
const bundles = new Map();
let session, voices, cancelClip;
let turn = 0;

function configure() {
  return session ??= setAudioModeAsync({playsInSilentMode:false, interruptionMode:'mixWithOthers'})
    .catch(error => { session = null; throw error; });
}

function systemVoices() {
  return voices ??= Speech.getAvailableVoicesAsync().catch(() => { voices = null; return []; });
}

function preferredVoice(list, language) {
  const local = list.filter(v => v.language.replace('_','-').toLowerCase() === language.toLowerCase());
  // Some iOS releases expose Premium voices as Default through expo-speech.
  return (local.find(v => /premium/i.test(v.identifier)) ||
    local.find(v => v.quality === 'Enhanced' || /enhanced/i.test(v.identifier)) ||
    local.find(v => (language === 'en-US' ? /^Samantha\b/i : /^Daniel\b/i).test(v.name)))?.identifier;
}

// Asset keeps the downloaded file on disk. Share only the in-flight request
// and the File reference, never the contents of the sentence bundles.
function loadBundle({asset, size}) {
  if (!bundles.has(asset)) {
    const pending = (async () => {
      const source = Asset.fromModule(asset);
      if (!source.localUri) await source.downloadAsync();
      const file = source.localUri && new File(source.localUri);
      if (!file || !size || file.size !== size) throw new Error('语音资源不完整');
      return file;
    })().catch(() => { bundles.delete(asset); return null; });
    bundles.set(asset, pending);
  }
  return bundles.get(asset);
}

/** @returns {Promise<boolean>} */
export async function warmVoice(choice = 'alba') {
  try {
    const [file] = await Promise.all([choice === 'alba' ? loadBundle(words) : null, configure()]);
    return !!file;
  } catch { return false; }
  // The list of voices shares a queue with the sound itself, so it comes last.
  finally { systemVoices(); }
}

function interrupt() {
  turn++;
  cancelClip?.();
  return Speech.stop().catch(() => {});
}

export function stopVoice() {
  void interrupt();
}

async function playClip(phrase, id, probe = false) {
  const text = phrase.toLowerCase();
  const key = text.replace(/[‐‑]/g, '-');
  const range = Object.hasOwn(index,key) && index[key];
  const clip = range ? {...words,start:range[0],length:range[1]} : sentenceAudio(text);
  if (!clip) return null;
  const {start,length,size} = clip;
  if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(length) ||
    length <= 0 || start + length > size) return null;

  // A cold Metro transfer can finish in the background for the next tap.
  let deadline;
  const pack = await Promise.race([loadBundle(clip), new Promise(resolve => {
    deadline = setTimeout(() => resolve(null), range ? 180 : 1200);
  })]);
  clearTimeout(deadline);
  if (!pack || turn !== id) return null;
  const handle = pack.open(FileMode.ReadOnly);
  let bytes;
  try {
    handle.offset = start;
    bytes = await handle.readBytes(length);
  } finally {
    handle.close();
  }
  // No stale asynchronous write may overwrite a newer player's clip.
  if (turn !== id || bytes.length !== length) return null;
  const file = new File(Paths.cache, 'cixu-alba-' + clip.id + '-' + start + '.mp3');
  file.writeSync(bytes);
  return new Promise(resolve => {
    let player, listener, timer;
    function close(result = null) {
      if (cancelClip !== close) return;
      cancelClip = null;
      clearTimeout(timer);
      listener?.remove();
      try { player?.pause(); } catch {}
      try { player?.remove(); } catch {}
      try { file.delete(); } catch {}
      resolve(result);
    }
    cancelClip = close;
    try {
      player = createAudioPlayer(file.uri, {updateInterval:100});
      if (probe) {
        player.muted = true;
        if (!player.muted) return close();
      }
      listener = player.addListener('playbackStatusUpdate', status => {
        if (status.error || status.playbackState === 'failed') return close();
        if (probe) {
          if (status.mute && status.isLoaded && status.playing && status.currentTime > 0) {
            return close({...status,id:clip.id});
          }
          if (status.didJustFinish) close();
        } else if (status.didJustFinish) close(status);
        else if (status.playing && status.isLoaded) {
          clearTimeout(timer);
          resolve(status);
        }
      });
      timer = setTimeout(close, 1200);
      player.play();
    } catch { close(); }
  });
}

// Verify decoding and clock advancement in Expo Go without audible playback.
// The diagnostic never falls through to the speech synthesizer.
export async function probeVoice(text) {
  if (!__DEV__) return null;
  const stopped = interrupt();
  const id = turn;
  try {
    await Promise.all([stopped, configure()]);
    return id === turn ? await playClip(String(text ?? '').trim(), id, true) : null;
  } catch { return null; }
}

/** @returns {Promise<'alba'|'system'>} */
export async function say(text, choice = 'alba') {
  const stopped = interrupt();
  const id = turn;
  const phrase = String(text ?? '').trim();
  await Promise.all([stopped, configure()]);
  if (!phrase || turn !== id) return 'system';
  if (choice === 'alba' && await playClip(phrase,id).catch(() => null)) return 'alba';
  if (turn !== id) return 'system';
  const language = choice === 'us' ? 'en-US' : 'en-GB';
  const voice = preferredVoice(await systemVoices(), language);
  if (turn === id) Speech.speak(phrase, {language, voice, rate:1, useApplicationAudioSession:true});
  return 'system';
}
