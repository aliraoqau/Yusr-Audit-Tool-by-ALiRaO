// Tests for the exemption checks (audit-exemptions.js) and the officer results in the decision log.
// Run from the repository folder with:  node --test
// The claim column headings below are made up for the tests; the tool finds the claim columns by their
// place after the last "Item id" marker, as the Workbench always has.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const AuditCore = require('../audit-core.js');
const EX = require('../audit-exemptions.js');
const D = require('../audit-decisions.js');

const HEAD = [
  'GD_NO_Complete', 'GD_Date', 'NTN', 'Importer_Name', 'Assessed_Hs_Code', 'Assessed_Import_Value_Rs', 'Item_ID',
  'Item id 1', 'Customs Duty Paid', 'Sales Tax Paid',
  'Item id 2', 'Customs Duty Statutory', 'Sales Tax Statutory',
  'Item id 3', 'Customs Duty Exempted', 'Sales Tax Exempted',
  'Item id 4', 'SRO_1', 'Serial_1', 'Duty_ID_1', 'SRO_2', 'Serial_2', 'Duty_ID_2'
];
const row = (gd, item, over) => {
  const r = [gd, new Date('2024-09-10'), '1234567-8', 'ABC FOODS', '0402.1000', 100000, item,
    '', 0, 18000, '', 20000, 18000, '', 20000, 0, '', '5TH SCHEDULE', '122(i)', 'CUSDUTY', '', '', ''];
  Object.entries(over || {}).forEach(([k, v]) => { r[HEAD.indexOf(k)] = v; });
  return r;
};
const gd = (n) => 'KAPE-HC-' + (10000 + n) + '-10-09-2024';
const clean = (rows) => AuditCore.cleanData([['Report title'], HEAD].concat(rows), { today: '2026-12-20' });

// a small copy of the calculator data, in the form tools/build-schedule-data.js writes
const RAW = {
  format: 'yusr-schedule-data', version: 1, built: '2026-12-20',
  texts: ['Part-III', 'If imported by registered manufacturers', 'Part III', '122 (i) Skimmed milk powder 0402.1000 0%', 'Part-II Table-A', 'Table-1', 'exempt', '180. Bovine semen 0511.1000', 'CD 3% 5% (project)', 'Table-4', 'Part II'],
  years: {
    '2024-25': {
      have: { tariff: true, fifthPages: true, salesTaxPages: true },
      sch: {
        fifth: {
          '122': { pages: [[2, 57, 3, 0]], pcts: [['0402.1000', 0, '122(i)', 'CD', 0, 1], ['0404.1010', 0, '122(ii)', 'CD', 0, 1]] },
          '9': { pages: [], pcts: [['0402.1000', 4, '9', 'CD', 10, -1]] },
          '17': { pages: [], pcts: [['3405.4000', 0, '17(1)', 'CD', null, 8, 1]] },
          '40': { pages: [[2, 60, -1, 0]], pcts: [] },
          '102': { pages: [[10, 36, -1, 0]], pcts: [['2941.9090', 4, '102', 'CD', 0, -1]] }
        },
        sixth: {
          '180': { pages: [[5, 54, 7, 0]], pcts: [['0511.1000', 5, '180', 'ST', null, 6]] },
          '19': { pages: [[5, 11, -1, 0], [9, 72, -1, 0]], pcts: [['0713.3990', 9, '19', 'ST', null, 6]] }
        },
        eighth: {}
      }
    },
    '2025-26': { have: { tariff: true, fifthPages: false, salesTaxPages: true }, sch: { fifth: {}, sixth: {}, eighth: {} } }
  }
};
const DATA = EX.prepare(RAW);
// the SRO values as they stand in Ali's PRAL files (seen 21 Dec 2026), plus a short one for the other tests
const MAP = { '5TH SCHEDULE': 'fifth', '6TH SCHEDULE': 'sixth', 'SRO 565(I)/2006': 'other', '5TH SCHEDULE(CUSTOMS DUTY)- PART III': 'fifth',
  '5TH SCHEDULE(CUSTOMS DUTY)- PART II': 'fifth', '6TH SCHEDULE (SALES TAX)': 'sixth' };
const one = (over, map) => { const c = EX.collect(clean([row(gd(1), 1, over)])).claims[0]; return { c, r: EX.check(c, DATA, map || MAP) }; };

test('claim columns are read in groups of three, and blank slots are skipped', () => {
  const col = EX.collect(clean([row(gd(1), 1), row(gd(2), 1, { SRO_2: '6TH SCHEDULE', Serial_2: '180', Duty_ID_2: 'SALESTAX' })]));
  assert.strictEqual(col.slots.length, 2);
  assert.strictEqual(col.claims.length, 3);
  assert.deepStrictEqual(col.values.map((v) => [v.value, v.count, v.heads]), [['5TH SCHEDULE', 2, ['CD']], ['6TH SCHEDULE', 1, ['ST']]]);
  assert.strictEqual(col.claims[0].fy, '2024-25');
  assert.strictEqual(col.claims[0].hs, '0402.1000');
});

