// Tests for Ali's Explanatory Notes beside the HS flags (audit-hs.js enFor, tools/build-en-data.js).
// Run from the repository folder with:  node --test
// The notes and groups below are made up.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const HS = require('../audit-hs.js');

const EN = HS.prepareEn({
  format: 'yusr-en-data', version: 1, built: '2026-12-21', from: 'test',
  chapters: { 84: { no: '84', title: 'Machinery', section: 'Section XVI Notes', notes: '<p>Chapter note</p>', headings: 3 } },
  sections: { 'Section XVI Notes': { title: 'Section XVI Notes', html: '<p>Section note</p>' } },
  headings: {
    '84.19': { ch: '84', title: 'Machinery for the treatment of materials by a change of temperature', deleted: false, html: '<p>Note 84.19</p>' },
    '84.79': { ch: '84', title: 'Machines having individual functions', deleted: false, html: '<p>Note 84.79</p>' },
    '84.69': { ch: '84', title: 'Deleted', deleted: true, html: '<p class="tblnote">This heading has been deleted.</p>' }
  }
});

test('a PCT is linked to its 4-digit heading', () => {
  assert.strictEqual(HS.headingOf('8419.8990'), '84.19');
  assert.strictEqual(HS.headingOf('84.19'), '84.19');
  assert.strictEqual(HS.headingOf('8419.89'), '84.19');
  assert.strictEqual(HS.headingOf('841'), '', 'fewer than four digits gives no heading');
  assert.strictEqual(HS.prepareEn({ format: 'other' }), null);
});

test('a group shows the notes of its PCTs, the ruling PCT and the PCT recorded, each heading once', () => {
  const g = { pcts: [{ pct: '8479.2000' }, { pct: '8419.8990' }, { pct: '8419.3900' }, { pct: '' }], ruling: { codes: ['8419.8990'] }, officer: 'same', officerPct: '8608.0000' };
  const list = HS.enFor(g, EN);
  assert.deepStrictEqual(list.map((x) => x.heading), ['84.19', '84.79', '86.08']);
  const h19 = list[0];
  assert.strictEqual(h19.status, 'note');
  assert.deepStrictEqual(h19.pcts, ['8419.8990', '8419.3900']);
  assert.deepStrictEqual(h19.roles, ['file', 'ruling']);
  assert.strictEqual(list[1].status, 'note');
  assert.deepStrictEqual(list[2].roles, ['set']);
  assert.strictEqual(list[2].status, 'nochapter', 'chapter 86 is not in the notes: no note, nothing guessed');
  assert.strictEqual(HS.EN_STATUS.nochapter, 'No note yet');
});

test('a PCT recorded only after "same goods" counts; deleted headings and missing headings are told apart', () => {
  assert.deepStrictEqual(HS.enFor({ pcts: [{ pct: '8469.0000' }], officer: 'different', officerPct: '8479.2000' }, EN).map((x) => [x.heading, x.status]), [['84.69', 'deleted']]);
  assert.deepStrictEqual(HS.enFor({ pcts: [{ pct: '8401.1000' }] }, EN).map((x) => x.status), ['noheading']);
  assert.deepStrictEqual(HS.enFor({ pcts: [{ pct: '8419.8990' }] }, null).map((x) => x.status), ['nochapter'], 'no notes loaded');
  assert.deepStrictEqual(HS.enFor({ pcts: [] }, EN), []);
});

