import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {Asset} from 'expo-asset';
import {createAudioPlayer, setAudioModeAsync} from 'expo-audio';
import {File, FileMode, Paths} from 'expo-file-system';
import * as Speech from 'expo-speech';
import {reading} from './dictionary';
import {packed} from './packed';
import {sentenceAudio} from './sentenceAudio';
import {read, signs} from './transcription';

/** @type {Record<string, number[]>} */
const index = require('../assets/Alba.json');
const words = {
  id:'words', asset:require('../assets/Alba.db'),
  size:Object.values(index).reduce((end,[start,length]) => Math.max(end,start + length),0),
};
const bundles = new Map();
// The same voice as in the recordings, for everything that has none.
const alba = requireOptionalNativeModule('CixuVoice');
let session, voices, cancelClip, albaReady;
let turn = 0;

function configure() {
  // Android has a volume of its own for this, whatever the ringer is set to.
  return session ??= setAudioModeAsync({playsInSilentMode:Platform.OS === 'android', interruptionMode:'mixWithOthers'})
    .catch(error => { session = null; throw error; });
}

function systemVoices() {
  return voices ??= Speech.getAvailableVoicesAsync().catch(() => { voices = null; return []; });
}

function preferredVoice(list, language) {
  const local = list.filter(v => v.language.replace('_','-').toLowerCase() === language.toLowerCase());
  // Android lists voices that need the network as well.
  if (Platform.OS === 'android') {
    const own = local.filter(v => !/network/i.test(v.identifier));
    return (own.find(v => v.quality === 'Enhanced') || own[0])?.identifier;
  }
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

function openAlba() {
  return albaReady ??= alba ? alba.prepare().catch(() => false) : Promise.resolve(false);
}

/** @returns {Promise<boolean>} */
export async function warmVoice(choice = 'alba') {
  // Opening the model can wait until the first page stands still.
  if (choice === 'alba') setTimeout(openAlba, 1500);
  try {
    const [ready] = await Promise.all([choice === 'alba' ? packed(words.asset) || loadBundle(words) : null, configure()]);
    return !!ready;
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
  const take = packed(clip.asset);
  if (take) return playNew('.mp3', file => take(file, start, length), id, clip.id, probe);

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
  return playFile(file, clip.id, probe);
}

// Says anything that the dictionary knows how to read, without a recording.
async function playAlba(phrase, id) {
  if (!await openAlba() || turn !== id) return null;
  const list = signs(await read(phrase, reading));
  return list && turn === id ? playNew('.wav', file => alba.speak(list, file.uri), id, 'alba') : null;
}

// Every turn has a file of its own, so a late one writes over nothing.
async function playNew(type, write, id, name, probe = false) {
  const file = new File(Paths.cache, 'cixu-alba-' + id + type);
  const written = await write(file).catch(() => 0);
  if (written && turn === id) return playFile(file, name, probe);
  try { file.delete(); } catch {}
  return null;
}

function playFile(file, name, probe = false) {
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
            return close({...status,id:name});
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
  // Not every Android phone can read English by itself. Silence helps nobody.
  const alone = Platform.OS === 'android' && choice !== 'alba' && !(await systemVoices()).some(v => /^en/i.test(v.language));
  if (choice === 'alba' || alone) {
    if (await playClip(phrase, id).catch(() => null)) return 'alba';
    if (turn === id && await playAlba(phrase, id).catch(() => null)) return 'alba';
  }
  if (turn !== id) return 'system';
  const region = choice === 'us' ? 'en-US' : 'en-GB';
  const voice = preferredVoice(await systemVoices(), region);
  // On Android the voice carries the region. Together with one, the language
  // would be unknown, and English be read in the language of the phone.
  const language = Platform.OS === 'android' ? 'en' : region;
  if (turn === id) Speech.speak(phrase, {language, voice, rate:1, useApplicationAudioSession:true});
  return 'system';
}
