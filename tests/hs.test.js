// Tests for the HS flags (audit-hs.js) and the officer results in the decision log.
// Run from the repository folder with:  node --test
// The rows below are made up; the column headings are the ones in PRAL files.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const AuditCore = require('../audit-core.js');
const HS = require('../audit-hs.js');
const D = require('../audit-decisions.js');

const HEAD = [
  'GD_NO_Complete', 'GD_Date', 'NTN', 'Importer_Name', 'Item_ID', 'Assessed_Hs_Code', 'Declared_Hs_Code', 'Item Description', 'Assessed_Import_Value_Rs',
  'Item id 1', 'Customs Duty Paid', 'Item id 2', 'Customs Duty Statutory', 'Item id 3', 'Customs Duty Exempt'
];
const gd = (n, day) => 'KAPE-HC-' + (20000 + n) + '-' + (day || '10-03-2026').split('-').reverse().join('-').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3-$2-$1');
const row = (n, o) => {
  o = Object.assign({ day: '2026-03-10', imp: 'ABC TRADERS', item: 1, a: '8479.2000', d: null, desc: 'SOLVENT EXTRACTION PLANT C/W ACCESSORIES' }, o || {});
  return [gd(n, o.day), new Date(o.day), '1234567-8', o.imp, o.item, o.a, o.d || o.a, o.desc, 1000000, '', 100, '', 100, '', 0];
};
const clean = (rows) => AuditCore.cleanData([['Report title'], HEAD].concat(rows), { today: '2026-12-20' });

test('description key and words ignore case, spaces and punctuation', () => {
  assert.strictEqual(HS.descKey(' Solvent  extraction-plant, C/W accessories '), 'SOLVENT EXTRACTION PLANT C W ACCESSORIES');
  assert.deepStrictEqual(HS.wordsOf('boiler  Boiler a  parts'), ['BOILER', 'PARTS']);
  assert.ok(HS.hasWords('STEAM BOILERS AND PARTS', ['BOILER', 'PART']));
  assert.ok(!HS.hasWords('STEAM BOILERS', ['BOILER', 'PART']));
  assert.ok(!HS.hasWords('AUTOBOILER', ['BOILER']), 'a word must start with the typed word');
});

test('same description under two PCTs makes one flagged group; one PCT makes none', () => {
  const r = clean([
    row(1), row(2, { a: '8419.8990', d: '8479.2000', imp: 'XYZ OILS' }), row(3, { desc: 'solvent extraction plant c/w accessories.' }),
    row(4, { desc: 'TISSUE PAPER ROLLS', a: '4803.0000' }), row(5, { desc: 'TISSUE PAPER ROLLS', a: '4803.0000' })
  ]);
  const col = HS.collect(r);
  assert.deepStrictEqual(col.bases, ['assessed', 'declared']);
  assert.strictEqual(col.items.length, 5);
  const v = HS.run(col, 'assessed', [], {});
  assert.strictEqual(v.groups.length, 1);
  const g = v.groups[0];
  assert.strictEqual(g.final, 'flag');
  assert.deepStrictEqual(g.pcts.map((x) => [x.pct, x.items.length]), [['8479.2000', 2], ['8419.8990', 1]]);
  assert.match(g.notes[0], /written under 2 PCTs: 8479\.2000 \(2 items, 2 GDs, 1 importer\); 8419\.8990 \(1 item, 1 GD, 1 importer\)/);
  assert.strictEqual(v.counts.openItems, 3);
  // compared by the declared HS code, all three are under 8479.2000, so nothing is flagged
  assert.strictEqual(HS.run(col, 'declared', [], {}).groups.length, 0);
  // the HS code changed at assessment on GD 2
  assert.strictEqual(v.changed.length, 1);
  assert.deepStrictEqual([v.changed[0].from, v.changed[0].to, v.changed[0].items.length], ['8479.2000', '8419.8990', 1]);
});

test('the same importer under two PCTs is pointed out', () => {
  const r = clean([row(1), row(2, { a: '8419.8990' })]);
  const v = HS.run(HS.collect(r), 'assessed', [], {});
  assert.ok(v.groups[0].notes.some((n) => /At least one importer cleared these goods under more than one PCT/.test(n)));
});

test('GDs before 1 July 2022 are left out', () => {
  const r = clean([row(1, { day: '2022-06-30' }), row(2, { a: '8419.8990', day: '2022-07-01' })]);
  const col = HS.collect(r);
  assert.strictEqual(col.before, 1);
  assert.strictEqual(col.items.length, 1);
  assert.strictEqual(HS.run(col, 'assessed', [], {}).groups.length, 0);
});

