'use strict';

const { Asset } = require('expo-asset');
const { Directory, File, Paths } = require('expo-file-system');
const SQLite = require('expo-sqlite');
const { gunzipSync, strFromU8 } = require('fflate');
const { packed } = require('./packed');

async function openDictionary() {
  const asset = Asset.fromModule(require('../assets/dictionary.db'));
  const folder = new Directory(Paths.document, 'cixu-dictionary');
  folder.create({ intermediates: true, idempotent: true });
  const database = new File(folder, 'ecdict-' + (asset.hash || 'v1') + '.db');
  if (!database.exists) {
    const staged = new File(folder, database.name + '.tmp');
    if (staged.exists) staged.delete();
    let size = await packed(require('../assets/dictionary.db'))?.(staged);
    if (!size) {
      // Expo Go serves assets over Metro the first time. Keep our own complete copy
      // so later launches can search without going back to the development machine.
      await asset.downloadAsync();
      if (!asset.localUri) throw new Error('离线词典文件暂时不可用。');
      const source = new File(asset.localUri);
      await source.copy(staged);
      size = source.size;
    }
    if (!staged.size || staged.size !== size) throw new Error('离线词典文件不完整。');
    await staged.move(database);
  }
  const db = await SQLite.openDatabaseAsync(database.name, { useNewConnection: true }, folder.uri);
  try {
    await db.execAsync('PRAGMA query_only = ON');
    const catalog = await db.getFirstAsync('SELECT manifest FROM catalog');
    const manifest = JSON.parse(catalog.manifest);
    if (!manifest.ends?.length) throw new Error('离线词典索引不完整。');
    // Copies that earlier versions of the app have left behind.
    for (const old of folder.list()) {
      if (old instanceof File && old.name.startsWith('ecdict-') && !old.name.startsWith(database.name)) {
        try { old.delete(); } catch { /* It only takes up space. */ }
      }
    }
    return {
      manifest,
      async read(name) {
        const page = await db.getFirstAsync('SELECT payload FROM pages WHERE name = ?', name);
        if (!page?.payload) throw new Error('离线词典分片缺失。');
        return JSON.parse(strFromU8(gunzipSync(page.payload)));
      },
      // SQLite looks through its table away from the thread that draws.
      all: (sql, params) => db.getAllAsync(sql, params),
    };
  } catch (error) {
    await db.closeAsync();
    if (database.exists) database.delete();
    throw error;
  }
}

module.exports = { openDictionary };
