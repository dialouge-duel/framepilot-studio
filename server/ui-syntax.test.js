'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('studio page contains one syntactically valid application script', () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, 'expected one inline application script');
  assert.doesNotThrow(() => new vm.Script(scripts[0][1], { filename: 'index.html:inline-script' }));
});

test('studio navigation targets existing workspace panels', () => {
  const tabs = [...html.matchAll(/class="tab(?: active)?" data-tab="([^"]+)"/g)].map(x => x[1]);
  assert.deepEqual(tabs, ['script', 'storyboard', 'create', 'editor']);
  for (const id of ['script', 'storyboard', 'create', 'editor', 'director', 'billing', 'character']) {
    assert.match(html, new RegExp('id="' + id + '" class="tabbody'));
  }
  assert.match(html, /More tools · Direction, style guide and plans/);
  assert.match(html, /workflow-step/);
});

test('brand asset, PWA manifest and service-worker cache are connected', () => {
  assert.match(html, /href="\.\/brand-mark\.svg"/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'FramePilot Studio');
  assert.match(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), /brand-mark\.svg/);
  assert.ok(fs.existsSync(path.join(root, 'brand-mark.svg')));
});

test('customer-facing copy does not claim hosted generation or payments are live', () => {
  assert.match(html, /Hosted AI generation and payments are not active yet/);
  assert.match(html, /No charges are made/);
});


test('editor waits for IndexedDB media restoration before validating export inputs', () => {
  assert.match(html, /const assetsReady=Promise\.all\(state\.scenes\.map/);
  assert.match(html, /exportButton\.disabled=true/);
  const editorExport = html.indexOf("await assetsReady;");
  const missingCheck = html.indexOf("const missing=files.map", editorExport);
  assert.ok(editorExport >= 0 && missingCheck > editorExport,
    'export must await restored media before deciding that scene assets are missing');
});
