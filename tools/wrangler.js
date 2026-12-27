// SPDX-License-Identifier: GPL-3.0-or-later
// Il wrangler installato, dalla cartella cloud/, senza telemetria né annuncio iniziale.
'use strict';
const path = require('node:path');
const {promisify} = require('node:util');
const {execFile} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const BIN = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
const wrangler = args => ({args: [BIN, ...args],
  options: {cwd: path.join(root, 'cloud'), env: {...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true'}}});
const wranglerAsync = args => promisify(execFile)(process.execPath, wrangler(args).args, wrangler(args).options);

module.exports = {wrangler, wranglerAsync};
