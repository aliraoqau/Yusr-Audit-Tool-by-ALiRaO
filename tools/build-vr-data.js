#!/usr/bin/env node
/* Builds vr-data.js for the valuation ruling checks from the Yusr VR Library.
 *
 * Usage:  node tools/build-vr-data.js <folder of the Yusr-VR-Library repository> [output file]
 * The folder is a copy of the Yusr-VR-Library repository. Its vr/manifest.js names the vr-<year>.js files,
 * each of which adds rulings to window.VRBank (built there by tools/vr-build.js from VR-master.xlsx).
 * Nothing is typed in by hand: every ruling number, date, PCT, value, unit and text in the output comes
 * from those files. Rows that cannot be used (no PCT, no value) are counted and listed in the output,
 * so nothing is dropped without notice.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

const dir = process.argv[2];
const out = process.argv[3] || path.join(__dirname, '..', 'vr-data.js');
if (!dir) { console.error('Give the folder of the Yusr-VR-Library repository, e.g. node tools/build-vr-data.js ..\\Yusr-VR-Library'); process.exit(1); }

const vrDir = fs.existsSync(path.join(dir, 'vr', 'manifest.js')) ? path.join(dir, 'vr') : dir;
const ctx = { window: {} }; vm.createContext(ctx);
const sources = [];
const load = (f) => {
  const buf = fs.readFileSync(path.join(vrDir, f));
  vm.runInContext(buf.toString('utf8'), ctx, { filename: f });
  sources.push({ file: f, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) });
};
if (!fs.existsSync(path.join(vrDir, 'manifest.js'))) { console.error('No vr/manifest.js in ' + dir); process.exit(1); }
load('manifest.js');
const M = ctx.window.VRBankManifest || {};
(M.files || []).forEach((f) => load(f.file));
const bank = (ctx.window.VRBank && ctx.window.VRBank.data) || [];
if (!bank.length) { console.error('The library files hold no rulings.'); process.exit(1); }

const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const texts = [], textIx = new Map();
const tx = (t) => { t = txt(t); if (!t) return -1; if (!textIx.has(t)) { textIx.set(t, texts.length); texts.push(t); } return textIx.get(t); };
// the library's own labels for its origin and brand-category codes
const label = {};
['origin', 'brand_cat'].forEach((k) => { label[k] = {}; ((M.lists || {})[k] || []).forEach((x) => { label[k][x.code] = x.value; }); });
// dates written dd-mm-yyyy (instrument dates) or yyyy-mm-dd
const day = (v) => {
  const t = txt(v); let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = t.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/);
  return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : '';
};

const rulings = [], unread = [];
let rows = 0;
bank.forEach((v) => {
  const r = {
    vr: txt(v.vr_no), date: day(v.date), from: day(v.effective_from), status: txt(v.status), until: day(v.superseded_on), by: txt(v.superseded_by),
    subject: txt(v.subject), cno: txt(v.c_no), supersedes: txt(v.superseded_vr), verified: v.verified !== false, note: v.status === 'withdrawn' ? tx(v.note) : -1,
    items: []
  };
  (v.items || []).forEach((i) => {
    // a row may name several PCTs in one cell ("8409.9130/8409.9140")
    const pcts = [...new Set((i.pct8 || []).join('/').split('/').map((p) => txt(p)).filter((p) => /^\d{4}\.\d{4}$/.test(p)))];
    const where = r.vr + ' S.No ' + i.sr + (i.sub_sr != null ? '(' + i.sub_sr + ')' : '');
    if (!pcts.length) { unread.push(where + ': no PCT (' + txt(i.desc_raw).slice(0, 60) + ')'); return; }
    if (typeof i.value !== 'number' || !Number.isFinite(i.value)) { unread.push(where + ': no value'); return; }
    rows++;
    r.items.push([
      txt(i.sr), i.sub_sr == null ? '' : txt(i.sub_sr), pcts, tx(i.desc_raw), tx(i.spec),
      txt(i.origin), txt(i.brand_cat), txt(i.unit), i.value, txt(i.currency), txt(i.basis),
      tx(i.adjust_rule), i.page == null ? '' : i.page, txt(i.instr_action), day(i.instr_date), tx(i.instr_ref), i.verified !== false ? 1 : 0
    ]);
  });
  rulings.push(r);
});

const usedOrigins = new Set(), usedBrands = new Set();
rulings.forEach((r) => r.items.forEach((i) => { if (i[5]) usedOrigins.add(i[5]); if (i[6]) usedBrands.add(i[6]); }));
const pick = (k, used) => { const o = {}; [...used].sort().forEach((c) => { if (label[k][c]) o[c] = label[k][c]; }); return o; };
const dates = rulings.map((r) => r.date).filter(Boolean).sort();

const data = {
  format: 'yusr-vr-data', version: 1, built: new Date().toISOString().slice(0, 10),
  from: 'Yusr VR Library (aliraoqau/Yusr-VR-Library), library built ' + txt(M.built).slice(0, 10),
  sources: sources, rulings: rulings.length, rows: rows, first: dates[0] || '', last: dates[dates.length - 1] || '',
  itemFields: ['sr', 'sub', 'pcts', 'desc', 'spec', 'origin', 'brand', 'unit', 'value', 'currency', 'basis', 'adjust', 'page', 'instr', 'instrDate', 'instrRef', 'verified'],
  origins: pick('origin', usedOrigins), brands: pick('brand_cat', usedBrands),
  texts: texts, list: rulings, unread: unread
};
fs.writeFileSync(out, '/* Generated by tools/build-vr-data.js from the Yusr VR Library. Do not edit by hand. */\n' +
  '(function (g) { g.YUSR_VR_DATA = ' + JSON.stringify(data) + '; })(typeof self !== \'undefined\' ? self : this);\n');
console.log('Wrote ' + out + ': ' + rulings.length + ' rulings, ' + rows + ' rows (' + data.first + ' to ' + data.last + '), ' + unread.length + ' rows left out.');
