// Tests for the valuation ruling checks (audit-valuation.js) and the officer results in the decision log.
// Run from the repository folder with:  node --test
// The rows below are made up; the column headings are the ones in PRAL files.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const AuditCore = require('../audit-core.js');
const VR = require('../audit-valuation.js');
const D = require('../audit-decisions.js');

const HEAD = [
  'GD_NO_Complete', 'GD_Date', 'NTN', 'Importer_Name', 'Exchange_Rate', 'Currency_Abbreviation', 'Item_ID', 'Assessed_Hs_Code', 'Item Description', 'Origin_Country',
  'Quantity', 'Quantity_Unit_Code', 'Unit_Price', 'Assessed_Value_F.C', 'Assessed_Import_Value_Rs', 'Declared Unit Price',
  'Item id 1', 'Customs Duty Paid', 'Item id 2', 'Customs Duty Statutory', 'Item id 3', 'Customs Duty Exempt'
];
// made-up rows; the rupee value is F.C x rate x ratio
const row = (gd, item, over) => {
  const o = Object.assign({ day: '2026-03-10', hs: '8517.6200', qty: 10, unit: 'u', price: 20, cur: 'US $      ', rate: 280, ratio: 1.0201 }, over || {});
  const fc = o.qty * o.price;
  return [gd, new Date(o.day), '1234567-8', 'ABC TRADERS', o.rate, o.cur, item, o.hs, 'NETWORK SWITCH 24 PORT', 'China', o.qty, o.unit, o.price, fc,
    'rs' in o ? o.rs : Math.round(fc * o.rate * o.ratio * 100) / 100, 15, '', 100, '', 100, '', 0];
};
const gd = (n) => 'KAPE-HC-' + (10000 + n) + '-10-03-2026';
const clean = (rows) => AuditCore.cleanData([['Report title'], HEAD].concat(rows), { today: '2026-12-20' });

// a small copy of the ruling data, in the form tools/build-vr-data.js writes
const item = (sr, sub, pcts, desc, origin, brand, unit, value, extra) => Object.assign([sr, sub, pcts, desc, -1, origin, brand, unit, value, 'USD', 'C&F', -1, 2, '', '', -1, 1], extra || {});
const RAW = {
  format: 'yusr-vr-data', version: 1, built: '2026-12-20', from: 'test', first: '2026-01-28', last: '2026-06-05', rulings: 3, rows: 6,
  texts: ['Network switch 24 port', 'Land route: 7% off C&F', 'Router', 'Set aside by OIR'],
  origins: { ALL: 'All Origins', CN: 'China' }, brands: { 'CAT-B': 'Huawei group', 'CAT-D': 'TP-Link group' },
  list: [
    { vr: '2040/2026', date: '2026-01-28', from: '2026-01-28', status: 'in_force', until: '', by: '', subject: 'Networking', verified: true, note: -1,
      items: [item('1', '1', ['8517.6200'], 0, 'ALL', 'CAT-B', 'Pc', 30), item('1', '2', ['8517.6200'], 0, 'ALL', 'CAT-D', 'Pc', 25), item('2', '', ['8517.6990'], 2, 'CN', '', 'Kg', 12)] },
    { vr: '2036/2026', date: '2026-01-16', from: '', status: 'superseded', until: '2026-06-05', by: '2087/2026', subject: 'Old', verified: true, note: -1,
      items: [item('1', '', ['7019.9000'], 2, 'ALL', '', 'Kg', 5)] },
    { vr: '2087/2026', date: '2026-06-05', from: '', status: 'in_force', until: '', by: '', subject: 'New', verified: true, note: -1,
      items: [item('1', '', ['7019.9000'], 2, 'ALL', '', 'Kg', 6, { 11: 1 })] }
  ],
  unread: []
};
const DATA = VR.prepare(RAW);
const UNITS = { U: 'Pc', KG: 'Kg' };
const one = (over, units) => { const col = VR.collect(clean([row(gd(1), 1, over)]), DATA); return { col, it: col.items[0], r: col.items[0] && VR.check(col.items[0], DATA, units || UNITS) }; };

test('the ruling data is read with its validity dates and units', () => {
  assert.strictEqual(DATA.rows.length, 5);
  const old = DATA.byPct.get('7019.9000').find((x) => x.vr === '2036/2026');
  assert.strictEqual(old.validFrom, '2026-01-16');
  assert.strictEqual(old.validTo, '2026-06-05');
  assert.deepStrictEqual(DATA.byPct.get('8517.6200').map((x) => x.units), [['Pc'], ['Pc']]);
  assert.match(VR.rowText(DATA.byPct.get('8517.6200')[0]), /^VR 2040\/2026 S\.No 1\(1\), Huawei group, all origins: US\$ 30 per Pc$/);
});

