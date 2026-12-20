// Tests for rates worked out from the file's amounts in audit-engine.js. Run from the repository folder with:  node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const AuditCore = require('../audit-core.js');
const AuditEngine = require('../audit-engine.js');

// made-up figures: ACD 2% and ST 17% of the value alone, so the ST rate on value + ACD is not a round number;
// item 1 paid ST at 10% and no ACD (concessions), item 2 paid the full amounts
const HEAD = [
  'GD_NO_Complete', 'GD_Date', 'NTN', 'Importer_Name', 'Assessed_Hs_Code', 'Assessed_Import_Value_Rs', 'Item_ID',
  'Item id 1', 'Sales Tax Payable', 'Additional Custom Duty Payable',
  'Item id 2', 'Sales Tax Statutory', 'Additional Custom Duty Statutory',
  'Item id 3', 'Sales Tax Exempt', 'Additional Custom Duty Exempt'
];
const V1 = 987654321, V2 = 123456789;
const r2 = (x) => Math.round(x * 100) / 100;
const rows = [
  ['KAPE-HC-20001-10-03-2024', new Date('2024-03-10'), '1234567', 'ABC TRADERS', '8479.2000', V1, 1, '', r2(V1 * 0.10), 0, '', r2(V1 * 0.17), r2(V1 * 0.02), '', r2(V1 * 0.07), r2(V1 * 0.02)],
  ['KAPE-HC-20002-11-03-2024', new Date('2024-03-11'), '1234567', 'ABC TRADERS', '8479.2000', V2, 1, '', r2(V2 * 0.17), r2(V2 * 0.02), '', r2(V2 * 0.17), r2(V2 * 0.02), '', 0, 0]
];
const clean = AuditCore.cleanData([HEAD].concat(rows), { today: '2026-12-20' });
const build = (mode) => AuditEngine.build(clean, { classification: { on: true, hs: '8419.8990', modes: { ST: { mode }, ACD: { mode } } }, negMode: 'include' });

test('exemption not allowed: the audited amounts are the statutory amounts, to the paisa', () => {
  const m = build('statutory');
  assert.deepStrictEqual(m.errors, []);
  assert.deepStrictEqual(m.store.a_ST, [r2(V1 * 0.17), r2(V2 * 0.17)]);
  assert.deepStrictEqual(m.store.a_ACD, [r2(V1 * 0.02), r2(V2 * 0.02)]);
  // the item that paid in full shows no difference at all
  assert.strictEqual(m.store.d_ST[1], 0);
  assert.strictEqual(m.store.d_ACD[1], 0);
  assert.strictEqual(m.totals.evaded, r2(r2(V1 * 0.17) - r2(V1 * 0.10) + r2(V1 * 0.02)));
});

test('keep as paid: no difference on any item', () => {
  const m = build('paid');
  assert.deepStrictEqual(m.store.d_ST, [0, 0]);
  assert.deepStrictEqual(m.store.d_ACD, [0, 0]);
  assert.strictEqual(m.totals.evaded, 0);
});
