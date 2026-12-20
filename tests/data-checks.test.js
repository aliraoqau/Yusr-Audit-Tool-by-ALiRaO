// Tests for the data checks in audit-core.js. Run from the repository folder with:  node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const AuditCore = require('../audit-core.js');

const HEAD = [
  'GD_NO_Complete', 'GD_Date', 'NTN', 'Importer_Name', 'Assessed_Hs_Code', 'Assessed_Import_Value_Rs', 'Quantity', 'Item_ID',
  'Item id 1', 'Customs Duty Paid', 'Sales Tax Paid',
  'Item id 2', 'Customs Duty Statutory', 'Sales Tax Statutory',
  'Item id 3', 'Customs Duty Exempted', 'Sales Tax Exempted'
];
// one clean item row: CD 100 + ST 180 paid, nothing exempted
const row = (gd, item, over) => {
  const r = [gd, new Date('2024-03-10'), '1234567-8', 'ABC TRADERS', '3302.1010', 100000, 10, item,
    '', 100, 180, '', 100, 180, '', 0, 0];
  Object.entries(over || {}).forEach(([k, v]) => { r[HEAD.indexOf(k)] = v; });
  return r;
};
const gd = (n) => 'KAPE-HC-' + (10000 + n) + '-10-03-2024';
const clean = (rows) => AuditCore.cleanData([['Report title'], HEAD].concat(rows), { today: '2026-12-20' });
const byCheck = (r, k) => r.checks.issues.filter((i) => i.check === k);

test('a clean file passes every check', () => {
  const r = clean([1, 2, 3, 4, 5].map((n) => row(gd(n), 1)));
  assert.strictEqual(r.checks.total, 0);
  assert.deepStrictEqual(r.checks.summary, []);
  assert.strictEqual(r.checks.rowsWithIssues, 0);
});

test('a repeated GD item is flagged against its first row', () => {
  const r = clean([row(gd(1), 1), row(gd(1), 2), row(gd(1), 1), row(gd(2), 1), row(gd(3), 1)]);
  const d = byCheck(r, 'dupItem');
  assert.strictEqual(d.length, 1);
  assert.strictEqual(d[0].row, 5); // Excel row: title row, heading row, then data from row 3
  assert.match(d[0].note, /row 3/);
});

test('rows with no GD number are listed with their Excel row', () => {
  const r = clean([row(gd(1), 1), row('', 2), row(gd(2), 1)]);
  assert.strictEqual(r.stats.skippedRows, 1);
  assert.deepStrictEqual(byCheck(r, 'noGd').map((i) => i.row), [4]);
});

test('blank tax cells are still read as 0, and each column says where they are', () => {
  const r = clean([row(gd(1), 1, { 'Sales Tax Paid': '', 'Sales Tax Statutory': '' }), row(gd(2), 1)]);
  assert.strictEqual(r.filled.paid, 1);
  const st = r.checks.blankTax.find((b) => b.header === 'Sales Tax Paid');
  assert.ok(st);
  assert.strictEqual(st.count, 1);
  assert.deepStrictEqual(st.rows, [3]);
});

test('a row with every Paid cell blank is flagged', () => {
  const r = clean([row(gd(1), 1, { 'Customs Duty Paid': '', 'Sales Tax Paid': '' }), row(gd(2), 1)]);
  assert.deepStrictEqual(byCheck(r, 'noPaid').map((i) => i.row), [3]);
});

test('text in a tax column blocks the audit', () => {
  const r = clean([row(gd(1), 1, { 'Customs Duty Paid': 'abc' })]);
  assert.strictEqual(byCheck(r, 'notNumber').length, 1);
  assert.strictEqual(r.badCells.length, 1);
  assert.strictEqual(r.checks.summary[0].level, 'error');
});

test('an import value typed as text is read as a number and noted', () => {
  const r = clean([row(gd(1), 1, { Assessed_Import_Value_Rs: 'Rs 1,250,000' }), row(gd(2), 1)]);
  const iv = r.headers.indexOf('Assessed_Import_Value_Rs');
  assert.strictEqual(r.rows[0][iv], 1250000);
  assert.strictEqual(byCheck(r, 'textNum').length, 1);
  assert.strictEqual(r.badCells.length, 0);
});

test('an import value that is not a number blocks the audit', () => {
  const r = clean([row(gd(1), 1, { Assessed_Import_Value_Rs: 'n/a' })]);
  assert.strictEqual(r.badCells.length, 1);
  assert.strictEqual(byCheck(r, 'notNumber').length, 1);
});

test('a quantity that is not a number is flagged but does not block', () => {
  const r = clean([row(gd(1), 1, { Quantity: '10 KG' })]);
  assert.strictEqual(r.badCells.length, 0);
  assert.strictEqual(byCheck(r, 'textBad').length, 1);
});