test('the officer sets the correct PCT: items under another PCT are counted per GD', () => {
  const r = clean([row(1), row(2), row(3, { a: '8419.8990' })]);
  const col = HS.collect(r), st = D.emptyState();
  let v = HS.run(col, 'assessed', [], st.hs);
  const g = v.groups[0];
  assert.strictEqual(D.recordHs(st, g, { to: 'same', pct: '8419.899', note: 'catalogue', by: 'Ali' }).ok, false, 'PCT must be 8 digits');
  assert.match(D.recordHs(st, g, { to: 'same', pct: '8419.8990', note: 'catalogue', by: '' }).error, /name/);
  assert.match(D.recordHs(st, g, { to: 'same', pct: '8419.8990', note: '', by: 'Ali' }).error, /what you checked/);
  const res = D.recordHs(st, { id: g.id, label: g.label }, { to: 'same', pct: '8419.8990', basis: 'assessed', note: 'Catalogue: dryer, not extraction', by: 'Ali', at: '2026-12-20T10:00:00Z' });
  assert.ok(res.ok);
  v = HS.run(col, 'assessed', [], st.hs);
  assert.strictEqual(v.groups[0].final, 'misclass');
  assert.strictEqual(v.groups[0].mis.length, 2);
  assert.strictEqual(v.counts.misItems, 2);
  const m = HS.byGd(v);
  assert.strictEqual(HS.gdSummary(m.get(col.items[0].gdKey)), '1 item(s) under another PCT than the one you set');
  assert.strictEqual(HS.gdSummary(m.get(col.items[2].gdKey)), '');
  assert.match(D.describe(st.log[0]), /correct PCT 8419\.8990/);
  // the same result again is refused; "not the same goods" clears the group
  assert.match(D.recordHs(st, g, { to: 'same', pct: '8419.8990', note: 'Catalogue: dryer, not extraction', by: 'Ali' }).error, /Nothing has changed/);
  assert.ok(D.recordHs(st, g, { to: 'different', note: 'Different models', by: 'Ali' }).ok);
  v = HS.run(col, 'assessed', [], st.hs);
  assert.strictEqual(v.groups[0].final, 'clear');
  assert.strictEqual(v.counts.misItems, 0);
});

test('word groups: preview, keep, run with one PCT, and drop', () => {
  const r = clean([
    row(1, { desc: 'STEAM BOILER 10 TPH' }), row(2, { desc: 'Boilers, fire tube', a: '8402.1100' }), row(3, { desc: 'BOILER PARTS', a: '8402.9000' }), row(4, { desc: 'CHILLER' })
  ]);
  const col = HS.collect(r), st = D.emptyState();
  const p = HS.preview(col, 'assessed', 'boiler');
  assert.deepStrictEqual(p.words, ['BOILER']);
  assert.strictEqual(p.items.length, 3);
  assert.strictEqual(p.pcts.length, 3);
  assert.match(D.addHsWords(st, p.id, p.words, { by: '' }).error, /name/);
  assert.ok(D.addHsWords(st, p.id, p.words, { by: 'Ali' }).ok);
  assert.match(D.addHsWords(st, p.id, p.words, { by: 'Ali' }).error, /already kept/);
  let v = HS.run(col, 'assessed', st.hsWords, st.hs);
  const g = v.groups.find((x) => x.kind === 'words');
  assert.strictEqual(g.items.length, 3);
  assert.strictEqual(g.final, 'flag');
  assert.match(g.notes[0], /every word "BOILER" are under 3 PCTs/);
  // a word group with one PCT is kept and shown as one PCT only
  const q = HS.preview(col, 'assessed', 'chiller');
  D.addHsWords(st, q.id, q.words, { by: 'Ali' });
  v = HS.run(col, 'assessed', st.hsWords, st.hs);
  assert.strictEqual(v.groups.find((x) => x.id === q.id).final, 'single');
  assert.ok(D.dropHsWords(st, q.id, { by: 'Ali' }).ok);
  assert.strictEqual(st.hsWords.length, 1);
  assert.match(D.describe(st.log[st.log.length - 1]), /dropped/);
});

test('HS results and word groups survive a save and reload; bad entries are dropped', () => {
  const st = D.emptyState();
  D.recordHs(st, { id: 'desc:A B', label: 'A B' }, { to: 'same', pct: '8419.8990', basis: 'assessed', note: 'n', by: 'Ali' });
  D.addHsWords(st, 'words:BOILER', ['BOILER'], { by: 'Ali' });
  const back = D.normalize(JSON.parse(JSON.stringify(Object.assign(st, { hs: Object.assign({}, st.hs, { bad: { result: 'same', pct: 'x' } }) }))));
  assert.deepStrictEqual(Object.keys(back.hs), ['desc:A B']);
  assert.strictEqual(back.hs['desc:A B'].pct, '8419.8990');
  assert.strictEqual(back.hsWords.length, 1);
  assert.strictEqual(back.log.length, 2);
  const csv = D.logToCsv(back);
  assert.match(csv, /HS flags/);
  assert.match(csv, /word group ""BOILER"" kept/);
});

