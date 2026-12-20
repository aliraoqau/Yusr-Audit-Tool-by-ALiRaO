/* Yusr Audit Tool: decision and change log.
 *
 * A finding is a GD where the audit worked out a difference (the GD-wise differential table).
 * The officer accepts, rejects or defers each finding with a reason. Every decision, and every
 * time the audit is worked out with different figures or settings, is written to a log that is
 * only ever added to. The log is saved with the audit (autosave and the .yusr project file);
 * nothing leaves the browser. Decisions do not change the audit figures.
 *
 * The officer's result on the conditions of each exemption claim (one per GD and claim, see
 * audit-exemptions.js) is kept here too, with its own lines in the same log, and so is the officer's result on
 * each item checked against the valuation rulings (one per GD item, see audit-valuation.js).
 *
 * The HS flags (see audit-hs.js) keep the officer's result on each group of items with different PCTs (hs, by group id),
 * with the correct PCT the officer set, and the word groups the officer kept (hsWords).
 * Each Notice u/s 26A made is kept here too (notices), with what the later stages reuse: C. No., date, GD list and the
 * paid, payable and difference of every duty and tax per GD (see AuditDocs.noticeRecord).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuditDecisions = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STATUSES = ['open', 'accepted', 'rejected', 'deferred'];
  const LABEL = { open: 'Open', accepted: 'Accepted', rejected: 'Rejected', deferred: 'Deferred' };
  // the amount is compared to the rupee, as the GD-wise tables are
  const CHANGED_BY = 1;
  // the officer's result on the conditions of an exemption claim
  const EX_RESULTS = ['open', 'met', 'notmet', 'proof'];
  const EX_LABEL = { open: 'Not recorded', met: 'Conditions met', notmet: 'Conditions not met', proof: 'Not enough proof' };
  // the officer's result on an item checked against the valuation rulings
  const VR_RESULTS = ['open', 'applies', 'notapply'];
  const VR_LABEL = { open: 'Not recorded', applies: 'Ruling applies', notapply: 'Ruling does not apply' };
  // the officer's result on a group of items under different PCTs (HS flags)
  const HS_RESULTS = ['open', 'same', 'different'];
  const HS_LABEL = { open: 'Not recorded', same: 'Same goods: one PCT is correct', different: 'Not the same goods, or every PCT is right' };
  const RULING_LABEL = { open: 'Not recorded', same: 'The ruling covers these goods', different: 'The ruling does not cover these goods' };
  const hsLabel = (e) => (e.kind === 'ruling' ? RULING_LABEL : HS_LABEL);
  const isPct = (v) => /^\d{4}\.\d{4}$/.test(String(v == null ? '' : v).trim());

  const txt = (v) => (v == null ? '' : String(v).trim());
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

  function emptyState() { return { findings: {}, exemptions: {}, valuation: {}, hs: {}, hsWords: [], notices: [], log: [] }; }

  // the same GD written with other spacing or case is the same finding
  function gdKey(gd) { return txt(gd).replace(/\s+/g, ' ').toUpperCase(); }

  // a state read back from a saved audit or a .yusr file: keep only what is understood
  function normalize(s) {
    const out = emptyState();
    if (!s || typeof s !== 'object') return out;
    const f = s.findings && typeof s.findings === 'object' ? s.findings : {};
    Object.keys(f).forEach((k) => {
      const d = f[k];
      if (!d || STATUSES.indexOf(d.status) < 0) return;
      out.findings[k] = { gd: txt(d.gd), importer: txt(d.importer), status: d.status, reason: txt(d.reason), by: txt(d.by), at: txt(d.at), ev: num(d.ev) };
    });
    const x = s.exemptions && typeof s.exemptions === 'object' ? s.exemptions : {};
    Object.keys(x).forEach((k) => {
      const d = x[k];
      if (!d || EX_RESULTS.indexOf(d.result) < 0) return;
      out.exemptions[k] = { gd: txt(d.gd), importer: txt(d.importer), claim: txt(d.claim), result: d.result, note: txt(d.note), by: txt(d.by), at: txt(d.at) };
    });
    const v = s.valuation && typeof s.valuation === 'object' ? s.valuation : {};
    Object.keys(v).forEach((k) => {
      const d = v[k];
      if (!d || VR_RESULTS.indexOf(d.result) < 0) return;
      out.valuation[k] = { gd: txt(d.gd), importer: txt(d.importer), item: txt(d.item), result: d.result, row: txt(d.row), rowText: txt(d.rowText),
        value: typeof d.value === 'number' && Number.isFinite(d.value) && d.value > 0 ? d.value : null, note: txt(d.note), by: txt(d.by), at: txt(d.at) };
    });
    const h = s.hs && typeof s.hs === 'object' ? s.hs : {};
    Object.keys(h).forEach((k) => {
      const d = h[k];
      if (!d || HS_RESULTS.indexOf(d.result) < 0 || (d.result === 'same' && !isPct(d.pct))) return;
      out.hs[k] = { label: txt(d.label), kind: txt(d.kind), result: d.result, pct: d.result === 'same' ? txt(d.pct) : '', basis: txt(d.basis), note: txt(d.note), by: txt(d.by), at: txt(d.at) };
    });
    if (Array.isArray(s.hsWords)) {
      s.hsWords.forEach((w) => {
        if (!w || !txt(w.id) || !Array.isArray(w.words) || !w.words.length || out.hsWords.some((x) => x.id === txt(w.id))) return;
        out.hsWords.push({ id: txt(w.id), words: w.words.map(txt).filter(Boolean), by: txt(w.by), at: txt(w.at) });
      });
    }
    if (Array.isArray(s.notices)) {
      s.notices.forEach((n) => {
        if (!n || typeof n !== 'object' || !Array.isArray(n.gds)) return;
        out.notices.push(JSON.parse(JSON.stringify(n)));
      });
    }
    if (Array.isArray(s.log)) {
      s.log.forEach((e) => {
        if (!e || (e.type !== 'decision' && e.type !== 'audit' && e.type !== 'exemption' && e.type !== 'valuation' && e.type !== 'hs' && e.type !== 'hsgroup' && e.type !== 'notice')) return;
        out.log.push(Object.assign({}, e));
      });
    }
    return out;
  }

  // the findings of one worked-out audit: one per GD in the GD-wise differential table
  function findingsFromModel(model) {
    const rows = model && model.summary && model.summary.gdTable ? model.summary.gdTable.rows || [] : [];
    const seen = new Set(), out = [];
    rows.forEach((r) => {
      const key = gdKey(r.gd);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push({ key: key, gd: txt(r.gd), importer: txt(r.importer), ev: num(r.ev) });
    });
    return out;
  }

  function statusOf(state, key) { const d = state.findings[key]; return d ? d.status : 'open'; }

  /* Record one decision. f = { gd, importer, ev } (the finding as it stands now);
   * d = { to, reason, by, at, aspects }. Returns { ok, error, entry }. */
  function decide(state, f, d) {
    const key = gdKey(f && f.gd);
    const to = d && d.to, reason = txt(d && d.reason), by = txt(d && d.by);
    if (!key) return { ok: false, error: 'This finding has no GD number.' };
    if (STATUSES.indexOf(to) < 0) return { ok: false, error: 'Choose Accept, Reject, Defer or Open.' };
    if (!by) return { ok: false, error: 'Type your name first. It is written in the log with each decision.' };
    if (!reason) return { ok: false, error: 'Give a reason. It is written in the log with the decision.' };
    const old = state.findings[key], from = old ? old.status : 'open';
    if (from === to && (old ? old.reason : '') === reason) return { ok: false, error: 'Nothing has changed for GD ' + txt(f.gd) + '.' };
    const at = txt(d.at) || new Date().toISOString(), ev = num(f.ev);
    const entry = { type: 'decision', at: at, by: by, gd: txt(f.gd), importer: txt(f.importer), from: from, to: to,
      oldReason: old ? old.reason : '', reason: reason, ev: ev, aspects: txt(d.aspects) };
    state.findings[key] = { gd: txt(f.gd), importer: txt(f.importer), status: to, reason: reason, by: by, at: at, ev: ev };
    state.log.push(entry);
    return { ok: true, entry: entry };
  }

  // the same decision for several findings (one log line each); findings already at that status with that reason are skipped
  function decideMany(state, list, d) {
    let done = 0, first = '';
    for (const f of list) {
      const r = decide(state, f, d);
      if (r.ok) done++;
      else if (!first && !/^Nothing has changed/.test(r.error)) { first = r.error; break; }
    }
    return { done: done, error: first };
  }

  // the findings of the audit shown, each with its decision, and whether the amount moved since the decision
  function view(state, findings) {
    const here = new Set();
    const rows = findings.map((f) => {
      here.add(f.key);
      const d = state.findings[f.key];
      const status = d ? d.status : 'open';
      const changed = !!d && Math.abs(num(d.ev) - num(f.ev)) >= CHANGED_BY;
      return Object.assign({}, f, { status: status, reason: d ? d.reason : '', by: d ? d.by : '', at: d ? d.at : '', decidedEv: d ? d.ev : null, changed: changed });
    });
    const counts = { open: 0, accepted: 0, rejected: 0, deferred: 0, changed: 0 };
    rows.forEach((r) => { counts[r.status]++; if (r.changed) counts.changed++; });
    // decisions on GDs that are not in the audit shown (another subset, or other settings)
    const elsewhere = Object.keys(state.findings).filter((k) => !here.has(k) && state.findings[k].status !== 'open').length;
    return { rows: rows, counts: counts, elsewhere: elsewhere };
  }

  /* Record the officer's result on the conditions of one exemption claim.
   * g = { key, gd, importer, claim } (claim: the claim in plain words); d = { to, note, by, at }. Returns { ok, error, entry }. */
  function recordExemption(state, g, d) {
    if (!state.exemptions) state.exemptions = {};
    const key = txt(g && g.key), to = d && d.to, note = txt(d && d.note), by = txt(d && d.by);
    if (!key) return { ok: false, error: 'This claim has no key.' };
    if (EX_RESULTS.indexOf(to) < 0) return { ok: false, error: 'Choose a result for the conditions.' };
    if (!by) return { ok: false, error: 'Type your name first. It is written in the log with each result.' };
    if (!note) return { ok: false, error: 'Write what you checked (for example the document seen). It is written in the log.' };
    const old = state.exemptions[key], from = old ? old.result : 'open';
    if (from === to && (old ? old.note : '') === note) return { ok: false, error: 'Nothing has changed for this claim.' };
    const at = txt(d.at) || new Date().toISOString();
    const entry = { type: 'exemption', at: at, by: by, gd: txt(g.gd), importer: txt(g.importer), claim: txt(g.claim), key: key, from: from, to: to, oldReason: old ? old.note : '', reason: note };
    state.exemptions[key] = { gd: txt(g.gd), importer: txt(g.importer), claim: txt(g.claim), result: to, note: note, by: by, at: at };
    state.log.push(entry);
    return { ok: true, entry: entry };
  }

  /* Record the officer's result on one item checked against the valuation rulings.
   * g = { key, gd, importer, item } (item: the item in plain words); d = { to, row, rowText, value, note, by, at }.
   * to 'applies' needs the ruling row that applies (row, rowText); value is an optional US$ value to use instead of
   * the row's printed one (for example after an adjustment the ruling gives). Returns { ok, error, entry }. */
  function recordValuation(state, g, d) {
    if (!state.valuation) state.valuation = {};
    const key = txt(g && g.key), to = d && d.to, note = txt(d && d.note), by = txt(d && d.by);
    const row = to === 'applies' ? txt(d.row) : '', rowText = to === 'applies' ? txt(d.rowText) : '';
    let value = to === 'applies' && d.value != null && txt(d.value) !== '' ? Number(d.value) : null;
    if (!key) return { ok: false, error: 'This item has no key.' };
    if (VR_RESULTS.indexOf(to) < 0) return { ok: false, error: 'Choose a result for this item.' };
    if (to === 'applies' && !row) return { ok: false, error: 'Pick the ruling row that applies to these goods.' };
    if (value != null && !(Number.isFinite(value) && value > 0)) return { ok: false, error: 'The value to use must be a number above 0 (US$ per unit), or left blank to use the ruling value.' };
    if (!by) return { ok: false, error: 'Type your name first. It is written in the log with each result.' };
    if (!note) return { ok: false, error: 'Write what you checked (for example the invoice or the goods description). It is written in the log.' };
    const old = state.valuation[key], from = old ? old.result : 'open';
    if (old && from === to && old.note === note && old.row === row && old.value === value) return { ok: false, error: 'Nothing has changed for this item.' };
    if (!old && to === 'open') return { ok: false, error: 'Nothing has changed for this item.' };
    const at = txt(d.at) || new Date().toISOString();
    const entry = { type: 'valuation', at: at, by: by, gd: txt(g.gd), importer: txt(g.importer), item: txt(g.item), key: key, from: from, to: to,
      row: row, rowText: rowText, value: value, oldReason: old ? old.note : '', reason: note };
    state.valuation[key] = { gd: txt(g.gd), importer: txt(g.importer), item: txt(g.item), result: to, row: row, rowText: rowText, value: value, note: note, by: by, at: at };
    state.log.push(entry);
    return { ok: true, entry: entry };
  }

  /* Record the officer's result on one group of items under different PCTs (HS flags).
   * g = { id, label }; d = { to, pct, basis, note, by, at }. 'same' needs the correct PCT as 0000.0000. Returns { ok, error, entry }. */
  function recordHs(state, g, d) {
    if (!state.hs) state.hs = {};
    const key = txt(g && g.id), to = d && d.to, note = txt(d && d.note), by = txt(d && d.by);
    const pct = to === 'same' ? txt(d.pct) : '', basis = txt(d && d.basis), kind = txt(g && g.kind);
    if (!key) return { ok: false, error: 'This group has no key.' };
    if (HS_RESULTS.indexOf(to) < 0) return { ok: false, error: 'Choose a result for this group.' };
    if (to === 'same' && !isPct(pct)) return { ok: false, error: 'Type the correct PCT as eight digits, for example 8419.8990.' };
    if (!by) return { ok: false, error: 'Type your name first. It is written in the log with each result.' };
    if (!note) return { ok: false, error: 'Write what you checked (for example the invoice, catalogue or a ruling). It is written in the log.' };
    const old = state.hs[key], from = old ? old.result : 'open';
    if (old && from === to && old.note === note && old.pct === pct) return { ok: false, error: 'Nothing has changed for this group.' };
    if (!old && to === 'open') return { ok: false, error: 'Nothing has changed for this group.' };
    const at = txt(d.at) || new Date().toISOString();
    const entry = { type: 'hs', at: at, by: by, gd: '', importer: '', group: txt(g.label), kind: kind, key: key, from: from, to: to, pct: pct, oldPct: old ? old.pct : '', basis: basis,
      oldReason: old ? old.note : '', reason: note };
    state.hs[key] = { label: txt(g.label), kind: kind, result: to, pct: pct, basis: basis, note: note, by: by, at: at };
    state.log.push(entry);
    return { ok: true, entry: entry };
  }

  /* Keep (or drop) a word group the officer made for the HS flags. words = the words as matched (upper case). */
  function addHsWords(state, id, words, d) {
    if (!state.hsWords) state.hsWords = [];
    const by = txt(d && d.by), list = (words || []).map(txt).filter(Boolean);
    if (!txt(id) || !list.length) return { ok: false, error: 'Type at least one word of two letters or more.' };
    if (!by) return { ok: false, error: 'Type your name first. It is written in the log.' };
    if (state.hsWords.some((w) => w.id === txt(id))) return { ok: false, error: 'This word group is already kept.' };
    const at = txt(d && d.at) || new Date().toISOString();
    state.hsWords.push({ id: txt(id), words: list, by: by, at: at });
    const entry = { type: 'hsgroup', at: at, by: by, gd: '', importer: '', key: txt(id), group: list.join(' '), action: 'kept' };
    state.log.push(entry);
    return { ok: true, entry: entry };
  }
  function dropHsWords(state, id, d) {
    const by = txt(d && d.by), i = (state.hsWords || []).findIndex((w) => w.id === txt(id));
    if (i < 0) return { ok: false, error: 'This word group is not kept.' };
    if (!by) return { ok: false, error: 'Type your name first. It is written in the log.' };
    const w = state.hsWords.splice(i, 1)[0];
    const entry = { type: 'hsgroup', at: txt(d && d.at) || new Date().toISOString(), by: by, gd: '', importer: '', key: w.id, group: w.words.join(' '), action: 'dropped' };
    state.log.push(entry);
    return { ok: true, entry: entry };
  }

  /* Keep a Notice u/s 26A that was made (rec from AuditDocs.noticeRecord) for the later stages, and write a log line.
   * A notice made again with the same C. No. and importer replaces the earlier one (a notice with no C. No. yet
   * replaces the earlier one of that importer with no C. No.); the log keeps every line. Returns { ok, entry, replaced }. */
  function recordNotice(state, rec, d) {
    if (!state.notices) state.notices = [];
    if (!rec || !Array.isArray(rec.gds) || !rec.gds.length) return { ok: false, error: 'The notice has no GD.' };
    const by = txt(d && d.by), at = txt(rec.at) || txt(d && d.at) || new Date().toISOString();
    const same = (n) => txt(n.cno).toUpperCase() === txt(rec.cno).toUpperCase() && (txt(n.ntn) || txt(n.importer)).toUpperCase() === (txt(rec.ntn) || txt(rec.importer)).toUpperCase();
    const i = state.notices.findIndex(same);
    const keep = JSON.parse(JSON.stringify(Object.assign({}, rec, { at: at, by: by })));
    if (i >= 0) state.notices[i] = keep; else state.notices.push(keep);
    const entry = { type: 'notice', at: at, by: by, gd: rec.gds.length === 1 ? txt(rec.gds[0].gd) : '', importer: txt(rec.importer), cno: txt(rec.cno), date: txt(rec.date),
      gds: rec.gds.length, ev: num(rec.total && rec.total.ev), kind: txt(rec.type), replaced: i >= 0 };
    state.log.push(entry);
    return { ok: true, entry: entry, replaced: i >= 0 };
  }

  // small string hash, so a revision entry does not have to hold the whole setup
  function hash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  /* Note that the audit was worked out. r = { sig, at, by, aspects, items, paid, audited, evaded }.
   * A line is added only when the settings or the figures differ from the last time. */
  function noteRevision(state, r) {
    const sig = hash(txt(r.sig) + '|' + [num(r.paid), num(r.audited), num(r.evaded)].join('|'));
    let last = null;
    for (let i = state.log.length - 1; i >= 0; i--) if (state.log[i].type === 'audit') { last = state.log[i]; break; }
    if (last && last.sig === sig) return null;
    const entry = { type: 'audit', at: txt(r.at) || new Date().toISOString(), by: txt(r.by), sig: sig, aspects: txt(r.aspects), scope: txt(r.scope),
      items: num(r.items), paid: num(r.paid), audited: num(r.audited), evaded: num(r.evaded), prevEvaded: last ? last.evaded : null };
    state.log.push(entry);
    return entry;
  }

  const money = (n) => Math.round(num(n)).toLocaleString('en-US');

  // one line of plain words for a log entry
  function describe(e) {
    if (e.type === 'notice') {
      return 'Notice u/s 26A ' + (e.replaced ? 'made again' : 'made') + ': ' + (e.cno ? 'C. No. ' + e.cno : 'no C. No. yet') + (e.date ? ' dated ' + e.date : '') +
        (e.importer ? ', ' + e.importer : '') + ', ' + money(e.gds) + ' GD(s), short payment Rs ' + money(e.ev);
    }
    if (e.type === 'audit') {
      return 'Audit worked out: ' + (e.aspects || 'no aspect') + (e.scope ? ', ' + e.scope : '') + ', ' + money(e.items) + ' item(s), difference Rs ' + money(e.evaded) +
        (e.prevEvaded == null ? '' : ' (before: Rs ' + money(e.prevEvaded) + ')');
    }
    if (e.type === 'hs') {
      return 'HS flags, ' + (e.kind === 'ruling' ? e.group : 'group "' + e.group + '"') + ': ' + hsLabel(e)[e.from] + (e.oldPct ? ' (' + e.oldPct + ')' : '') + ' to ' + hsLabel(e)[e.to] + (e.pct ? ', correct PCT ' + e.pct : '') +
        (e.oldReason && e.oldReason !== e.reason ? ' (earlier note: ' + e.oldReason + ')' : '');
    }
    if (e.type === 'hsgroup') return 'HS flags: word group "' + e.group + '" ' + (e.action === 'dropped' ? 'dropped' : 'kept');
    if (e.type === 'valuation') {
      return 'GD ' + e.gd + (e.importer ? ' (' + e.importer + ')' : '') + ', valuation ruling, ' + e.item + ': ' + VR_LABEL[e.from] + ' to ' + VR_LABEL[e.to] +
        (e.rowText ? ' (' + e.rowText + (e.value ? '; value used US$ ' + e.value : '') + ')' : '') +
        (e.oldReason && e.oldReason !== e.reason ? ' (earlier note: ' + e.oldReason + ')' : '');
    }
    if (e.type === 'exemption') {
      return 'GD ' + e.gd + (e.importer ? ' (' + e.importer + ')' : '') + ', exemption ' + e.claim + ': ' + EX_LABEL[e.from] + ' to ' + EX_LABEL[e.to] +
        (e.oldReason && e.oldReason !== e.reason ? ' (earlier note: ' + e.oldReason + ')' : '');
    }
    return 'GD ' + e.gd + (e.importer ? ' (' + e.importer + ')' : '') + ': ' + LABEL[e.from] + ' to ' + LABEL[e.to] + ', difference Rs ' + money(e.ev) +
      (e.oldReason && e.oldReason !== e.reason ? ' (earlier reason: ' + e.oldReason + ')' : '');
  }

  // opts.time(iso) writes a date and time (the page passes one in local time); the default is UTC
  function logToCsv(state, opts) {
    const time = opts && typeof opts.time === 'function' ? opts.time : (iso) => (iso ? iso.replace('T', ' ').replace(/\.\d+Z$|Z$/, ' UTC') : '');
    const q = (v) => { const t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const lines = [['Date and time', 'By', 'Type', 'GD number', 'Importer', 'From', 'To', 'Reason', 'Earlier reason', 'Difference (Rs)', 'Before (Rs)', 'Audit aspects', 'Items', 'Details'].join(',')];
    state.log.forEach((e) => {
      const at = time(e.at);
      if (e.type === 'hs') {
        lines.push([at, e.by, 'HS flags', '', '', hsLabel(e)[e.from] + (e.oldPct ? ' (' + e.oldPct + ')' : ''), hsLabel(e)[e.to] + (e.pct ? ' (' + e.pct + ')' : ''), e.reason, e.oldReason, '', '', '', '', (e.kind === 'ruling' ? '' : 'Group: ') + e.group].map(q).join(','));
      } else if (e.type === 'hsgroup') {
        lines.push([at, e.by, 'HS flags', '', '', '', '', '', '', '', '', '', '', describe(e)].map(q).join(','));
      } else if (e.type === 'notice') {
        lines.push([at, e.by, 'Notice u/s 26A', e.gd, e.importer, '', '', '', '', Math.round(num(e.ev)), '', e.kind, e.gds, describe(e)].map(q).join(','));
      } else if (e.type === 'valuation') {
        lines.push([at, e.by, 'Valuation ruling', e.gd, e.importer, VR_LABEL[e.from], VR_LABEL[e.to], e.reason, e.oldReason, '', '', '', '',
          e.item + (e.rowText ? '; ' + e.rowText : '') + (e.value ? '; value used US$ ' + e.value : '')].map(q).join(','));
      } else if (e.type === 'exemption') {
        lines.push([at, e.by, 'Exemption conditions', e.gd, e.importer, EX_LABEL[e.from], EX_LABEL[e.to], e.reason, e.oldReason, '', '', '', '', e.claim].map(q).join(','));
      } else if (e.type === 'audit') {
        lines.push([at, e.by, 'Audit worked out', '', '', '', '', '', '', Math.round(num(e.evaded)), e.prevEvaded == null ? '' : Math.round(num(e.prevEvaded)), e.aspects, e.items, e.scope].map(q).join(','));
      } else {
        lines.push([at, e.by, 'Decision', e.gd, e.importer, LABEL[e.from], LABEL[e.to], e.reason, e.oldReason, Math.round(num(e.ev)), '', e.aspects, '', ''].map(q).join(','));
      }
    });
    return lines.join('\r\n') + '\r\n';
  }

  return { STATUSES, LABEL, EX_RESULTS, EX_LABEL, VR_RESULTS, VR_LABEL, HS_RESULTS, HS_LABEL, recordExemption, recordValuation, recordHs, addHsWords, dropHsWords, recordNotice, emptyState, gdKey, normalize, findingsFromModel, statusOf, decide, decideMany, view, noteRevision, describe, logToCsv, hash };
});
