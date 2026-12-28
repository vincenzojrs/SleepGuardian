// SPDX-License-Identifier: GPL-3.0-or-later
// PolarPAP v1: session.json e sei tipi di CSV per frammento. start è un istante UTC in millisecondi.
'use strict';
const S = require('./signals.js');

const csv = (header, rows) => Buffer.from([header, ...rows, ''].join('\n'));

// hr e rr: valore al secondo i; rmssd: valore del frammento f. Senza, i valori fissi delle prove.
function writePolar({night, start, fragments, fragmentSeconds, timeZone, hr = () => 60, rr = () => 1000, rmssd = () => 32}) {
  const t0 = BigInt(start) * 1000000n;
  const ns = (seconds, hz = 1) => String(t0 + BigInt(seconds) * 1000000000n / BigInt(hz));
  const rows = (count, row) => Array.from({length: count}, (_, i) => row(i));
  const files = [{path: 'session.json', data: Buffer.from(JSON.stringify({
    schema_version: 1, device_id: 'synthetic', time_zone: timeZone,
    start_unix_ns: ns(0), end_unix_ns: ns(fragments * fragmentSeconds),
  }))}];
  for (let f = 0; f < fragments; f++) {
    const at = f * fragmentSeconds;
    const add = (kind, header, lines) => files.push({path: `${String(f).padStart(3, '0')}_${kind}.csv`, data: csv(header, lines)});
    add('ecg', 'timestamp_unix_ns,ecg_uv,connection_segment',
      rows(fragmentSeconds * 130, i => `${ns(at * 130 + i, 130)},${S.sample(night, 'ecg', at * 130 + i)},1`));
    add('hr', 'timestamp_unix_ns,hr_bpm,sensor_contact', rows(fragmentSeconds, i => `${ns(at + i)},${hr(at + i)},true`));
    add('rr', 'timestamp_unix_ns,rr_ms,sensor_contact,screen_accepted,connection_segment',
      rows(fragmentSeconds, i => `${ns(at + i)},${rr(at + i)},true,true,1`));
    add('hrv', 'window_start_unix_ns,window_end_unix_ns,rmssd_candidate_ms,usable_heuristic',
      [`${ns(at)},${ns(at + fragmentSeconds)},${rmssd(f)},true`]);
    // Il primo evento è lo stesso in ogni frammento: un duplicato condiviso.
    add('events', 'timestamp_unix_ns,event', [`${ns(0)},connected`, `${ns(at)},fragment`]);
    add('clock', 'timestamp_unix_ns,device_timestamp_ns', [`${ns(at)},${ns(at)}`]);
  }
  return files;
}

module.exports = {writePolar};
