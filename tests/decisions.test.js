// Tests for the decision and change log in audit-decisions.js. Run from the repository folder with:  node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const D = require('../audit-decisions.js');

// the shape the engine gives: model.summary.gdTable.rows, one per GD with a difference
const model = (rows) => ({ summary: { gdTable: { heads: ['CD'], rows: rows.map(([gd, importer, ev]) => ({ gd, importer, ev })) } } });
const M = model([['KAPE-HC-1001-10-03-2024', 'ABC TRADERS', 5000], ['KAPE-HC-1002-11-03-2024', 'ABC TRADERS', 1200], ['KAPE-HC-1003-12-03-2024', 'XYZ LTD', -300]]);
const who = { by: 'Muhammad Ali', aspects: 'Valuation' };

test('findings are the GDs of the GD-wise table, one each', () => {
  const f = D.findingsFromModel(model([['kape-hc-1', 'A', 10], ['KAPE-HC-1 ', 'A', 10], ['KAPE-HC-2', 'B', 20]]));
  assert.deepStrictEqual(f.map((x) => x.key), ['KAPE-HC-1', 'KAPE-HC-2']);
  assert.deepStrictEqual(D.findingsFromModel({ summary: null }), []);
});

test('every finding starts open', () => {
  const s = D.emptyState(), v = D.view(s, D.findingsFromModel(M));
  assert.deepStrictEqual(v.counts, { open: 3, accepted: 0, rejected: 0, deferred: 0, changed: 0 });
});

test('a decision needs a name and a reason', () => {
  const s = D.emptyState(), f = D.findingsFromModel(M)[0];
  assert.match(D.decide(s, f, { to: 'accepted', reason: 'Invoice checked', by: '' }).error, /name/);
  assert.match(D.decide(s, f, { to: 'accepted', reason: '  ', by: 'Ali' }).error, /reason/);
  assert.match(D.decide(s, f, { to: 'approved', reason: 'x', by: 'Ali' }).error, /Choose/);
  assert.strictEqual(s.log.length, 0);
  assert.deepStrictEqual(s.findings, {});
});

test('accept, then change to deferred: two log lines, the old status and reason kept', () => {
  const s = D.emptyState(), f = D.findingsFromModel(M)[0];
  const a = D.decide(s, f, Object.assign({ to: 'accepted', reason: 'Price below the valuation ruling', at: '2026-12-20T10:00:00.000Z' }, who));
  assert.ok(a.ok);
  const b = D.decide(s, f, Object.assign({ to: 'deferred', reason: 'Waiting for the bank documents', at: '2026-12-20T11:00:00.000Z' }, who));
  assert.ok(b.ok);
  assert.strictEqual(s.log.length, 2);
  assert.deepStrictEqual([s.log[1].from, s.log[1].to, s.log[1].oldReason], ['accepted', 'deferred', 'Price below the valuation ruling']);
  assert.strictEqual(s.log[0].ev, 5000);
  assert.strictEqual(s.log[0].by, 'Muhammad Ali');
  assert.strictEqual(D.statusOf(s, f.key), 'deferred');
  // the first line is not changed by the second decision
  assert.strictEqual(s.log[0].to, 'accepted');
  assert.strictEqual(s.log[0].at, '2026-12-20T10:00:00.000Z');
});

test('the same decision and reason again is not logged twice', () => {
  const s = D.emptyState(), f = D.findingsFromModel(M)[1];
  D.decide(s, f, Object.assign({ to: 'rejected', reason: 'Goods are raw material' }, who));
  const r = D.decide(s, f, Object.assign({ to: 'rejected', reason: 'Goods are raw material' }, who));
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /Nothing has changed/);
  assert.strictEqual(s.log.length, 1);
  // a new reason with the same status is a change
  assert.ok(D.decide(s, f, Object.assign({ to: 'rejected', reason: 'Goods are raw material, SRO conditions met' }, who)).ok);
  assert.strictEqual(s.log.length, 2);
});

