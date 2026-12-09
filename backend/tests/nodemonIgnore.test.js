// Guards the dev-server ignore list: nodemon watches every dotted file under
// backend/, so a Drive token / backup manifest write must not restart the API.
// Run with:  node --test tests/nodemonIgnore.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'nodemon.json'), 'utf8'));

test('nodemon ignores runtime state folders', () => {
  assert.ok(config.ignore.includes('storage/**'), 'storage/ holds backup manifests');
  assert.ok(config.ignore.includes('logs/**'), 'logs/ holds the running app log');
});

test('Drive runtime state is dot-named so it is ignored even without the config', () => {
  // nodemon ignores dotfiles by default; a running server started before
  // nodemon.json existed must not restart when the OAuth callback saves.
  const src = fs.readFileSync(path.join(__dirname, '..', 'utils', 'driveService.js'), 'utf8');
  assert.match(src, /'\.drive-token\.json'/);
  assert.match(src, /'\.drive-disconnected\.flag'/);
});
