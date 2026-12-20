#!/usr/bin/env node
/* Builds schedule-data.js for the exemption checks from the Yusr Duty/Tax Calculator V4 data files.
 *
 * Usage:  node tools/build-schedule-data.js <folder with the calculator files> [output file]
 * The folder is a copy of the Yusr-Duty-Taxes-and-Tariff-V4 repository (or just its data files):
 *   tariff-<FY>.js                 one line per PCT; its "fifth" column and its notes name the
 *                                  Fifth Schedule (Customs Act) and Sixth / Eighth Schedule (Sales Tax Act)
 *                                  entries that list the PCT
 *   schedules-<FY>-fifth.js        the printed pages of the Fifth Schedule (Customs Act)
 *   schedules-<FY>-sales-tax.js    the printed pages of the Third, Sixth and Eighth Schedules (Sales Tax Act)
 * Nothing is typed in by hand: every serial, PCT, rate and text in the output comes from these files.
 * Lines of the calculator data that this script cannot read are counted and listed in the output,
 * so nothing is dropped without notice.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

const dir = process.argv[2];
const out = process.argv[3] || path.join(__dirname, '..', 'schedule-data.js');
if (!dir) { console.error('Give the folder that holds the calculator files, e.g. node tools/build-schedule-data.js ..\\Yusr-Duty-Taxes-and-Tariff-V4'); process.exit(1); }

const files = fs.readdirSync(dir).filter((f) => /^tariff-\d{4}-\d{2}\.js$/.test(f) || /^schedules-\d{4}-\d{2}-(fifth|sales-tax)\.js$/.test(f)).sort();
if (!files.length) { console.error('No tariff-<FY>.js or schedules-<FY>-*.js files in ' + dir); process.exit(1); }
const ctx = { window: {} }; vm.createContext(ctx);
const sources = [];
for (const f of files) {
  const buf = fs.readFileSync(path.join(dir, f));
  vm.runInContext(buf.toString('utf8'), ctx, { filename: f });
  sources.push({ file: f, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) });
}
const TAR = ctx.window.PCT_TARIFF || {}, SCH = ctx.window.SCHED_DATA || {};

const texts = [], textIx = new Map();
const tx = (t) => { t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); if (!t) return -1; if (!textIx.has(t)) { textIx.set(t, texts.length); texts.push(t); } return textIx.get(t); };
const mainOf = (s) => { const m = String(s).trim().match(/^(\d+[A-Za-z]?)/); return m ? m[1].toUpperCase() : null; };

const years = {}, unread = [];
const Y = (fy) => years[fy] || (years[fy] = { have: { tariff: false, fifthPages: false, salesTaxPages: false }, sch: { fifth: {}, sixth: {}, eighth: {} } });
const S = (fy, sch, main) => { const o = Y(fy).sch[sch]; return o[main] || (o[main] = { pages: [], pcts: [] }); };

// ---- 1. the tariff: which schedule entries list each PCT ----
// "5th Sch Part-II Table-A, S.241: CD 0% (condition)". When the rate is not one plain percentage
// (e.g. "CD 3% 5%" or "50% of the prevailing rate"), the rate is left empty and the words are kept as written.
const FIFTH_RE = /^5th Sch (Part-[IVX]+(?:\([A-C]\))?)(?:,?\s*(Table-[A-Z]+|Table-[IVX]+))?,\s*S\.\s*([^:]+?):\s*([\s\S]*)$/;
const RATE_RE = /^([A-Z]+)\s+([\d.]+)%\s*(?:\(([\s\S]*)\))?\s*$/;
for (const fy of Object.keys(TAR).sort()) {
  const d = TAR[fy], ix = (c) => d.cols.indexOf(c), y = Y(fy);
  y.have.tariff = true;
  const iP = ix('pct'), iF = ix('fifth'), iN = ix('note');
  for (const r of d.rows) {
    const pct = r[iP];
    if (iF >= 0 && r[iF] != null) {
      String(d.texts[r[iF]]).split(/\n/).map((l) => l.replace(/^\s*\d+\.\s+/, '').trim()).filter(Boolean).forEach((line) => {
        const m = line.match(FIFTH_RE);
        const main = m && mainOf(m[3]);
        if (!m || !main) { unread.push({ fy, pct, from: 'fifth', text: line.slice(0, 160) }); return; }
        const r2 = m[4].match(RATE_RE);
        if (r2) S(fy, 'fifth', main).pcts.push([pct, tx(m[1] + (m[2] ? ' ' + m[2] : '')), m[3].trim(), r2[1], Number(r2[2]), tx(r2[3] || '')]);
        else S(fy, 'fifth', main).pcts.push([pct, tx(m[1] + (m[2] ? ' ' + m[2] : '')), m[3].trim(), (m[4].match(/^([A-Z]+)\s/) || [])[1] || '', null, tx(m[4]), 1]);
      });
    }
    if (iN >= 0 && r[iN] != null) {
      const note = String(d.texts[r[iN]]);
      let m; const six = /ST Sixth Sch (Table-\d+) S\.No (\d+[A-Za-z]?(?:\([ivx]+\))?) \((cond|exempt)\)/g;
      while ((m = six.exec(note))) S(fy, 'sixth', mainOf(m[2])).pcts.push([pct, tx(m[1]), m[2], 'ST', null, tx(m[3] === 'cond' ? 'conditional (cond)' : 'exempt')]);
      const eig = /Eighth Sch S\.(\d+[A-Za-z]?)(\([ivx]+\))?/g;
      while ((m = eig.exec(note))) S(fy, 'eighth', mainOf(m[1])).pcts.push([pct, -1, m[1] + (m[2] || ''), 'ST', null, -1]);
      const eig2 = /ST Eighth Sch (Table-\d+) S\.No (\d+[A-Za-z]?(?:\([ivx]+\))?) \((\w+)\)/g;
      while ((m = eig2.exec(note))) S(fy, 'eighth', mainOf(m[2])).pcts.push([pct, tx(m[1]), m[2], 'ST', null, tx(m[3])]);
      if (/Sixth Sch|Eighth Sch/.test(note) && !/ST Sixth Sch Table-\d+ S\.No|Eighth Sch S\.\d|ST Eighth Sch Table-\d+ S\.No/.test(note)) unread.push({ fy, pct, from: 'note', text: note.slice(0, 160) });
    }
  }
}

// ---- 2. the printed pages: which serials appear, with the words printed in that serial's band ----
const GRP = { Fifth: 'fifth', Sixth: 'sixth', Eighth: 'eighth' };
for (const key of Object.keys(SCH).sort()) {
  const fy = key.slice(0, 7), kind = key.slice(8);
  const y = Y(fy);
  if (kind === 'fifth') y.have.fifthPages = true; else if (kind === 'sales-tax') y.have.salesTaxPages = true;
  for (const p of SCH[key]) {
    const sch = GRP[p.grp]; if (!sch) continue;
    let sec = '';
    if (sch === 'fifth') { const m = String(p.label).match(/Part ([^,]+)$/); sec = m ? 'Part ' + m[1] : ''; }
    else { const m = String(p.label).match(/Table-\d+/); sec = m ? m[0] : ''; }
    const sn = (p.sn || []).filter((s) => s[1] === 'main');
    sn.forEach((s, i) => {
      const main = mainOf(s[2]); if (!main) return;
      const y0 = s[0] - 2, y1 = sn[i + 1] ? sn[i + 1][0] - 2 : p.h;
      const words = p.words.filter((w) => w[2] >= y0 && w[2] < y1).sort((a, b) => a[2] - b[2] || a[1] - b[1]).map((w) => w[0]).join(' ');
      S(fy, sch, main).pages.push([tx(sec), p.p, tx(words.length > 600 ? words.slice(0, 600) + ' ...' : words), sn[i + 1] ? 0 : 1]);
    });
  }
}

const data = {
  format: 'yusr-schedule-data', version: 1, built: new Date().toISOString().slice(0, 10),
  from: 'Yusr Duty/Tax Calculator V4 (aliraoqau/Yusr-Duty-Taxes-and-Tariff-V4)', sources,
  note: 'pcts: [PCT, section, serial as written, levy, rate % (null when not one plain percentage), condition (or the whole entry as written when the rate is not plain), 1 when the rate is not plain]; pages: [section, page, words printed in the serial band, continues on next page]. Numbers in section and text fields point into texts.',
  unread, texts, years
};
fs.writeFileSync(out, '/* Generated by tools/build-schedule-data.js from the Yusr Duty/Tax Calculator V4 data files. Do not edit by hand. */\n' +
  '(function (g) { g.YUSR_SCHEDULE_DATA = ' + JSON.stringify(data) + ';\n' +
  '  if (typeof module === "object" && module.exports) module.exports = g.YUSR_SCHEDULE_DATA; })(typeof self !== "undefined" ? self : this);\n');
const count = (fy, sch) => Object.keys(years[fy].sch[sch]).length;
Object.keys(years).sort().forEach((fy) => console.log('FY ' + fy + ': ' + JSON.stringify(years[fy].have) + ' serials fifth ' + count(fy, 'fifth') + ', sixth ' + count(fy, 'sixth') + ', eighth ' + count(fy, 'eighth')));
console.log('Lines not read: ' + unread.length + '. Written ' + out + ' (' + fs.statSync(out).size + ' bytes)');