test('a decided finding whose difference moved is marked, decisions elsewhere are counted', () => {
  const s = D.emptyState();
  D.decide(s, D.findingsFromModel(M)[0], Object.assign({ to: 'accepted', reason: 'ok' }, who));
  D.decide(s, { gd: 'KAPE-HC-9999-01-01-2024', importer: 'OTHER', ev: 10 }, Object.assign({ to: 'deferred', reason: 'other year' }, who));
  const after = model([['KAPE-HC-1001-10-03-2024', 'ABC TRADERS', 7000], ['KAPE-HC-1002-11-03-2024', 'ABC TRADERS', 1200]]);
  const v = D.view(s, D.findingsFromModel(after));
  assert.strictEqual(v.rows[0].changed, true);
  assert.strictEqual(v.rows[0].decidedEv, 5000);
  assert.strictEqual(v.rows[1].changed, false);
  assert.strictEqual(v.counts.changed, 1);
  assert.strictEqual(v.elsewhere, 1);
});

test('one decision for many findings gives one log line each and skips those already set', () => {
  const s = D.emptyState(), all = D.findingsFromModel(M);
  D.decide(s, all[2], Object.assign({ to: 'accepted', reason: 'Checked' }, who));
  const r = D.decideMany(s, all, Object.assign({ to: 'accepted', reason: 'Checked' }, who));
  assert.deepStrictEqual(r, { done: 2, error: '' });
  assert.strictEqual(s.log.length, 3);
  assert.match(D.decideMany(D.emptyState(), all, { to: 'accepted', reason: '', by: 'Ali' }).error, /reason/);
});

test('working out the audit is logged only when the settings or figures change', () => {
  const s = D.emptyState();
  const r1 = { sig: 'setup-A', by: 'Ali', aspects: 'Valuation', items: 120, paid: 1000, audited: 1500, evaded: 500 };
  assert.ok(D.noteRevision(s, r1));
  assert.strictEqual(D.noteRevision(s, r1), null);
  const e = D.noteRevision(s, Object.assign({}, r1, { audited: 1700, evaded: 700 }));
  assert.strictEqual(e.prevEvaded, 500);
  assert.match(D.describe(e), /difference Rs 700 \(before: Rs 500\)/);
  // a decision in between does not hide the last audit line
  D.decide(s, D.findingsFromModel(M)[0], Object.assign({ to: 'accepted', reason: 'ok' }, who));
  assert.strictEqual(D.noteRevision(s, Object.assign({}, r1, { audited: 1700, evaded: 700 })), null);
  assert.strictEqual(s.log.filter((x) => x.type === 'audit').length, 2);
});

test('the log survives a save and reload (JSON) and odd data is dropped', () => {
  const s = D.emptyState();
  D.decide(s, D.findingsFromModel(M)[0], Object.assign({ to: 'rejected', reason: 'Exemption valid' }, who));
  D.noteRevision(s, { sig: 'x', evaded: 1 });
  const back = D.normalize(JSON.parse(JSON.stringify(s)));
  assert.deepStrictEqual(back, s);
  const bad = D.normalize({ findings: { A: { status: 'approved' }, B: null }, log: [{ type: 'hack' }, null, 'x'] });
  assert.deepStrictEqual(bad, D.emptyState());
  assert.deepStrictEqual(D.normalize(undefined), D.emptyState());
});

test('the CSV has one line per log entry, with commas and quotes escaped', () => {
  const s = D.emptyState();
  D.noteRevision(s, { sig: 'x', aspects: 'Valuation', items: 3, evaded: 6200, at: '2026-12-20T09:00:00.000Z', by: 'Ali' });
  D.decide(s, D.findingsFromModel(M)[0], Object.assign({ to: 'accepted', reason: 'Invoice "B-12", checked', at: '2026-12-20T10:00:00.000Z' }, who));
  const lines = D.logToCsv(s).trim().split('\r\n');
  assert.strictEqual(lines.length, 3);
  assert.match(lines[0], /^Date and time,By,Type,GD number/);
  assert.match(lines[1], /^2026-12-20 09:00:00 UTC,Ali,Audit worked out,/);
  assert.match(lines[2], /,Decision,KAPE-HC-1001-10-03-2024,ABC TRADERS,Open,Accepted,"Invoice ""B-12"", checked",,5000,/);
  const local = D.logToCsv(s, { time: () => 'LOCAL' }).split('\r\n')[1];
  assert.match(local, /^LOCAL,/);
});
