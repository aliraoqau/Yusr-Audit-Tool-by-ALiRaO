// Tests for the Notice u/s 26A in audit-docs.js and the saved notices in audit-decisions.js. Run from the repository folder with:  node --test
// All names, NTNs, GD numbers and amounts here are made up.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const Docs = require('../audit-docs.js');
const Dec = require('../audit-decisions.js');

// one item as the engine's docItems gives it
const item = (gd, importer, ntn, desc, hs, hsDecl, value, cd, st) => ({
  gd, date: '2024-03-10', desc, hs, hsDecl, ntn, importer, value, aiv: value, ev: cd[1] - cd[0] + st[1] - st[0],
  lev: { CD: { paid: cd[0], pay: cd[1], prate: 5, arate: 10 }, ST: { paid: st[0], pay: st[1], prate: 18, arate: 18 } }
});
const model = (items, aspects) => ({ docItems: { heads: ['CD', 'ST'], aspects: Object.assign({ valuation: false, classification: false, exemption: false, gst: false }, aspects), auditHs: aspects.classification ? '8419.8990' : '', items } });
const ITEMS = [
  item('KAPE-HC-1001-10-03-2024', 'ALPHA TEST TRADERS', '1234567', 'TEST PUMP SET', '8479.2000', '8479.2000', 1000000.4, [50000, 100000], [189000, 198000]),
  item('KAPE-HC-1001-10-03-2024', 'ALPHA TEST TRADERS', '1234567', 'TEST PUMP SPARES', '8479.9090', '8479.9090', 200000, [10000, 20000], [37800, 39600]),
  item('KAPE-HC-1002-12-03-2024', 'ALPHA TEST TRADERS', '1234567', 'TEST PUMP SET', '8479.2000', '8479.2000', 500000, [25000, 50000], [94500, 99000]),
  item('KAPE-HC-1003-15-03-2024', 'BETA SAMPLE CO', '7654321', 'SAMPLE VALVE', '8481.8090', '8481.8090', 300000, [15000, 30000], [56700, 59400])
];
const M = model(ITEMS, { classification: true });
const accepted = new Set(['KAPE-HC-1001-10-03-2024', 'KAPE-HC-1002-12-03-2024', 'KAPE-HC-1003-15-03-2024']);
const only = (gd) => accepted.has(Docs.gdKey(gd));
const text = (runs) => runs.map((r) => (r.hl ? '#' : '') + r.t).join('');
const ALPHA = 'NTN:1234567';

