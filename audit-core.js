/*
 * audit-core.js
 * Step 1 of the audit workbench: read a GD-wise sheet, find its column blocks by
 * heading (never by column letter), clean it, and report what was found.
 * No spreadsheet library in here, only plain arrays, so it can be tested in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuditCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- helpers ---------- */
  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const colLetter = (n) => { let t = ''; while (n > 0) { const m = (n - 1) % 26; t = String.fromCharCode(65 + m) + t; n = Math.floor((n - 1) / 26); } return t; };
  const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const toNum = (v) => {
    if (isBlank(v)) return 0;
    if (typeof v === 'number') return v;
    // strip Rs / PKR, commas and spaces; (x) is read as -x
    let t = String(v).replace(/rs\.?|pkr|,|\s/gi, '');
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (t === '') return NaN;
    const n = Number(t);
    return Number.isFinite(n) ? (neg ? -n : n) : NaN;
  };

  /* ---------- settings ---------- */

  // Headings the user does not need in the working copy (matched by heading, ignoring case, spaces and underscores).
  const DEFAULT_DROP = [
    'Tracking_ID', 'Declaration_Type_Code', 'Declaration',
    'GD_Date', 'Clear_Date', 'IGM_No', 'IGM_Index', 'IGM_Date',
    'Exporter_Name', 'Port_Of_Shipment_Name', 'GrossWeight', 'NetWeight', 'Weight_Unit',
    'Item_ID', 'Item id 1', 'Item id 2', 'Item id 3', 'Item id 4', 'item_id',
    'SRL', 'GD TYPE', 'GD CATEGORY', 'Machine_No_Collectorate',
    'LC_No', 'LC_Date', 'BL_No', 'BL_Date', 'IGM_Collectorate',
    'Shipping_Line_Code', 'Shipping_Line_Name', 'AS_Shed_Code', 'Shed_Name', 'Vessel_Flight_Name'
  ];

  // Levy heading (after removing Paid / Payable / Statutory / Exempt) -> short name used in the audit.
  const LEVY_CANON = {
    customsduty: 'CD', customduty: 'CD',
    salestax: 'ST',
    additionalsalestax: 'AST', addsaletax: 'AST', addsalestax: 'AST',
    incometax: 'IT',
    additionalcustomduty: 'ACD', additionalcustomsduty: 'ACD', additionalcustomsduties: 'ACD',
    regduty: 'RD', regulatoryduty: 'RD',
    federalexciseduty: 'FED', fed: 'FED',
    antidumpingduty: 'ADD', antidumping: 'ADD', add: 'ADD',
    gensaletax: 'GST', generalsalestax: 'GST', gst: 'GST'
  };
  // These heads feed the audit calculations, so they are never removed, even if every cell is blank.
  const PROTECTED = new Set(['CD', 'ACD', 'RD', 'FED', 'ADD', 'ST', 'AST', 'IT', 'GST']);

  // Item and importer details the audit always needs; they cannot be removed from the working copy.
  const LOCKED_HEADINGS = [
    'NTN', 'Importer_Name', 'Exchange_Rate', 'Currency_Abbreviation',
    'Assessed_Hs_Code', 'Declared_Hs_Code', 'HS_Code', 'Item Description', 'Origin_Country',
    'Quantity', 'Quantity_Unit_Code', 'Unit_Price',
    'Assessed_Import_Value_Rs', 'Declared_Import_value_Rs'
  ];

  // Columns the app needs to find in the main part of the sheet.
  const KEY_ALIASES = {
    gd: ['gdnocomplete', 'gdno', 'gdnumber'],
    status: ['gdstatus'],
    importValue: ['assessedimportvaluers', 'assessedimportvalue']
  };

  // Main-part columns that hold numbers the audit uses. Text in them is read the same way as the tax blocks.
  const VALUE_COLS = ['assessedimportvaluers', 'assessedimportvalue', 'declaredimportvaluers', 'declaredimportvalue',
    'quantity', 'unitprice', 'exchangerate', 'assessedvaluefc'];

  /* ---------- header row ---------- */
  function findHeaderRow(grid, maxScan) {
    const limit = Math.min(maxScan || 15, grid.length);
    for (let r = 0; r < limit; r++) {
      const row = grid[r] || [];
      // the heading row must hold a GD number heading and at least two "Item id" marker headings
      let gd = false, items = 0;
      for (const v of row) {
        if (typeof v !== 'string') continue;
        const h = norm(v);
        if (KEY_ALIASES.gd.includes(h)) gd = true;
        if (/^itemid\d*$/.test(h)) items++;
      }
      if (gd && items >= 2) return r;
    }
    throw new Error('Could not find a heading row (with a GD number heading and the "Item id" marker columns) in the first ' + limit + ' rows of this sheet.');
  }

  /* ---------- blocks ---------- */
  function classifyBlock(headings) {
    const score = { paid: 0, statutory: 0, exempted: 0, sro: 0 };
    for (const h of headings) {
      const n = norm(h);
      if (n.endsWith('paid') || n.endsWith('payable')) score.paid++;
      else if (n.endsWith('statutory')) score.statutory++;
      else if (n.endsWith('exempted') || n.endsWith('exempt')) score.exempted++;
      else if (n.startsWith('sro') || n.startsWith('srl') || n.startsWith('serial') || n.startsWith('dutyid')) score.sro++;
    }
    let best = 'unknown', top = 0;
    for (const k of Object.keys(score)) if (score[k] > top) { top = score[k]; best = k; }
    return best;
  }

  // The first "Item ID" column is the item key. Every later "Item id" column starts a new block.
  function detectBlocks(headers) {
    const idx = [];
    headers.forEach((h, i) => { if (/^itemid\d*$/.test(norm(h))) idx.push(i); });
    if (idx.length < 2) {
      throw new Error('Could not find the "Item id" marker columns that start the Paid, Statutory and Exempted blocks.');
    }
    const keyIdx = idx[0];
    const seps = idx.slice(1);
    const blocks = seps.map((s, k) => {
      const end = k + 1 < seps.length ? seps[k + 1] : headers.length;
      const cols = [];
      for (let i = s + 1; i < end; i++) if (!isBlank(headers[i])) cols.push(i);
      return { marker: s, cols, type: classifyBlock(cols.map((i) => headers[i])) };
    });
    return { keyIdx, firstMarker: seps[0], blocks };
  }

  const SUFFIX = /[\s_]*(paid|payable|statutory|exempted|exempt)\s*$/i;
  function levyOf(heading) {
    const label = String(heading).replace(SUFFIX, '').trim();
    const key = norm(label);
    return { label, key, canon: LEVY_CANON[key] || null };
  }

  /* ---------- exemption slots (SRO, serial, duty head) ---------- */
  function sroSlots(headings) {
    // headings arrive in groups of three: SRO / serial / duty head, repeated per slot
    return { slots: Math.floor(headings.length / 3), leftover: headings.length % 3 };
  }

  /* ---------- dates and HS codes (shared with the page) ---------- */

  // A GD date as YYYY-MM-DD, or '' when it cannot be read. Takes Excel dates, Excel day numbers,
  // 2024-01-31, 31-01-2024, 31/01/2024, 31-Jan-2024 and other text dates the browser can read.
  function isoDay(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
    if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10) : '';
    const t = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
    const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const m = t.match(/^(\d{1,2})[-\/. ](\d{1,2}|[A-Za-z]{3})[A-Za-z]*[-\/. ,]+(\d{4})/);
    if (m) {
      const mo = /\d/.test(m[2]) ? Number(m[2]) : MON[m[2].toLowerCase()], d = Number(m[1]);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return m[3] + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      return '';
    }
    const d = new Date(t);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }

  // Pakistan HS code as 0000.0000, or null. Same rule as AuditEngine.normalizeHS (zeros lost by Excel are put back).
  function normalizeHS(v) {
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
  }

  /* ---------- data checks ---------- */

  // Every check the upload goes through. level: error = the audit cannot be built until it is fixed,
  // warn = the figures may be wrong, info = read in a way the officer should know about.
  const CHECKS = {
    notNumber: { level: 'error', label: 'Not a number', means: 'A tax amount or the assessed import value cannot be read as a number. The audit stays blocked until the file is corrected.' },
    dupItem: { level: 'warn', label: 'Repeated GD item', means: 'The same GD number and item number appear on more than one row, so the item would be counted more than once.' },
    noGd: { level: 'warn', label: 'No GD number', means: 'The row has data but no GD number, so it was left out of the working copy and the audit.' },
    gdSplit: { level: 'warn', label: 'GD details differ', means: 'Rows of the same GD have a different GD date, NTN or importer name.' },
    gdShape: { level: 'warn', label: 'Unusual GD number', means: 'The GD number is not written like most GD numbers in this file.' },
    noItem: { level: 'warn', label: 'No item number', means: 'The item number is blank, so repeated items cannot be checked for this row.' },
    dateBad: { level: 'warn', label: 'GD date not readable', means: 'The GD date is blank or cannot be read, and the GD number carries no date either. The row is left out when you pick fiscal years or dates.' },
    dateRange: { level: 'warn', label: 'GD date out of range', means: 'The GD date is before 2000 or later than today.' },
    hsBad: { level: 'warn', label: 'HS code not valid', means: 'The HS code is blank or cannot be read as an 8-digit 0000.0000 code.' },
    valueZero: { level: 'warn', label: 'No import value', means: 'The assessed import value is blank or zero, so every levy charged on value comes out as 0.' },
    textBad: { level: 'warn', label: 'Value not a number', means: 'A quantity, unit price or exchange rate cannot be read as a number, so the audit takes it as 0.' },
    negative: { level: 'warn', label: 'Negative amount', means: 'A tax amount or the import value is below zero.' },
    noPaid: { level: 'warn', label: 'No paid amounts', means: 'Every Paid cell of the row is blank, so the row may be cut off or incomplete.' },
    recon: { level: 'warn', label: 'Statutory not Paid + Exempted', means: 'For this levy, Statutory differs from Paid + Exempted by more than Rs 1.' },
    textNum: { level: 'info', label: 'Number stored as text', means: 'A value was typed as text in Excel. It has been read as a number, the same way as the tax amounts.' }
  };
  const CHECK_ORDER = Object.keys(CHECKS);
  const MAX_ISSUES = 20000; // rows kept in the list; the counts always cover everything

  // shape of a GD number: letters become A, runs of digits become 9 (KAPE-HC-12345-01-01-2024 -> A-A-9-9-9-9)
  const gdShapeOf = (v) => String(v).trim().toUpperCase().replace(/[A-Z]+/g, 'A').replace(/\d+/g, '9').replace(/\s+/g, ' ');
  const gdNumDay = (g) => { const m = String(g == null ? '' : g).match(/(\d{2})-(\d{2})-(\d{4})\s*$/); return m ? isoDay(m[1] + '-' + m[2] + '-' + m[3]) : ''; };
  const rs = (n) => (Math.round(n * 100) / 100).toLocaleString('en-US');
  const show = (v) => (v instanceof Date ? (isNaN(v) ? '' : v.toISOString().slice(0, 10)) : v == null ? '' : String(v));

  function dataChecks(x) {
    const { headers, dataRows, cols, gdIdx, keyIdx, dIdx } = x;
    const today = x.today || new Date().toISOString().slice(0, 10);
    const counts = {};
    CHECK_ORDER.forEach((k) => { counts[k] = 0; });
    const issues = [];
    const gdOf = new Map(dataRows.map((r) => [r.src, r.cells[gdIdx]]));
    const add = (check, row, colIdx, value, note) => {
      counts[check]++;
      if (issues.length >= MAX_ISSUES) return;
      issues.push({
        check, row, gd: show(gdOf.has(row) ? gdOf.get(row) : ''),
        column: colIdx == null || colIdx < 0 ? '' : headers[colIdx] + ' (' + colLetter(colIdx + 1) + ')',
        value: show(value), note: note || ''
      });
    };
    const find = (aliases) => headers.findIndex((h) => aliases.includes(norm(h)));

    // rows left out for want of a GD number
    x.skippedSrc.forEach((row) => add('noGd', row, gdIdx, '', ''));

    // cells that block the audit
    x.badCells.forEach((b) => add('notNumber', b.row, headers.findIndex((h, i) => colLetter(i + 1) === b.col), b.value, ''));

    // repeated GD items, and rows with no item number
    const seen = new Map();
    for (const r of dataRows) {
      const item = r.cells[keyIdx];
      if (isBlank(item)) { add('noItem', r.src, keyIdx, '', ''); continue; }
      const k = String(r.cells[gdIdx]).trim().toUpperCase() + '|' + String(item).trim().toUpperCase();
      if (seen.has(k)) add('dupItem', r.src, keyIdx, item, 'same GD and item as row ' + seen.get(k));
      else seen.set(k, r.src);
    }

    // GD numbers written unlike most others (only when one way of writing them clearly dominates)
    const shapes = new Map();
    for (const r of dataRows) { const sh = gdShapeOf(r.cells[gdIdx]); shapes.set(sh, (shapes.get(sh) || 0) + 1); }
    let topShape = null, topN = 0;
    for (const [sh, n] of shapes) if (n > topN) { topN = n; topShape = sh; }
    if (dataRows.length >= 5 && topN / dataRows.length >= 0.8) {
      const example = dataRows.find((r) => gdShapeOf(r.cells[gdIdx]) === topShape);
      for (const r of dataRows) {
        if (gdShapeOf(r.cells[gdIdx]) !== topShape) add('gdShape', r.src, gdIdx, r.cells[gdIdx], 'most look like ' + String(example.cells[gdIdx]).trim());
      }
    }

    // one GD should carry one date, one NTN and one importer name
    const ntnIdx = find(['ntn']), nameIdx = find(['importername']);
    const same = [
      { i: dIdx, key: (v) => isoDay(v) || show(v).trim() },
      { i: ntnIdx, key: (v) => show(v).trim().replace(/[\s-]/g, '').toUpperCase() },
      { i: nameIdx, key: (v) => show(v).trim().replace(/\s+/g, ' ').toUpperCase() }
    ].filter((f) => f.i >= 0);
    const firstOf = new Map();
    for (const r of dataRows) {
      const g = String(r.cells[gdIdx]).trim().toUpperCase();
      if (!firstOf.has(g)) { firstOf.set(g, r); continue; }
      const f0 = firstOf.get(g);
      for (const f of same) {
        if (f.key(r.cells[f.i]) !== f.key(f0.cells[f.i])) add('gdSplit', r.src, f.i, r.cells[f.i], 'row ' + f0.src + ' of the same GD has ' + (show(f0.cells[f.i]) || '(blank)'));
      }
    }

    // GD dates
    if (dIdx >= 0) {
      for (const r of dataRows) {
        const d = isoDay(r.cells[dIdx]);
        if (!d) { if (!gdNumDay(r.cells[gdIdx])) add('dateBad', r.src, dIdx, r.cells[dIdx], ''); continue; }
        if (d < '2000-01-01' || d > today) add('dateRange', r.src, dIdx, r.cells[dIdx], 'read as ' + d);
      }
    }

    // HS codes
    // (a column that is blank in every row is not in use, so it is not checked)
    const hsCols = headers.map((h, i) => (['assessedhscode', 'declaredhscode', 'hscode'].includes(norm(h)) ? i : -1))
      .filter((i) => i >= 0 && dataRows.some((r) => !isBlank(r.cells[i])));
    for (const r of dataRows) {
      for (const i of hsCols) if (!normalizeHS(r.cells[i])) add('hsBad', r.src, i, r.cells[i], isBlank(r.cells[i]) ? 'blank' : '');
    }

    // import value
    const ivIdx = find(KEY_ALIASES.importValue);
    if (ivIdx >= 0) {
      for (const r of dataRows) {
        const v = r.cells[ivIdx], n = toNum(v);
        if (isBlank(v) || n === 0) add('valueZero', r.src, ivIdx, v, isBlank(v) ? 'blank' : '');
        else if (n < 0) add('negative', r.src, ivIdx, v, '');
      }
    }
    x.textBad.forEach((b) => add('textBad', b.row, headers.findIndex((h, i) => colLetter(i + 1) === b.col), b.value, ''));
    x.textNums.forEach((b) => add('textNum', b.row, headers.findIndex((h, i) => colLetter(i + 1) === b.col), b.value, 'read as ' + toNum(b.value)));

    // tax amounts
    const taxCols = cols.filter((c) => c.block === 'paid' || c.block === 'statutory' || c.block === 'exempted');
    const paidCols = taxCols.filter((c) => c.block === 'paid');
    for (const r of dataRows) {
      for (const c of taxCols) { const n = toNum(r.cells[c.i]); if (n < 0) add('negative', r.src, c.i, r.cells[c.i], ''); }
      if (paidCols.length && paidCols.every((c) => isBlank(r.cells[c.i]))) add('noPaid', r.src, -1, '', paidCols.length + ' Paid columns blank');
    }
    x.reconRows.forEach((m) => add('recon', m.row, -1, '', m.levy + ': Paid ' + rs(m.paid) + ' + Exempted ' + rs(m.exempted) + ' vs Statutory ' + rs(m.statutory)));

    issues.sort((a, b) => a.row - b.row || CHECK_ORDER.indexOf(a.check) - CHECK_ORDER.indexOf(b.check));
    const summary = CHECK_ORDER.filter((k) => counts[k] > 0).map((k) => Object.assign({ check: k, count: counts[k] }, CHECKS[k]));
    const rowsWithIssues = new Set(issues.filter((i) => CHECKS[i.check].level !== 'info').map((i) => i.row)).size;
    const blanks = [...x.blankByCol.values()].sort((a, b) => b.count - a.count);
    return {
      summary, issues, counts,
      total: Object.keys(counts).reduce((a, k) => a + (CHECKS[k].level === 'info' ? 0 : counts[k]), 0),
      rowsWithIssues, truncated: issues.length >= MAX_ISSUES,
      blankTax: blanks
    };
  }

  // The list of problems as CSV text (opens in Excel), one line per problem.
  function checksToCsv(checks) {
    const q = (v) => { const t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const lines = [['Excel row', 'GD number', 'Check', 'Level', 'Column', 'Value', 'Detail'].join(',')];
    for (const i of checks.issues) {
      const c = CHECKS[i.check];
      lines.push([i.row, i.gd, c.label, c.level === 'error' ? 'Must fix' : c.level === 'warn' ? 'Check' : 'For information', i.column, i.value, i.note].map(q).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  /* ---------- main cleaning routine ---------- */
  function cleanData(grid, opts) {
    opts = opts || {};
    const warnings = [];
    const hr = findHeaderRow(grid);
    const headers = (grid[hr] || []).map((h) => (h == null ? '' : String(h).trim()));
    const { keyIdx, firstMarker, blocks } = detectBlocks(headers);

    const find = (aliases) => headers.findIndex((h) => aliases.includes(norm(h)));
    const gdIdx = find(KEY_ALIASES.gd);
    const statusIdx = find(KEY_ALIASES.status);
    const ivIdx = find(KEY_ALIASES.importValue);
    if (gdIdx < 0) throw new Error('Could not find the GD number column (expected a heading like GD_NO_Complete).');
    if (ivIdx < 0) warnings.push('Assessed import value column not found, so import value totals are not shown.');

    const lockedSet = new Set(LOCKED_HEADINGS.map(norm));
    const dropList = (opts.dropList && opts.dropList.length ? opts.dropList : DEFAULT_DROP);
    const dropSet = new Set(dropList.map(norm));
    const headerNorms = new Set(headers.map(norm));
    const notFound = dropList.filter((h) => !headerNorms.has(norm(h)));

    // describe every column
    const cols = [];
    headers.forEach((h, i) => {
      if (isBlank(h)) return;
      let block = 'main', role = '';
      if (i === keyIdx) { role = 'key'; }
      const b = blocks.find((bl) => bl.marker === i || bl.cols.includes(i));
      if (b) {
        if (b.marker === i) { block = 'marker'; role = 'marker'; } else block = b.type;
      }
      const c = { i, header: h, norm: norm(h), block, role, levy: null };
      if (block === 'paid' || block === 'statutory' || block === 'exempted') c.levy = levyOf(h);
      cols.push(c);
    });

    // rows to keep: the GD number must be present
    const dataRows = [];
    let skipped = 0;
    const skippedSrc = [];
    for (let r = hr + 1; r < grid.length; r++) {
      const row = grid[r] || [];
      const anyData = row.some((v) => !isBlank(v));
      if (!anyData) continue;
      if (isBlank(row[gdIdx])) { skipped++; skippedSrc.push(r + 1); continue; }
      dataRows.push({ src: r + 1, cells: row });
    }

    // decide what to drop
    const dropped = [];
    const dropIdx = new Set();
    const reasonOf = new Map();
    const mark = (c, code, text) => { dropIdx.add(c.i); reasonOf.set(c.i, code); dropped.push({ header: c.header, origIndex: c.i, reason: text }); };
    const keptAnyway = new Set();
    for (const c of cols) {
      if (c.block === 'marker') { mark(c, 'marker', 'block marker (used to find the tax blocks, then removed)'); continue; }
      // a list entry matches a column by its heading, or a tax column by the name of its head
      const listed = dropSet.has(c.norm) || (c.levy && dropSet.has(c.levy.key));
      if (!listed) continue;
      const needed = c.i === gdIdx || (c.block === 'main' && lockedSet.has(c.norm)) || c.block === 'sro' || (c.levy && c.levy.canon && PROTECTED.has(c.levy.canon));
      if (needed) { keptAnyway.add(c.levy ? c.levy.label : c.header); continue; }
      mark(c, 'list', 'in your remove list');
    }
    if (keptAnyway.size) warnings.push('Kept because the audit needs them: ' + [...keptAnyway].join(', ') + '.');

    // tax heads that are completely blank (in all three blocks) are removed, unless the audit needs them
    const levyGroups = new Map();
    for (const c of cols) {
      if (!c.levy || dropIdx.has(c.i)) continue;
      if (!levyGroups.has(c.levy.key)) levyGroups.set(c.levy.key, []);
      levyGroups.get(c.levy.key).push(c);
    }
    for (const [, group] of levyGroups) {
      const canon = group[0].levy.canon;
      if (canon && PROTECTED.has(canon)) continue;
      const allBlank = group.every((c) => dataRows.every((r) => isBlank(r.cells[c.i])));
      if (allBlank) {
        for (const c of group) mark(c, 'blank', 'blank in every row');
      }
    }

    // removed tax heads that carried paid amounts are not counted in Total Paid: say so
    const lost = [];
    for (const c of cols) {
      if (c.block !== 'paid' || !c.levy || reasonOf.get(c.i) !== 'list') continue;
      let nz = 0, total = 0;
      for (const r of dataRows) { const v = toNum(r.cells[c.i]); if (typeof v === 'number' && v !== 0 && !Number.isNaN(v)) { nz++; total += v; } }
      if (nz) lost.push(c.levy.label + ' Rs ' + Math.round(total).toLocaleString('en-US') + ' (' + nz + (nz === 1 ? ' item' : ' items') + ')');
    }
    if (lost.length) warnings.push('Removed heads that carry paid amounts, which are therefore not counted in Total Paid: ' + lost.join(', ') + '.');

    // build cleaned table
    const kept = cols.filter((c) => !dropIdx.has(c.i));
    const outHeaders = kept.map((c) => c.header);
    const outMeta = kept.map((c) => ({
      header: c.header, origIndex: c.i, block: c.block,
      levy: c.levy ? c.levy.label : null, canon: c.levy ? c.levy.canon : null
    }));
    const filled = { paid: 0, statutory: 0, exempted: 0 };
    let nonNumeric = 0;
    const badCells = [];
    // blank tax cells per column (they are read as 0), so the data checks can say where they are
    const blankByCol = new Map();
    // value columns (import value, quantity, unit price, exchange rate) typed as text: read as numbers when they can be,
    // the same way as the tax blocks; otherwise the audit would take them as 0
    const textNums = [], textBad = [];
    const outRows = dataRows.map((r) => kept.map((c) => {
      const raw = r.cells[c.i];
      if (c.block === 'paid' || c.block === 'statutory' || c.block === 'exempted') {
        if (isBlank(raw)) {
          filled[c.block]++;
          let b = blankByCol.get(c.i);
          if (!b) blankByCol.set(c.i, b = { header: c.header, col: colLetter(c.i + 1), block: c.block, count: 0, rows: [] });
          b.count++; if (b.rows.length < 10) b.rows.push(r.src);
          return 0;
        }
        const n = toNum(raw);
        if (Number.isNaN(n)) { nonNumeric++; badCells.push({ row: r.src, col: colLetter(c.i + 1), header: c.header, value: String(raw) }); return raw; }
        return n;
      }
      if (c.block === 'main' && VALUE_COLS.includes(c.norm) && typeof raw === 'string' && !isBlank(raw)) {
        const n = toNum(raw);
        const cell = { row: r.src, col: colLetter(c.i + 1), header: c.header, value: raw };
        if (Number.isNaN(n)) {
          if (KEY_ALIASES.importValue.includes(c.norm)) { nonNumeric++; badCells.push(cell); } else textBad.push(cell);
          return raw;
        }
        textNums.push(cell);
        return n;
      }
      return isBlank(raw) ? null : raw;
    }));
    if (nonNumeric) warnings.push(nonNumeric + ' cell(s) in the tax blocks or the import value column are not numbers, so the audit cannot be built until they are corrected: ' +
      badCells.slice(0, 10).map((b) => b.col + b.row + ' (' + b.header + ') "' + b.value + '"').join(', ') + (badCells.length > 10 ? ', ...' : '') + '.');

    // GD dates are kept aside for the audit scope filter, even when the column is removed from the working copy
    const dIdx = headers.findIndex((h) => ['gddate', 'gdate', 'dateofgd', 'gdfilingdate', 'gdfileddate'].includes(norm(h)));
    const gdDates = dataRows.map((r) => (dIdx >= 0 ? r.cells[dIdx] : null));

    // statistics
    const pos = (idx) => kept.findIndex((c) => c.i === idx);
    const gdPos = pos(gdIdx), statusPos = pos(statusIdx), ivPos = pos(ivIdx);
    const gdSet = new Set(dataRows.map((r) => r.cells[gdIdx]));
    const statusCounts = {};
    if (statusIdx >= 0) for (const r of dataRows) {
      const s = isBlank(r.cells[statusIdx]) ? '(blank)' : String(r.cells[statusIdx]).trim();
      statusCounts[s] = (statusCounts[s] || 0) + 1;
    }
    let importValue = null;
    if (ivIdx >= 0) importValue = dataRows.reduce((a, r) => a + (toNum(r.cells[ivIdx]) || 0), 0);
    if (statusIdx >= 0 && statusPos < 0) warnings.push('GD Status is in your remove list, so the status split will not be available.');

    const totals = { paid: {}, statutory: {}, exempted: {} };
    kept.forEach((c, k) => {
      if (!c.levy) return;
      const name = c.levy.canon || c.levy.label;
      const t = totals[c.block];
      t[name] = (t[name] || 0) + outRows.reduce((a, row) => a + (typeof row[k] === 'number' ? row[k] : 0), 0);
    });

    // reconciliation: Statutory = Paid + Exempted, per levy and per item (tolerance Rs 1)
    const reconcile = [];
    const reconRows = [];
    for (const [key, group] of levyGroups) {
      const by = {};
      for (const c of group) by[c.block] = c;
      if (!(by.paid && by.statutory && by.exempted)) continue;
      let bad = 0;
      const levyName = group[0].levy.canon || group[0].levy.label;
      for (const r of dataRows) {
        const p = toNum(r.cells[by.paid.i]) || 0, s = toNum(r.cells[by.statutory.i]) || 0, e = toNum(r.cells[by.exempted.i]) || 0;
        if (Math.abs(s - p - e) > 1) { bad++; reconRows.push({ row: r.src, levy: levyName, paid: p, statutory: s, exempted: e }); }
      }
      reconcile.push({ levy: group[0].levy.canon || group[0].levy.label, mismatches: bad, rows: dataRows.length });
    }

    // what the click-to-remove buttons show
    const headMap = new Map();
    for (const c of cols) {
      if (!c.levy) continue;
      if (!headMap.has(c.levy.key)) headMap.set(c.levy.key, []);
      headMap.get(c.levy.key).push(c);
    }
    const inventory = {
      markers: cols.filter((c) => c.block === 'marker').length,
      main: cols.filter((c) => c.block === 'main').map((c) => ({
        header: c.header,
        letter: colLetter(c.i + 1),
        removed: dropIdx.has(c.i),
        locked: c.i === gdIdx ? 'gd' : (lockedSet.has(c.norm) ? 'audit' : null)
      })),
      heads: [...headMap.entries()].map(([key, group]) => {
        const canon = group[0].levy.canon;
        const reasons = group.map((c) => reasonOf.get(c.i) || null);
        return {
          key, label: group[0].levy.label, canon,
          letters: ['paid', 'statutory', 'exempted'].map((t) => group.find((c) => c.block === t)).filter(Boolean).map((c) => colLetter(c.i + 1)),
          needed: !!(canon && PROTECTED.has(canon)),
          removed: reasons.some(Boolean),
          auto: reasons.includes('blank')
        };
      }),
      sro: blocks.filter((b) => b.type === 'sro').map((b) => ({ columns: b.cols.length, slots: Math.floor(b.cols.length / 3) }))
    };

    // sections of the original sheet
    const blockSummary = blocks.map((b) => {
      const levies = b.type === 'sro' ? [] : [...new Set(b.cols.map((i) => levyOf(headers[i]).label))];
      const s = b.type === 'sro' ? sroSlots(b.cols.map((i) => headers[i])) : null;
      return { type: b.type, columns: b.cols.length, levies, sroSlots: s };
    });
    const types = blockSummary.map((b) => b.type);
    ['paid', 'statutory', 'exempted'].forEach((t) => {
      const n = types.filter((x) => x === t).length;
      if (n === 0) warnings.push('No ' + t + ' block was found.');
      if (n > 1) warnings.push('More than one ' + t + ' block was found.');
    });
    if (types.includes('unknown')) warnings.push('One block could not be recognised from its headings.');
    blockSummary.forEach((b) => { if (b.sroSlots && b.sroSlots.leftover) warnings.push('The exemption block does not divide evenly into SRO / serial / duty head groups.'); });

    const checks = dataChecks({
      headers, dataRows, cols, gdIdx, keyIdx, dIdx, badCells, textNums, textBad, blankByCol, skippedSrc, reconRows,
      today: opts.today
    });

    return {
      checks,
      headerRow: hr + 1,
      headers: outHeaders,
      meta: outMeta,
      rows: outRows,
      srcRows: dataRows.map((r) => r.src),
      dropped,
      notFound,
      warnings,
      badCells,
      filled,
      reconcile,
      blockSummary,
      totals,
      stats: {
        columnsIn: cols.length, columnsOut: kept.length,
        rows: dataRows.length, skippedRows: skipped, gds: gdSet.size,
        importValue, statusCounts
      },
      inventory,
      gdDates, gdDateFound: dIdx >= 0,
      positions: { gd: gdPos, status: statusPos, importValue: ivPos }
    };
  }

  return { norm, isBlank, toNum, isoDay, normalizeHS, CHECKS, checksToCsv, DEFAULT_DROP, LOCKED_HEADINGS, LEVY_CANON, PROTECTED, findHeaderRow, detectBlocks, classifyBlock, levyOf, cleanData };
});