test('only items whose HS code a ruling lists, dated from 1 July 2022, are collected', () => {
  const col = VR.collect(clean([row(gd(1), 1), row(gd(2), 1, { hs: '0402.1000' }), row(gd(3), 1, { day: '2022-06-30' }), row(gd(4), 1, { day: '2022-07-01' })]), DATA);
  assert.strictEqual(col.items.length, 2);
  assert.strictEqual(col.before, 1);
  assert.deepStrictEqual(col.units, [{ key: 'U', value: 'u', count: 2 }]);
  assert.strictEqual(col.items[0].price, 20);
  assert.strictEqual(col.items[0].declPrice, 15);
});

test('a price below every ruling value that could apply is "Below every ruling value"', () => {
  const { r } = one({ price: 20 });
  assert.strictEqual(r.auto, 'below');
  assert.strictEqual(r.low, 25); assert.strictEqual(r.high, 30);
});

test('a price below some values and not others is To check, with the range', () => {
  const { r } = one({ price: 27 });
  assert.strictEqual(r.auto, 'check');
  assert.strictEqual(r.cmp, 'between');
  assert.ok(r.notes.some((n) => /below 1 of the 2/.test(n.text)));
});

test('a price at or above every value is not below', () => {
  assert.strictEqual(one({ price: 30 }).r.auto, 'ok');
});

test('the unit code must be set by the officer, and another unit is not compared', () => {
  assert.strictEqual(one({}, {}).r.auto, 'check');
  assert.ok(one({}, {}).r.notes.some((n) => /Say what the quantity unit "u" means/.test(n.text)));
  const { r } = one({}, { U: 'Kg' });
  assert.strictEqual(r.auto, 'check');
  assert.ok(r.notes.some((n) => /per Pc/.test(n.text)));
});

test('a GD not in US$ is not compared', () => {
  const { r } = one({ cur: 'EURO      ' });
  assert.strictEqual(r.auto, 'check');
  assert.ok(r.notes.some((n) => /in EURO/.test(n.text)));
});

test('the assessed price is compared as it is, whatever its rupee value', () => {
  // Ali, 20 Dec 2026: the assessed unit price is CIF and is compared as it is with the C&F ruling value
  const { r } = one({ ratio: 1.01, price: 20 });
  assert.strictEqual(r.auto, 'below');
  assert.ok(!r.notes.some((n) => /times the F\.C value/.test(n.text)));
});

test('the ruling in force on the GD date is used, and a superseded one stops on its end date', () => {
  const before = one({ hs: '7019.9000', unit: 'KG', day: '2026-06-04', price: 5.5 }).r;
  assert.deepStrictEqual(before.cands.map((x) => x.vr), ['2036/2026']);
  assert.strictEqual(before.auto, 'ok');
  const after = one({ hs: '7019.9000', unit: 'KG', day: '2026-06-05', price: 5.5 }).r;
  assert.deepStrictEqual(after.cands.map((x) => x.vr), ['2087/2026']);
  // VR 2087 has an adjustment, so even a price below it is To check
  assert.strictEqual(after.cmp, 'below');
  assert.strictEqual(after.auto, 'check');
  assert.ok(after.notes.some((n) => /Land route/.test(n.text)));
});

test('a GD dated before the library\'s first ruling for its HS code has no ruling for the date', () => {
  const { r } = one({ day: '2025-01-10' });
  assert.strictEqual(r.auto, 'nocover');
  assert.ok(r.notes.some((n) => /start on 28-01-2026/.test(n.text)));
});

test('an amended row before its amendment date, and a withdrawn ruling, are To check', () => {
  const raw = JSON.parse(JSON.stringify(RAW));
  raw.list[0].items[0][13] = 'amended'; raw.list[0].items[0][14] = '2026-04-01';
  raw.list[0].items[1][13] = 'amended'; raw.list[0].items[1][14] = '2026-04-01';
  const data = VR.prepare(raw);
  const c = VR.collect(clean([row(gd(1), 1)]), data).items[0];
  const r = VR.check(c, data, UNITS);
  assert.strictEqual(r.auto, 'check');
  assert.ok(r.notes.some((n) => /amended from 01-04-2026/.test(n.text)));
  raw.list[0].items[0][13] = raw.list[0].items[1][13] = '';
  raw.list[0].status = 'withdrawn'; raw.list[0].until = '2026-06-01';
  const d2 = VR.prepare(raw), r2 = VR.check(VR.collect(clean([row(gd(1), 1)]), d2).items[0], d2, UNITS);
  assert.strictEqual(r2.auto, 'check');
  assert.ok(r2.notes.some((n) => /set aside/.test(n.text)));
});