test('the financial year runs 1 July to 30 June', () => {
  assert.strictEqual(EX.fyOf('2024-06-30'), '2023-24');
  assert.strictEqual(EX.fyOf('2024-07-01'), '2024-25');
  assert.strictEqual(EX.fyOf(''), '');
});

test('a serial is read only when it starts with a number or holds one number', () => {
  assert.deepStrictEqual(EX.parseSerial('122(i)'), { raw: '122(i)', main: '122', full: '122(i)' });
  assert.strictEqual(EX.parseSerial('1(H)(3)').main, '1');
  assert.strictEqual(EX.parseSerial('29A').main, '29A');
  assert.strictEqual(EX.parseSerial('S.No 47').main, '47');
  assert.strictEqual(EX.parseSerial('Table-1 S.No 47'), null);
  assert.strictEqual(EX.parseSerial(''), null);
});

test('nothing is checked until the officer says which schedule an SRO value means', () => {
  const { r } = one({}, {});
  assert.strictEqual(r.auto, 'check');
  assert.strictEqual(r.exists, 'na');
  assert.match(r.notes[0].text, /Say which schedule/);
});

test('a claim that fits: serial found, HS code listed, CD not paid below the rate', () => {
  const { r } = one();
  assert.strictEqual(r.exists, 'found');
  assert.strictEqual(r.hs, 'listed');
  assert.strictEqual(r.rate, 'fits');
  assert.strictEqual(r.auto, 'ok');
  assert.deepStrictEqual(r.conditions, ['If imported by registered manufacturers']);
  assert.deepStrictEqual(r.where, [{ sec: 'Part III', page: 57 }]);
});

test('an HS code not listed under the serial does not match, and other serials are named', () => {
  const { r } = one({ Serial_1: '122(ii)' });
  assert.strictEqual(r.hs, 'notListed');
  assert.strictEqual(r.auto, 'fail');
  assert.deepStrictEqual(r.others.sort(), ['122(i)', '9']);
});

test('a serial missing from the schedule does not match', () => {
  const { r } = one({ Serial_1: '999' });
  assert.strictEqual(r.exists, 'notFound');
  assert.strictEqual(r.auto, 'fail');
});

test('CD paid below the serial rate does not match', () => {
  const { r } = one({ Serial_1: '9', 'Customs Duty Paid': 5000 });
  assert.strictEqual(r.rate, 'below');
  assert.strictEqual(r.auto, 'fail');
  assert.match(r.notes.find((n) => n.level === 'fail').text, /CD paid Rs 5,000 \(5\.00%\) is below the 10%/);
  assert.strictEqual(one({ Serial_1: '9', 'Customs Duty Paid': 10000 }).r.rate, 'fits');
});

test('a rate that is not one plain percentage is not compared', () => {
  const { r } = one({ Serial_1: '17(1)', Assessed_Hs_Code: '3405.4000' });
  assert.strictEqual(r.rate, 'unknown');
  assert.strictEqual(r.auto, 'check');
  assert.ok(r.notes.some((n) => /CD 3% 5%/.test(n.text)));
});

test('a serial known only from its pages cannot match an HS code', () => {
  const { r } = one({ Serial_1: '40' });
  assert.strictEqual(r.exists, 'found');
  assert.strictEqual(r.hs, 'noList');
  assert.strictEqual(r.auto, 'check');
});

test('a year with no data is reported, never filled from another year', () => {
  const { r } = one({ GD_Date: new Date('2025-09-01'), GD_NO_Complete: 'KAPE-HC-1-01-09-2025' });
  assert.strictEqual(r.exists, 'noData');
  assert.strictEqual(r.auto, 'check');
  const n = one({ GD_Date: new Date('2021-09-01') }).r;
  assert.match(n.notes[0].text, /nothing for FY 2021-22/);
});

test('Sixth Schedule claims are matched on serial and HS code, with no rate to compare', () => {
  const { r } = one({ SRO_1: '6th Schedule', Serial_1: '180', Assessed_Hs_Code: '0511.1000', Duty_ID_1: 'SALESTAX' });
  assert.strictEqual(r.hs, 'listed');
  assert.strictEqual(r.rate, 'none');
  assert.strictEqual(r.auto, 'ok');
  assert.match(r.notes[0].text, /marks this serial exempt/);
});

test('only the levy named by the duty head is compared, and a different levy is pointed out', () => {
  // serial 122(i) is listed for CD here; a claim on ST under it is pointed out and nothing is compared
  const { r } = one({ Duty_ID_1: 'SALESTAX' });
  assert.strictEqual(r.rate, 'unknown');
  assert.strictEqual(r.auto, 'check');
  assert.ok(r.notes.some((n) => /claim is on ST/.test(n.text)));
});