test('a file with no HS code or description columns says what is missing', () => {
  const H = HEAD.filter((h) => h !== 'Assessed_Hs_Code' && h !== 'Declared_Hs_Code' && h !== 'Item Description');
  const r = AuditCore.cleanData([['t'], H, ['KAPE-HC-1-10-03-2026', new Date('2026-03-10'), '1', 'A', 1, 1000, '', 100, '', 100, '', 0]], { today: '2026-12-20' });
  const col = HS.collect(r);
  assert.deepStrictEqual(col.bases, []);
  assert.strictEqual(col.missing.length, 2);
  assert.strictEqual(HS.run(col, 'assessed', [], {}).groups.length, 0);
});

test('CSV has one line per item of each group and per item changed at assessment', () => {
  const r = clean([row(1), row(2, { a: '8419.8990', d: '8479.2000' })]);
  const v = HS.run(HS.collect(r), 'assessed', [], {});
  const lines = HS.toCsv(v).trim().split('\r\n');
  assert.strictEqual(lines.length, 1 + 2 + 1);
  assert.match(lines[0], /PCT compared \(assessed HS code\)/);
  assert.match(lines[3], /^HS code changed at assessment,8479\.2000 to 8419\.8990/);
});

// a small copy of the classification data, in the form tools/build-cl-data.js writes
const CL = {
  format: 'yusr-cl-data', version: 1, built: '2026-12-20', from: 'test',
  pakistan: [
    { id: 'pk-a', title: 'Boiler Auxiliaries 8404.1000', goods: 'Boiler Auxiliaries', codes: ['8404.1000'], year: '2026', file: 'Classification Boiler Auxiliaries 8404.1000.pdf' },
    { id: 'pk-b', title: 'Networking Equipment 8517.6290 network Switches 8517.6970', goods: 'Networking Equipment network Switches', codes: ['8517.6290', '8517.6970'], year: '2026', file: 'b.pdf' },
    { id: 'pk-c', title: 'Structure for Boilers 7308.9090', goods: 'Structure for Boilers', codes: ['7308.9090'], year: '2026', file: 'c.pdf' }
  ],
  wco: [{ id: 'w1', code: '8404.10', title: 'Economiser', desc: 'An economiser for a boiler', year: '2010', rules: 'GIR 1 and 6', review: false }]
};

test('classification rulings: shown beside items with every word of the title; the officer confirms', () => {
  const cl = HS.prepareCl(CL);
  assert.deepStrictEqual(cl.pk.map((r) => [r.pct, r.words.join(' ')]), [['8404.1000', 'BOILER AUXILIARIES'], ['', 'NETWORKING EQUIPMENT NETWORK SWITCHES'], ['7308.9090', 'STRUCTURE BOILERS']]);
  const r = clean([
    row(1, { desc: 'BOILER AUXILIARIES (FEED PUMP)', a: '8413.7010' }), row(2, { desc: 'Boiler auxiliaries', a: '8404.1000' }),
    row(3, { desc: 'STEEL STRUCTURE FOR BOILERS', a: '7308.9090' }), row(4, { desc: 'NETWORKING EQUIPMENT AND NETWORK SWITCHES', a: '8517.6290' })
  ]);
  const col = HS.collect(r), st = D.emptyState();
  let v = HS.run(col, 'assessed', [], st.hs, cl);
  const by = (id) => v.groups.find((g) => g.id === 'ruling:' + id);
  assert.strictEqual(by('pk-a').final, 'flag');
  assert.strictEqual(by('pk-a').items.length, 2);
  assert.match(by('pk-a').notes[0], /puts the goods under 8404\.1000/);
  assert.strictEqual(by('pk-c').final, 'single');
  assert.strictEqual(by('pk-b').final, 'check');
  assert.ok(by('pk-b').notes.some((n) => /not one 8-digit PCT\. Read the PCT in the PDF/.test(n)));
  // flagged and to-check items show on the findings card, but nothing is under another PCT until the officer confirms
  assert.strictEqual(v.counts.misItems, 0);
  assert.strictEqual(HS.gdSummary(HS.byGd(v).get(col.items[0].gdKey)), '1 item(s) flagged, to check');
  const g = by('pk-a');
  assert.ok(D.recordHs(st, { id: g.id, label: g.label, kind: g.kind }, { to: 'same', pct: '8404.1000', note: 'Pump is a boiler auxiliary per the ruling', by: 'Ali' }).ok);
  assert.match(D.describe(st.log[0]), /Classification ruling "Boiler Auxiliaries 8404\.1000" \(2026\): Not recorded to The ruling covers these goods, correct PCT 8404\.1000/);
  v = HS.run(col, 'assessed', [], st.hs, cl);
  assert.strictEqual(by('pk-a').final, 'misclass');
  assert.deepStrictEqual(by('pk-a').mis.map((it) => it.hs.assessed), ['8413.7010']);
  assert.strictEqual(v.counts.misItems, 1);
  // WCO opinions for the subheadings in the file, as reading
  const w = HS.wcoFor(col, 'assessed', cl);
  assert.deepStrictEqual(w.map((x) => [x.sub, x.items, x.opinions.length]), [['8404.10', 1, 1]]);
});

