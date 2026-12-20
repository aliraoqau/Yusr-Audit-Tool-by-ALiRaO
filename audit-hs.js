/* Yusr Audit Tool: HS flags (likely misclassification).
 *
 * Two flags, worked out from the uploaded file only:
 *  1. The same goods under different PCTs. Items are put together in two ways, and a group is flagged
 *     when its items were cleared under more than one PCT:
 *       - automatically, when their item descriptions are the same word for word once case, spaces and
 *         punctuation are set aside ("COMPLETE SET, OF MACHINERY" = "complete set of machinery");
 *       - by the officer, who types words (for example "solvent extraction plant") and keeps the items
 *         whose description has every word as a group. A word matches a word that starts with it,
 *         so "boiler" also finds "boilers".
 *     Whether the goods of a group really are the same goods, and which PCT is right, is always the
 *     officer's to say: the tool never picks a PCT. Once the officer records the correct PCT, every item
 *     of the group under another PCT is counted as "under another PCT" on the findings card.
 *  2. A Classification Committee ruling of the Yusr Classification Library (cl-data.js, built by
 *     tools/build-cl-data.js) is shown beside the items whose description has every word of the ruling's
 *     title (the goods named before its PCT; small joining words such as "and", "of", "with" are not needed).
 *     The ruling's PCT is the one in its file name (Ali, 20 Dec 2026: the PCT the Committee decided, binding
 *     until rescinded). The officer confirms whether the ruling covers the goods; only then do items under
 *     another PCT count. A ruling whose file name gives no single 8-digit PCT is "To check": read the PDF.
 *     A ruling binds GDs cleared after its date; for GDs cleared before it, it is supporting evidence or an
 *     argument for the classification discrepancy only (Ali, 20 Dec 2026). The GD date is compared with the
 *     ruling's issue date where the library holds it; where it does not (date unclear in the PDF), only the year
 *     is known, so a GD in that same year is marked "date to check in the PDF", never taken as before or after.
 *     A GD dated on the ruling's own date is marked to check too.
 *     WCO classification opinions are listed for the 6-digit subheadings in the file, as reading only.
 *     Ali's Explanatory Notes (en-data.js, built by tools/build-en-data.js) are shown beside each group for the heading
 *     of each PCT in it, the ruling's PCT and the PCT the officer records, as reading only; they never flag an item.
 *  3. The HS code changed at assessment: the declared and the assessed HS code of an item differ.
 *     This is shown as information only.
 * The PCT compared is the assessed HS code by default; the officer can compare the declared one instead.
 * Only GDs dated 1 July 2022 (FY 2022-23) or later are looked at. Nothing leaves the browser.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./audit-core.js'));
  else root.AuditHS = factory(root.AuditCore);
})(typeof self !== 'undefined' ? self : this, function (AuditCore) {
  'use strict';

  // audits cover clearance data from FY 2022-23 onwards (Ali, 20 Dec 2026)
  const FROM_DAY = '2022-07-01';
  const BASIS_LABEL = { assessed: 'assessed HS code', declared: 'declared HS code', hs: 'HS code' };
  const OFFICER = ['open', 'same', 'different'];
  const OFFICER_LABEL = { open: 'Not recorded', same: 'Same goods: one PCT is correct', different: 'Not the same goods, or every PCT is right' };
  const RULING_LABEL = { open: 'Not recorded', same: 'The ruling covers these goods', different: 'The ruling does not cover these goods' };
  const FINAL_LABEL = { misclass: 'Under another PCT', flag: 'Different PCTs', clear: 'No misclassification', single: 'One PCT only' };
  const RULING_FINAL = { misclass: 'Under another PCT', flag: 'Ruling gives another PCT', check: 'To check', clear: 'No misclassification', single: 'Under the ruling\'s PCT' };
  // a GD against the date of a ruling (the library keeps the year only)
  const TIME_LABEL = { after: 'After the ruling: binding', before: 'Before the ruling: supporting evidence only', year: 'In the ruling\'s year: date to check in the PDF',
    sameday: 'Same day as the ruling: to check', nodate: 'GD date not read: to check', unknown: 'Ruling year not known: to check' };
  function rulingTime(it, ruling) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(txt(ruling && ruling.date)) ? txt(ruling.date) : '';
    const y = d ? d.slice(0, 4) : /^\d{4}$/.test(txt(ruling && ruling.year)) ? txt(ruling.year) : '';
    if (!y) return 'unknown';
    if (!it.day) return 'nodate';
    if (d) return it.day < d ? 'before' : it.day > d ? 'after' : 'sameday';
    const gy = it.day.slice(0, 4);
    return gy < y ? 'before' : gy > y ? 'after' : 'year';
  }
  // joining words a ruling's title may have that an item description need not
  const JOINING = ['AND', 'OF', 'FOR', 'WITH', 'THE', 'IN', 'ON', 'TO', 'BY', 'OR'];
  const MIN_WORD = 2;

  const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
  const norm = AuditCore.norm;
  const gdKey = (gd) => txt(gd).toUpperCase();
  const dmy = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) : d || '');
  const isPct = (v) => /^\d{4}\.\d{4}$/.test(txt(v));

  // a description written the same way whatever its case, spaces and punctuation
  function descKey(s) { return txt(s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
  // the words an officer typed, as the tool matches them (each at least two letters or digits)
  function wordsOf(s) { return [...new Set(descKey(s).split(' ').filter((w) => w.length >= MIN_WORD))]; }
  function hasWords(key, words) {
    if (!words.length) return false;
    const mine = key.split(' ');
    return words.every((w) => mine.some((m) => m.indexOf(w) === 0));
  }
  const wordsId = (words) => 'words:' + words.slice().sort().join(' ');

  /* ---------- the classification library ---------- */

  function prepareCl(raw) {
    if (!raw || raw.format !== 'yusr-cl-data' || !Array.isArray(raw.pakistan)) return null;
    const pk = raw.pakistan.map((r) => {
      const codes = (r.codes || []).map(txt);
      const pct = codes.length === 1 && isPct(codes[0]) ? codes[0] : '';
      return Object.assign({}, r, { words: wordsOf(r.goods).filter((w) => JOINING.indexOf(w) < 0), pct: pct });
    });
    const by6 = new Map();
    (raw.wco || []).forEach((w) => { if (!by6.has(w.code)) by6.set(w.code, []); by6.get(w.code).push(w); });
    return { built: raw.built || '', from: raw.from || '', pk: pk, wco: (raw.wco || []).length, by6: by6, unclear: pk.filter((r) => !r.pct) };
  }
  /* ---------- Ali's Explanatory Notes (reading only) ----------
   * en-data.js (built by tools/build-en-data.js from the HS-Code-Pakistan-Explanatory-Notes repository) holds the note
   * of every heading of the chapters Ali has finished. A PCT is linked to the note of its heading (8419.8990 -> 84.19).
   * The notes are for reading beside a group: no item is ever flagged from them. A heading whose chapter is not in the
   * notes yet shows "No note yet"; nothing is guessed in its place. */
  function prepareEn(raw) {
    if (!raw || raw.format !== 'yusr-en-data' || !raw.headings || !raw.chapters) return null;
    return { built: raw.built || '', from: raw.from || '', chapters: raw.chapters, sections: raw.sections || {}, headings: raw.headings,
      chapterList: Object.keys(raw.chapters).sort(), count: Object.keys(raw.headings).length };
  }
  // the 4-digit heading of a PCT or code ("8419.8990" -> "84.19"); '' when it has fewer than four digits
  function headingOf(code) {
    const d = txt(code).replace(/[^0-9]/g, '');
    return d.length >= 4 ? d.slice(0, 2) + '.' + d.slice(2, 4) : '';
  }
  const EN_ROLE = { file: 'in the file', ruling: 'the ruling\'s PCT', set: 'the PCT you recorded' };
  /* The headings to read for a group: the PCTs of its items, the ruling's PCT and the correct PCT the officer recorded.
   * Returns [{ heading, ch, status: note | deleted | nochapter | noheading, title, pcts: [codes], roles: [file|ruling|set] }]. */
  function enFor(g, en) {
    const m = new Map();
    const add = (code, role) => {
      const h = headingOf(code); if (!h) return;
      const x = m.get(h) || { heading: h, ch: h.slice(0, 2), pcts: [], roles: [] };
      if (code && x.pcts.indexOf(code) < 0) x.pcts.push(code);
      if (x.roles.indexOf(role) < 0) x.roles.push(role);
      m.set(h, x);
    };
    (g.pcts || []).forEach((x) => { if (x.pct) add(x.pct, 'file'); });
    if (g.ruling) (g.ruling.codes || []).forEach((c) => add(txt(c), 'ruling'));
    if (g.officer === 'same' && g.officerPct) add(g.officerPct, 'set');
    return [...m.values()].sort((a, b) => a.heading.localeCompare(b.heading)).map((x) => {
      const n = en && en.headings[x.heading];
      x.status = !en || !en.chapters[x.ch] ? 'nochapter' : !n ? 'noheading' : n.deleted ? 'deleted' : 'note';
      x.title = n ? n.title : '';
      return x;
    });
  }
  const EN_STATUS = { note: '', deleted: 'Deleted heading', nochapter: 'No note yet', noheading: 'No note yet' };

  const rulingName = (r) => 'Classification ruling "' + r.title + '"' + (r.year ? ' (' + r.year + ')' : '');

  /* ---------- items in the file ---------- */

  function colsOf(result) {
    const nh = result.headers.map(norm);
    const ix = (names) => { for (const n of names) { const i = nh.indexOf(n); if (i >= 0) return i; } return -1; };
    return {
      assessed: ix(['assessedhscode']), declared: ix(['declaredhscode']), hs: ix(['hscode']),
      importer: ix(['importername']), item: ix(['itemid', 'itemno', 'itemnumber']), desc: ix(['itemdescription']), gd: result.positions.gd
    };
  }
  // the PCT columns the officer can compare by, first = the default
  function basesOf(cols) { return ['assessed', 'declared', 'hs'].filter((b) => cols[b] >= 0); }

  function daysOf(result) {
    const gdDay = (g) => { const m = String(g == null ? '' : g).match(/(\d{2})-(\d{2})-(\d{4})\s*$/); return m ? AuditCore.isoDay(m[1] + '-' + m[2] + '-' + m[3]) : ''; };
    return result.rows.map((row, i) => (result.gdDateFound ? AuditCore.isoDay(result.gdDates[i]) : '') || gdDay(row[result.positions.gd]));
  }

  function collect(result) {
    const C = colsOf(result), days = daysOf(result), bases = basesOf(C);
    const items = [];
    let before = 0, noDate = 0;
    const missing = [];
    if (!bases.length) missing.push('Assessed_Hs_Code (or Declared_Hs_Code)');
    if (C.desc < 0) missing.push('Item Description');
    result.rows.forEach((row, ri) => {
      const day = days[ri];
      if (day && day < FROM_DAY) { before++; return; }
      if (!day) noDate++;
      const hs = {};
      bases.forEach((b) => { hs[b] = AuditCore.normalizeHS(row[C[b]]) || ''; });
      const srcRow = result.srcRows ? result.srcRows[ri] : ri + 2;
      const desc = C.desc >= 0 ? txt(row[C.desc]) : '';
      const it = { ri: ri, row: srcRow, gd: txt(row[C.gd]), importer: C.importer >= 0 ? txt(row[C.importer]) : '', item: C.item >= 0 ? txt(row[C.item]) : '',
        day: day, hs: hs, desc: desc, descKey: descKey(desc) };
      it.gdKey = gdKey(it.gd);
      it.key = it.gdKey + '|row ' + srcRow;
      items.push(it);
    });
    return { cols: C, bases: bases, missing: missing, items: items, before: before, noDate: noDate };
  }

  /* ---------- groups ---------- */

  // the PCTs of a list of items, most items first
  function pctsOf(list, basis) {
    const m = new Map();
    list.forEach((it) => {
      const p = it.hs[basis] || '';
      const x = m.get(p) || { pct: p, items: [], gds: new Set(), importers: new Set() };
      x.items.push(it); x.gds.add(it.gdKey); if (it.importer) x.importers.add(it.importer);
      m.set(p, x);
    });
    return [...m.values()].sort((a, b) => b.items.length - a.items.length || a.pct.localeCompare(b.pct));
  }
  const pctLine = (x) => (x.pct || 'no readable PCT') + ' (' + x.items.length + ' item' + (x.items.length === 1 ? '' : 's') + ', ' + x.gds.size + ' GD' + (x.gds.size === 1 ? '' : 's') +
    ', ' + x.importers.size + ' importer' + (x.importers.size === 1 ? '' : 's') + ')';

  /* Work out every group. wordGroups = the officer's kept word groups [{ id, words }]; officer = state.hs (results by group id).
   * Returns { basis, groups, changed, items: per item key { groups, mis, open }, counts }. */
  function run(collected, basis, wordGroups, officer, cl) {
    if (collected.bases.indexOf(basis) < 0) basis = collected.bases[0] || '';
    const groups = [];
    const make = (id, kind, label, list, words, ruling) => {
      const pcts = basis ? pctsOf(list, basis) : [];
      const real = pcts.filter((x) => x.pct);
      const o = (officer && officer[id]) || null;
      const g = { id: id, kind: kind, label: label, words: words || [], items: list, pcts: pcts, notes: [], ruling: ruling || null,
        officer: o ? o.result : 'open', officerPct: o ? o.pct : '', officerNote: o ? o.note : '', officerBy: o ? o.by : '', officerAt: o ? o.at : '', officerBasis: o ? o.basis : '',
        mis: [], timing: null };
      if (kind === 'ruling') {
        g.notes.push('The ruling names "' + ruling.goods + '"' + (ruling.pct ? ' and puts the goods under ' + ruling.pct : '') + '. These items have every word of it' +
          (real.length ? ' and are under ' + real.map(pctLine).join('; ') : '') + '.');
        if (!ruling.pct) g.notes.push('The file name of the ruling gives ' + (ruling.codes.length ? 'the codes ' + ruling.codes.join(', ') + ', not one 8-digit PCT' : 'no PCT') + '. Read the PCT in the PDF (' + ruling.file + ').');
        g.timing = new Map(list.map((it) => [it.key, rulingTime(it, ruling)]));
        const tc = {}; g.timing.forEach((t) => { tc[t] = (tc[t] || 0) + 1; });
        g.notes.push('The ruling binds GDs cleared after its date; for GDs cleared before it, it is supporting evidence only. ' +
          (ruling.date ? 'The ruling is dated ' + dmy(ruling.date) + (ruling.dateRead === 'handwritten' ? ' (day or month written by hand in the PDF)' : '') :
            'The library keeps only the year of the ruling' + (ruling.year ? ' (' + ruling.year + ')' : '') + '; its date is unclear in the PDF') +
          ': ' + ['after', 'before', 'sameday', 'year', 'nodate', 'unknown'].filter((k) => tc[k]).map((k) => tc[k] + ' item(s) ' + TIME_LABEL[k].charAt(0).toLowerCase() + TIME_LABEL[k].slice(1)).join('; ') + '.');
      } else if (kind === 'desc') g.notes.push('The same description is written under ' + real.length + ' PCTs: ' + real.map(pctLine).join('; ') + '.');
      else g.notes.push('Items whose description has every word "' + g.words.join('", "') + '" are under ' + (real.length === 1 ? 'one PCT: ' : real.length + ' PCTs: ') + real.map(pctLine).join('; ') + '.');
      if (pcts.some((x) => !x.pct)) g.notes.push(pcts.find((x) => !x.pct).items.length + ' item(s) have no readable ' + BASIS_LABEL[basis] + ' and are not compared.');
      const imps = new Set(list.map((it) => it.importer).filter(Boolean));
      if (real.length > 1 && real.some((x) => x.importers.size && [...x.importers].some((i) => real.some((y) => y !== x && y.importers.has(i))))) {
        g.notes.push('At least one importer cleared these goods under more than one PCT.');
      }
      if (g.officer === 'same') {
        if (o.basis && o.basis !== basis) g.notes.push('The correct PCT was recorded while comparing the ' + BASIS_LABEL[o.basis] + '; the ' + BASIS_LABEL[basis] + ' is compared now.');
        g.mis = list.filter((it) => it.hs[basis] && it.hs[basis] !== g.officerPct);
        g.final = g.mis.length ? 'misclass' : 'clear';
      } else if (g.officer === 'different') g.final = 'clear';
      else if (kind === 'ruling') g.final = !ruling.pct ? 'check' : real.some((x) => x.pct !== ruling.pct) ? 'flag' : 'single';
      else g.final = real.length > 1 ? 'flag' : 'single';
      g.importers = imps.size;
      groups.push(g);
    };
    if (basis) {
      const byDesc = new Map();
      collected.items.forEach((it) => { if (!it.descKey) return; if (!byDesc.has(it.descKey)) byDesc.set(it.descKey, []); byDesc.get(it.descKey).push(it); });
      byDesc.forEach((list, k) => {
        const n = new Set(list.map((it) => it.hs[basis]).filter(Boolean)).size;
        if (n > 1) make('desc:' + k, 'desc', list[0].desc, list);
      });
    }
    if (cl && basis) {
      cl.pk.forEach((r) => {
        if (!r.words.length) return;
        const list = collected.items.filter((it) => hasWords(it.descKey, r.words));
        if (list.length) make('ruling:' + r.id, 'ruling', rulingName(r), list, r.words, r);
      });
    }
    (wordGroups || []).forEach((w) => {
      const words = Array.isArray(w.words) ? w.words : [];
      make(w.id || wordsId(words), 'words', words.join(' '), collected.items.filter((it) => hasWords(it.descKey, words)), words);
    });
    // the HS code changed at assessment
    const pairs = new Map();
    if (collected.bases.indexOf('assessed') >= 0 && collected.bases.indexOf('declared') >= 0) {
      collected.items.forEach((it) => {
        if (!it.hs.assessed || !it.hs.declared || it.hs.assessed === it.hs.declared) return;
        const k = it.hs.declared + '>' + it.hs.assessed;
        const x = pairs.get(k) || { from: it.hs.declared, to: it.hs.assessed, items: [], gds: new Set(), importers: new Set() };
        x.items.push(it); x.gds.add(it.gdKey); if (it.importer) x.importers.add(it.importer);
        pairs.set(k, x);
      });
    }
    const changed = [...pairs.values()].sort((a, b) => b.items.length - a.items.length);
    // what each item is part of
    const per = new Map();
    const at = (it) => { let x = per.get(it.key); if (!x) { x = { it: it, groups: [], mis: false, misFull: false, misTimes: new Set(), open: false, changed: false }; per.set(it.key, x); } return x; };
    groups.forEach((g) => {
      g.items.forEach((it) => { const x = at(it); x.groups.push(g.id); if (g.final === 'flag' || (g.final === 'check' && it.hs[basis])) x.open = true; });
      g.mis.forEach((it) => {
        const x = at(it), t = g.timing ? g.timing.get(it.key) : 'after';
        x.mis = true;
        if (t === 'after') x.misFull = true; else x.misTimes.add(t);
      });
    });
    changed.forEach((c) => c.items.forEach((it) => { at(it).changed = true; }));
    const counts = { groups: groups.length, flag: 0, check: 0, misclass: 0, clear: 0, single: 0, rulings: groups.filter((g) => g.kind === 'ruling').length, misItems: 0, openItems: 0, changedItems: 0, items: collected.items.length, before: collected.before };
    groups.forEach((g) => { counts[g.final]++; });
    per.forEach((x) => { if (x.mis) counts.misItems++; else if (x.open) counts.openItems++; if (x.changed) counts.changedItems++; });
    return { basis: basis, groups: groups, changed: changed, items: per, counts: counts };
  }

  // the items an officer's words would find, without keeping them (for a look before keeping the group)
  function preview(collected, basis, text) {
    const words = wordsOf(text);
    const list = words.length ? collected.items.filter((it) => hasWords(it.descKey, words)) : [];
    return { words: words, id: wordsId(words), items: list, pcts: basis ? pctsOf(list, basis) : [] };
  }

  /* WCO opinions for the 6-digit subheadings of the items (reading only). */
  function wcoFor(collected, basis, cl) {
    if (!cl || !basis) return [];
    const m = new Map();
    collected.items.forEach((it) => {
      const p = it.hs[basis]; if (!p) return;
      const sub = p.slice(0, 7), ops = cl.by6.get(sub); if (!ops) return;
      const x = m.get(sub) || { sub: sub, opinions: ops, items: 0, pcts: new Set() };
      x.items++; x.pcts.add(p); m.set(sub, x);
    });
    return [...m.values()].sort((a, b) => a.sub.localeCompare(b.sub));
  }

  /* ---------- per GD, for the findings card ---------- */

  function byGd(view) {
    const m = new Map();
    view.items.forEach((x) => {
      const g = m.get(x.it.gdKey) || { mis: 0, misEvidence: 0, misDate: 0, open: 0, changed: 0 };
      if (x.misFull) g.mis++;
      else if (x.mis && x.misTimes.has('before') && x.misTimes.size === 1) g.misEvidence++;
      else if (x.mis) g.misDate++;
      else if (x.open) g.open++;
      if (x.changed) g.changed++;
      m.set(x.it.gdKey, g);
    });
    return m;
  }
  function gdSummary(x) {
    if (!x) return '';
    const p = [];
    if (x.mis) p.push(x.mis + ' item(s) under another PCT than the one you set');
    if (x.misEvidence) p.push(x.misEvidence + ' item(s) under another PCT, ruling as supporting evidence only (GD before the ruling)');
    if (x.misDate) p.push(x.misDate + ' item(s) under another PCT, GD in the ruling\'s year (date to check in the PDF)');
    if (x.open) p.push(x.open + ' item(s) flagged, to check');
    if (x.changed) p.push(x.changed + ' item(s) changed at assessment');
    return p.join(', ');
  }

  // one line per item of each group, then one per item changed at assessment, for Excel
  function toCsv(view) {
    const q = (v) => { const t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const b = view.basis;
    const lines = [['Flag', 'Group', 'Group result', 'Your result', 'Correct PCT you set', 'Your note', 'Recorded by', 'Excel row', 'GD number', 'GD date', 'Importer', 'Item',
      'Declared HS code', 'Assessed HS code', 'PCT compared (' + (BASIS_LABEL[b] || '') + ')', 'Item description', 'Item result', 'GD against the ruling date'].join(',')];
    const hsCell = (it, k) => (k in it.hs ? it.hs[k] : '');
    view.groups.forEach((g) => {
      g.items.forEach((it) => {
        const res = g.officer === 'same' ? (it.hs[b] ? (it.hs[b] === g.officerPct ? 'Under the correct PCT' : 'Under another PCT') : 'No readable PCT') : '';
        lines.push([g.kind === 'desc' ? 'Same description, different PCTs' : g.kind === 'ruling' ? 'Classification ruling' + (g.ruling.pct ? ' (' + g.ruling.pct + ')' : '') : 'Your word group', g.label,
          (g.kind === 'ruling' ? RULING_FINAL : FINAL_LABEL)[g.final], (g.kind === 'ruling' ? RULING_LABEL : OFFICER_LABEL)[g.officer], g.officerPct, g.officerNote, g.officerBy,
          it.row, it.gd, dmy(it.day), it.importer, it.item, hsCell(it, 'declared'), hsCell(it, 'assessed') || hsCell(it, 'hs'), it.hs[b] || '', it.desc, res,
          g.timing ? TIME_LABEL[g.timing.get(it.key)] : ''].map(q).join(','));
      });
    });
    view.changed.forEach((c) => {
      c.items.forEach((it) => {
        lines.push(['HS code changed at assessment', c.from + ' to ' + c.to, '', '', '', '', '', it.row, it.gd, dmy(it.day), it.importer, it.item,
          it.hs.declared, it.hs.assessed, it.hs[b] || '', it.desc, '', ''].map(q).join(','));
      });
    });
    return lines.join('\r\n') + '\r\n';
  }

  return { FROM_DAY, TIME_LABEL, rulingTime, BASIS_LABEL, OFFICER, OFFICER_LABEL, RULING_LABEL, FINAL_LABEL, RULING_FINAL, JOINING, MIN_WORD, descKey, wordsOf, hasWords, wordsId, isPct, dmy, prepareCl, rulingName,
    colsOf, basesOf, collect, run, preview, wcoFor, byGd, gdSummary, toCsv, prepareEn, headingOf, enFor, EN_ROLE, EN_STATUS };
});
