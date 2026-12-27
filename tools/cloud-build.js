// SPDX-License-Identifier: GPL-3.0-or-later
// I file che il server consegna al browser, copiati in cloud/dist.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function build() {
  const dist = path.join(root, 'cloud/dist');
  fs.rmSync(dist, {recursive: true, force: true});
  for (const name of ['app', 'archive', 'engine']) fs.cpSync(path.join(root, name), path.join(dist, name), {recursive: true});
}

if (require.main === module) build();
module.exports = {build};