test('without the library data no ruling group is made', () => {
  assert.strictEqual(HS.prepareCl(null), null);
  const v = HS.run(HS.collect(clean([row(1)])), 'assessed', [], {}, null);
  assert.strictEqual(v.counts.rulings, 0);
});

test('a ruling binds GDs after its year; earlier GDs are evidence only; GDs in its year need the date checked', () => {
  const cl = HS.prepareCl(CL);
  const r = clean([
    row(1, { desc: 'BOILER AUXILIARIES', a: '8413.7010', day: '2025-11-03' }),
    row(2, { desc: 'BOILER AUXILIARIES', a: '8413.7010', day: '2026-02-10' }),
    row(3, { desc: 'BOILER AUXILIARIES', a: '8413.7010', day: '2027-01-15' }),
    row(4, { desc: 'BOILER AUXILIARIES', a: '8404.1000', day: '2025-10-01' })
  ]);
  const col = HS.collect(r), st = D.emptyState();
  let v = HS.run(col, 'assessed', [], st.hs, cl);
  let g = v.groups.find((x) => x.id === 'ruling:pk-a');
  assert.deepStrictEqual(col.items.map((it) => g.timing.get(it.key)), ['before', 'year', 'after', 'before']);
  assert.ok(g.notes.some((n) => /binds GDs cleared after its date.*1 item\(s\) after the ruling: binding; 2 item\(s\) before the ruling: supporting evidence only; 1 item\(s\) in the ruling's year: date to check in the PDF/.test(n)));
  D.recordHs(st, { id: g.id, label: g.label, kind: g.kind }, { to: 'same', pct: '8404.1000', note: 'covered', by: 'Ali' });
  v = HS.run(col, 'assessed', [], st.hs, cl);
  const m = HS.byGd(v), sum = (i) => HS.gdSummary(m.get(col.items[i].gdKey));
  assert.strictEqual(sum(0), '1 item(s) under another PCT, ruling as supporting evidence only (GD before the ruling)');
  assert.strictEqual(sum(1), '1 item(s) under another PCT, GD in the ruling\'s year (date to check in the PDF)');
  assert.strictEqual(sum(2), '1 item(s) under another PCT than the one you set');
  assert.strictEqual(sum(3), '1 item(s) flagged, to check', 'still in the open same-description group');
  assert.strictEqual(v.counts.misItems, 3);
  assert.match(HS.toCsv(v), /Before the ruling: supporting evidence only/);
  assert.strictEqual(HS.rulingTime({ day: '' }, { year: '2026' }), 'nodate');
  assert.strictEqual(HS.rulingTime({ day: '2026-01-01' }, { year: '' }), 'unknown');
});

test('with the ruling\'s issue date, GDs are before, after or on the same day; no date falls back to the year', () => {
  const r = { year: '2026', date: '2026-04-13' };
  assert.strictEqual(HS.rulingTime({ day: '2026-04-12' }, r), 'before');
  assert.strictEqual(HS.rulingTime({ day: '2026-04-13' }, r), 'sameday');
  assert.strictEqual(HS.rulingTime({ day: '2026-04-14' }, r), 'after');
  assert.strictEqual(HS.rulingTime({ day: '2026-02-01' }, { year: '2026', date: '' }), 'year');
  const cl = HS.prepareCl(Object.assign({}, CL, { pakistan: [Object.assign({}, CL.pakistan[0], { date: '2026-04-13', dateRead: 'handwritten' })] }));
  const col = HS.collect(clean([row(1, { desc: 'BOILER AUXILIARIES', a: '8413.7010', day: '2026-02-10' }), row(2, { desc: 'BOILER AUXILIARIES', a: '8413.7010', day: '2026-05-10' })]));
  const g = HS.run(col, 'assessed', [], {}, cl).groups.find((x) => x.kind === 'ruling');
  assert.deepStrictEqual(col.items.map((it) => g.timing.get(it.key)), ['before', 'after']);
  assert.ok(g.notes.some((n) => /The ruling is dated 13-04-2026 \(day or month written by hand in the PDF\): 1 item\(s\) after the ruling: binding; 1 item\(s\) before the ruling/.test(n)));
});
