// SPDX-License-Identifier: GPL-3.0-or-later
// Un backend dell'archivio tutto in memoria, per le prove.
'use strict';
const {randomUUID} = require('node:crypto');

// L'archivio usa i lock del browser; Node 22 non li ha.
if (!globalThis.navigator?.locks)
  Object.defineProperty(globalThis, 'navigator', {value: {...globalThis.navigator, locks: {request: (_name, run) => run()}}, configurable: true});

function memoryBackend() {
  const data = {revision: 0, device: '', serial: '', sources: [], pending: new Map(), blobs: new Map(),
    catalog: new Map(), glasgow: new Map(), polar: new Map(), notes: new Map(), media: new Map(), excluded: new Set(), removed: new Set()};
  return {
    lock: 'test:memory:' + randomUUID(),
    state: async () => ({revision: data.revision, device: data.device, serial: data.serial}),
    catalog: async (filter = {}) => [...data.catalog.values()].filter(n => (!filter.from || n.key >= filter.from) && (!filter.to || n.key <= filter.to)).sort((a, b) => a.key < b.key ? -1 : 1),
    sources: async () => data.sources,
    begin: async () => { const op = randomUUID(); data.pending.set(op, []); return op; },
    save: async (op, source, bytes) => {
      data.blobs.set(source.sha256, Buffer.from(bytes));
      data.pending.get(op).push({...source, operation: op});
    },
    load: async (op, filePath, _signal, range) => {
      const row = [...data.sources, ...(data.pending.get(op) ?? [])].find(s => s.operation === op && s.path === filePath);
      const all = data.blobs.get(row.sha256), buf = range ? all.subarray(range.at, range.at + range.length) : all;
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    },
    commit: async (op, {expected, device, serial, stale = [], polar}, nights) => {
      if (data.revision !== expected) throw Error('CONFLICT');
      for (const s of data.pending.get(op) ?? []) data.sources.push(s);
      data.pending.delete(op);
      for (const key of stale) data.glasgow.delete(key);
      for (const n of nights) data.catalog.set(n.key, n);
      if (polar) data.polar.set(polar.id, polar);
      Object.assign(data, {revision: expected + 1, device, serial});
    },
    discard: async op => { data.pending.delete(op); },
    glasgow: async () => [...data.glasgow.values()],
    saveGlasgow: async (expected, row) => {
      if (data.revision !== expected) throw Error('CONFLICT');
      data.glasgow.set(row.key, row);
    },
    excluded: async () => [...data.excluded],
    saveExcluded: async (_expected, key, excluded) => { data.excluded[excluded ? 'add' : 'delete'](key); data.revision++; },
    removed: async () => [...data.removed],
    removeNight: async (_expected, key, {sources}) => {
      data.sources = data.sources.filter(s => !sources.some(x => x.operation === s.operation && x.path === s.path));
      data.catalog.delete(key); data.removed.add(key); data.revision++;
    },
    allowNight: async (_expected, key) => { data.removed.delete(key); data.excluded.delete(key); data.revision++; },
    backupState: async () => ({}),
    annotations: async night => [...data.notes.values()].filter(n => night === undefined || n.night === night),
    saveAnnotation: async (_expected, row, files) => {
      for (const {sha256, blob} of files) data.media.set(sha256, Buffer.from(await blob.arrayBuffer()));
      data.notes.set(row.id, {...row, revision: 1});
    },
    media: async sha256 => new Blob([data.media.get(sha256)]),
    polar: async () => [...data.polar.values()],
  };
}

module.exports = {memoryBackend};
