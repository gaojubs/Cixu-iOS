'use strict';

const SQLite = require('expo-sqlite');

async function open() {
  const db = await SQLite.openDatabaseAsync('cixu-study.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS learner (
      id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, settings TEXT NOT NULL, deck TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL);
  `);
  return db;
}

// All rows as one text. With every word list there are some 25,000 cards, and
// one long array is read much faster than so many short ones.
async function readRows(tx, table) {
  const row = await tx.getFirstAsync("SELECT group_concat(body,',') AS list FROM (SELECT body FROM " + table + ' ORDER BY rowid)');
  return JSON.parse('[' + (row?.list || '') + ']');
}

async function read(db) {
  let state = null;
  await db.withExclusiveTransactionAsync(async tx => {
    const meta = await tx.getFirstAsync('SELECT revision,settings,deck FROM learner WHERE id=1');
    if (!meta) {
      // A partial database is not a first launch. Never seed over existing
      // progress if its metadata could not be read during an update.
      if (await tx.getFirstAsync('SELECT 1 FROM cards LIMIT 1') ||
          await tx.getFirstAsync('SELECT 1 FROM events LIMIT 1')) {
        throw new Error('学习记录仍在本机，词库信息暂时无法读取。已停止初始化，请重新打开。');
      }
      return;
    }
    state = {
      revision:meta.revision, settings:JSON.parse(meta.settings), homeDeck:meta.deck,
      cards:await readRows(tx,'cards'), events:await readRows(tx,'events'),
    };
  });
  return state;
}

// Only insert changed rows. Fixed-size batches also handle imports on SQLite
// builds with a small maximum parameter count.
async function writeRows(tx, table, previous, next) {
  if (previous === next) return;
  let writes = [], removed = [];
  // An answer changes one row and adds another. Look rows up by id only after
  // some were removed or moved.
  if (next.length >= previous.length && previous.every((row,i) => row.id === next[i].id)) {
    writes = next.filter((row,i) => row !== previous[i]);
  } else {
    const before = new Map(previous.map(row => [row.id,row]));
    for (const row of next) {
      if (before.get(row.id) !== row) writes.push(row);
      before.delete(row.id);
    }
    removed = Array.from(before.keys());
  }
  for (let i=0; i<removed.length; i+=250) {
    const ids = removed.slice(i,i+250);
    await tx.runAsync('DELETE FROM ' + table + ' WHERE id IN (' + ids.map(() => '?').join(',') + ')',ids);
  }
  for (let i=0; i<writes.length; i+=200) {
    const rows = writes.slice(i,i+200);
    const params = [];
    for (const row of rows) params.push(row.id,JSON.stringify(row));
    await tx.runAsync('INSERT INTO ' + table + ' (id,body) VALUES ' + rows.map(() => '(?,?)').join(',') +
      ' ON CONFLICT(id) DO UPDATE SET body=excluded.body', params);
  }
}

async function write(db, previous, next) {
  await db.withExclusiveTransactionAsync(async tx => {
    const saved = await tx.getFirstAsync('SELECT revision FROM learner WHERE id=1');
    if ((saved?.revision ?? 0) !== (previous?.revision ?? 0)) {
      throw new Error('本地数据已更新，请重新打开后再试。');
    }
    await writeRows(tx,'cards',previous?.cards || [],next.cards);
    await writeRows(tx,'events',previous?.events || [],next.events);
    await tx.runAsync('INSERT OR REPLACE INTO learner (id,revision,settings,deck) VALUES (1,?,?,?)',
      [next.revision,JSON.stringify(next.settings),next.homeDeck]);
  });
}

module.exports = {open,read,write};
