/* Yusr Audit Tool: exemption checks.
 *
 * Each exemption claimed in the PRAL file (the SRO / serial / duty head columns after the last
 * "Item id" marker) is matched to the Fifth Schedule (Customs Act) and the Sixth and Eighth Schedules
 * (Sales Tax Act) as held in Yusr Duty/Tax Calculator V4 (schedule-data.js, built by
 * tools/build-schedule-data.js), for the financial year of the GD date.
 *
 * Nothing is assumed:
 *  - which schedule an SRO value in the file means is set by the officer (the mapping), never read from its words;
 *  - a serial is read only when it starts with a number, or holds just one number;
 *  - a year with no schedule data is reported as such, never filled from another year;
 *  - a rate is compared only where the calculator gives one plain percentage, and only for CD, ACD and RD,
 *    which are worked out on the assessed import value, and only for the levy the claim's duty head names;
 *  - the conditions are always the officer's to check; the tool only shows the words the calculator holds.
 * Nothing leaves the browser.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./audit-core.js'));
  else root.AuditExemptions = factory(root.AuditCore);
})(typeof self !== 'undefined' ? self : this, function (AuditCore) {
  'use strict';

  const SCHED = {
    fifth: { label: 'Fifth Schedule (Customs Act)', pages: 'fifthPages' },
    sixth: { label: 'Sixth Schedule (Sales Tax Act)', pages: 'salesTaxPages' },
    eighth: { label: 'Eighth Schedule (Sales Tax Act)', pages: 'salesTaxPages' }
  };
  // what the officer can say an SRO value in the file means; '' = not set yet
  const MAP_CHOICES = ['', 'fifth', 'sixth', 'eighth', 'other'];
  const MAP_LABEL = { '': 'Not set yet', fifth: SCHED.fifth.label, sixth: SCHED.sixth.label, eighth: SCHED.eighth.label, other: 'Another SRO (not checked here)' };
  // the duty head values the Workbench already reads (index.html HEAD_SHORT)
  const HEAD_SHORT = { ITAX: 'IT', ADDSALETAX: 'AST', CUSDUTY: 'CD', ADDCUSDUTY: 'ACD', SALESTAX: 'ST', REGDUTY: 'RD', FED: 'FED', FEDEXCISE: 'FED', ADD: 'ADD', ANTIDUMPING: 'ADD' };
  // levies worked out on the assessed import value (README: tax bases), so a paid rate can be read for them
  const ON_VALUE = new Set(['CD', 'ACD', 'RD']);
  const AUTO_LABEL = { fail: 'Does not match', check: 'To check', ok: 'Matches' };
  const OFFICER = ['open', 'met', 'notmet', 'proof'];
  const OFFICER_LABEL = { open: 'Not recorded', met: 'Conditions met', notmet: 'Conditions not met', proof: 'Not enough proof' };
  const FINAL_LABEL = { fail: 'Does not match', check: 'To check', pass: 'Passed' };

  const txt = (v) => (v == null ? '' : String(v).trim());
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const sroKey = (v) => txt(v).replace(/\s+/g, ' ').toUpperCase();
  const gdKey = (gd) => txt(gd).replace(/\s+/g, ' ').toUpperCase();
  const norm = AuditCore.norm;

  // Pakistan financial year of a YYYY-MM-DD day: 1 July to 30 June, written 2024-25
  function fyOf(day) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(day || '')) return '';
    const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)), s = m >= 7 ? y : y - 1;
    return s + '-' + String((s + 1) % 100).padStart(2, '0');
  }

  /* A serial as written in the file. It is read only when it starts with a number ("122", "122(i)",
   * "1(H)(3)", "29A") or holds a single number ("S.No 47"). Anything else is not read. */
  function parseSerial(v) {
    const t = txt(v);
    if (!t) return null;
    const groups = t.match(/\d+/g) || [];
    let m = t.match(/^(\d+)([A-Za-z](?![A-Za-z]))?\s*((?:\([^)]*\))*)/);
    if (!m && groups.length === 1) m = t.match(/(\d+)([A-Za-z](?![A-Za-z]))?\s*((?:\([^)]*\))*)/);
    if (!m) return null;
    const main = (m[1] + (m[2] || '')).toUpperCase();
    return { raw: t, main: main, full: (main + (m[3] || '')).toLowerCase().replace(/\s+/g, '') };
  }
  // a serial written in the calculator data ("122(i)", "4(i)-(iii)") in the same form
  const fullOf = (s) => txt(s).toLowerCase().replace(/\s+/g, '');
  // the part or table a section name points to: "Part-II Table-A" and "Part II" are both "part ii", "Table-4" is "table 4"
  function secKey(t) {
    const m = txt(t).match(/\b(Part|Table)[-\s]*([IVX]+(?:\([A-C]\))?|\d+)(?![A-Za-z])/i);
    return m ? m[1].toLowerCase() + ' ' + m[2].toUpperCase() : '';
  }
  const secName = (k) => k.charAt(0).toUpperCase() + k.slice(1);

  /* ---------- schedule data ---------- */

  // the calculator data with a reverse list (PCT -> serials) per year and schedule
  function prepare(raw) {
    if (!raw || raw.format !== 'yusr-schedule-data' || !raw.years) return null;
    const T = raw.texts || [], t = (i) => (i == null || i < 0 ? '' : T[i] || '');
    const years = {};
    Object.keys(raw.years).forEach((fy) => {
      const y = raw.years[fy], out = { have: Object.assign({}, y.have), sch: {} };
      Object.keys(SCHED).forEach((s) => {
        const serials = {}, byPct = {};
        Object.keys((y.sch && y.sch[s]) || {}).forEach((main) => {
          const e = y.sch[s][main];
          const pcts = (e.pcts || []).map((p) => ({ pct: p[0], sec: t(p[1]), serial: txt(p[2]), levy: p[3] || '', rate: typeof p[4] === 'number' ? p[4] : null, cond: t(p[5]), plain: !p[6] }));
          const pages = (e.pages || []).map((p) => ({ sec: t(p[0]), page: p[1], text: t(p[2]), more: !!p[3] }));
          serials[main] = { pcts: pcts, pages: pages };
          pcts.forEach((p) => { (byPct[p.pct] = byPct[p.pct] || new Set()).add(p.serial); });
        });
        out.sch[s] = { serials: serials, byPct: byPct };
      });
      years[fy] = out;
    });
    return { built: raw.built || '', from: raw.from || '', sources: raw.sources || [], years: years };
  }

  function coverage(data) {
    if (!data) return [];
    return Object.keys(data.years).sort().map((fy) => {
      const h = data.years[fy].have;
      return { fy: fy, tariff: !!h.tariff, fifthPages: !!h.fifthPages, salesTaxPages: !!h.salesTaxPages };
    });
  }

  /* ---------- claims in the file ---------- */

  // the exemption claim columns: groups of three (SRO, serial, duty head) in the order of the sheet
  function slotsOf(result) {
    const idx = result.meta.map((m, i) => (m.block === 'sro' ? i : -1)).filter((i) => i >= 0);
    const slots = [];
    for (let g = 0; g + 2 < idx.length; g += 3) {
      slots.push({ sro: idx[g], serial: idx[g + 1], head: idx[g + 2], headers: [result.headers[idx[g]], result.headers[idx[g + 1]], result.headers[idx[g + 2]]] });
    }
    return { slots: slots, leftover: idx.length % 3 };
  }

  function colsOf(result) {
    const nh = result.headers.map(norm);
    const ix = (names) => { for (const n of names) { const i = nh.indexOf(n); if (i >= 0) return i; } return -1; };
    const hsA = ix(['assessedhscode']), hsH = ix(['hscode']), hsD = ix(['declaredhscode']);
    const hs = hsA >= 0 ? { i: hsA, label: 'assessed HS code' } : hsH >= 0 ? { i: hsH, label: 'HS code' } : hsD >= 0 ? { i: hsD, label: 'declared HS code' } : null;
    const paid = {};
    result.meta.forEach((m, i) => { if (m.block === 'paid' && m.canon && !(m.canon in paid)) paid[m.canon] = i; });
    return { importer: ix(['importername']), ntn: ix(['ntn']), item: ix(['itemid', 'itemno', 'itemnumber']), hs: hs, paid: paid, value: result.positions.importValue, gd: result.positions.gd };
  }

  // the GD date of each row as YYYY-MM-DD: the GD_Date column, or the date at the end of the GD number
  function daysOf(result) {
    const gdDay = (g) => { const m = String(g == null ? '' : g).match(/(\d{2})-(\d{2})-(\d{4})\s*$/); return m ? AuditCore.isoDay(m[1] + '-' + m[2] + '-' + m[3]) : ''; };
    return result.rows.map((row, i) => (result.gdDateFound ? AuditCore.isoDay(result.gdDates[i]) : '') || gdDay(row[result.positions.gd]));
  }

  /* Every claim in the file: one per row and filled claim slot. */
  function collect(result) {
    const S = slotsOf(result), C = colsOf(result), days = daysOf(result);
    const claims = [], values = new Map();
    result.rows.forEach((row, ri) => {
      S.slots.forEach((s, si) => {
        const sro = txt(row[s.sro]), serial = txt(row[s.serial]), head = txt(row[s.head]);
        if (!sro && !serial) return;
        const day = days[ri];
        const c = {
          ri: ri, row: result.srcRows ? result.srcRows[ri] : ri + 2, slot: si + 1,
          gd: txt(row[C.gd]), importer: C.importer >= 0 ? txt(row[C.importer]) : '', ntn: C.ntn >= 0 ? txt(row[C.ntn]) : '',
          item: C.item >= 0 ? txt(row[C.item]) : '',
          hs: C.hs ? AuditCore.normalizeHS(row[C.hs.i]) || '' : '', hsRaw: C.hs ? txt(row[C.hs.i]) : '', hsFrom: C.hs ? C.hs.label : '',
          day: day, fy: fyOf(day), sro: sro, sroKey: sroKey(sro), serial: serial, head: head, headShort: HEAD_SHORT[head.toUpperCase()] || head,
          value: C.value >= 0 ? num(row[C.value]) : 0, paid: {}
        };
        Object.keys(C.paid).forEach((k) => { c.paid[k] = num(row[C.paid[k]]); });
        claims.push(c);
        const v = values.get(c.sroKey) || { key: c.sroKey, value: sro || '(blank)', count: 0, heads: new Map() };
        v.count++;
        if (head) v.heads.set(c.headShort, (v.heads.get(c.headShort) || 0) + 1);
        values.set(c.sroKey, v);
      });
    });
    const list = [...values.values()].map((v) => ({ key: v.key, value: v.value, count: v.count, heads: [...v.heads.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]) }))
      .sort((a, b) => b.count - a.count);
    return { slots: S.slots, leftover: S.leftover, cols: C, claims: claims, values: list };
  }

  /* ---------- automatic checks for one claim ---------- */

  const money = (n) => Math.round(num(n)).toLocaleString('en-US');

  function check(c, data, map) {
    const sch = (map && map[c.sroKey]) || '';
    const r = { sch: sch, auto: 'check', notes: [], serial: null, exists: 'na', where: [], hs: 'na', entries: [], others: [], rate: 'na', conditions: [], pages: [] };
    const say = (level, text) => r.notes.push({ level: level, text: text });
    if (!sch) { say('check', 'Say which schedule "' + (c.sro || '(blank)') + '" means (step 1 of this card).'); return r; }
    if (sch === 'other') { say('info', '"' + c.sro + '" is set as another SRO, which this check does not cover.'); r.auto = 'check'; return r; }
    const L = SCHED[sch].label;
    r.serial = parseSerial(c.serial);
    if (!r.serial) { say('check', c.serial ? 'The serial "' + c.serial + '" could not be read as one serial number.' : 'No serial is given for this claim.'); return r; }
    if (!c.fy) { say('check', 'The GD date could not be read, so the financial year of the schedule cannot be chosen.'); return r; }
    const y = data && data.years[c.fy];
    if (!y) { say('check', 'The calculator data has nothing for FY ' + c.fy + '.'); return r; }
    const S = y.sch[sch], havePages = !!y.have[SCHED[sch].pages], haveTariff = !!y.have.tariff;
    let e = S.serials[r.serial.main];
    // PRAL writes the part of the Fifth Schedule in the SRO column ("5th Schedule(Customs Duty)- Part III"):
    // when it does, only that part is looked at, because serial numbers start again in each part
    r.part = sch === 'fifth' ? secKey((c.sro.match(/\bPart\b[\s\S]*$/i) || [''])[0]) : '';
    if (r.part && e) {
      const inPart = { pages: e.pages.filter((p) => secKey(p.sec) === r.part), pcts: e.pcts.filter((p) => secKey(p.sec) === r.part) };
      const elsewhere = [...new Set(e.pages.map((p) => secKey(p.sec)).concat(e.pcts.map((p) => secKey(p.sec))).filter((k) => k && k !== r.part))];
      if (!inPart.pages.length && !inPart.pcts.length && elsewhere.length) r.partElsewhere = elsewhere.map(secName);
      e = inPart;
    }

    // 1. does the serial exist in that schedule for that year?
    if (e && (e.pages.length || e.pcts.length)) {
      r.exists = 'found';
      const seen = new Set();
      e.pages.forEach((p) => { const k = p.sec + '|' + p.page; if (!seen.has(k)) { seen.add(k); r.where.push({ sec: p.sec, page: p.page }); } });
      r.pages = e.pages;
      if (!e.pages.length) say('info', 'The calculator has no printed pages of the ' + L + ' for FY ' + c.fy + '; the serial is known from its tariff lines only.');
    } else if (!havePages) {
      // the tariff lines name only serials that list PCTs, so without the printed pages a missing serial proves nothing
      r.exists = 'noData';
      say('check', 'The calculator has no printed pages of the ' + L + ' for FY ' + c.fy + (haveTariff ? ', and serial ' + r.serial.main + ' is not among its tariff lines' : '') + ', so whether the serial exists cannot be checked.');
    } else {
      r.exists = 'notFound';
      say('fail', 'Serial ' + r.serial.main + ' is not in ' + (r.part ? secName(r.part) + ' of ' : '') + 'the calculator\'s copy of the ' + L + ' for FY ' + c.fy +
        (r.partElsewhere ? ' (it is in ' + r.partElsewhere.join(', ') + ')' : '') + '. Check the printed schedule.');
    }

    // 2. is the item's PCT listed under that serial?
    if (r.exists === 'found') {
      let ent = e.pcts;
      const subs = ent.filter((p) => fullOf(p.serial) === r.serial.full);
      if (r.serial.full !== r.serial.main.toLowerCase() && subs.length) ent = subs;
      if (!c.hs) { r.hs = 'noHs'; say('check', 'The item has no readable HS code' + (c.hsRaw ? ' ("' + c.hsRaw + '")' : '') + '.'); }
      else if (!haveTariff) { r.hs = 'noData'; say('check', 'The calculator has no tariff lines for FY ' + c.fy + ', so the HS code cannot be matched.'); }
      else if (!e.pcts.length) { r.hs = 'noList'; say('check', 'The calculator lists no PCT for this serial, so the HS code ' + c.hs + ' cannot be matched. Check the serial\'s description.'); }
      else {
        const mine = ent.filter((p) => p.pct === c.hs);
        if (mine.length) { r.hs = 'listed'; r.entries = mine; }
        else {
          r.others = [...(S.byPct[c.hs] || [])];
          const other = r.others.length ? ' It lists ' + c.hs + ' under serial ' + r.others.join(', ') + ' of this schedule.' : ' It lists ' + c.hs + ' under no serial of this schedule.';
          // the same serial number can stand in parts or tables where the calculator lists no PCT
          // ("respective headings", plant and machinery): then not being listed proves nothing
          const listed = new Set(e.pcts.map((p) => secKey(p.sec)));
          const open = [...new Set(e.pages.map((p) => secKey(p.sec)))].filter((k) => !listed.has(k));
          if (open.length || listed.has('')) {
            r.hs = 'partial';
            say('check', 'The calculator lists PCTs for serial ' + r.serial.raw + ' only in ' + ([...listed].filter(Boolean).map(secName).join(', ') || 'part of the schedule') +
              ', and not ' + c.hs + '. The serial also stands in ' + (open.filter(Boolean).map(secName).join(', ') || 'a part or table the calculator does not name') +
              ', where it lists no PCT. Check whether that entry covers ' + c.hs + '.' + other);
          } else {
            r.hs = 'notListed';
            say('fail', 'The calculator does not list ' + c.hs + ' under serial ' + r.serial.raw + ' of the ' + L + ' (FY ' + c.fy + ').' + other);
          }
        }
      }
    }

    // 3. was the levy paid at no less than the schedule rate? (CD, ACD, RD on the assessed value; plain rates only)
    // when the HS code is listed, show only the pages of the part or table it is listed in (serial numbers repeat across parts)
    if (r.hs === 'listed' && r.where.length > 1) {
      const key = (t) => { const m = String(t).match(/(Part|Table)[-\s]*([IVX]+(?:\([A-C]\))?|\d+)/i); return m ? (m[1] + m[2]).toLowerCase() : ''; };
      const want = new Set(r.entries.map((p) => key(p.sec)).filter(Boolean));
      const where = r.where.filter((w) => want.has(key(w.sec)));
      if (where.length) { r.where = where; r.pages = r.pages.filter((p) => want.has(key(p.sec))); }
    }
    // the levy the claim is on, read from its duty head as the Workbench reads it (CUSDUTY = CD, SALESTAX = ST, ...)
    const claimLevy = c.head && HEAD_SHORT[c.head.toUpperCase()] ? HEAD_SHORT[c.head.toUpperCase()] : '';
    if (r.hs === 'listed' && claimLevy && r.entries.every((p) => p.levy !== claimLevy)) {
      say('check', 'The claim is on ' + claimLevy + ', but the calculator lists this serial for ' + [...new Set(r.entries.map((p) => p.levy))].join(', ') + ' only.');
    }
    if (r.hs === 'listed' && sch === 'sixth') {
      r.rate = 'none';
      say('info', 'Sixth Schedule: the calculator marks this serial ' + [...new Set(r.entries.map((p) => p.cond).filter(Boolean))].join(', ') + '; there is no rate to compare.');
    } else if (r.hs === 'listed') {
      const rated = r.entries.filter((p) => p.plain && p.rate != null && ON_VALUE.has(p.levy) && (!claimLevy || p.levy === claimLevy));
      if (!rated.length) {
        r.rate = 'unknown';
        const np = r.entries.find((p) => !p.plain);
        say('check', np ? 'The calculator writes the rate as "' + np.cond.slice(0, 80) + '", so the paid rate is not compared.' :
          'The paid rate is not compared: the tool compares only CD, ACD and RD, where the calculator gives one plain percentage' + (claimLevy ? ' for the levy claimed (' + claimLevy + ')' : '') + '.');
      } else if (!(c.value > 0)) { r.rate = 'unknown'; say('check', 'The assessed import value is missing or 0, so the paid rate cannot be worked out.'); }
      else {
        r.rate = 'fits';
        const seen = new Set();
        rated.forEach((p) => {
          const k = p.levy + '|' + p.rate; if (seen.has(k)) return; seen.add(k);
          if (!(p.levy in c.paid)) { if (r.rate === 'fits') r.rate = 'unknown'; say('check', 'The file has no ' + p.levy + ' Paid column, so the ' + p.levy + ' rate cannot be compared.'); return; }
          const due = c.value * p.rate / 100, paid = c.paid[p.levy];
          if (paid < due - 1) { r.rate = 'below'; say('fail', p.levy + ' paid Rs ' + money(paid) + ' (' + (paid / c.value * 100).toFixed(2) + '%) is below the ' + p.rate + '% of this serial (Rs ' + money(due) + ' on Rs ' + money(c.value) + ').'); }
        });
      }
      r.entries.forEach((p) => { if (p.cond && p.plain && r.conditions.indexOf(p.cond) < 0) r.conditions.push(p.cond); });
    }
    if (r.exists === 'found' && r.entries.length === 0) e.pcts.forEach((p) => { if (p.cond && p.plain && fullOf(p.serial) === r.serial.full && r.conditions.indexOf(p.cond) < 0) r.conditions.push(p.cond); });

    r.auto = r.notes.some((n) => n.level === 'fail') ? 'fail' : r.notes.some((n) => n.level === 'check') ? 'check' :
      (r.exists === 'found' && r.hs === 'listed' && (r.rate === 'fits' || r.rate === 'none')) ? 'ok' : 'check';
    return r;
  }

  /* ---------- groups: one per GD and claim, which the officer records ---------- */

  // the key of a claim as the officer records it: GD, schedule (or SRO value) and serial as written
  function groupKey(c, sch) {
    const s = parseSerial(c.serial);
    return gdKey(c.gd) + '|' + (sch && sch !== 'other' ? sch : 'sro:' + c.sroKey) + '|' + (s ? s.full : sroKey(c.serial));
  }

  const RANK = { fail: 2, check: 1, ok: 0 };
  function run(collected, data, map, officer) {
    const groups = new Map();
    collected.claims.forEach((c) => {
      const r = check(c, data, map), key = groupKey(c, r.sch);
      let g = groups.get(key);
      if (!g) {
        g = { key: key, gd: c.gd, gdKey: gdKey(c.gd), importer: c.importer, sro: c.sro, sch: r.sch, serial: c.serial, fy: c.fy, heads: new Set(), items: [], auto: 'ok', notes: [], where: [], conditions: [], pages: [], others: [] };
        groups.set(key, g);
      }
      if (c.headShort) g.heads.add(c.headShort);
      g.items.push({ row: c.row, item: c.item, hs: c.hs || c.hsRaw, auto: r.auto, exists: r.exists, hsCheck: r.hs, rate: r.rate, notes: r.notes });
      if (RANK[r.auto] > RANK[g.auto]) g.auto = r.auto;
      r.notes.forEach((n) => { if (!g.notes.some((x) => x.text === n.text)) g.notes.push(n); });
      r.where.forEach((w) => { if (!g.where.some((x) => x.sec === w.sec && x.page === w.page)) g.where.push(w); });
      r.conditions.forEach((t) => { if (g.conditions.indexOf(t) < 0) g.conditions.push(t); });
      r.pages.forEach((p) => { if (!g.pages.some((x) => x.page === p.page && x.text === p.text)) g.pages.push(p); });
    });
    const out = [...groups.values()].map((g) => {
      g.heads = [...g.heads];
      const o = (officer && officer[g.key]) || null;
      g.officer = o ? o.result : 'open';
      g.officerNote = o ? o.note : ''; g.officerBy = o ? o.by : ''; g.officerAt = o ? o.at : '';
      g.final = g.auto === 'fail' || g.officer === 'notmet' ? 'fail' : (g.auto === 'ok' && g.officer === 'met') ? 'pass' : 'check';
      return g;
    });
    const counts = { fail: 0, check: 0, pass: 0, open: 0, claims: collected.claims.length, groups: out.length };
    out.forEach((g) => { counts[g.final]++; if (g.officer === 'open' && g.sch && g.sch !== 'other') counts.open++; });
    return { groups: out, counts: counts };
  }

  // per GD, for the findings card: how many claims do not match or are still to check
  function byGd(view) {
    const m = new Map();
    view.groups.forEach((g) => {
      const x = m.get(g.gdKey) || { fail: 0, check: 0, pass: 0 };
      x[g.final]++;
      m.set(g.gdKey, x);
    });
    return m;
  }
  function gdSummary(x) {
    if (!x) return '';
    const p = [];
    if (x.fail) p.push(x.fail + ' do not match');
    if (x.check) p.push(x.check + ' to check');
    if (x.pass) p.push(x.pass + ' passed');
    return p.join(', ');
  }

  // a mapping read back from storage: keep only known choices
  function normalizeMap(m) {
    const out = {};
    if (m && typeof m === 'object') Object.keys(m).forEach((k) => { if (MAP_CHOICES.indexOf(m[k]) > 0) out[sroKey(k)] = m[k]; });
    return out;
  }

  // one line per item and claim, for Excel
  function toCsv(collected, view, data, map) {
    const q = (v) => { const t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const byKey = new Map(view.groups.map((g) => [g.key, g]));
    const lines = [['Excel row', 'GD number', 'Importer', 'NTN', 'Item', 'HS code', 'GD date', 'FY', 'Claim slot', 'SRO as written', 'Serial as written', 'Duty head',
      'Schedule (your setting)', 'Serial in schedule', 'HS code under serial', 'Rate', 'Automatic result', 'Conditions (officer)', 'Officer note', 'Result', 'Notes'].join(',')];
    const EX = { found: 'Found', notFound: 'Not found', noData: 'No data for the year', na: '' };
    const HS = { listed: 'Listed', notListed: 'Not listed', partial: 'Not listed in some parts', noList: 'No PCT list', noHs: 'No HS code', noData: 'No tariff for the year', na: '' };
    const RT = { fits: 'Not below', below: 'Below', unknown: 'Not compared', none: 'No rate (Sixth Schedule)', na: '' };
    collected.claims.forEach((c) => {
      const r = check(c, data, map), g = byKey.get(groupKey(c, r.sch)) || {};
      lines.push([c.row, c.gd, c.importer, c.ntn, c.item, c.hs || c.hsRaw, c.day, c.fy, c.slot, c.sro, c.serial, c.head,
        MAP_LABEL[r.sch], EX[r.exists], HS[r.hs], RT[r.rate], AUTO_LABEL[r.auto], OFFICER_LABEL[g.officer || 'open'], g.officerNote || '', FINAL_LABEL[g.final || 'check'],
        r.notes.map((n) => n.text).join(' ')].map(q).join(','));
    });
    return lines.join('\r\n') + '\r\n';
  }

  return { SCHED, MAP_CHOICES, MAP_LABEL, AUTO_LABEL, OFFICER, OFFICER_LABEL, FINAL_LABEL, HEAD_SHORT, sroKey, fyOf, parseSerial, prepare, coverage, slotsOf, collect, check, groupKey, run, byGd, gdSummary, normalizeMap, toCsv };
});
