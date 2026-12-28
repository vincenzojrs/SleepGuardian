// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {demoCard, demoBand, demoSensor} = require('./synthetic/demo.js');
const {readEDF} = require('../engine/edf.js');
const {buildNights} = require('../engine/nights.js');

const night = files => buildNights(files.map((f, i) => ({path: f.path, imported: i,
  parsed: readEDF(Uint8Array.from(f.data).buffer, f.path.split('/').at(-1))}))).nights;
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;

test('120 giorni con notti mancanti, escluse e un periodo peggiore', () => {
  const {keys, excluded, worse, notes} = demoCard();
  assert.equal(keys.length, 112);
  assert.equal(keys.at(-1), '2026-12-25');
  assert.equal(days(keys[0], keys.at(-1)), 119);
  assert.equal(excluded.length, 3);
  assert.ok(excluded.every(k => keys.includes(k)));
  assert.equal(worse.length, 14);
  assert.equal(days(worse[0], worse.at(-1)), 13);
  assert.equal(notes.length, 5);
  assert.ok(notes.some(n => n.start === n.end) && notes.some(n => n.end > n.start) && notes.some(n => n.image));
  assert.ok(notes.every(n => keys.includes(n.night) && !excluded.includes(n.night)));
});

test('notti, eventi e curve cambiano', () => {
  const card = demoCard({seconds: 3600}), texts = new Set(), rate = {worse: [], other: []};
  for (const key of card.keys) {
    const [found, ...more] = night(card.files(key));
    assert.equal(more.length, 0, key);
    assert.equal(found.key, key);
    for (const [label, channel] of Object.entries(found.channels))
      assert.ok(new Set(channel.segments.flatMap(s => [...s.values.slice(0, 20000)])).size > 1, `${key} ${label} è piatto`);
    for (const e of found.events) texts.add(e.text);
    rate[card.worse.includes(key) ? 'worse' : 'other'].push(found.events.length / found.usage);
  }
  const mean = list => list.reduce((a, b) => a + b) / list.length;
  assert.ok(mean(rate.worse) > 2 * mean(rate.other));
  for (const text of ['Obstructive apnea', 'Central apnea', 'Apnea', 'Hypopnea']) assert.ok(texts.has(text), text);
});

test('la durata varia e alcune notti hanno una pausa', () => {
  const card = demoCard(), found = card.keys.slice(-8).map(k => night(card.files(k))[0]);
  assert.ok(new Set(found.map(n => Math.round(n.usage * 10))).size > 4);
  assert.ok(found.some(n => n.intervals.length === 2));
});

test('stessi byte a ogni esecuzione, anche per Polar e sensore', () => {
  const make = () => {
    const card = demoCard({seconds: 600}), key = card.keys.at(-1);
    return [...card.files(key), ...demoBand(key, 600), ...demoSensor(key, 600)];
  };
  assert.deepEqual(make(), make());
});

test('le medie per notte cambiano anche fuori dal periodo peggiore', () => {
  const card = demoCard({seconds: 7200}), means = {};
  for (const key of card.keys.filter(k => !card.worse.includes(k)).slice(-10))
    for (const [label, {segments}] of Object.entries(night(card.files(key))[0].channels)) {
      const values = segments.flatMap(s => [...s.values]);
      (means[label] ??= []).push(values.reduce((a, b) => a + b) / values.length);
    }
  for (const label of ['Leak.2s', 'RespRate.2s', 'Snore.2s', 'FlowLim.2s'])
    assert.ok(Math.max(...means[label]) > 1.08 * Math.min(...means[label]), label);
});