test('blank or zero import value, negative amounts', () => {
  const r = clean([row(gd(1), 1, { Assessed_Import_Value_Rs: 0 }), row(gd(2), 1, { 'Customs Duty Paid': -5, 'Customs Duty Statutory': -5 }), row(gd(3), 1)]);
  assert.deepStrictEqual(byCheck(r, 'valueZero').map((i) => i.row), [3]);
  assert.strictEqual(byCheck(r, 'negative').length, 2);
});

test('HS codes: Excel-dropped zeros are fine, bad codes are flagged', () => {
  const r = clean([
    row(gd(1), 1, { Assessed_Hs_Code: 3302.101 }), // Excel number with the trailing zero lost
    row(gd(2), 1, { Assessed_Hs_Code: '0401.1000' }),
    row(gd(3), 1, { Assessed_Hs_Code: '33021' }),
    row(gd(4), 1, { Assessed_Hs_Code: '' })
  ]);
  assert.deepStrictEqual(byCheck(r, 'hsBad').map((i) => i.row), [5, 6]);
});

test('GD dates: unreadable, before 2000 and in the future', () => {
  const r = clean([
    row(gd(1), 1, { GD_Date: 'not a date' }),
    row('KAPE-HC-99999', 1, { GD_Date: 'not a date' }), // no date in the GD number either
    row(gd(3), 1, { GD_Date: '15-06-1999' }),
    row(gd(4), 1, { GD_Date: '2030-01-01' }),
    row(gd(5), 1)
  ]);
  // row 3 has a date at the end of its GD number, so the page can still place it in a fiscal year
  assert.deepStrictEqual(byCheck(r, 'dateBad').map((i) => i.row), [4]);
  assert.deepStrictEqual(byCheck(r, 'dateRange').map((i) => i.row), [5, 6]);
});

test('rows of one GD with a different date, NTN or importer', () => {
  const r = clean([row(gd(1), 1), row(gd(1), 2, { NTN: '7654321-0' }), row(gd(1), 3, { Importer_Name: '  abc   traders ' }), row(gd(2), 1)]);
  const s = byCheck(r, 'gdSplit');
  assert.strictEqual(s.length, 1); // spaces and case in the name are not a difference
  assert.strictEqual(s[0].row, 4);
  assert.match(s[0].column, /NTN/);
});

test('a GD number written unlike the others', () => {
  const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => row(gd(n), 1));
  rows.push(row('10010', 1));
  const r = clean(rows);
  assert.deepStrictEqual(byCheck(r, 'gdShape').map((i) => i.row), [12]);
});

test('Statutory that is not Paid + Exempted is listed by row', () => {
  const r = clean([row(gd(1), 1), row(gd(2), 1, { 'Sales Tax Statutory': 500 })]);
  const m = byCheck(r, 'recon');
  assert.strictEqual(m.length, 1);
  assert.strictEqual(m[0].row, 4);
  assert.match(m[0].note, /^ST:/);
  assert.strictEqual(r.reconcile.find((x) => x.levy === 'ST').mismatches, 1);
});

test('a blank item number is flagged', () => {
  const r = clean([row(gd(1), ''), row(gd(2), 1)]);
  assert.deepStrictEqual(byCheck(r, 'noItem').map((i) => i.row), [3]);
});

test('the CSV list has a heading and one line per problem, quoted where needed', () => {
  const r = clean([row(gd(1), 1, { Importer_Name: 'A, B "and" C' }), row(gd(1), 1, { Importer_Name: 'A, B "and" C' })]);
  const csv = AuditCore.checksToCsv(r.checks).trim().split('\r\n');
  assert.strictEqual(csv[0], 'Excel row,GD number,Check,Level,Column,Value,Detail');
  assert.strictEqual(csv.length, 1 + r.checks.issues.length);
  assert.match(csv[1], /^4,KAPE-HC-10001-10-03-2024,Repeated GD item,Check,/);
});

test('isoDay and normalizeHS read the usual forms', () => {
  assert.strictEqual(AuditCore.isoDay('31-Jan-2024'), '2024-01-31');
  assert.strictEqual(AuditCore.isoDay('31/01/2024'), '2024-01-31');
  assert.strictEqual(AuditCore.isoDay(45322), '2024-01-31');
  assert.strictEqual(AuditCore.isoDay('rubbish'), '');
  assert.strictEqual(AuditCore.normalizeHS(8419.899), '8419.8990');
  assert.strictEqual(AuditCore.normalizeHS('4011000'), '0401.1000');
  assert.strictEqual(AuditCore.normalizeHS('12'), null);
});

test('the core and the engine read HS codes the same way', () => {
  const AuditEngine = require('../audit-engine.js');
  if (typeof AuditEngine.normalizeHS !== 'function') return;
  for (const v of [8419.899, '0401.1000', '4011000', '33021', '', null, 3302, 'abc']) {
    assert.strictEqual(AuditCore.normalizeHS(v), AuditEngine.normalizeHS(v), String(v));
  }
});
