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
    for (let r = hr + 1; r < grid.length; r++) {
      const row = grid[r] || [];
      const anyData = row.some((v) => !isBlank(v));
      if (!anyData) continue;
      if (isBlank(row[gdIdx])) { skipped++; continue; }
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
    const outRows = dataRows.map((r) => kept.map((c) => {
      const raw = r.cells[c.i];
      if (c.block === 'paid' || c.block === 'statutory' || c.block === 'exempted') {
        if (isBlank(raw)) { filled[c.block]++; return 0; }
        const n = toNum(raw);
        if (Number.isNaN(n)) { nonNumeric++; badCells.push({ row: r.src, col: colLetter(c.i + 1), header: c.header, value: String(raw) }); return raw; }
        return n;
      }
      return isBlank(raw) ? null : raw;
    }));
    if (nonNumeric) warnings.push(nonNumeric + ' cell(s) in the tax blocks are not numbers, so the audit cannot be built until they are corrected: ' +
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
    for (const [key, group] of levyGroups) {
      const by = {};
      for (const c of group) by[c.block] = c;
      if (!(by.paid && by.statutory && by.exempted)) continue;
      let bad = 0;
      for (const r of dataRows) {
        const p = toNum(r.cells[by.paid.i]) || 0, s = toNum(r.cells[by.statutory.i]) || 0, e = toNum(r.cells[by.exempted.i]) || 0;
        if (Math.abs(s - p - e) > 1) bad++;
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

    return {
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

  return { norm, isBlank, toNum, DEFAULT_DROP, LOCKED_HEADINGS, LEVY_CANON, PROTECTED, findHeaderRow, detectBlocks, classifyBlock, levyOf, cleanData };
});