test('the builder copies headings, notes and pictures from the pages, and drops scripts, links and events', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'en-test-'));
  try {
    fs.mkdirSync(path.join(dir, 'assets', 'img'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'explanatory-notes', 'chapter-84'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'assets', 'img', 'abc123.gif'), Buffer.from('GIF89a'));
    fs.writeFileSync(path.join(dir, 'assets', 'search-index.js'), 'window.EN_INDEX=' + JSON.stringify({
      chapters: [[84, 'Machinery', 'explanatory-notes/chapter-84/index.html'], [86, 'Railway', null]], headings: [] }) + ';');
    fs.writeFileSync(path.join(dir, 'explanatory-notes', 'chapter-84', 'index.html'), [
      '<html><body><nav><a href="#">menu</a></nav><article class="doc" id="doc">',
      '<div class="notes-box" id="sec-notes"><h2 class="sub">Section XVI Notes</h2><p>Section note <a href="../chapter-85/index.html#h-85.01">85.01</a></p></div>',
      '<div class="notes-box" id="top-notes"><h2 class="sub">Chapter 84 Notes</h2><p><span class="mk">1.-</span>Chapter note</p></div>',
      '<section class="hd" id="h-84.19"><h3><span class="code">84.19</span><span>Made-up heading</span><button type="button" data-copy="h-84.19">Copy link</button></h3>',
      '<details class="subs"><summary>Subheadings</summary><div><table><tr id="s-8419.89"><td class="sc">8419.89</td><td style="padding-left:1em">Other</td></tr></table></div></details>',
      '<p class="li1" onclick="alert(1)">Made-up text <a href="#h-84.79">84.79</a></p><script>alert(2)</script>',
      '<div class="figure"><img class="fig" src="../../assets/img/abc123.gif" alt="Chemical structure or diagram" width="10" height="5" loading="lazy"></div>',
      '<div class="small ex" data-label="Not covered here"><p>Excludes x.</p></div></section>',
      '<section class="hd" id="h-84.69"><h3><span class="code">84.69</span><span>Deleted</span></h3><p class="tblnote">This heading has been deleted.</p></section>',
      '</article><footer>About</footer></body></html>'].join('\n'));
    const out = path.join(dir, 'en-data.js');
    cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build-en-data.js'), dir, out], { stdio: 'pipe' });
    const sandbox = {};
    new Function('self', fs.readFileSync(out, 'utf8'))(sandbox);
    const d = sandbox.YUSR_EN_DATA;
    assert.strictEqual(d.format, 'yusr-en-data');
    assert.deepStrictEqual(Object.keys(d.chapters), ['84']);
    assert.deepStrictEqual(d.soon, ['86']);
    assert.strictEqual(d.chapters['84'].section, 'Section XVI Notes');
    assert.match(d.chapters['84'].notes, /Chapter note/);
    assert.match(d.sections['Section XVI Notes'].html, /<span class="enref">85\.01<\/span>/);
    const h = d.headings['84.19'];
    assert.strictEqual(h.title, 'Made-up heading');
    assert.strictEqual(h.deleted, false);
    assert.match(h.html, /<td style="padding-left:1em">Other<\/td>/);
    assert.match(h.html, /<span class="enref">84\.79<\/span>/);
    assert.match(h.html, /<img src="data:image\/gif;base64,R0lGODlh" alt="Chemical structure or diagram" class="fig" width="10" height="5">|<img src="data:image\/gif;base64,R0lGODlh"/);
    assert.match(h.html, /data-label="Not covered here"/);
    assert.ok(!/<script|alert|onclick|href=|<button|Copy link|\bid=|loading=/.test(h.html), 'no script, event, link, button or id is copied');
    assert.strictEqual(d.headings['84.69'].deleted, true);
    assert.ok(!/menu|About/.test(JSON.stringify(d)), 'only the article of the page is read');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the en-data.js in this folder loads and links every heading to a chapter it holds', () => {
  const sandbox = {};
  new Function('self', fs.readFileSync(path.join(__dirname, '..', 'en-data.js'), 'utf8'))(sandbox);
  const en = HS.prepareEn(sandbox.YUSR_EN_DATA);
  assert.ok(en && en.count > 0);
  Object.entries(en.headings).forEach(([code, h]) => {
    assert.match(code, /^\d{2}\.\d{2}$/);
    assert.ok(en.chapters[h.ch], code + ' has its chapter');
    assert.strictEqual(code.slice(0, 2), h.ch);
  });
  assert.ok(!/<script|javascript:|\son\w+=|href=/i.test(JSON.stringify(sandbox.YUSR_EN_DATA)));
});