test('the officer picks the row: below it is "Ruling not applied", with the shortfall', () => {
  const col = VR.collect(clean([row(gd(1), 1, { price: 27 })]), DATA);
  let v = VR.run(col, DATA, UNITS, {});
  assert.strictEqual(v.items[0].final, 'check');
  const g = v.items[0], pick = VR.choices(g, UNITS);
  assert.deepStrictEqual(pick.map((x) => x.value), [25, 30]);
  const s = D.emptyState();
  const base = { key: g.key, gd: g.gd, importer: g.importer, item: 'item 1' };
  assert.strictEqual(D.recordValuation(s, base, { to: 'applies', row: '', note: 'x', by: 'Ali' }).ok, false);
  assert.strictEqual(D.recordValuation(s, base, { to: 'applies', row: pick[1].id, rowText: VR.rowText(pick[1]), note: '', by: 'Ali' }).ok, false);
  assert.strictEqual(D.recordValuation(s, base, { to: 'applies', row: pick[1].id, rowText: VR.rowText(pick[1]), value: 'abc', note: 'x', by: 'Ali' }).ok, false);
  assert.ok(D.recordValuation(s, base, { to: 'applies', row: pick[1].id, rowText: VR.rowText(pick[1]), note: 'Brand Huawei on invoice', by: 'Ali' }).ok);
  v = VR.run(col, DATA, UNITS, s.valuation);
  assert.strictEqual(v.items[0].final, 'notapplied');
  assert.strictEqual(v.items[0].short, 3);
  assert.strictEqual(v.items[0].shortTotal, 30);
  // the lower row applies instead: no shortfall
  assert.ok(D.recordValuation(s, base, { to: 'applies', row: pick[0].id, rowText: VR.rowText(pick[0]), note: 'TP-Link', by: 'Ali' }).ok);
  assert.strictEqual(VR.run(col, DATA, UNITS, s.valuation).items[0].final, 'clear');
  // a value typed by the officer is used in place of the printed one
  assert.ok(D.recordValuation(s, base, { to: 'applies', row: pick[0].id, rowText: VR.rowText(pick[0]), value: '28.5', note: 'adjusted', by: 'Ali' }).ok);
  const w = VR.run(col, DATA, UNITS, s.valuation).items[0];
  assert.strictEqual(w.final, 'notapplied'); assert.strictEqual(w.used, 28.5);
  // not the ruling's goods
  assert.ok(D.recordValuation(s, base, { to: 'notapply', note: 'Not a switch', by: 'Ali' }).ok);
  assert.strictEqual(VR.run(col, DATA, UNITS, s.valuation).items[0].final, 'clear');
  // the log keeps every step and reads back from a saved audit
  const back = D.normalize(JSON.parse(JSON.stringify(s)));
  assert.strictEqual(back.log.length, 4);
  assert.strictEqual(back.valuation[g.key].result, 'notapply');
  assert.match(D.describe(back.log[0]), /valuation ruling, item 1: Not recorded to Ruling applies \(VR 2040\/2026/);
  assert.match(D.logToCsv(back), /Valuation ruling/);
});

test('a row that is not in force on the GD date cannot be used', () => {
  const col = VR.collect(clean([row(gd(1), 1, { hs: '7019.9000', unit: 'KG', day: '2026-07-01', price: 4 })]), DATA);
  const g = VR.run(col, DATA, UNITS, {}).items[0];
  const old = DATA.byPct.get('7019.9000').find((x) => x.vr === '2036/2026');
  const s = D.emptyState();
  D.recordValuation(s, { key: g.key, gd: g.gd, importer: g.importer, item: 'item 1' }, { to: 'applies', row: old.id, rowText: VR.rowText(old), note: 'x', by: 'Ali' });
  const v = VR.run(col, DATA, UNITS, s.valuation).items[0];
  assert.strictEqual(v.final, 'check');
  assert.match(v.finalNote, /not a ruling in force/);
});

test('per GD summary, unit map from storage and the CSV', () => {
  const col = VR.collect(clean([row(gd(1), 1, { price: 20 }), row(gd(1), 2, { price: 40 })]), DATA);
  const v = VR.run(col, DATA, UNITS, {});
  assert.strictEqual(VR.gdSummary(VR.byGd(v).get(col.items[0].gdKey)), '1 below a ruling');
  assert.deepStrictEqual(VR.normalizeUnitMap({ ' u ': 'Pc', kg: 'Kg', x: 'Tonnes' }), { U: 'Pc', KG: 'Kg' });
  const csv = VR.toCsv(v, UNITS).split('\r\n');
  assert.match(csv[0], /^Excel row,GD number,GD date/);
  assert.match(csv[1], /Below every ruling value/);
  assert.strictEqual(csv.length, 4);
});

test('the built ruling data reads and indexes every row', () => {
  const raw = require('../vr-data.js').YUSR_VR_DATA;
  const data = VR.prepare(raw);
  assert.ok(data && data.rows.length === raw.rows);
  assert.strictEqual(data.byId.size, data.rows.length);
  data.rows.forEach((x) => { assert.ok(x.validFrom, 'every row has a start date: ' + x.id); assert.ok(x.pcts.every((p) => /^\d{4}\.\d{4}$/.test(p))); });
});
