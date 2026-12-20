/*
 * audit-engine.js
 * Turns the cleaned table plus the audit setup into:
 *   - extra columns for the Audit Working sheet (each cell is a live Excel formula plus its value)
 *   - the rows of the "Summary of Audit" sheet
 * Yellow columns are calculated. Green columns are inputs (they may also hold a default formula).
 *
 * Order of work for every item:
 *   1. Audited import value (valuation)
 *   2. Rates: paid rate, statutory rate, audited rate  (rate = amount / its base, using the amounts actually paid)
 *   3. Audited levies: CD, ACD, RD on value; FED on value only; ST and AST on value + CD + ACD + RD + FED (not ADD); IT on that + ST + AST
 *   4. GST on Third Schedule goods (retail price basis)
 *   5. Differences per head, total evaded, total audited
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuditEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const colLetter = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const round = (x, d) => { const m = Math.pow(10, d); const s = x < 0 ? -1 : 1; return s * Math.round(Math.abs(x) * m + 1e-9) / m; };

  // Pakistan HS code: 8 digits as 0000.0000. Zeros lost by Excel are put back: 8419.899 -> 8419.8990, 401.1 -> 0401.1000.
  // Seven bare digits are taken to have lost a leading zero (4011000 -> 0401.1000). Returns null when no 4+4 code can be made.
  const normalizeHS = (v) => {
    if (v == null) return null;
    let t = typeof v === 'number' ? (Number.isFinite(v) ? (Number.isInteger(v) ? String(v) : v.toFixed(4)) : '') : String(v).trim();
    if (t === '') return null;
    const dot = t.indexOf('.');
    if (dot >= 0) {
      const a = t.slice(0, dot).replace(/\D/g, ''), b = t.slice(dot + 1).replace(/\D/g, '');
      if (!a || a.length > 4 || b.length > 4 || /[^\d.\s]/.test(t)) return null;
      return a.padStart(4, '0') + '.' + b.padEnd(4, '0');
    }
    if (!/^\d+$/.test(t)) return null;
    if (t.length === 7) t = '0' + t;
    return t.length === 8 ? t.slice(0, 4) + '.' + t.slice(4) : null;
  };
  // NTN for grouping only: kept as text (leading zeros stay), trimmed, spaces and dashes removed, upper case
  const normalizeNTN = (v) => (v == null ? '' : String(v).trim().replace(/[\s-]/g, '').toUpperCase());

  // importer name for grouping: trimmed, inner spaces collapsed, upper case
  const normalizeName = (v) => (v == null ? '' : String(v).trim().replace(/\s+/g, ' ').toUpperCase());
  // importer key per row: the NTN when it is there, otherwise the importer name ('' when both are blank)
  const importerKey = (ntn, name) => {
    const t = normalizeNTN(ntn);
    if (t !== '') return 'N:' + t;
    const m = normalizeName(name);
    return m !== '' ? 'M:' + m : '';
  };

  const LEVIES = ['CD', 'ACD', 'RD', 'FED', 'ADD', 'ST', 'AST', 'IT'];
  const LEVY_NAME = {
    CD: 'Customs Duty (CD)', ACD: 'Additional Customs Duty (ACD)', RD: 'Regulatory Duty (RD)', FED: 'Federal Excise Duty (FED)', ADD: 'Anti-Dumping Duty (ADD)',
    ST: 'Sales Tax (ST)', AST: 'Additional Sales Tax (AST)', IT: 'Income Tax (IT)', GST: 'GST (retail price basis)'
  };
  // what each levy is charged on, besides the import value
  // FED is in the ST/AST base; Anti-Dumping Duty (ADD) is not.
  const BASE_LEVIES = { CD: [], ACD: [], RD: [], FED: [], ADD: [], ST: ['CD', 'ACD', 'RD', 'FED'], AST: ['CD', 'ACD', 'RD', 'FED'], IT: ['CD', 'ACD', 'RD', 'FED', 'ST', 'AST'] };

  // branding shown on the Summary of Audit heading, its print-out and Excel footer
  const AuditEngine_BRAND = { text: 'Yusr Audit Tool by MuhammadAli', box: 'Rao', fg: 'FFFFFFFF', bg: 'FF1F4E79' };
  // "Prepared By" line on Summary / GD Wise Summary sheets and their print (not on the Notice or Observation)
  const AuditEngine_PREP = { pre: 'Prepared By: Yusr Audit Tool by MuhammadAli', box: 'Rao', post: ' | Appraising Officer | muhammadalicustoms@gmail.com' };
  function build(clean, setup, opts) {
    opts = opts || {};
    const errors = [], warnings = [];
    let concScopeText = 'Per item: only the items that claimed the exemption, levy by levy';
    if (clean.badCells && clean.badCells.length) {
      return { cols: [], summary: null, anyAudit: false, warnings, errors: ['The audit cannot be built: ' + clean.badCells.length + ' cell(s) in the tax blocks or the import value column are not numbers. Correct them in the file and load it again: ' +
        clean.badCells.slice(0, 10).map((b) => b.col + b.row + ' (' + b.header + ') "' + b.value + '"').join(', ') + (clean.badCells.length > 10 ? ', ...' : '') + '.'] };
    }
    const H = clean.headers, M = clean.meta, rows = clean.rows, n = rows.length;
    const nh = H.map(norm);
    const find = (aliases) => nh.findIndex((h) => aliases.includes(h));
    const num = (i, c) => (c >= 0 && typeof rows[i][c] === 'number' ? rows[i][c] : 0);

    const V = setup.valuation || {}, C = setup.classification || {}, E = setup.exemption || {}, G = setup.gst || {};
    const anyAudit = !!(V.on || C.on || E.on);
    const S = setup.scope || {};
    const scopeOn = !!(S.on && Array.isArray(S.flags) && S.flags.length === n);
    if (S.on && scopeOn && !S.flags.some(Boolean)) return { cols: [], summary: null, errors: ['No items are in the audit scope.'], anyAudit };
    if (!anyAudit && !G.on) return { cols: [], summary: null, errors: [], anyAudit: false };

    // ---- find the columns we need ----
    const cAssessedRs = find(['assessedimportvaluers', 'assessedimportvalue']);
    if (cAssessedRs < 0) errors.push('The Assessed Import Value (Rs) column is needed but was not found.');
    const cQty = find(['quantity']), cUnit = find(['unitprice']), cRate = find(['exchangerate']);
    const cAssessedFC = find(['assessedvaluefc']);
    if (V.on) {
      const miss = [];
      if (cQty < 0) miss.push('Quantity');
      if (cUnit < 0) miss.push('Unit_Price');
      if (cRate < 0) miss.push('Exchange_Rate');
      if (miss.length) errors.push('Valuation needs these columns, which were not found: ' + miss.join(', ') + '.');
    }
    // the foreign currency value in the GD: Assessed Value (F.C), or Quantity x Unit_Price when that column is not in the sheet
    const fcOrig = (r) => (cAssessedFC >= 0 ? colLetter(cAssessedFC + 1) + r : '(' + colLetter(cQty + 1) + r + '*' + colLetter(cUnit + 1) + r + ')');
    const fcOrigVal = (i) => (cAssessedFC >= 0 ? num(i, cAssessedFC) : num(i, cQty) * num(i, cUnit));
    const lev = {};
    M.forEach((m, c) => {
      if (m.canon && (m.block === 'paid' || m.block === 'statutory' || m.block === 'exempted')) {
        (lev[m.canon] = lev[m.canon] || { paid: -1, stat: -1, exm: -1 })[m.block === 'paid' ? 'paid' : m.block === 'statutory' ? 'stat' : 'exm'] = c;
      }
    });
    const paidCols = M.map((m, c) => (m.block === 'paid' ? c : -1)).filter((c) => c >= 0);
    const cGD = clean.positions.gd, cStatus = clean.positions.status;
    if (errors.length) return { cols: [], summary: null, errors, anyAudit };

    // Classification: for each levy one of  paid (keep what was paid), statutory (exemption not allowed),
    // typed (one rate for all items), conc (concession rate for items that claimed, statutory rate for the others)
    const cRates = C.rates || {};
    const hasRate = (k) => typeof cRates[k] === 'number' && Number.isFinite(cRates[k]);
    const modeOf = (k) => {
      if (!C.on) return E.on && E.deny && E.deny[k] ? 'statutory' : 'paid';
      const mm = C.modes && C.modes[k];
      if (mm && mm.mode) return mm.mode;
      return hasRate(k) ? 'typed' : 'paid';
    };
    const rateOf = (k) => {
      const mm = C.modes && C.modes[k];
      if (mm && typeof mm.rate === 'number' && Number.isFinite(mm.rate)) return mm.rate;
      return hasRate(k) ? cRates[k] : null;
    };
    const included = LEVIES.filter((k) => (lev[k] && (lev[k].paid >= 0 || lev[k].stat >= 0)) ||
      (C.on && ((modeOf(k) === 'typed' && rateOf(k) !== null && rateOf(k) !== 0) || (modeOf(k) === 'conc' && rateOf(k) !== null))));
    const incl = (k) => included.includes(k);
    // warn when a levy rate for the audited HS code is 0 while that levy was paid: every rupee paid would show as a negative evasion
    if (C.on) included.forEach((k) => {
      const mm = (C.modes && C.modes[k]) || {}, md = modeOf(k), r0 = rateOf(k);
      const zero = (md === 'typed' && r0 === 0) || (md === 'conc' && (r0 === 0 || mm.stat === 0));
      if (!zero || !lev[k] || lev[k].paid < 0) return;
      let amt = 0, cnt = 0;
      rows.forEach((_, i) => { if (scopeOn && !S.flags[i]) return; const v = num(i, lev[k].paid); if (v > 0) { amt += v; cnt++; } });
      if (cnt) warnings.push(k + ' rate for the audited HS code is entered as 0%' + (md === 'conc' ? (mm.stat === 0 ? ' (statutory rate at audited HS)' : ' (concession rate)') : '') + ', but ' + k + ' of Rs ' + Math.round(amt).toLocaleString('en-US') + ' was paid on ' + cnt + ' item(s). Those items will show a negative evaded ' + k + '. If the audited HS code carries ' + k + ', enter its rate; if ' + k + ' should stay as paid, choose "Keep as paid".');
    });

    // ---- column registry ----
    const cols = [], pos = {}, store = {};
    const add = (c) => { pos[c.key] = cols.length; cols.push(c); };
    const SHEET0 = H.length + 2; // first new column (Total Paid sits at H.length + 1)
    const letter = (key) => colLetter(SHEET0 + pos[key]);
    const ref = (key, r) => letter(key) + r;
    const ov = (c, r) => colLetter(c + 1) + r;
    const get = (key, i) => store[key][i];
    const TOTALPAID = (r) => colLetter(H.length + 1) + r;
    const paidRef = (k, r) => (lev[k] && lev[k].paid >= 0 ? ov(lev[k].paid, r) : '0');
    const statRef = (k, r) => (lev[k] && lev[k].stat >= 0 ? ov(lev[k].stat, r) : '0');
    const paidVal = (k, i) => (lev[k] && lev[k].paid >= 0 ? num(i, lev[k].paid) : 0);
    const statVal = (k, i) => (lev[k] && lev[k].stat >= 0 ? num(i, lev[k].stat) : 0);

    const INPUT = 'input', CALC = 'calc';
    const AMT = '#,##0.00', PCT = '0.00"%"'; // a rate worked out from amounts is kept in full in the cell (rounding it to 4 decimals left a few rupees of false difference on big values) and shown to 2 decimals with a % sign

    // paid-side base used to turn an amount into a rate
    const pBaseParts = (k, r) => {
      const parts = [ov(cAssessedRs, r)];
      BASE_LEVIES[k].forEach((b) => { if (lev[b] && lev[b].paid >= 0) parts.push(ov(lev[b].paid, r)); });
      return parts;
    };
    const pBaseVal = (k, i) => num(i, cAssessedRs) + BASE_LEVIES[k].reduce((a, b) => a + paidVal(b, i), 0);
    // statutory-side base: value plus the statutory amounts of the levies it is charged on
    const sBaseParts = (k, r) => {
      const parts = [ov(cAssessedRs, r)];
      BASE_LEVIES[k].forEach((b) => { if (lev[b] && lev[b].stat >= 0) parts.push(ov(lev[b].stat, r)); });
      return parts;
    };
    const sBaseVal = (k, i) => num(i, cAssessedRs) + BASE_LEVIES[k].reduce((a, b) => a + statVal(b, i), 0);
    const rateCol = (key, header, k, kind) => {
      const isPaid = kind === 'paid';
      const has = lev[k] && (isPaid ? lev[k].paid : lev[k].stat) >= 0;
      const bParts = isPaid ? pBaseParts : sBaseParts, bVal = isPaid ? pBaseVal : sBaseVal;
      add({
        key, header, kind: CALC, fmt: PCT,
        f: has ? (r) => 'IFERROR(' + (isPaid ? paidRef(k, r) : statRef(k, r)) + '/(' + bParts(k, r).join('+') + ')*100,0)' : null,
        v: (i) => { if (!has) return 0; const b = bVal(k, i); return b ? (isPaid ? paidVal(k, i) : statVal(k, i)) / b * 100 : 0; }
      });
    };

    // ---- 0. audit scope (which items are audited) ----
    if (scopeOn) add({ key: 'scope', header: 'In audit scope', kind: INPUT, fmt: 'General', f: null, v: (i) => (S.flags[i] ? 'Yes' : 'No') });
    const inScope = (r) => ref('scope', r) + '="Yes"';
    const isIn = (i) => !scopeOn || get('scope', i) === 'Yes';

    // ---- 1. audited import value ----
    if (anyAudit) {
      if (V.on) {
        const price = typeof V.price === 'number' && Number.isFinite(V.price) ? V.price : null;
        const landing = typeof V.landingPct === 'number' ? V.landingPct : 1;
        add({ key: 'aup', header: 'Audited Unit Price', kind: INPUT, fmt: '#,##0.00##', f: null, v: () => price });
        add({ key: 'land', header: 'Landing charges', kind: INPUT, fmt: PCT, f: null, v: () => landing });
        add({
          key: 'val', header: 'Value F.C (Quantity x Audited Price)', kind: CALC, fmt: AMT,
          f: (r) => ov(cQty, r) + '*IF(ISNUMBER(' + ref('aup', r) + '),' + ref('aup', r) + ',' + ov(cUnit, r) + ')',
          v: (i) => num(i, cQty) * (get('aup', i) === null ? num(i, cUnit) : get('aup', i))
        });
        add({
          key: 'ins', header: 'Insurance F.C (as in the GD)', kind: CALC, fmt: AMT,
          f: (r) => 'IFERROR(' + ov(cAssessedRs, r) + '/(1+' + ref('land', r) + '/100)/' + ov(cRate, r) + '-' + fcOrig(r) + ',0)',
          v: (i) => { const rt = num(i, cRate); return rt ? num(i, cAssessedRs) / (1 + get('land', i) / 100) / rt - fcOrigVal(i) : 0; }
        });
        add({
          key: 'lnd', header: 'Landing Charges F.C', kind: CALC, fmt: AMT,
          f: (r) => '(' + ref('val', r) + '+' + ref('ins', r) + ')*' + ref('land', r) + '/100',
          v: (i) => (get('val', i) + get('ins', i)) * get('land', i) / 100
        });
        add({
          key: 'afc', header: 'Audited Value F.C', kind: CALC, fmt: AMT,
          f: (r) => ref('val', r) + '+' + ref('ins', r) + '+' + ref('lnd', r),
          v: (i) => get('val', i) + get('ins', i) + get('lnd', i)
        });
        add({
          key: 'aiv', header: 'Audited Import Value Rs', kind: CALC, fmt: AMT,
          f: (r) => (scopeOn ? 'IF(' + inScope(r) + ',ROUND(' + ref('afc', r) + '*' + ov(cRate, r) + ',2),' + ov(cAssessedRs, r) + ')' : 'ROUND(' + ref('afc', r) + '*' + ov(cRate, r) + ',2)'),
          v: (i) => (isIn(i) ? round(get('afc', i) * num(i, cRate), 2) : num(i, cAssessedRs))
        });
      } else {
        add({ key: 'aiv', header: 'Audited Import Value Rs', kind: CALC, fmt: AMT, f: (r) => ov(cAssessedRs, r), v: (i) => num(i, cAssessedRs) });
      }

      // ---- 2. rates ----
      included.forEach((k) => rateCol('pr_' + k, k + ' paid rate', k, 'paid'));
      included.forEach((k) => rateCol('sr_' + k, k + ' statutory rate', k, 'stat'));
      // concession rates (only for levies set to "allowed at this rate if claimed")
      included.forEach((k) => {
        if (modeOf(k) !== 'conc') return;
        const cr = rateOf(k);
        add({ key: 'cr_' + k, header: k + ' concession rate', kind: INPUT, fmt: PCT, f: null, v: () => cr });
        const mm = C.modes && C.modes[k];
        // statutory rate at the audited HS code, for items that did not claim the exemption
        if (mm && typeof mm.stat === 'number' && Number.isFinite(mm.stat)) add({ key: 'ns_' + k, header: k + ' statutory rate at audited HS', kind: INPUT, fmt: PCT, f: null, v: () => mm.stat });
      });
      // an importer claimed the exemption on a levy when the Exempted amount is above zero and the rate paid is below the statutory rate
      // (the rate test stops a CD-only claim, which lowers the ST base, from counting as an ST claim)
      const exmRef = (k, r) => (lev[k] && lev[k].exm >= 0 ? ov(lev[k].exm, r) : '(' + statRef(k, r) + '-' + paidRef(k, r) + ')');
      const exmVal = (k, i) => (lev[k] && lev[k].exm >= 0 ? num(i, lev[k].exm) : statVal(k, i) - paidVal(k, i));
      // claim flags for concession levies; "importer" scope spreads a claim to the importer's other items under the same assessed HS code
      const cImpNtn = find(['ntn']), cImpName = find(['importername']), cHsA = find(['assessedhscode', 'hscode']);
      const cImp = cImpNtn >= 0 ? cImpNtn : cImpName;
      let impScope = C.concScope === 'importer';
      if (impScope && included.some((k) => modeOf(k) === 'conc') && (cImp < 0 || cHsA < 0)) {
        warnings.push('The importer (NTN or name) or Assessed HS code column was not found, so the concession is given per item only.');
        impScope = false;
      }
      if (impScope) concScopeText = 'Per importer: all items of an importer under the same assessed HS code, where it claimed the exemption on any of them, levy by levy';
      const krng = (key) => colLetter(SHEET0 + pos[key]) + '2:' + colLetter(SHEET0 + pos[key]) + (n + 1);
      // normalised Assessed HS code (shown whenever classification is audited) and importer key (for per-importer grouping)
      if (C.on && cHsA >= 0) {
        const badHS = [];
        rows.forEach((r, i) => { const raw = r[cHsA]; if (raw != null && String(raw).trim() !== '' && normalizeHS(raw) === null) badHS.push(colLetter(cHsA + 1) + (i + 2) + ' "' + String(raw).trim() + '"'); });
        if (badHS.length) warnings.push('These Assessed HS codes are not in the 0000.0000 form and were kept as they are: ' + badHS.slice(0, 20).join(', ') + (badHS.length > 20 ? ' and ' + (badHS.length - 20) + ' more' : '') + '.');
        add({ key: 'hsn', header: 'Assessed HS (normalised)', kind: INPUT, fmt: '@', f: null, v: (i) => { const raw = rows[i][cHsA]; const h = normalizeHS(raw); return h !== null ? h : (raw == null ? '' : String(raw).trim()); } });
      }
      if (impScope && cImp === cImpNtn) {
        const numNtn = [];
        rows.forEach((r, i) => { if (typeof r[cImp] === 'number') numNtn.push(colLetter(cImp + 1) + (i + 2) + ' (' + r[cImp] + ')'); });
        if (numNtn.length) warnings.push('These NTN cells are stored as numbers, so any leading zeros may already be lost; they were used as they are: ' + numNtn.slice(0, 20).join(', ') + (numNtn.length > 20 ? ' and ' + (numNtn.length - 20) + ' more' : '') + '.');
      }
      if (impScope) add({ key: 'impn', header: 'Importer (normalised)', kind: INPUT, fmt: '@', f: null, v: (i) => importerKey(cImpNtn >= 0 ? rows[i][cImpNtn] : null, cImpName >= 0 ? rows[i][cImpName] : null) });
      included.forEach((k) => {
        if (modeOf(k) !== 'conc') return;
        add({
          key: 'cl_' + k, header: k + ' claimed (item)', kind: CALC, fmt: '0',
          f: (r) => 'IF(AND(' + exmRef(k, r) + '>0,' + ref('pr_' + k, r) + '<' + ref('sr_' + k, r) + '-0.01),1,0)',
          v: (i) => (exmVal(k, i) > 0 && get('pr_' + k, i) < get('sr_' + k, i) - 0.01 ? 1 : 0)
        });
        if (impScope) add({
          key: 'cs_' + k, header: k + ' claimed (importer + HS code)', kind: CALC, fmt: '0',
          f: (r) => 'IF(OR(' + ref('impn', r) + '="",' + ref('hsn', r) + '=""),' + ref('cl_' + k, r) + ',IF(SUMPRODUCT((' + krng('impn') + '=' + ref('impn', r) + ')*(' + krng('hsn') + '=' + ref('hsn', r) + ')*(' + krng('cl_' + k) + '=1))>0,1,0))',
          v: (i) => {
            const a = get('impn', i), h = get('hsn', i);
            if (a === '' || h === '') return get('cl_' + k, i);
            return rows.some((_, j) => get('cl_' + k, j) === 1 && get('impn', j) === a && get('hsn', j) === h) ? 1 : 0;
          }
        });
      });
      const clKey = (k) => (impScope ? 'cs_' : 'cl_') + k;
      included.forEach((k) => {
        const mode = modeOf(k);
        const H_ = k + ' audited rate';
        if (mode === 'typed') add({ key: 'ar_' + k, header: H_, kind: INPUT, fmt: PCT, f: null, v: () => rateOf(k) });
        else if (mode === 'statutory' && !(lev[k] && lev[k].stat >= 0)) {
          // no Statutory column for this levy: keep the paid rate rather than charging nothing
          warnings.push('There is no ' + k + ' Statutory column, so ' + k + ' is audited at the rate actually paid (the exemption on ' + k + ' could not be disallowed).');
          add({ key: 'ar_' + k, header: H_, kind: INPUT, fmt: PCT, f: (r) => ref('pr_' + k, r), v: (i) => get('pr_' + k, i) });
        }
        else if (mode === 'statutory') add({ key: 'ar_' + k, header: H_, kind: INPUT, fmt: PCT, f: (r) => ref('sr_' + k, r), v: (i) => get('sr_' + k, i) });
        else if (mode === 'conc') add({
          key: 'ar_' + k, header: H_, kind: INPUT, fmt: PCT,
          f: (r) => 'IF(' + ref(clKey(k), r) + '=1,' + ref('cr_' + k, r) + ',' + ref(('ns_' + k) in pos ? 'ns_' + k : 'sr_' + k, r) + ')',
          v: (i) => (get(clKey(k), i) === 1 ? get('cr_' + k, i) : get(('ns_' + k) in pos ? 'ns_' + k : 'sr_' + k, i))
        });
        else add({ key: 'ar_' + k, header: H_, kind: INPUT, fmt: PCT, f: (r) => ref('pr_' + k, r), v: (i) => get('pr_' + k, i) });
      });

      // ---- 3. audited levies ----
      included.forEach((k) => {
        const chain = BASE_LEVIES[k].filter(incl);
        add({
          key: 'a_' + k, header: k + ' audited', kind: CALC, fmt: AMT,
          f: (r) => {
            const core = 'ROUND((' + [ref('aiv', r)].concat(chain.map((b) => ref('a_' + b, r))).join('+') + ')*' + ref('ar_' + k, r) + '/100,2)';
            return scopeOn ? 'IF(' + inScope(r) + ',' + core + ',' + paidRef(k, r) + ')' : core;
          },
          v: (i) => (isIn(i) ? round((get('aiv', i) + chain.reduce((a, b) => a + get('a_' + b, i), 0)) * get('ar_' + k, i) / 100, 2) : paidVal(k, i))
        });
      });
    }

    // ---- 4. GST on Third Schedule goods ----
    const srcAmt = (k, r) => (anyAudit && incl(k) ? ref('a_' + k, r) : paidRef(k, r));
    const srcVal = (k, i) => (anyAudit && incl(k) ? get('a_' + k, i) : paidVal(k, i));
    const IV = (r) => (anyAudit ? ref('aiv', r) : ov(cAssessedRs, r));
    const IVv = (i) => (anyAudit ? get('aiv', i) : num(i, cAssessedRs));
    if (G.on) {
      const uplift = typeof G.upliftPct === 'number' ? G.upliftPct : 130;
      // Applicable rate = the rate at which ST was paid at import on this item: paid ST / (value + paid CD + ACD + RD).
      const hasPaidST = lev.ST && lev.ST.paid >= 0;
      if (hasPaidST && !('pr_ST' in pos)) rateCol('pr_ST', 'ST paid rate', 'ST', 'paid');
      if (hasPaidST) {
        add({ key: 'gr', header: 'GST rate (ST paid rate)', kind: INPUT, fmt: PCT, f: (r) => ref('pr_ST', r), v: (i) => get('pr_ST', i) });
        const z = rows.reduce((a, _, i) => a + (paidVal('ST', i) > 0 ? 0 : 1), 0);
        if (z) warnings.push(z + ' item(s) paid no Sales Tax at import, so their GST rate is 0% and no GST is due on them (no evasion is counted).');
      } else {
        warnings.push('There is no Sales Tax Payable column, so GST is worked out at 18%. Change the GST rate column in the Audit Working sheet if another rate applies.');
        add({ key: 'gr', header: 'GST rate', kind: INPUT, fmt: PCT, f: null, v: () => 18 });
      }
      add({ key: 'gu', header: 'GST uplift', kind: INPUT, fmt: PCT, f: null, v: () => uplift });
      const gbK = ['CD', 'ACD', 'RD', 'FED', 'IT'];
      // Every other duty or tax paid at import (surcharge, ...) is in the base too; ST, AST, GST and Anti-Dumping Duty are left out.
      const gbO = paidCols.filter((c) => ![...gbK, 'ST', 'AST', 'GST', 'ADD'].includes(M[c].canon));
      add({
        key: 'gb', header: 'Retail price estimate', kind: CALC, fmt: AMT,
        f: (r) => 'ROUND((' + [IV(r)].concat(gbK.map((k) => srcAmt(k, r)), gbO.map((c) => ov(c, r))).join('+') + ')*' + ref('gu', r) + '/100,2)',
        v: (i) => round((IVv(i) + gbK.reduce((a, k) => a + srcVal(k, i), 0) + gbO.reduce((a, c) => a + num(i, c), 0)) * get('gu', i) / 100, 2)
      });
      add({
        key: 'gt', header: 'GST on retail price', kind: CALC, fmt: AMT,
        f: (r) => 'ROUND(' + ref('gb', r) + '*' + ref('gr', r) + '/100,2)',
        v: (i) => round(get('gb', i) * get('gr', i) / 100, 2)
      });
      add({
        key: 'gx', header: 'GST audited (after ST and AST)', kind: CALC, fmt: AMT,
        f: (r) => {
          // No ST paid (0% rate) -> no GST due; a negative result is not counted either (audited GST is never below GST paid).
          const core = 'IF(' + ref('gr', r) + '<=0,' + paidRef('GST', r) + ',MAX(' + paidRef('GST', r) + ',ROUND(' + ref('gt', r) + '-' + srcAmt('ST', r) + '-' + srcAmt('AST', r) + ',2)))';
          return scopeOn ? 'IF(' + inScope(r) + ',' + core + ',' + paidRef('GST', r) + ')' : core;
        },
        v: (i) => (isIn(i) && get('gr', i) > 0 ? Math.max(paidVal('GST', i), round(get('gt', i) - srcVal('ST', i) - srcVal('AST', i), 2)) : paidVal('GST', i))
      });
    }

    // ---- 5. differences and totals ----
    const diffKeys = [];
    // a levy audited below what was paid gives a negative difference. setup.negMode says what to do with it:
    // 'zero' = count it as 0, 'include' = keep it and add it in, 'exclude' = show it on the item but leave it out of the totals
    const NM = ['zero', 'include', 'exclude'].includes(setup.negMode) ? setup.negMode : null;
    const NEG_TEXT = { zero: 'set to 0', include: 'kept negative and included in the totals', exclude: 'kept negative on the item row but left out of the totals' };
    const rawF = (k) => (r) => 'ROUND(' + ref('a_' + k, r) + '-' + paidRef(k, r) + ',2)';
    const rawV = (k) => (i) => round(get('a_' + k, i) - paidVal(k, i), 2);
    if (anyAudit) included.forEach((k) => {
      if (NM === 'exclude') add({ key: 'r_' + k, header: k + ' differential (calculated)', kind: 'diff', fmt: AMT, f: rawF(k), v: rawV(k) });
      add({
        key: 'd_' + k, header: k + ' differential' + (NM === 'exclude' ? ' (counted)' : ''), kind: 'diff', fmt: AMT,
        f: NM === 'zero' ? (r) => 'MAX(0,' + rawF(k)(r) + ')' : NM === 'exclude' ? (r) => 'MAX(0,' + ref('r_' + k, r) + ')' : rawF(k),
        v: NM === 'include' || !NM ? rawV(k) : (i) => Math.max(0, rawV(k)(i))
      });
      diffKeys.push('d_' + k);
    });
    if (G.on) {
      add({
        key: 'd_GST', header: 'GST differential', kind: 'diff', fmt: AMT,
        f: (r) => 'ROUND(' + ref('gx', r) + '-' + paidRef('GST', r) + ',2)',
        v: (i) => round(get('gx', i) - paidVal('GST', i), 2)
      });
      diffKeys.push('d_GST');
    }
    const totalPaidVal = (i) => paidCols.reduce((a, c) => a + num(i, c), 0);
    add({
      key: 'tpb', header: 'Total Paid', kind: 'total', fmt: AMT,
      f: (r) => TOTALPAID(r),
      v: (i) => round(totalPaidVal(i), 2)
    });
    add({
      key: 'tev', header: 'Total Evaded', kind: 'total', fmt: AMT,
      f: (r) => 'ROUND(' + diffKeys.map((k) => ref(k, r)).join('+') + ',2)',
      v: (i) => round(diffKeys.reduce((a, k) => a + get(k, i), 0), 2)
    });
    add({
      key: 'tau', header: 'Total Audited', kind: 'total', fmt: AMT,
      f: (r) => 'ROUND(' + TOTALPAID(r) + '+' + ref('tev', r) + ',2)',
      v: (i) => round(totalPaidVal(i) + get('tev', i), 2)
    });

    // helper: 1 on the first (in-scope) item of every GD, else 0. Counting GDs from this column is fast on big files.
    const gdLetter = colLetter(cGD + 1);
    add({
      key: 'gdc', header: 'GD counted (helper)', kind: CALC, fmt: '0',
      f: (r) => (scopeOn
        ? 'IF(AND(' + inScope(r) + ',COUNTIFS(' + gdLetter + '$2:' + gdLetter + r + ',' + gdLetter + r + ',' + letter('scope') + '$2:' + letter('scope') + r + ',"Yes")=1),1,0)'
        : 'IF(COUNTIF(' + gdLetter + '$2:' + gdLetter + r + ',' + gdLetter + r + ')=1,1,0)'),
      v: (i) => {
        if (!isIn(i)) return 0;
        const g = rows[i][cGD];
        for (let k = 0; k < i; k++) if (isIn(k) && rows[k][cGD] === g) return 0;
        return 1;
      }
    });

    // ---- evaluate values in column order, then materialise the cells ----
    cols.forEach((c) => { store[c.key] = rows.map((_, i) => c.v(i)); });
    // every negative item/levy, for the review step and the summary
    const negatives = [], cImpN = find(['importername']);
    if (anyAudit) for (let i = 0; i < n; i++) included.forEach((k) => {
      const x = rawV(k)(i);
      if (x < 0) negatives.push({ row: i + 2, gd: rows[i][cGD], item: i + 1, importer: cImpN >= 0 ? rows[i][cImpN] : '', levy: k, amount: x });
    });
    // the values above are worked out in the order the columns were added. Now fix the order the columns appear in:
    // the statutory rates after the audited rates, and the totals as Total Paid, Total Audited, Total Evaded
    let laid = cols.slice();
    if (laid.some((c) => c.key.indexOf('ar_') === 0)) {
      const stat = laid.filter((c) => c.key.indexOf('sr_') === 0);
      const rest = laid.filter((c) => c.key.indexOf('sr_') !== 0);
      let lastAr = -1;
      rest.forEach((c, i) => { if (c.key.indexOf('ar_') === 0) lastAr = i; });
      laid = rest.slice(0, lastAr + 1).concat(stat, rest.slice(lastAr + 1));
    }
    const totalKeys = ['tpb', 'tau', 'tev'];
    const at = laid.findIndex((c) => totalKeys.indexOf(c.key) >= 0);
    const blk = totalKeys.map((k) => laid.find((c) => c.key === k));
    laid = laid.filter((c) => totalKeys.indexOf(c.key) < 0);
    laid.splice(at, 0, ...blk);
    laid.forEach((c, i) => { pos[c.key] = i; });
    cols.length = 0; laid.forEach((c) => cols.push(c));
    const outCols = cols.map((c) => ({
      key: c.key, header: c.header, kind: c.kind, fmt: c.fmt,
      cells: rows.map((_, i) => ({ f: c.f ? c.f(i + 2) : null, v: store[c.key][i] }))
    }));

    // ---- Summary of Audit ----
    // Every cell of a block carries box:true (the page draws a border round it). span:n merges n columns.
    const AW = "'" + (opts.sheetName || 'Audit Working') + "'!";
    const rng = (letterStr) => AW + '$' + letterStr + '$2:$' + letterStr + '$' + (n + 1);
    const origRng = (c) => rng(colLetter(c + 1));
    const newRng = (key) => rng(letter(key));
    const sum = (arr) => arr.reduce((a, b) => a + b, 0);
    const inRows = rows.map((_, i) => isIn(i));
    const nIn = inRows.filter(Boolean).length;
    const scopeR = scopeOn ? newRng('scope') : null;
    const SUMR = (r) => (scopeOn ? 'SUMIF(' + scopeR + ',"Yes",' + r + ')' : 'SUM(' + r + ')');
    const vsum = (fn) => rows.reduce((a, _, i) => a + (inRows[i] ? fn(i) : 0), 0);
    const rows_ = [];
    const BRAND = AuditEngine_BRAND;
    const T = (v, o) => Object.assign({ v }, o || {});
    const bx = (v, o) => T(v, Object.assign({ box: true }, o || {}));
    const BLOCK = 'FFD5DEE5', HEADF = 'FFE3E8ED', SECF = 'FFD4E6F7';
    const MONEY = '#,##0';
    const HR = { bold: true, fill: HEADF, wrap: true };
    const cP = 'C', cA = 'D', cD = 'E'; // Paid, Audited, Difference columns of the duty and taxes block

    // block 1: Summary of Audit
    rows_.push([bx('Summary of Audit', { bold: true, size: 14, fill: BLOCK, span: 2 }), bx(BRAND.text, { bold: true, fill: BLOCK, span: 2, align: 'right', brand: true }), bx(BRAND.box, { bold: true, color: BRAND.fg, fill: BRAND.bg, align: 'center', brand: true })]);
    if (opts.description) rows_.push([bx('Description', { span: 2 }), bx(String(opts.description), { span: 3, wrap: true })]);
    const uniq = (c) => { if (c < 0) return null; const s2 = new Set(rows.map((r) => r[c]).filter((x) => x != null && x !== '')); return s2.size === 1 ? [...s2][0] : (s2.size > 1 ? 'Several (' + s2.size + ')' : null); };
    const imp = uniq(find(['importername'])), ntn = uniq(find(['ntn']));
    if (imp) rows_.push([bx('Importer', { span: 2 }), bx(imp, { span: 3 })]);
    if (ntn) rows_.push([bx('NTN', { span: 2 }), bx(String(ntn), { span: 3 })]);
    if (opts.fileName) rows_.push([bx('Source file', { span: 2 }), bx(opts.fileName, { span: 3 })]);
    const aspects = [V.on && 'Valuation', C.on && 'Classification' + (C.hs ? ' (audited HS code ' + (normalizeHS(C.hs) || C.hs) + ')' : ''), E.on && !C.on && 'Exemption', G.on && 'GST on Third Schedule goods'].filter(Boolean);
    rows_.push([bx('Aspects audited', { span: 2 }), bx(aspects.join(', '), { span: 3 })]);
    if (C.on) {
      const parts = [], kept = [];
      included.forEach((k) => {
        const m = modeOf(k), r = rateOf(k);
        if (m === 'typed') parts.push(k + ' ' + r + '% for all items');
        else if (m === 'statutory') parts.push(k + ' at the statutory rate (exemption not allowed)');
        else if (m === 'conc') parts.push(k + ' ' + r + '% where the exemption was claimed, otherwise ' + (C.modes[k] && typeof C.modes[k].stat === 'number' ? C.modes[k].stat + '% (statutory at the audited HS code)' : 'statutory'));
        else kept.push(k);
      });
      if (kept.length) parts.push(kept.join(', ') + ' as paid');
      rows_.push([bx('Rates applied', { span: 2 }), bx(parts.join('; '), { span: 3 })]);
      if (included.some((k) => modeOf(k) === 'conc')) rows_.push([bx('Concession given to', { span: 2 }), bx(concScopeText, { span: 3 })]);
    }
    if (scopeOn) rows_.push([bx('Audit scope', { span: 2 }), bx(S.text || 'Selected items only', { span: 3 })]);
    rows_.push([]);
    rows_.push([bx('Case figures', { bold: true, fill: SECF, span: 5 })]);
    const uniqueGDs = new Set(rows.filter((_, i) => inRows[i]).map((r) => r[cGD])).size;
    const gdFormula = 'SUM(' + newRng('gdc') + ')';
    const caseRows = scopeOn ? [
      ['Items in the file', 'COUNTA(' + origRng(cGD) + ')', n, '#,##0'],
      ['Items in audit scope', 'COUNTIF(' + scopeR + ',"Yes")', nIn, '#,##0'],
      ['GDs in audit scope', gdFormula, uniqueGDs, '#,##0'],
      ['Assessed import value, items in scope (Rs)', 'ROUND(' + SUMR(origRng(cAssessedRs)) + ',0)', round(vsum((i) => num(i, cAssessedRs)), 0), MONEY]
    ] : [
      ['No. of entries (item rows)', 'COUNTA(' + origRng(cGD) + ')', n, '#,##0'],
      ['No. of GDs', gdFormula, uniqueGDs, '#,##0'],
      ['Assessed import value (Rs)', 'ROUND(SUM(' + origRng(cAssessedRs) + '),0)', round(sum(rows.map((_, i) => num(i, cAssessedRs))), 0), MONEY]
    ];
    if (anyAudit) caseRows.push([scopeOn ? 'Audited import value, items in scope (Rs)' : 'Audited import value (Rs)', 'ROUND(' + SUMR(newRng('aiv')) + ',0)', round(vsum((i) => store.aiv[i]), 0), MONEY]);
    caseRows.forEach((r) => rows_.push([bx(r[0], { span: 2 }), bx(r[2], { f: r[1], fmt: r[3], span: 3 })]));
    rows_.push([]);

    // block 2: duty and taxes
    rows_.push([bx('Duty and taxes (Rs)', { bold: true, fill: SECF, span: 5 })]);
    rows_.push([bx('Head', { bold: true, span: 2 }), bx('Paid', { bold: true }), bx('Audited', { bold: true }), bx('Difference (evaded)', { bold: true })]);
    const firstDataRow = rows_.length + 1; // Excel row number of the first head row
    const headRows = included.slice();
    if (G.on) headRows.push('GST');
    let paidSum = 0, audSum = 0;
    headRows.forEach((k, j) => {
      const rowNo = firstDataRow + j;
      const paidCol = lev[k] && lev[k].paid >= 0 ? lev[k].paid : -1;
      const paidV = round(paidCol >= 0 ? vsum((i) => num(i, paidCol)) : 0, 0);
      const paidF = paidCol >= 0 ? 'ROUND(' + SUMR(origRng(paidCol)) + ',0)' : null;
      let audV, audF;
      if (k === 'GST') { audV = round(vsum((i) => store.gx[i]), 0); audF = 'ROUND(' + SUMR(newRng('gx')) + ',0)'; }
      else if (anyAudit && (NM === 'zero' || NM === 'exclude')) { audV = paidV + round(vsum((i) => store['d_' + k][i]), 0); audF = cP + rowNo + '+ROUND(' + SUMR(newRng('d_' + k)) + ',0)'; }
      else if (anyAudit) { audV = round(vsum((i) => store['a_' + k][i]), 0); audF = 'ROUND(' + SUMR(newRng('a_' + k)) + ',0)'; }
      else { audV = paidV; audF = cP + rowNo; }
      paidSum += paidV; audSum += audV;
      rows_.push([bx(LEVY_NAME[k], { span: 2 }), bx(paidV, { f: paidF, fmt: MONEY }), bx(audV, { f: audF, fmt: MONEY }), bx(audV - paidV, { f: cA + rowNo + '-' + cP + rowNo, fmt: MONEY })]);
    });
    const lastHeadRow = firstDataRow + headRows.length - 1;
    const otherRow = lastHeadRow + 1;
    const totalPaidAll = round(vsum((i) => totalPaidVal(i)), 0);
    const otherV = totalPaidAll - paidSum;
    rows_.push([
      bx('Other heads (not audited)', { span: 2 }),
      bx(otherV, { f: 'ROUND(' + SUMR(rng(colLetter(H.length + 1))) + ',0)-SUM(' + cP + firstDataRow + ':' + cP + lastHeadRow + ')', fmt: MONEY }),
      bx(otherV, { f: cP + otherRow, fmt: MONEY }),
      bx(0, { f: cA + otherRow + '-' + cP + otherRow, fmt: MONEY })
    ]);
    const TOT = { bold: true, fill: HEADF, fmt: MONEY };
    rows_.push([
      bx('Total', { bold: true, span: 2 }),
      bx(paidSum + otherV, { f: 'SUM(' + cP + firstDataRow + ':' + cP + otherRow + ')', bold: true, fmt: MONEY }),
      bx(audSum + otherV, { f: 'SUM(' + cA + firstDataRow + ':' + cA + otherRow + ')', bold: true, fmt: MONEY }),
      bx(audSum - paidSum, { f: 'SUM(' + cD + firstDataRow + ':' + cD + otherRow + ')', bold: true, fmt: MONEY })
    ]);
    rows_.push([T(AuditEngine_PREP.pre + AuditEngine_PREP.box + AuditEngine_PREP.post, { prep: true })]);
    rows_.push([]);

    // ---- importers (for the importer-wise block and the importer column) ----
    const cNtn = find(['ntn']), cName = find(['importername']);
    const gdHeads = anyAudit ? included.concat(G.on ? ['GST'] : []) : ['GST'];
    const shownHeads = gdHeads.filter((k) => Math.abs(vsum((i) => store['d_' + k][i])) >= 0.5);
    const impKey = (r) => {
      const ntn = cNtn >= 0 && r[cNtn] != null && String(r[cNtn]).trim() !== '' ? r[cNtn] : null;
      const nm = cName >= 0 && r[cName] != null ? String(r[cName]).trim() : '';
      return importerKey(ntn, nm) || 'M:';
    };
    const grp = new Map();
    rows.forEach((r, i) => {
      if (!inRows[i]) return;
      const k = impKey(r);
      let g = grp.get(k);
      if (!g) { g = { key: k, byNtn: k.charAt(0) === 'N', ntn: k.charAt(0) === 'N' ? r[cNtn] : '', names: new Map(), idx: [] }; grp.set(k, g); }
      const nm = cName >= 0 && r[cName] != null ? String(r[cName]).trim() : '';
      g.names.set(nm, (g.names.get(nm) || 0) + 1);
      g.idx.push(i);
    });
    grp.forEach((g) => {
      g.name = [...g.names.entries()].sort((x, y) => y[1] - x[1])[0][0] || '(no name)';
      const at = (fn) => g.idx.reduce((a, i) => a + fn(i), 0);
      g.gds = new Set(g.idx.map((i) => rows[i][cGD])).size;
      g.iv = at((i) => num(i, cAssessedRs));
      g.aiv = V.on ? at((i) => store.aiv[i]) : 0;
      g.paid = at((i) => totalPaidVal(i));
      g.ev = at((i) => store.tev[i]);
      g.h = shownHeads.map((k) => at((i) => store['d_' + k][i]));
    });
    const impList = [...grp.values()].filter((g) => Math.round(g.ev) !== 0).sort((x, y) => y.ev - x.ev);
    const impRank = new Map(impList.map((g, j) => [g.key, j]));
    const showImp = grp.size >= 2 && impList.length > 0 && shownHeads.length > 0 && (cNtn >= 0 || cName >= 0);

    // block 4: GD-wise differential (GDs where evasion was found), grouped by importer
    const gdOrder = [], gdPosn = new Map();
    rows.forEach((r) => { const g = r[cGD]; if (!gdPosn.has(g)) { gdPosn.set(g, gdOrder.length); gdOrder.push(g); } });
    const agg = gdOrder.map(() => ({ iv: 0, aiv: 0, ikey: null, iname: '', h: gdHeads.reduce((o, k) => { o[k] = { paid: 0, pay: 0 }; return o; }, {}) }));
    rows.forEach((r, i) => {
      if (!inRows[i]) return;
      const a = agg[gdPosn.get(r[cGD])];
      if (a.ikey === null) { a.ikey = impKey(r); const gg = grp.get(a.ikey); a.iname = gg ? gg.name : ''; }
      a.iv += num(i, cAssessedRs);
      if (V.on) a.aiv += store.aiv[i];
      gdHeads.forEach((k) => {
        const h = a.h[k];
        h.paid += paidVal(k, i);
        h.pay += k === 'GST' ? store.gx[i] : store['a_' + k][i];
      });
    });
    const evOf = (a) => sum(shownHeads.map((k) => round(a.h[k].pay, 0) - round(a.h[k].paid, 0)));
    const gdList = gdOrder.map((g, j) => ({ g, a: agg[j], pos: j, rank: impRank.has(agg[j].ikey) ? impRank.get(agg[j].ikey) : 1e9 }))
      .filter((x) => evOf(x.a) !== 0)
      .sort((x, y) => x.rank - y.rank || (x.a.ikey < y.a.ikey ? -1 : x.a.ikey > y.a.ikey ? 1 : 0) || x.pos - y.pos);

    rows_.push([T('Notes', { bold: true })]);
    rows_.push([T('Levies are worked out to 2 decimals for each item on the Audit Working sheet. Totals here are rounded to the whole rupee.')]);
    rows_.push([T('CD, ACD and RD are charged on the audited import value, FED on the audited import value only. ST and AST on value + CD + ACD + RD + FED (Anti-Dumping Duty is not in this base). IT on that plus ST and AST.')]);
    rows_.push([T('The importer-wise and GD-wise tables (on the GD Wise Differential sheet; the GD Wise Summary sheet adds each GD up) list only importers and GDs with a differential, and add up all the items of each. Importers are grouped by NTN and listed by the size of the difference; GDs follow the same order, with a total after each importer. Heads are shown where evasion was found. Each line is rounded to the rupee, so a column total can differ by a rupee or two from the duty and taxes block.')]);
    // rows with evasion are highlighted on the Audit Working sheet (live rule on the Total Evaded cell, which already uses the counted differences)
    const nEv = rows.reduce((a, _, i) => a + (store.tev[i] > 0 ? 1 : 0), 0);
    rows_.push([T('Highlighted rows in Audit Working = evasion found (Total Evaded above 0)', { span: 2 }), bx(nEv, { f: 'COUNTIF(' + newRng('tev') + ',">0")', fmt: '#,##0' })]);
    if (negatives.length || NM) {
      // count and sum of the negative differences, worked out again from the audited and paid columns so the choice does not change them
      const negParts = included.map((k) => {
        const pc = lev[k] && lev[k].paid >= 0 ? lev[k].paid : -1;
        return 'ROUND(' + newRng('a_' + k) + (pc >= 0 ? '-' + origRng(pc) : '') + ',2)';
      });
      const sc = scopeOn ? '*(' + scopeR + '="Yes")' : '';
      const negIn = negatives.filter((x) => isIn(x.row - 2));
      const nCnt = negIn.length, nSum = round(negIn.reduce((a, x) => a + x.amount, 0), 2);
      rows_.push([T('Negative differences (audited below paid, valuation/classification/exemption): ' + (NM ? NEG_TEXT[NM] : 'no choice made') + '. GST is never negative (set to 0).', { bold: true })]);
      rows_.push([T('Number of negative item levies', { span: 2 }), bx(nCnt, { f: negParts.map((x) => 'SUMPRODUCT((' + x + '<0)' + sc + ')').join('+'), fmt: '#,##0' })]);
      rows_.push([T('Sum of the negative differences (Rs)', { span: 2 }), bx(nSum, { f: 'ROUND(' + negParts.map((x) => 'SUMPRODUCT((' + x + '<0)' + sc + '*' + x + ')').join('+') + ',2)', fmt: MONEY })]);
    }
    if (scopeOn) rows_.push([T('Only the items marked Yes in the In audit scope column are audited. The other items show no difference and are left out of the figures above.')]);
    warnings.forEach((w) => rows_.push([T('Warning: ' + w, { bold: true })]));
    if (G.on) rows_.push([T('GST = (audited value + CD + ACD + RD + IT + every other duty or tax paid except ST, AST, GST and Anti-Dumping Duty) x uplift % x GST rate, less ST, AST and GST already paid; a negative result counts as 0. The GST rate is the rate at which ST was paid on the item (paid ST / (value + CD + ACD + RD + FED)).')]);

    // print area / Print Summary: everything above this line (the GD-wise table is placed last so it can be left out)
    rows_.push([]);
    const printRows = rows_.length;
    // the Summary sheet holds the rows above; the importer-wise and GD-wise tables below go on the GD Wise Differential sheet
    // block 3: importer-wise differential (only when the file has several importers)
    if (showImp) {
      const nC = 5 + (V.on ? 1 : 0) + 3 + shownHeads.length + 1;
      const CN = (j) => colLetter(j + 1);
      rows_.push([bx('Importer-wise differential (importers where evasion was found)', { bold: true, fill: BLOCK, span: Math.max(nC, 5) })]);
      const hdr = [bx('Sr. No.', Object.assign({ align: 'center' }, HR)), bx('Importer Name', Object.assign({ align: 'center' }, HR)), bx('NTN', Object.assign({ align: 'center' }, HR)),
        bx('No. of GDs', Object.assign({ align: 'center' }, HR)), bx('Import Value', Object.assign({ align: 'center' }, HR))];
      if (V.on) hdr.push(bx('Audited Import Value', Object.assign({ align: 'center' }, HR)));
      hdr.push(bx('Paid Duty & Taxes', Object.assign({ align: 'center' }, HR)), bx('Audited Duty & Taxes', Object.assign({ align: 'center' }, HR)), bx('Difference (evaded)', Object.assign({ align: 'center' }, HR)));
      shownHeads.forEach((k) => hdr.push(bx('Evaded ' + k, Object.assign({ align: 'center' }, HR))));
      hdr.push(bx('Total Evasion', Object.assign({ align: 'center' }, HR)));
      rows_.push(hdr);
      const i0 = rows_.length + 1;
      const gdR0 = origRng(cGD), scopeCrit = scopeOn ? ',' + scopeR + ',"Yes"' : '';
      const sums = new Array(nC).fill(0);
      impList.forEach((g, t) => {
        const rowNo = i0 + t;
        const keyR = g.byNtn ? origRng(cNtn) : origRng(cName), keyRef = (g.byNtn ? '$C' : '$B') + rowNo;
        // exact text match on the importer key (SUMIFS would treat 01234567 and 1234567 as the same number)
        // NTNs are matched the way they are grouped: spaces and dashes removed, case ignored
        // same key as importerKey(): NTN with spaces and dashes removed, else the name with spaces trimmed and collapsed; "=" ignores case
        const kTxt = '"' + g.key.slice(2).replace(/"/g, '""') + '"';
        const ntnBlank = cNtn >= 0 ? '(TRIM(' + origRng(cNtn) + '&"")="")' : '1';
        const keyEq = g.byNtn ? '(SUBSTITUTE(SUBSTITUTE(TRIM(' + keyR + '&"")," ",""),"-","")=' + kTxt + ')'
          : '(' + ntnBlank + '*(' + (cName >= 0 ? 'TRIM(' + origRng(cName) + '&"")' : '""') + '=' + kTxt + '))';
        const SIFI = (range) => 'SUMPRODUCT(' + keyEq + (scopeOn ? '*(' + scopeR + '="Yes")' : '') + '*' + range + ')';
        const gdF = 'SUMPRODUCT(' + keyEq + '*' + newRng('gdc') + ')';
        const cells = [bx(t + 1, { fmt: '0', align: 'center' }), bx(g.name, { align: 'left', wrap: true }),
          bx(g.byNtn ? g.ntn : '', Object.assign({ align: 'center' }, typeof g.ntn === 'number' ? { fmt: '0' } : {}))];
        cells.push(bx(g.gds, { f: gdF, fmt: '#,##0' })); sums[3] += g.gds;
        const ivV = round(g.iv, 0);
        cells.push(bx(ivV, { f: 'ROUND(' + SIFI(origRng(cAssessedRs)) + ',0)', fmt: MONEY })); sums[4] += ivV;
        let col = 5;
        if (V.on) { const v = round(g.aiv, 0); cells.push(bx(v, { f: 'ROUND(' + SIFI(newRng('aiv')) + ',0)', fmt: MONEY })); sums[col] += v; col++; }
        const paidV = round(g.paid, 0), evV = round(g.ev, 0), audV = paidV + evV;
        const Lp = CN(col), Le = CN(col + 2);
        cells.push(bx(paidV, { f: 'ROUND(' + SIFI(rng(colLetter(H.length + 1))) + ',0)', fmt: MONEY }));
        cells.push(bx(audV, { f: Lp + rowNo + '+' + Le + rowNo, fmt: MONEY }));
        cells.push(bx(evV, { f: 'ROUND(' + SIFI(newRng('tev')) + ',0)', fmt: MONEY, bold: true }));
        sums[col] += paidV; sums[col + 1] += audV; sums[col + 2] += evV;
        col += 3;
        const headRefs = [];
        let headTotal = 0;
        shownHeads.forEach((k, j) => {
          const v = round(g.h[j], 0);
          cells.push(bx(v, { f: 'ROUND(' + SIFI(newRng('d_' + k)) + ',0)', fmt: MONEY }));
          sums[col] += v; headTotal += v; headRefs.push(CN(col) + rowNo); col++;
        });
        // Total Evasion = the evaded amounts of the levies in this row added together
        cells.push(bx(headTotal, { f: headRefs.join('+'), fmt: MONEY, bold: true }));
        sums[col] += headTotal;
        rows_.push(cells);
      });
      const i1 = i0 + impList.length - 1;
      const tot = [bx('Total', { bold: true, fill: HEADF, span: 3 })];
      for (let j = 3; j < nC; j++) tot.push(bx(sums[j], Object.assign({ f: 'SUM(' + CN(j) + i0 + ':' + CN(j) + i1 + ')' }, TOT)));
      rows_.push(tot);
      rows_.push([]);
    }

    const gdMeta = []; // where each GD-wise row sits on the Summary sheet (for the consolidated sheet)
    if (shownHeads.length && gdList.length) {
      const nCols = 4 + (V.on ? 1 : 0) + 3 * shownHeads.length + 1;
      const CN = (j) => colLetter(j + 1);
      rows_.push([bx('GD-wise differential (GDs where evasion was found, grouped by importer)', { bold: true, fill: BLOCK, span: Math.max(nCols, 5) })]);
      const hdr = [bx('Sr. No.', Object.assign({ align: 'center' }, HR)), bx('GD No.', Object.assign({ align: 'center' }, HR)), bx('Importer Name', Object.assign({ align: 'center' }, HR)), bx('Import Value', Object.assign({ align: 'center' }, HR))];
      if (V.on) hdr.push(bx('Audited Import Value', Object.assign({ align: 'center' }, HR)));
      shownHeads.forEach((k) => {
        hdr.push(bx(k + ' Paid', Object.assign({ align: 'center' }, HR)), bx(k + ' Payable', Object.assign({ align: 'center' }, HR)), bx('Evaded ' + k, Object.assign({ align: 'center' }, HR)));
      });
      hdr.push(bx('Total Evaded', Object.assign({ align: 'center' }, HR)));
      rows_.push(hdr);
      const g0 = rows_.length + 1;
      const gdR = origRng(cGD);
      const SIF = (rowNo, range) => (scopeOn ? 'SUMIFS(' + range + ',' + gdR + ',$B' + rowNo + ',' + scopeR + ',"Yes")' : 'SUMIF(' + gdR + ',$B' + rowNo + ',' + range + ')');
      const colSums = new Array(nCols).fill(0);
      const manyImporters = new Set(gdList.map((x) => x.a.ikey)).size >= 2;
      const SUBF = { bold: true, fill: HEADF, fmt: MONEY };
      let rowNo = g0, curKey = null, curStart = g0, curCount = 0, curSums = new Array(nCols).fill(0);
      const gdWord = (n) => n + (n === 1 ? ' GD' : ' GDs');
      // total of the importer whose GDs have just been listed (SUBTOTAL, so the grand total never counts it twice)
      const closeGroup = () => {
        if (!manyImporters || curKey === null) return;
        const cells = [bx('Total: ' + gdWord(curCount), { bold: true, fill: HEADF, span: 3 })];
        for (let j = 3; j < nCols; j++) cells.push(bx(curSums[j], Object.assign({ f: 'SUBTOTAL(9,' + CN(j) + curStart + ':' + CN(j) + (rowNo - 1) + ')' }, SUBF)));
        rows_.push(cells);
        rowNo++;
      };
      gdList.forEach((x, t) => {
        const a = x.a;
        if (curKey !== a.ikey) {
          closeGroup();
          curKey = a.ikey; curStart = rowNo; curCount = 0; curSums = new Array(nCols).fill(0);
        }
        curCount++;
        const cells = [bx(t + 1, { fmt: '0', align: 'center' }), bx(x.g, { align: 'left' }), bx(a.iname, { align: 'left', wrap: true })];
        const add = (j, v) => { colSums[j] += v; curSums[j] += v; };
        const ivV = round(a.iv, 0);
        cells.push(bx(ivV, { f: 'ROUND(' + SIF(rowNo, origRng(cAssessedRs)) + ',0)', fmt: MONEY }));
        add(3, ivV);
        let col = 4;
        if (V.on) { const v = round(a.aiv, 0); cells.push(bx(v, { f: 'ROUND(' + SIF(rowNo, newRng('aiv')) + ',0)', fmt: MONEY })); add(col, v); col++; }
        const evCells = [];
        shownHeads.forEach((k) => {
          const paidCol = lev[k] && lev[k].paid >= 0 ? lev[k].paid : -1;
          const pV = round(a.h[k].paid, 0), qV = round(a.h[k].pay, 0);
          const payKey = k === 'GST' ? 'gx' : 'a_' + k;
          const Lp = CN(col), Lq = CN(col + 1);
          cells.push(bx(pV, { f: paidCol >= 0 ? 'ROUND(' + SIF(rowNo, origRng(paidCol)) + ',0)' : null, fmt: MONEY }));
          cells.push(bx(qV, { f: 'ROUND(' + SIF(rowNo, newRng(payKey)) + ',0)', fmt: MONEY }));
          cells.push(bx(qV - pV, { f: Lq + rowNo + '-' + Lp + rowNo, fmt: MONEY }));
          add(col, pV); add(col + 1, qV); add(col + 2, qV - pV);
          evCells.push(CN(col + 2) + rowNo);
          col += 3;
        });
        const tot = evOf(a);
        cells.push(bx(tot, { f: evCells.join('+'), fmt: MONEY, bold: true }));
        add(col, tot);
        rows_.push(cells);
        gdMeta.push({ r: rows_.length, gd: x.g, importer: a.iname, iv: ivV, aiv: round(a.aiv, 0), heads: shownHeads.reduce((o, k) => { o[k] = { paid: round(a.h[k].paid, 0), pay: round(a.h[k].pay, 0) }; return o; }, {}), ev: tot });
        rowNo++;
      });
      closeGroup();
      const gLast = rowNo - 1;
      const totalRow = [bx('Total: ' + gdWord(gdList.length), { bold: true, fill: BLOCK, span: 3 })];
      for (let j = 3; j < nCols; j++) {
        totalRow.push(bx(colSums[j], { f: 'SUBTOTAL(9,' + CN(j) + g0 + ':' + CN(j) + gLast + ')', fmt: MONEY, bold: true, fill: BLOCK }));
      }
      rows_.push(totalRow);
      rows_.push([]);
    } else {
      rows_.push([bx('GD-wise differential', { bold: true, fill: BLOCK, span: 5 })]);
      rows_.push([bx('No differential was found on any GD.', { span: 5 })]);
      rows_.push([]);
    }

    const nColsAll = shownHeads.length ? Math.max(4 + (V.on ? 1 : 0) + 3 * shownHeads.length + 1, 5 + (V.on ? 1 : 0) + 3 + shownHeads.length + 1) : 5;
    const widths = [];
    for (let j = 0; j < Math.max(5, nColsAll); j++) widths.push(j === 0 ? 8 : j === 1 ? 34 : j === 2 ? 30 : j === 3 ? 20 : j === 4 ? 22 : 18);

    return {
      cols: outCols, summary: { rows: rows_, widths: widths, printRows: printRows, evaded: audSum - paidSum, gdTable: { heads: shownHeads.slice(), aiv: !!V.on, rows: gdMeta } },
      errors, warnings, anyAudit, included,
      totals: { evaded: round(vsum((i) => store.tev[i]), 2), audited: round(vsum((i) => store.tau[i]), 2), paid: round(vsum((i) => totalPaidVal(i)), 2) },
      scopeCol: scopeOn ? SHEET0 + pos.scope : null,
      itemsInScope: nIn,
      negMode: NM, negatives: negatives.filter((x) => isIn(x.row - 2)),
      needsNegChoice: !NM && negatives.some((x) => isIn(x.row - 2)),
      tevCol: SHEET0 + pos.tev,
      negCols: anyAudit ? included.map((k) => SHEET0 + pos[(NM === 'exclude' ? 'r_' : 'd_') + k]) : [],
      store,
      docItems: (function () {
        // per item figures for the Documents module: paid and payable amount and rate of every levy (payable = paid + counted differential)
        const cD = find(['gddate', 'date']), cDs = find(['itemdescription', 'description', 'goodsdescription']);
        const cHs = find(['assessedhscode', 'hscode']), cHd = find(['declaredhscode']);
        const cN = find(['ntn']), cI = find(['importername']);
        const heads = included.slice(); if (G.on) heads.push('GST');
        const out = [];
        rows.forEach((r, i) => {
          if (!inRows[i]) return;
          const lv = {};
          heads.forEach((k) => {
            const paid = paidVal(k, i), dk = store['d_' + k] ? store['d_' + k][i] : 0;
            const pr = k === 'GST' ? (store.gr ? store.gr[i] : 0) : (store['pr_' + k] ? store['pr_' + k][i] : 0);
            const ar = k === 'GST' ? pr : (store['ar_' + k] ? store['ar_' + k][i] : pr);
            lv[k] = { paid: paid, pay: round(paid + dk, 2), prate: pr, arate: ar };
          });
          const hs = (c) => (c >= 0 && r[c] != null && r[c] !== '' ? (normalizeHS(r[c]) || String(r[c]).trim()) : '');
          out.push({ row: i + 2, gd: r[cGD], date: cD >= 0 ? r[cD] : null, desc: cDs >= 0 && r[cDs] != null ? String(r[cDs]) : '',
            hs: hs(cHs), hsDecl: hs(cHd) || hs(cHs), ntn: cN >= 0 && r[cN] != null ? String(r[cN]).trim() : '', importer: cI >= 0 && r[cI] != null ? String(r[cI]).trim() : '',
            value: num(i, cAssessedRs), aiv: store.aiv ? store.aiv[i] : num(i, cAssessedRs), ev: store.tev[i], lev: lv });
        });
        return { heads: heads, items: out, aspects: { valuation: !!V.on, classification: !!C.on, exemption: !!(E.on && !C.on), gst: !!G.on }, auditHs: C.on && C.hs ? (normalizeHS(C.hs) || String(C.hs)) : '' };
      })()
    };
  }

  return { build, colLetter, normalizeHS, normalizeNTN, normalizeName, importerKey, LEVIES, LEVY_NAME, BRAND: AuditEngine_BRAND, PREP: AuditEngine_PREP };
});
