/* Yusr Audit Tool: valuation ruling checks.
 *
 * Each item of the PRAL file whose HS code is listed in a valuation ruling of the Yusr VR Library
 * (vr-data.js, built by tools/build-vr-data.js) is compared with the rulings that were in force on its
 * GD date. Only GDs dated 1 July 2022 (FY 2022-23) or later are checked.
 *
 * Nothing is assumed:
 *  - what each quantity unit code of the file means (u, KG, ...) is set by the officer, never read from its letters;
 *  - only a US$ unit price is compared, because every ruling value is in US$;
 *  - the assessed unit price (Unit_Price, which is Assessed Value F.C / Quantity in PRAL files) is compared;
 *  - an item is "Below the ruling" only when its price is below every ruling value that could apply to it
 *    (every row, origin column and brand category of every ruling in force that lists its HS code, in its unit);
 *    when it is below some and not others, the officer picks the row;
 *  - a ruling with an adjustment (land route, whichever is higher, add-ons ...), an amendment the library does not
 *    hold the earlier value of, a ruling that was set aside, or a rupee value that does not read as C&F plus 1%
 *    insurance and 1% landing makes the item "To check", with the reason;
 *  - the HS codes in a ruling are illustrative, so whether the goods are the ruling's goods is always the officer's
 *    to confirm: "Ruling not applied" needs the officer to pick the row that applies.
 * Nothing leaves the browser.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./audit-core.js'));
  else root.AuditValuation = factory(root.AuditCore);
})(typeof self !== 'undefined' ? self : this, function (AuditCore) {
  'use strict';

  // audits cover clearance data from FY 2022-23 onwards (Ali, 20 Dec 2026)
  const FROM_DAY = '2022-07-01';
  // what the officer can say a quantity unit code in the file means; '' = not set yet
  const UNIT_CHOICES = ['', 'Pc', 'Set', 'Kg', 'Sqm', 'L', 'KW', 'KVA', 'KWh', 'Watt', 'other'];
  const UNIT_LABEL = { '': 'Not set yet', Pc: 'Piece (Pc)', Set: 'Set', Kg: 'Kilogram (Kg)', Sqm: 'Square metre (Sqm)', L: 'Litre (L)', KW: 'Kilowatt (KW)', KVA: 'KVA', KWh: 'KWh', Watt: 'Watt', other: 'Another unit (not compared)' };
  // the units as the library prints them, read as the officer's choices ("PC/Set" is a value per piece or per set)
  const LIB_UNIT = { PC: ['Pc'], PIECE: ['Pc'], SET: ['Set'], 'PC/SET': ['Pc', 'Set'], KG: ['Kg'], SQM: ['Sqm'], L: ['L'], LITRE: ['L'], KW: ['KW'], KVA: ['KVA'], KWH: ['KWh'], WATT: ['Watt'] };
  // the rupee value is the F.C value x exchange rate x 1.01 (insurance) x 1.01 (landing) when the F.C value is C&F
  const CF_RATIO = 1.0201, RATIO_TOL = 0.0006;
  const OFFICER = ['open', 'applies', 'notapply'];
  const OFFICER_LABEL = { open: 'Not recorded', applies: 'Ruling applies', notapply: 'Ruling does not apply' };
  const AUTO_LABEL = { below: 'Below every ruling value', check: 'To check', ok: 'Not below', nocover: 'No ruling for the date' };
  const FINAL_LABEL = { notapplied: 'Ruling not applied', below: 'Below the ruling', check: 'To check', clear: 'No shortfall', nocover: 'No ruling for the date' };

  const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
  const norm = AuditCore.norm;
  const gdKey = (gd) => txt(gd).toUpperCase();
  const unitKey = (v) => txt(v).toUpperCase() || '(BLANK)';
  const isUsd = (c) => /^(US\s*\$|USD|US\s*DOLLARS?)$/i.test(txt(c));
  const dmy = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) : d || '');
  const usd = (n) => 'US$ ' + (Math.round(n * 10000) / 10000).toLocaleString('en-US', { maximumFractionDigits: 4 });
  const numOrNull = (v) => { const n = typeof v === 'number' ? v : AuditCore.toNum(v); return Number.isFinite(n) && !AuditCore.isBlank(v) ? n : null; };

  /* ---------- ruling data ---------- */

  function prepare(raw) {
    if (!raw || raw.format !== 'yusr-vr-data' || !Array.isArray(raw.list)) return null;
    const T = raw.texts || [], t = (i) => (i == null || i < 0 ? '' : T[i] || '');
    const rows = [], byPct = new Map(), byId = new Map();
    raw.list.forEach((v) => {
      const from = v.from || v.date;
      const ended = (v.status === 'superseded' || v.status === 'withdrawn') && v.until ? v.until : '';
      v.items.forEach((a) => {
        const it = { sr: a[0], sub: a[1], pcts: a[2], desc: t(a[3]), spec: t(a[4]), origin: a[5], brand: a[6], unit: a[7], value: a[8], currency: a[9], basis: a[10],
          adjust: t(a[11]), page: a[12], instr: a[13], instrDate: a[14], instrRef: t(a[15]), verified: a[16] !== 0 };
        const added = it.instr === 'added' && it.instrDate;
        const r = Object.assign(it, {
          vr: v.vr, rulingDate: v.date, status: v.status, supersededBy: v.by, subject: v.subject, withdrawnNote: t(v.note), rulingVerified: v.verified !== false,
          validFrom: added ? it.instrDate : from, fromWhat: added ? 'the addendum or amendment date' : v.from ? 'its effective date' : 'its date',
          validTo: ended,
          units: LIB_UNIT[txt(it.unit).toUpperCase()] || [],
          originLabel: (raw.origins && raw.origins[it.origin]) || it.origin,
          brandLabel: (raw.brands && raw.brands[it.brand]) || it.brand
        });
        // a stable name for the row, so a choice saved with the audit still finds it after the data is rebuilt
        let id = [v.vr, it.sr, it.sub, it.origin, it.brand, it.unit].join('|'), n = 2;
        while (byId.has(id)) id = [v.vr, it.sr, it.sub, it.origin, it.brand, it.unit].join('|') + '#' + n++;
        r.id = id;
        byId.set(id, r);
        rows.push(r);
        it.pcts.forEach((p) => { if (!byPct.has(p)) byPct.set(p, []); byPct.get(p).push(r); });
      });
    });
    return { built: raw.built || '', from: raw.from || '', first: raw.first || '', last: raw.last || '', rulings: raw.list.length, rows: rows, byPct: byPct, byId: byId, unread: raw.unread || [] };
  }

  // one line naming a ruling row
  function rowText(r) {
    const col = [r.brand ? r.brandLabel : '', r.origin && r.origin !== 'ALL' ? r.originLabel : (r.origin === 'ALL' ? 'all origins' : '')].filter(Boolean).join(', ');
    return 'VR ' + r.vr + ' S.No ' + r.sr + (r.sub ? '(' + r.sub + ')' : '') + (col ? ', ' + col : '') + ': ' + usd(r.value) + ' per ' + r.unit;
  }

  /* ---------- items in the file ---------- */

  function colsOf(result) {
    const nh = result.headers.map(norm);
    const ix = (names) => { for (const n of names) { const i = nh.indexOf(n); if (i >= 0) return i; } return -1; };
    const hsA = ix(['assessedhscode']), hsH = ix(['hscode']), hsD = ix(['declaredhscode']);
    return {
      hs: hsA >= 0 ? { i: hsA, label: 'assessed HS code' } : hsH >= 0 ? { i: hsH, label: 'HS code' } : hsD >= 0 ? { i: hsD, label: 'declared HS code' } : null,
      importer: ix(['importername']), item: ix(['itemid', 'itemno', 'itemnumber']), desc: ix(['itemdescription']), origin: ix(['origincountry']),
      qty: ix(['quantity']), unit: ix(['quantityunitcode']), price: ix(['unitprice']), declPrice: ix(['declaredunitprice']),
      currency: ix(['currencyabbreviation', 'curr1']), rate: ix(['exchangerate']), fc: ix(['assessedvaluefc']), rs: result.positions.importValue, gd: result.positions.gd
    };
  }

  function daysOf(result) {
    const gdDay = (g) => { const m = String(g == null ? '' : g).match(/(\d{2})-(\d{2})-(\d{4})\s*$/); return m ? AuditCore.isoDay(m[1] + '-' + m[2] + '-' + m[3]) : ''; };
    return result.rows.map((row, i) => (result.gdDateFound ? AuditCore.isoDay(result.gdDates[i]) : '') || gdDay(row[result.positions.gd]));
  }

  /* The items whose HS code is listed in any ruling of the library (on any date). */
  function collect(result, data) {
    const C = colsOf(result), days = daysOf(result);
    const items = [], units = new Map();
    let before = 0, noHs = 0;
    const missing = [];
    if (!C.hs) missing.push('HS code');
    if (C.qty < 0) missing.push('Quantity');
    if (C.unit < 0) missing.push('Quantity_Unit_Code');
    if (C.price < 0 && C.fc < 0) missing.push('Unit_Price');
    if (C.currency < 0) missing.push('Currency_Abbreviation');
    result.rows.forEach((row, ri) => {
      const hs = C.hs ? AuditCore.normalizeHS(row[C.hs.i]) || '' : '';
      if (!hs) { noHs++; return; }
      if (!data || !data.byPct.has(hs)) return;
      const day = days[ri];
      if (day && day < FROM_DAY) { before++; return; }
      const qty = C.qty >= 0 ? numOrNull(row[C.qty]) : null, fc = C.fc >= 0 ? numOrNull(row[C.fc]) : null;
      let price = C.price >= 0 ? numOrNull(row[C.price]) : null;
      if (price == null && fc != null && qty > 0) price = fc / qty;
      const srcRow = result.srcRows ? result.srcRows[ri] : ri + 2;
      const it = {
        ri: ri, row: srcRow, gd: txt(row[C.gd]), importer: C.importer >= 0 ? txt(row[C.importer]) : '', item: C.item >= 0 ? txt(row[C.item]) : '', day: day,
        hs: hs, hsFrom: C.hs.label, desc: C.desc >= 0 ? txt(row[C.desc]) : '', origin: C.origin >= 0 ? txt(row[C.origin]) : '',
        qty: qty, unitRaw: C.unit >= 0 ? txt(row[C.unit]) : '', price: price, declPrice: C.declPrice >= 0 ? numOrNull(row[C.declPrice]) : null,
        currency: C.currency >= 0 ? txt(row[C.currency]) : '', rate: C.rate >= 0 ? numOrNull(row[C.rate]) : null, fc: fc, rs: C.rs >= 0 ? numOrNull(row[C.rs]) : null
      };
      it.unitKey = unitKey(it.unitRaw);
      it.gdKey = gdKey(it.gd);
      it.key = it.gdKey + '|row ' + srcRow;
      items.push(it);
      const u = units.get(it.unitKey) || { key: it.unitKey, value: it.unitRaw || '(blank)', count: 0 };
      u.count++; units.set(it.unitKey, u);
    });
    return { cols: C, missing: missing, items: items, before: before, noHs: noHs, units: [...units.values()].sort((a, b) => b.count - a.count) };
  }

  /* ---------- automatic check of one item ---------- */

  function check(it, data, unitMap) {
    const r = { auto: 'check', cmp: '', notes: [], cands: [], comp: [], low: null, high: null };
    const say = (level, text) => { if (!r.notes.some((n) => n.text === text)) r.notes.push({ level: level, text: text }); };
    const all = (data && data.byPct.get(it.hs)) || [];
    if (!it.day) { say('check', 'The GD date could not be read, so the ruling in force cannot be chosen.'); return r; }
    r.cands = all.filter((x) => x.validFrom && x.validFrom <= it.day && (!x.validTo || it.day < x.validTo));
    if (!r.cands.length) {
      r.auto = 'nocover';
      const starts = all.map((x) => x.validFrom).filter(Boolean).sort();
      if (starts.length && it.day < starts[0]) {
        const firsts = [...new Set(all.filter((x) => x.validFrom === starts[0]).map((x) => x.vr))];
        say('info', 'The library\'s rulings for ' + it.hs + ' start on ' + dmy(starts[0]) + ' (VR ' + firsts.join(', ') + '). A ruling in force on ' + dmy(it.day) + ' is not in the library.');
      } else {
        const ends = [...new Set(all.filter((x) => x.validTo && x.validTo <= it.day).map((x) => 'VR ' + x.vr + ' until ' + dmy(x.validTo)))];
        say('info', 'No ruling in the library lists ' + it.hs + ' on ' + dmy(it.day) + (ends.length ? ' (' + ends.join('; ') + ')' : '') + '.');
      }
      return r;
    }
    // rulings and rows that cannot be compared as they stand
    r.cands.forEach((x) => {
      if (x.status === 'withdrawn') say('check', 'VR ' + x.vr + ' was set aside (withdrawn) from ' + dmy(x.validTo) + ' and lists ' + it.hs + '. Whether it applies to this GD is for you to decide.');
      if (x.instr === 'amended' && x.instrDate && it.day < x.instrDate) say('check', 'S.No ' + x.sr + ' of VR ' + x.vr + ' was amended from ' + dmy(x.instrDate) + '; the library holds only the amended value, not the one in force on ' + dmy(it.day) + '.');
      if (!x.verified || !x.rulingVerified) say('check', 'VR ' + x.vr + ' S.No ' + x.sr + ' is not marked page-checked in the library.');
      if (x.currency !== 'USD' || x.basis !== 'C&F') say('check', 'VR ' + x.vr + ' S.No ' + x.sr + ' is in ' + (x.currency || '?') + ' ' + (x.basis || '?') + ', which this check does not compare.');
    });
    const amendedEarly = (x) => x.instr === 'amended' && x.instrDate && it.day < x.instrDate;
    // the unit, the currency and the price of the item
    const u = (unitMap && unitMap[it.unitKey]) || '';
    if (!u) say('check', 'Say what the quantity unit "' + (it.unitRaw || '(blank)') + '" means (step 1 of this card).');
    else if (u === 'other') say('check', 'The quantity unit "' + it.unitRaw + '" is set as another unit, which this check does not compare.');
    if (!isUsd(it.currency)) say('check', 'The GD is in ' + (it.currency || 'an unknown currency') + ' and every ruling value is in US$, so the price is not compared.');
    if (!(it.price > 0)) say('check', 'The item has no unit price.');
    if (u && u !== 'other') {
      r.comp = r.cands.filter((x) => x.units.indexOf(u) >= 0 && !amendedEarly(x) && x.status !== 'withdrawn' && x.currency === 'USD' && x.basis === 'C&F');
      const other = [...new Set(r.cands.filter((x) => x.units.indexOf(u) < 0).map((x) => x.unit))];
      if (!r.comp.length && other.length) say('check', 'The ruling values for ' + it.hs + ' are per ' + other.join(', ') + ', and the GD quantity is in ' + UNIT_LABEL[u] + ', so they cannot be compared.');
      else if (other.length) say('note', 'The rulings also give values per ' + other.join(', ') + ', which cannot be compared with a quantity in ' + UNIT_LABEL[u] + '.');
    }
    if (r.comp.length) {
      const vals = r.comp.map((x) => x.value);
      r.low = Math.min.apply(null, vals); r.high = Math.max.apply(null, vals);
      if (it.price > 0) r.cmp = it.price < r.low ? 'below' : it.price >= r.high ? 'above' : 'between';
      const adj = [...new Set(r.comp.filter((x) => x.adjust).map((x) => x.adjust))];
      if (adj.length) say('check', 'The ruling has an adjustment that the tool does not work out: ' + adj.slice(0, 2).map((a) => '"' + a + '"').join('; ') + (adj.length > 2 ? ' (and ' + (adj.length - 2) + ' more)' : '') + '.');
      const vrs = [...new Set(r.comp.map((x) => x.vr))];
      if (r.cmp === 'between') say('check', 'The price is below ' + r.comp.filter((x) => it.price < x.value).length + ' of the ' + r.comp.length + ' ruling values that could apply (' + usd(r.low) + ' to ' + usd(r.high) + ' per ' + r.comp[0].unit + '). Which row applies depends on the goods, origin or brand: pick it.');
      if (vrs.length > 1) say('note', 'More than one ruling in force lists ' + it.hs + ' (VR ' + vrs.join(', ') + '). Check which one covers these goods.');
    }
    // is the F.C value C&F? In PRAL files the rupee value is F.C x rate x 1.0201 when 1% insurance and 1% landing are added to it
    if (isUsd(it.currency) && r.cmp && r.cmp !== 'above') {
      if (it.fc > 0 && it.rate > 0 && it.rs > 0) {
        const ratio = it.rs / (it.fc * it.rate);
        if (Math.abs(ratio - CF_RATIO) > RATIO_TOL) say('check', 'The rupee import value is ' + ratio.toFixed(4) + ' times the F.C value x exchange rate (1.0201 when 1% insurance and 1% landing are added to a C&F value), so the F.C unit price may not be C&F. Check the invoice terms.');
      } else say('check', 'The F.C value, exchange rate or rupee import value is missing, so whether the price is C&F cannot be seen.');
    }
    const checks = r.notes.some((n) => n.level === 'check');
    r.auto = checks ? 'check' : r.cmp === 'below' ? 'below' : r.cmp === 'above' ? 'ok' : 'check';
    return r;
  }

  /* ---------- officer results and the final result ---------- */

  function run(collected, data, unitMap, officer) {
    const items = collected.items.map((it) => {
      const r = check(it, data, unitMap);
      const o = (officer && officer[it.key]) || null;
      const g = Object.assign({}, it, r, { officer: o ? o.result : 'open', officerRow: o ? o.row : '', officerRowText: o ? o.rowText : '', officerValue: o ? o.value : null,
        officerNote: o ? o.note : '', officerBy: o ? o.by : '', officerAt: o ? o.at : '', used: null, short: null, shortTotal: null, finalNote: '' });
      if (g.officer === 'notapply') g.final = 'clear';
      else if (g.officer === 'applies') {
        const row = data && data.byId.get(g.officerRow);
        const u = (unitMap && unitMap[it.unitKey]) || '';
        if (!row || r.cands.indexOf(row) < 0) { g.final = 'check'; g.finalNote = 'The row you picked is not a ruling in force on this GD date in the data now loaded. Pick it again.'; }
        else if (!isUsd(it.currency) || !(it.price > 0) || row.units.indexOf(u) < 0) { g.final = 'check'; g.finalNote = 'The row you picked cannot be compared with this item (currency, unit or price).'; }
        else {
          g.used = typeof g.officerValue === 'number' && g.officerValue > 0 ? g.officerValue : row.value;
          if (it.price < g.used) {
            g.final = 'notapplied'; g.short = g.used - it.price; g.shortTotal = it.qty > 0 ? g.short * it.qty : null;
          } else g.final = 'clear';
        }
      } else g.final = r.auto === 'below' ? 'below' : r.auto === 'ok' ? 'clear' : r.auto === 'nocover' ? 'nocover' : 'check';
      return g;
    });
    const counts = { notapplied: 0, below: 0, check: 0, clear: 0, nocover: 0, open: 0, items: items.length, before: collected.before };
    items.forEach((g) => { counts[g.final]++; if (g.officer === 'open' && (g.final === 'below' || g.final === 'check')) counts.open++; });
    return { items: items, counts: counts };
  }

  // the rows the officer can pick for an item: rulings in force on its date, in its unit
  function choices(g, unitMap) {
    const u = (unitMap && unitMap[g.unitKey]) || '';
    return (g.cands || []).filter((x) => x.units.indexOf(u) >= 0).sort((a, b) => a.value - b.value);
  }

  // per GD, for the findings card
  function byGd(view) {
    const m = new Map();
    view.items.forEach((g) => {
      const x = m.get(g.gdKey) || { notapplied: 0, below: 0, check: 0, clear: 0, nocover: 0 };
      x[g.final]++;
      m.set(g.gdKey, x);
    });
    return m;
  }
  function gdSummary(x) {
    if (!x) return '';
    const p = [];
    if (x.notapplied) p.push(x.notapplied + ' ruling not applied');
    if (x.below) p.push(x.below + ' below a ruling');
    if (x.check) p.push(x.check + ' to check');
    if (!p.length && (x.clear || x.nocover)) p.push('no shortfall found');
    return p.join(', ');
  }

  function normalizeUnitMap(m) {
    const out = {};
    if (m && typeof m === 'object') Object.keys(m).forEach((k) => { if (UNIT_CHOICES.indexOf(m[k]) > 0) out[unitKey(k)] = m[k]; });
    return out;
  }

  // one line per item, for Excel
  function toCsv(view, unitMap) {
    const q = (v) => { const t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const n4 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10000) / 10000 : '');
    const lines = [['Excel row', 'GD number', 'GD date', 'Importer', 'Item', 'HS code', 'Item description', 'Origin', 'Quantity', 'Unit as written', 'Unit (your setting)', 'Currency',
      'Assessed unit price', 'Declared unit price', 'Rulings in force for the HS code', 'Lowest ruling value (US$)', 'Highest ruling value (US$)', 'Automatic result',
      'Your result', 'Ruling row', 'Value used (US$)', 'Shortfall per unit (US$)', 'Shortfall (US$)', 'Your note', 'Result', 'Notes'].join(',')];
    view.items.forEach((g) => {
      lines.push([g.row, g.gd, dmy(g.day), g.importer, g.item, g.hs, g.desc, g.origin, n4(g.qty), g.unitRaw, UNIT_LABEL[(unitMap && unitMap[g.unitKey]) || ''], g.currency,
        n4(g.price), n4(g.declPrice), [...new Set(g.cands.map((x) => x.vr))].join(' '), n4(g.low), n4(g.high), AUTO_LABEL[g.auto],
        OFFICER_LABEL[g.officer], g.officerRowText, n4(g.used), n4(g.short), n4(g.shortTotal), g.officerNote, FINAL_LABEL[g.final],
        notesText(g)].map(q).join(','));
    });
    return lines.join('\r\n') + '\r\n';
  }
  const notesText = (g) => g.notes.map((n) => n.text).concat(g.finalNote ? [g.finalNote] : []).join(' ');

  return { FROM_DAY, UNIT_CHOICES, UNIT_LABEL, OFFICER, OFFICER_LABEL, AUTO_LABEL, FINAL_LABEL, CF_RATIO, unitKey, isUsd, dmy, usd, prepare, rowText, colsOf, collect, check, run, choices, byGd, gdSummary, normalizeUnitMap, toCsv };
});