test('another SRO is not checked', () => {
  const { r } = one({ SRO_1: 'SRO 565(I)/2006', Serial_1: '3' });
  assert.strictEqual(r.auto, 'check');
  assert.match(r.notes[0].text, /another SRO/);
});

test('claims are grouped per GD and claim, and the officer result decides the final result', () => {
  const col = EX.collect(clean([row(gd(1), 1), row(gd(1), 2), row(gd(2), 1, { Serial_1: '999' })]));
  let v = EX.run(col, DATA, MAP, {});
  assert.strictEqual(v.groups.length, 2);
  assert.strictEqual(v.groups[0].items.length, 2);
  assert.deepStrictEqual([v.counts.fail, v.counts.check, v.counts.pass, v.counts.open], [1, 1, 0, 2]);
  const s = D.emptyState(), g = v.groups[0];
  assert.strictEqual(D.recordExemption(s, { key: g.key, gd: g.gd, importer: g.importer, claim: 'x' }, { to: 'met', note: '', by: 'Ali' }).ok, false);
  assert.ok(D.recordExemption(s, { key: g.key, gd: g.gd, importer: g.importer, claim: '5TH SCHEDULE 122(i)' }, { to: 'met', note: 'Sales tax registration seen', by: 'Ali' }).ok);
  v = EX.run(col, DATA, MAP, s.exemptions);
  assert.strictEqual(v.groups[0].final, 'pass');
  assert.ok(D.recordExemption(s, { key: g.key, gd: g.gd, importer: g.importer, claim: '5TH SCHEDULE 122(i)' }, { to: 'notmet', note: 'Not registered', by: 'Ali' }).ok);
  v = EX.run(col, DATA, MAP, s.exemptions);
  assert.strictEqual(v.groups[0].final, 'fail');
  assert.strictEqual(EX.gdSummary(EX.byGd(v).get(g.gdKey)), '1 do not match');
  // the log keeps both lines, and they come back from a saved audit
  const back = D.normalize(JSON.parse(JSON.stringify(s)));
  assert.strictEqual(back.log.length, 2);
  assert.strictEqual(back.exemptions[g.key].result, 'notmet');
  assert.match(D.describe(back.log[1]), /Conditions met to Conditions not met/);
  assert.match(D.logToCsv(back), /Exemption conditions/);
});

test('the CSV has one line per item and claim', () => {
  const col = EX.collect(clean([row(gd(1), 1), row(gd(2), 1, { Serial_1: '999' })]));
  const v = EX.run(col, DATA, MAP, {});
  const csv = EX.toCsv(col, v, DATA, MAP).trim().split('\r\n');
  assert.strictEqual(csv.length, 3);
  assert.match(csv[2], /Not found/);
});

test('a stored mapping keeps only known choices', () => {
  assert.deepStrictEqual(EX.normalizeMap({ ' 5th schedule ': 'fifth', x: 'bogus', y: '' }), { '5TH SCHEDULE': 'fifth' });
});

test('the schedule data in the repository reads, and holds a known Fifth Schedule entry', () => {
  const data = EX.prepare(require('../schedule-data.js'));
  assert.ok(data);
  const e = data.years['2024-25'].sch.fifth.serials['122'];
  assert.ok(e.pcts.some((p) => p.pct === '0402.1000' && p.serial === '122(i)' && p.levy === 'CD' && p.rate === 0));
  assert.ok(data.years['2024-25'].sch.sixth.serials['180'].pcts.some((p) => p.pct === '0511.1000'));
  assert.strictEqual(data.years['2025-26'].have.fifthPages, false);
});

test('the part named in the SRO value is the only part looked at', () => {
  const inII = one({ SRO_1: '5th Schedule(Customs Duty)- Part II', Serial_1: '102', Assessed_Hs_Code: '2941.9090' }).r;
  assert.strictEqual(inII.part, 'part II');
  assert.strictEqual(inII.hs, 'listed');
  const inIII = one({ SRO_1: '5th Schedule(Customs Duty)- Part III', Serial_1: '102', Assessed_Hs_Code: '2941.9090' }).r;
  assert.strictEqual(inIII.exists, 'notFound');
  assert.strictEqual(inIII.auto, 'fail');
  assert.match(inIII.notes[0].text, /not in Part III .*\(it is in Part II\)/);
  // serial 122 of Part III, named in the SRO value, still matches
  assert.strictEqual(one({ SRO_1: '5th Schedule(Customs Duty)- Part III' }).r.auto, 'ok');
});

test('an HS code not listed is only "To check" when the serial also stands where no PCT is listed', () => {
  // serial 19: the calculator lists a PCT for it in Table-4 only, but it also stands in Table-1
  const { r } = one({ SRO_1: '6th Schedule (Sales Tax)', Serial_1: '19', Assessed_Hs_Code: '8479.2000', Duty_ID_1: 'SALESTAX' });
  assert.strictEqual(r.hs, 'partial');
  assert.strictEqual(r.auto, 'check');
  assert.match(r.notes[0].text, /only in Table 4.*also stands in Table 1/);
});