// the text of word/document.xml inside the .docx (stored or deflated entries)
function documentXml(bytes) {
  const b = Buffer.from(bytes);
  for (let i = 0; i < b.length - 30; i++) {
    if (b.readUInt32LE(i) !== 0x04034b50) continue;
    const method = b.readUInt16LE(i + 8), size = b.readUInt32LE(i + 18), nl = b.readUInt16LE(i + 26), xl = b.readUInt16LE(i + 28);
    const name = b.slice(i + 30, i + 30 + nl).toString();
    const data = b.slice(i + 30 + nl + xl, i + 30 + nl + xl + size);
    if (name === 'word/document.xml') return (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
  }
  return '';
}

test('the importers of the accepted findings, each with its GDs', () => {
  assert.deepStrictEqual(Docs.importers([M], { only }), [
    { key: 'NTN:1234567', importer: 'ALPHA TEST TRADERS', ntn: '1234567', gds: 2 },
    { key: 'NTN:7654321', importer: 'BETA SAMPLE CO', ntn: '7654321', gds: 1 }
  ]);
  const one = new Set(['KAPE-HC-1002-12-03-2024']);
  assert.deepStrictEqual(Docs.importers([M], { only: (gd) => one.has(Docs.gdKey(gd)) }).map((x) => x.gds), [1]);
});

test('the notice holds only the accepted GDs of the importer picked, with whole-rupee totals', () => {
  const acc = new Set(['KAPE-HC-1001-10-03-2024']);
  const d = Docs.collect([M], { only: (gd) => acc.has(Docs.gdKey(gd)), importer: ALPHA });
  assert.deepStrictEqual(d.gds.map((g) => g.gd), ['KAPE-HC-1001-10-03-2024']);
  assert.strictEqual(d.total.ev, (100000 - 50000) + (20000 - 10000) + (198000 - 189000) + (39600 - 37800));
  const all = Docs.collect([M], { only, importer: ALPHA });
  assert.strictEqual(all.gds.length, 2);
  assert.strictEqual(all.importer, 'ALPHA TEST TRADERS');
  // without options, as before: every GD with a difference
  assert.strictEqual(Docs.collect([M]).gds.length, 3);
});

test('starting values: Ali\'s documents list and grounds, never a phone, C. No., date or signer', () => {
  const d = Docs.collect([M], { only, importer: ALPHA });
  const f = Docs.noticeDefaults(d);
  assert.strictEqual(f.docsList, 'invoices, LC/Bank contract, Product Brochure/Catalogue and all other relevant documents');
  assert.strictEqual(f.ground, 'mis-classification');
  assert.strictEqual(f.declPct, '8479.2000 and 8479.9090');
  assert.strictEqual(f.correctPct, '8419.8990');
  assert.strictEqual(f.goods, '', 'two different descriptions: the officer names the goods');
  ['phone', 'noticeNo', 'noticeDate', 'sigName', 'sigDesig', 'address'].forEach((k) => assert.strictEqual(f[k], '', k));
  const old = Docs.defaults(d);
  ['phone', 'noticeNo', 'obsNo', 'sigDesig'].forEach((k) => assert.strictEqual(old[k], '', k));
  const v = Docs.noticeDefaults(Docs.collect([model(ITEMS, { valuation: true })], { only, importer: ALPHA }));
  assert.strictEqual(v.issueType, 'valuation');
  assert.strictEqual(v.ground, 'non-application of relevant Valuation Ruling');
  const x = Docs.noticeDefaults(Docs.collect([model(ITEMS, { exemption: true })], { only, importer: ALPHA }));
  assert.strictEqual(x.ground, 'inadmissible exemption of {EX_REF}');
});

const FORM = {
  importer: 'ALPHA TEST TRADERS', ntn: '1234567', address: 'Plot 1, Test Road,\nKarachi', issueType: 'classification', ground: 'mis-classification',
  goods: 'Test pump sets', declPct: '8479.2000', correctPct: '8419.8990', phone: '021-0000000', noticeNo: 'C. No. PCA/11/2026/Audit-22', noticeDate: '2026-12-21',
  sigName: 'Test Officer', sigDesig: 'Deputy Director', docsList: Docs.DOCS_26A
};

test('classification notice: the approved paragraphs, with the total short payment in para 03', () => {
  const d = Docs.collect([M], { only, importer: ALPHA });
  const N = Docs.noticeParts(d, FORM);
  const p = N.paras.map(text);
  assert.strictEqual(p[0], 'Whereas, during scrutiny of import transactions conducted in terms of section 26A & section 155M of the Customs Act, 1969 read with SRO 1655(I)/2025 dated 30-08-2025, certain import consignments cleared by your firm have been selected for post-clearance audit, prima facie, on account of mis-classification.');
  assert.strictEqual(p[1], 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported "Test pump sets", which were declared and cleared under PCT Code 8479.2000 at the time of import, as reflected from the available documents and preliminary examination, prima facie appear to merit classification under PCT Code 8419.8990 other than the one declared by you, attracting higher rate of customs duties and allied taxes.');
  assert.strictEqual(p[2], 'Accordingly based on scrutiny, the Directorate of PCA-IA is of the opinion that the subject goods have been misclassified at the time of clearance, resulting in short payment of duty/taxes amounting to approximately Rs. ' + Docs.fmtAmt(d.total.ev) + '/-. However, before finalization of the issue your version is to be incorporated.');
  assert.match(p[3], /^In view of the above, you are hereby advised to share all documents pertaining to the enclosed list of GDs including copies of invoices, LC\/Bank contract, Product Brochure\/Catalogue and all other relevant documents\. You are also afforded/);
  assert.strictEqual(text(N.cno), 'C. No. PCA/11/2026/Audit-22', 'C. No. typed with "C. No." in front is not doubled');
  assert.strictEqual(text(N.date), '21.12.2026');
  assert.strictEqual(text(N.to), 'M/s ALPHA TEST TRADERS (NTN No. 1234567),');
  assert.deepStrictEqual(N.address.map(text), ['Plot 1, Test Road,', 'Karachi.']);
});

test('the Annexure: one row per item, the GD number repeated, with the assessed PCT and the assessed import value', () => {
  const d = Docs.collect([M], { only, importer: ALPHA });
  assert.deepStrictEqual(Docs.annexRows(d), [
    { gd: 'KAPE-HC-1001-10-03-2024', desc: 'TEST PUMP SET', pct: '8479.2000', value: 1000000 },
    { gd: 'KAPE-HC-1001-10-03-2024', desc: 'TEST PUMP SPARES', pct: '8479.9090', value: 200000 },
    { gd: 'KAPE-HC-1002-12-03-2024', desc: 'TEST PUMP SET', pct: '8479.2000', value: 500000 }
  ]);
  // the assessed PCT, not the declared one
  const M2 = model([item('KAPE-HC-2001-01-04-2024', 'ALPHA TEST TRADERS', '1234567', 'TEST ITEM', '8419.8990', '8479.2000', 100, [5, 10], [18, 19])], { classification: true });
  const d2 = Docs.collect([M2], { importer: ALPHA });
  assert.strictEqual(Docs.annexRows(d2)[0].pct, '8419.8990');
});

test('a single GD: the first paragraph and para 04 name the GD', () => {
  const acc = new Set(['KAPE-HC-1002-12-03-2024']);
  const d = Docs.collect([M], { only: (gd) => acc.has(Docs.gdKey(gd)), importer: ALPHA });
  const p = Docs.noticeParts(d, FORM).paras.map(text);
  assert.match(p[0], /30-08-2025, an import consignment vide no\. KAPE-HC-1002-12-03-2024 cleared by your firm has been selected for post-clearance audit, prima facie, on account of mis-classification\.$/);
  assert.match(p[3], /pertaining to the GD No\. KAPE-HC-1002-12-03-2024 including copies of/);
});

test('valuation ruling and exemption cases: Ali\'s ground, reason and para 03, the ruling and exemption flagged yellow', () => {
  const d = Docs.collect([model(ITEMS, { valuation: true })], { only, importer: ALPHA });
  const fv = Object.assign({}, FORM, Docs.noticeDefaults(d), { goods: 'Test pump sets', vrRef: 'No. 2035/2026 dated 05.11.2025' });
  const v = Docs.noticeParts(d, fv).paras.map(text);
  assert.match(v[0], /on account of non-application of relevant Valuation Ruling\.$/);
  assert.match(v[1], /declared and cleared under PCT Code 8479\.2000 and 8479\.9090 without the application of the relevant Valuation Ruling #No\. 2035\/2026 dated 05\.11\.2025\.$/);
  assert.strictEqual(v[2], 'Accordingly based on scrutiny, the Directorate of PCA-IA is of the opinion that the clearance of the subject goods has resulted in short payment of the legitimate duty and taxes due to the national exchequer. However, before finalization of the issue your version is to be incorporated.');
  assert.match(Docs.noticeParts(d, Object.assign({}, fv, { vrRef: '' })).paras.map(text)[1], /relevant Valuation Ruling #\[Valuation Ruling No\. and date\]\.$/);
  const fe = Object.assign({}, FORM, { issueType: 'exemption', ground: 'inadmissible exemption of {EX_REF}', exRef: '' });
  const e = Docs.noticeParts(d, fe).paras.map(text);
  assert.match(e[0], /on account of inadmissible exemption of #\[exemption, SRO or Schedule and serial\]\.$/);
  assert.match(e[1], /with inadmissible benefit of #\[exemption, SRO or Schedule and serial\]\.$/);
  assert.doesNotMatch(e[2], /misclassified/);
  const e2 = Docs.noticeParts(d, Object.assign({}, fe, { exRef: 'Sixth Schedule, serial 19' })).paras.map(text);
  assert.match(e2[0], /on account of inadmissible exemption of #Sixth Schedule, serial 19\.$/);
  const o = Docs.noticeParts(d, Object.assign({}, FORM, { issueType: 'gst' })).paras.map(text);
  assert.strictEqual(o[1], '#[para 02: type it in the form]');
});

test('paras 02 and 03 typed by the officer replace the approved wording, with the fields filled in', () => {
  const d = Docs.collect([M], { only, importer: ALPHA });
  const p = Docs.noticeParts(d, Object.assign({}, FORM, { n02: 'And whereas, you imported "{GOODS}"\nunder {DECL_PCT}.', n03: 'Short payment Rs. {AMOUNT}/-.' })).paras.map(text);
  assert.strictEqual(p[1], 'And whereas, you imported "Test pump sets" under 8479.2000.');
  assert.strictEqual(p[2], 'Short payment Rs. ' + Docs.fmtAmt(d.total.ev) + '/-.');
});

test('what is not typed is a yellow placeholder, never a value of the tool\'s own', () => {
  const d = Docs.collect([M], { only, importer: ALPHA });
  const N = Docs.noticeParts(d, { importer: 'ALPHA TEST TRADERS', issueType: 'classification' });
  assert.strictEqual(text(N.phone), 'Tel: #[office phone]');
  assert.strictEqual(text(N.cno), 'C. No. #[C. No.]');
  assert.strictEqual(text(N.date), '#[date]');
  assert.strictEqual(text(N.to), 'M/s ALPHA TEST TRADERS (NTN No. #[NTN]),');
  assert.deepStrictEqual(N.address.map(text), ['#[address].']);
  assert.strictEqual(text(N.signer), '(#[name])');
  assert.strictEqual(text(N.desig), '#[designation]');
  assert.match(text(N.paras[1]), /you imported "#\[goods\]", which were declared and cleared under PCT Code #\[declared PCT\]/);
  assert.match(text(N.paras[3]), /including copies of invoices, LC\/Bank contract, Product Brochure\/Catalogue and all other relevant documents\./, 'documents list falls back to Ali\'s list');
});

test('the Word file: A4, the approved subject, the 5-column Annexure with total, yellow placeholders, none of the old wording', () => {
  const d = Docs.collect([M], { only, importer: ALPHA });
  const xml = documentXml(Docs.notice(d, Object.assign({}, FORM, { phone: '' })));
  assert.ok(xml.length > 1000);
  assert.match(xml, /<w:pgSz w:w="11906" w:h="16838"\/>/);
  assert.match(xml, /NOTICE U\/S 26A OF THE CUSTOMS ACT, 1969\./);
  assert.match(xml, /<w:highlight w:val="yellow"\/>[^]*?\[office phone\]/);
  ['Sr.', 'GD No', 'Goods Description', 'PCT Code', 'Import Value (PKR)'].forEach((h) => assert.ok(xml.includes('>' + h + '<'), h));
  assert.ok(xml.includes('>1,700,000<'), 'Annexure total of the assessed values');
  ['26A&amp; section', 'Assistant Director', 'Please refer to the subject cited above', 'misclassification', 'Ph: ', 'Annexure to Notice'].forEach((t) => assert.ok(!xml.includes(t), t));
  assert.strictEqual(Docs.BUILDERS.notice.build, Docs.notice);
});

test('the record kept for later stages: C. No., date, GD list and each duty and tax per GD with its rates', () => {
  const d = Docs.collect([M], { only, importer: ALPHA });
  const r = Docs.noticeRecord(d, FORM, '2026-12-21T05:00:00.000Z');
  assert.strictEqual(r.cno, 'PCA/11/2026/Audit-22');
  assert.strictEqual(r.date, '2026-12-21');
  assert.deepStrictEqual(r.heads, ['CD', 'ST']);
  assert.deepStrictEqual(r.gds.map((g) => g.gd), ['KAPE-HC-1001-10-03-2024', 'KAPE-HC-1002-12-03-2024']);
  assert.deepStrictEqual(r.gds[0].lev.CD, { paid: 60000, pay: 120000, diff: 60000, rate: '5', auditedRate: '10' });
  assert.strictEqual(r.gds[0].ev, 60000 + 10800);
  assert.strictEqual(r.total.ev, r.gds.reduce((a, g) => a + g.ev, 0));
  assert.strictEqual(r.total.value, 1700000);
  assert.match(r.text.p03, /approximately Rs\. 100,300\/-/);
});

test('saved notices: kept with the audit, made again with the same C. No. replaces, every one in the log', () => {
  const s = Dec.emptyState();
  assert.deepStrictEqual(s.notices, []);
  const d = Docs.collect([M], { only, importer: ALPHA });
  const a = Dec.recordNotice(s, Docs.noticeRecord(d, FORM, '2026-12-21T05:00:00.000Z'), { by: 'Test Officer' });
  assert.ok(a.ok); assert.strictEqual(a.replaced, false);
  const b = Dec.recordNotice(s, Docs.noticeRecord(d, Object.assign({}, FORM, { noticeNo: 'pca/11/2026/audit-22' }), '2026-12-21T06:00:00.000Z'), { by: 'Test Officer' });
  assert.strictEqual(b.replaced, true);
  const c = Dec.recordNotice(s, Docs.noticeRecord(d, Object.assign({}, FORM, { noticeNo: 'PCA/12/2026/Audit-23' })), { by: 'Test Officer' });
  assert.strictEqual(c.replaced, false);
  assert.strictEqual(s.notices.length, 2);
  assert.strictEqual(s.log.filter((e) => e.type === 'notice').length, 3);
  assert.match(Dec.describe(s.log[1]), /^Notice u\/s 26A made again: C\. No\. pca\/11\/2026\/audit-22 dated 2026-12-21, ALPHA TEST TRADERS, 2 GD\(s\), short payment Rs 100,300$/);
  // saved and read back (autosave and the .yusr file)
  const back = Dec.normalize(JSON.parse(JSON.stringify(s)));
  assert.strictEqual(back.notices.length, 2);
  assert.strictEqual(back.log.length, 3);
  assert.deepStrictEqual(back.notices[0].gds[0].lev.ST, s.notices[0].gds[0].lev.ST);
  assert.deepStrictEqual(Dec.normalize({ findings: {}, log: [] }).notices, [], 'older saves open with no notices');
  const csv = Dec.logToCsv(s).split('\r\n');
  assert.match(csv[1], /^2026-12-21 05:00:00 UTC,Test Officer,Notice u\/s 26A,,ALPHA TEST TRADERS,,,,,100300,,classification,2,/);
  assert.strictEqual(Dec.recordNotice(s, { gds: [] }, {}).ok, false);
});
