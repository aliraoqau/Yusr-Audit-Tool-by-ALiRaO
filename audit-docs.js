/*
 * audit-docs.js
 * Documents module: builds editable Word (.docx) files in the approved departmental style
 *   - Audit Notice u/s 26A (no amount, with GD Annexure)
 *   - Audit Observation (with or without the importer's reply)
 *   - Contravention Report (covering letter, numbered table, brief facts)
 * Everything is made in the browser. No library is needed: the .docx is written as plain WordprocessingML and zipped here.
 * All figures come from the audit results (AuditEngine.build(...).docItems), so the amounts cannot differ between documents.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuditDocs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- small helpers ---------- */
  const LEVY_ORDER = ['CD', 'ACD', 'RD', 'FED', 'ADD', 'ST', 'AST', 'IT', 'GST'];
  const LEVY_LONG = { CD: 'Customs Duty', ACD: 'Additional Customs Duty', RD: 'Regulatory Duty', FED: 'Federal Excise Duty', ADD: 'Anti-Dumping Duty', ST: 'Sales Tax', AST: 'Additional Sales Tax', IT: 'Income Tax', GST: 'GST (retail price basis)' };
  const r0 = (x) => { const s = x < 0 ? -1 : 1; return s * Math.round(Math.abs(x) + 1e-9); };
  // amounts with comma grouping, whole rupees: 394414046 -> 394,414,046
  const fmtAmt = (x) => { const v = r0(Number(x) || 0); const t = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); return v < 0 ? '-' + t : t; };
  const fmtRate = (x) => { const v = Math.round((Number(x) || 0) * 100) / 100; return String(v); };
  const pad2 = (n) => String(n).padStart(2, '0');
  // any date (Date, ISO text, Excel serial) -> dd.mm.yyyy ; '' when unknown
  function fmtDate(d) {
    if (d == null || d === '') return '';
    if (typeof d === 'number') d = new Date(Math.round((d - 25569) * 864e5));
    if (typeof d === 'string') {
      const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[3] + '.' + m[2] + '.' + m[1];
      const m2 = d.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/); if (m2) return pad2(m2[1]) + '.' + pad2(m2[2]) + '.' + m2[3];
      return d;
    }
    if (d instanceof Date && !isNaN(d)) return pad2(d.getUTCDate()) + '.' + pad2(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
    return String(d);
  }
  const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function words(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
    if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
    return String(n);
  }
  const countText = (n) => words(n) + ' (' + pad2(n) + ')';
  const fill = (t, v) => String(t == null ? '' : t).replace(/\{([A-Z_]+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
  const paras = (t) => String(t || '').split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);

  /* ---------- collect the figures ---------- */
  // models: one or more AuditEngine.build results (several when subsets are consolidated)
  function collect(models) {
    const heads = [], items = [];
    let auditHs = '';
    const aspects = { valuation: false, classification: false, exemption: false, gst: false };
    models.forEach((m) => {
      const d = m.docItems; if (!d) return;
      d.heads.forEach((k) => { if (!heads.includes(k)) heads.push(k); });
      d.items.forEach((x) => items.push(x));
      Object.keys(aspects).forEach((k) => { aspects[k] = aspects[k] || d.aspects[k]; });
      if (!auditHs && d.auditHs) auditHs = d.auditHs;
    });
    heads.sort((a, b) => LEVY_ORDER.indexOf(a) - LEVY_ORDER.indexOf(b));
    const map = new Map(), gds = [];
    items.forEach((x) => {
      let g = map.get(x.gd);
      if (!g) {
        g = { gd: x.gd, date: x.date, items: [], value: 0, aiv: 0, lev: {} };
        heads.forEach((k) => { g.lev[k] = { paid: 0, pay: 0, prates: [], arates: [] }; });
        map.set(x.gd, g); gds.push(g);
      }
      g.items.push(x); g.value += x.value; g.aiv += x.aiv;
      heads.forEach((k) => {
        const l = x.lev[k]; if (!l) return;
        const G = g.lev[k]; G.paid += l.paid; G.pay += l.pay;
        const pr = fmtRate(l.prate), ar = fmtRate(l.arate);
        if (!G.prates.includes(pr)) G.prates.push(pr);
        if (!G.arates.includes(ar)) G.arates.push(ar);
      });
    });
    // whole-rupee figures per GD and levy, as on the GD-wise sheets
    gds.forEach((g) => {
      g.paid = 0; g.pay = 0;
      heads.forEach((k) => { const L = g.lev[k]; L.paid = r0(L.paid); L.pay = r0(L.pay); L.diff = L.pay - L.paid; g.paid += L.paid; g.pay += L.pay; });
      g.ev = g.pay - g.paid;
    });
    const withDiff = gds.filter((g) => heads.some((k) => g.lev[k].diff !== 0));
    const tot = { paid: 0, pay: 0, ev: 0, value: 0, lev: {} };
    heads.forEach((k) => { tot.lev[k] = { paid: 0, pay: 0, diff: 0 }; });
    withDiff.forEach((g) => {
      tot.paid += g.paid; tot.pay += g.pay; tot.ev += g.ev; tot.value += g.value;
      heads.forEach((k) => { const T = tot.lev[k], L = g.lev[k]; T.paid += L.paid; T.pay += L.pay; T.diff += L.diff; });
    });
    tot.value = r0(tot.value);
    // levies that appear in the tables: those with something paid or payable
    const shown = heads.filter((k) => withDiff.some((g) => g.lev[k].paid !== 0 || g.lev[k].pay !== 0));
    const first = items[0] || {};
    const uniq = (f) => [...new Set(withDiff.flatMap((g) => g.items.map(f)).filter(Boolean))];
    return {
      heads: shown, gds: withDiff, allGds: gds, total: tot, aspects, auditHs,
      importer: (uniq((x) => x.importer)[0] || first.importer || '').replace(/\s*\(.*\)\s*$/, '') || first.importer || '',
      ntn: uniq((x) => x.ntn)[0] || first.ntn || '',
      declaredPct: uniq((x) => x.hsDecl).join(', '),
      models: models.length
    };
  }

  /* ---------- WordprocessingML ---------- */
  const X = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const FONT = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
  function run(text, o) {
    o = o || {};
    const pr = FONT + (o.b ? '<w:b/><w:bCs/>' : '') + (o.i ? '<w:i/>' : '') + (o.u ? '<w:u w:val="single"/>' : '') + (o.caps ? '<w:caps/>' : '') + '<w:sz w:val="' + (o.sz || 24) + '"/><w:szCs w:val="' + (o.sz || 24) + '"/>';
    return String(text).split('\n').map((line, j) => '<w:r><w:rPr>' + pr + '</w:rPr>' + (j ? '<w:br/>' : '') + line.split('\t').map((t, k) => (k ? '<w:tab/>' : '') + (t ? '<w:t xml:space="preserve">' + X(t) + '</w:t>' : '')).join('') + '</w:r>').join('');
  }
  const R = (t, o) => ({ t, o });
  // p(runs, opts): runs is a string or a list of R(text, opts)
  function p(runs, o) {
    o = o || {};
    if (!Array.isArray(runs)) runs = [R(runs, o.r)];
    let pr = '';
    if (o.keepNext) pr += '<w:keepNext/>';
    if (o.pageBreak) pr += '<w:pageBreakBefore/>';
    if (o.border) pr += '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="auto"/></w:pBdr>';
    if (o.tabs) pr += '<w:tabs>' + o.tabs.map((t) => '<w:tab w:val="' + (t.v || 'left') + '" w:pos="' + t.pos + '"/>').join('') + '</w:tabs>';
    pr += '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after == null ? 0 : o.after) + '" w:line="' + (o.line || 240) + '" w:lineRule="auto"/>';
    if (o.left || o.hanging || o.first || o.right) pr += '<w:ind w:left="' + (o.left || 0) + '"' + (o.right ? ' w:right="' + o.right + '"' : '') + (o.hanging ? ' w:hanging="' + o.hanging + '"' : '') + (o.first ? ' w:firstLine="' + o.first + '"' : '') + '/>';
    pr += '<w:jc w:val="' + (o.jc || 'left') + '"/>';
    return '<w:p><w:pPr>' + pr + '</w:pPr>' + runs.map((x) => run(x.t, Object.assign({ sz: o.sz }, x.o || {}))).join('') + '</w:p>';
  }
  const BORDERS = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => '<w:' + s + ' w:val="single" w:sz="4" w:space="0" w:color="auto"/>').join('') + '</w:tblBorders>';
  // table(rows, widths): every cell is {c: xml or text, b, jc, sz, span, shade}
  function table(rows, widths, o) {
    o = o || {};
    const W = widths.reduce((a, b) => a + b, 0);
    let x = '<w:tbl><w:tblPr><w:tblW w:w="' + W + '" w:type="dxa"/>' + (o.center ? '<w:jc w:val="center"/>' : '') + BORDERS + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="' + (o.mar || 80) + '" w:type="dxa"/><w:right w:w="' + (o.mar || 80) + '" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' + widths.map((w) => '<w:gridCol w:w="' + w + '"/>').join('') + '</w:tblGrid>';
    rows.forEach((row, ri) => {
      x += '<w:tr><w:trPr>' + (ri === 0 && o.header ? '<w:tblHeader/>' : '') + '<w:cantSplit/></w:trPr>';
      let col = 0;
      row.forEach((c) => {
        if (typeof c !== 'object' || c === null) c = { c: c };
        const span = c.span || 1, w = widths.slice(col, col + span).reduce((a, b) => a + b, 0); col += span;
        const body = c.xml ? c.xml : p(c.c == null ? '' : String(c.c), { jc: c.jc || 'left', sz: c.sz || o.sz, r: { b: c.b } });
        x += '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (span > 1 ? '<w:gridSpan w:val="' + span + '"/>' : '') + (c.shade ? '<w:shd w:val="clear" w:color="auto" w:fill="' + c.shade + '"/>' : '') + '<w:vAlign w:val="' + (c.valign || 'center') + '"/></w:tcPr>' + body + (c.xml && /<\/w:tbl>$/.test(c.xml) ? '<w:p/>' : '') + '</w:tc>';
      });
      x += '</w:tr>';
    });
    return x + '</w:tbl>';
  }

  /* ---------- zip (stored, no compression) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const utf8 = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Uint8Array.from(Buffer.from(s, 'utf8')));
  function zip(files) {
    const parts = [], central = []; let off = 0;
    const u16 = (v) => [v & 255, (v >>> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    files.forEach((f) => {
      const name = utf8(f.name), data = utf8(f.data), crc = crc32(data);
      const common = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      const lh = Uint8Array.from([].concat(u32(0x04034b50), common));
      parts.push(lh, name, data);
      central.push(Uint8Array.from([].concat(u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(off))), name);
      off += lh.length + name.length + data.length;
    });
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = Uint8Array.from([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(csize), u32(off), u16(0)));
    const all = parts.concat(central, [end]), out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let k = 0; all.forEach((b) => { out.set(b, k); k += b.length; });
    return out;
  }
  function docx(body, o) {
    o = o || {};
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const sect = '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="' + (o.top || 1080) + '" w:right="1440" w:bottom="1080" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>';
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body + sect + '</w:body></w:document>';
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' + FONT + '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';
    return zip([
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + X(o.title || '') + '</dc:title><dc:creator>Yusr Audit Workbench</dc:creator></cp:coreProperties>' },
      { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'word/document.xml', data: doc },
      { name: 'word/styles.xml', data: styles }
    ]);
  }

  /* ---------- default wording ---------- */
  const ISSUE = { classification: 'misclassification', valuation: 'mis-declaration of value (under-valuation)', exemption: 'unlawful availing of exemption/concession', gst: 'short payment of sales tax on retail price (Third Schedule goods)' };
  const T = {
    notice03: {
      classification: 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported {GOODS}, which were declared and cleared under PCT Code {DECL_PCT} at the time of import. It has been observed that the nature, function, and technical characteristics of the imported goods, as reflected from the available documents and preliminary examination, prima facie appear to merit classification under PCT Code {CORRECT_PCT} other than the one declared by you, attracting a higher rate of customs duties and allied taxes.',
      valuation: 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported {GOODS} under PCT Code {DECL_PCT}. It has been observed that the declared value of the imported goods, when compared with the value of identical/similar goods imported at or about the same time and other available data, prima facie appears to be lower than the transaction value determinable under section 25 of the Customs Act, 1969.',
      exemption: 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported {GOODS} under PCT Code {DECL_PCT} and availed exemption/concession of duties and taxes at the time of clearance. It has been observed that, prima facie, the conditions and restrictions of the relevant notification were not fulfilled, and the exemption/concession availed by you does not appear to be admissible.',
      gst: 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported {GOODS} under PCT Code {DECL_PCT}, which are specified in the Third Schedule to the Sales Tax Act, 1990. It has been observed that, prima facie, sales tax was not charged on the basis of the retail price as required under section 3(2)(a) of the Sales Tax Act, 1990.'
    },
    finding: {
      classification: 'You, M/s {IMPORTER} (NTN: {NTN}), had imported goods namely "{GOODS}" which were declared and cleared under PCT Code {DECL_PCT}. It has been observed that the nature and description of the imported goods merit classification under PCT Code {CORRECT_PCT}, which attracts higher rate of customs duties and allied taxes. This misclassification has resulted in short payment of duty & taxes amounting to Rs. {AMOUNT}/-.',
      valuation: 'You, M/s {IMPORTER} (NTN: {NTN}), had imported goods namely "{GOODS}" under PCT Code {DECL_PCT}. It has been observed that the declared value of the imported goods is lower than the value of identical/similar goods and the transaction value is not acceptable in terms of section 25 of the Customs Act, 1969. On the basis of the audited value, this under-valuation has resulted in short payment of duty & taxes amounting to Rs. {AMOUNT}/-.',
      exemption: 'You, M/s {IMPORTER} (NTN: {NTN}), had imported goods namely "{GOODS}" under PCT Code {DECL_PCT} and availed exemption/concession of duties and taxes. It has been observed that the conditions of the relevant notification were not fulfilled and the exemption/concession was not admissible to you. This unlawful availing of exemption has resulted in short payment of duty & taxes amounting to Rs. {AMOUNT}/-.',
      gst: 'You, M/s {IMPORTER} (NTN: {NTN}), had imported goods namely "{GOODS}" under PCT Code {DECL_PCT}, which are specified in the Third Schedule to the Sales Tax Act, 1990, and sales tax was required to be charged on the retail price. Sales tax was instead paid on the import value, which has resulted in short payment of duty & taxes amounting to Rs. {AMOUNT}/-.'
    },
    crux: 'In your reply, you contested the {ISSUE} by stating that ...'
  };

  function defaults(data) {
    const type = data && data.aspects.classification ? 'classification' : data && data.aspects.valuation ? 'valuation' : data && data.aspects.exemption ? 'exemption' : 'gst';
    return {
      phone: '021-99214482', noticeNo: 'PCA/    /2026/Audit/East', noticeDate: '', obsNo: 'PCA/    /2026/Audit/East', obsDate: '',
      importer: data ? data.importer : '', ntn: data ? data.ntn : '', address: '',
      issueType: type, goods: '', declPct: data ? data.declaredPct : '', correctPct: data ? data.auditHs : '',
      notice03: '', docsList: 'invoices, Banking contracts/LC and manufacturer\'s catalogue/brochure',
      replied: 'no', replyDate: '', crux: '', extDate: '', extDays: '', finding: '', rebuttal: '',
      sigName: '', sigDesig: 'Assistant Director'
    };
  }
  function vars(data, f) {
    return { IMPORTER: f.importer, NTN: f.ntn, GOODS: f.goods || 'the goods', DECL_PCT: f.declPct, CORRECT_PCT: f.correctPct, AMOUNT: fmtAmt(data.total.ev), ISSUE: ISSUE[f.issueType] || 'audit finding', NOTICE_NO: f.noticeNo, NOTICE_DATE: fmtDate(f.noticeDate) };
  }

  /* ---------- shared blocks ---------- */
  const TXT = 9360; // text width in twips (Letter, 1" margins)
  function letterhead(f) {
    return p('GOVERNMENT OF PAKISTAN', { jc: 'center', r: { sz: 32 } }) +
      p('DIRECTORATE OF POST CLEARANCE & INTERNAL AUDIT (EAST)', { jc: 'center', r: { sz: 20 } }) +
      p('4TH FLOOR, CUSTOM HOUSE, EDULJEE DINSHAW ROAD, KARACHI', { jc: 'center', r: { sz: 16 } }) +
      p((f.phone ? 'Ph: ' + f.phone : ' '), { jc: 'center', r: { sz: 16 }, border: true, after: 240 });
  }
  // C. No. is printed by the template, so drop it if the user typed it too
  function norm(f) {
    const g = Object.assign({}, f);
    ['noticeNo', 'obsNo'].forEach((k) => { g[k] = String(g[k] || '').replace(/^\s*C\s*\.?\s*No\s*\.?\s*/i, '').trim(); });
    return g;
  }
  const cnoLine = (no, date) => p([R('C. No. ' + (no || '') + '\tDated: ' + (fmtDate(date) || '   .  .    '))], { tabs: [{ v: 'right', pos: TXT }], after: 240 });
  const addressee = (f, style) => {
    const lines = String(f.address || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (style === 'notice') return p('M/S ' + f.importer.toUpperCase() + '.', { r: { b: true } }) + p('NTN: ' + f.ntn) + p('Address: ' + lines.join(', '), { after: 360 });
    return p('M/s ' + f.importer.toUpperCase() + ' (NTN: ' + f.ntn + ')', { r: { b: true }, jc: 'both' }) + lines.map((l, j) => p(l, { r: { b: j === lines.length - 1 && lines.length > 1, u: j === lines.length - 1 && lines.length > 1 } })).join('') + p('', { after: 120 });
  };
  const subject = (text) => p([R('Subject:', { b: true }), R('\t'), R(text, { b: true, u: true })], { tabs: [{ pos: 1440 }], after: 120 });
  const BODY = { jc: 'both', after: 200, line: 264 };
  const numPara = (n, text) => p([R(pad2(n) + '.\t' + text)], Object.assign({ tabs: [{ pos: 1440 }] }, BODY));
  const sign = (name, desig, phone) => p('', { after: 600 }) + p(name ? '(' + name + ')' : '(                         )', { jc: 'center', left: 5400, r: { b: true } }) + p(desig || '', { jc: 'center', left: 5400, r: { b: true } }) + (phone ? p('Ph: ' + phone, { jc: 'center', left: 5400, r: { b: true } }) : '');
  const encl = () => p([R('Encl: '), R('(As above)', { u: true })], { before: 120 });
  function needCheck(data) { if (!data || !data.gds) throw new Error('Work out the audit first.'); }

  /* ---------- 1. Audit Notice ---------- */
  function notice(data, f) {
    needCheck(data);
    f = norm(f); const v = vars(data, f), type = f.issueType;
    let body = letterhead(f) + cnoLine(f.noticeNo, f.noticeDate) + addressee(f, 'notice') + subject('NOTICE U/S 26A OF THE CUSTOMS ACT,1969.') +
      p('Please refer to the subject cited above.', { left: 1440, after: 240 });
    let n = 2;
    body += numPara(n++, 'Whereas, during scrutiny of import transactions conducted in terms of section 26A& section 155M of the Customs Act, 1969 read with SRO 1655(I)/2025 dated 30-08-2025, certain import consignments cleared by your firm have been selected for post-clearance audit, prima facie, on account of ' + (ISSUE[type] || 'discrepancies') + '.');
    paras(fill(f.notice03 || T.notice03[type], v)).forEach((t) => { body += numPara(n++, t); });
    body += numPara(n++, 'In view of the above, you are hereby advised to share all documents pertaining to the enclosed list of GDs including copies of ' + (f.docsList || 'invoices, Banking contracts and manufacturer\'s catalogue') + '. You are also afforded an opportunity to submit your written response along with relevant documentary evidence within seven (07) days of receipt of this notice and may furnish any additional documents/details in favor of your claim/defense. It is further informed that in case no satisfactory response is received within the stipulated time, the department shall proceed further in accordance with law, as per available evidence/documents.');
    body += encl() + sign(f.sigName, f.sigDesig, f.phone);
    // Annexure: GD Number, PCT heading, Description, Import Value (no duty or tax figures)
    body += p('ANNEXURE', { jc: 'center', pageBreak: true, r: { b: true, u: true }, after: 120 });
    body += p('(Annexure to Notice C. No. ' + f.noticeNo + (f.noticeDate ? ' dated ' + fmtDate(f.noticeDate) : '') + ')', { jc: 'center', after: 240, r: { sz: 22 } });
    const rows = [[{ c: 'Sr.', b: true, jc: 'center', shade: 'D9D9D9' }, { c: 'GD Number', b: true, jc: 'center', shade: 'D9D9D9' }, { c: 'PCT Heading', b: true, jc: 'center', shade: 'D9D9D9' }, { c: 'Description', b: true, jc: 'center', shade: 'D9D9D9' }, { c: 'Import Value (Rs)', b: true, jc: 'center', shade: 'D9D9D9' }]];
    let k = 0, tv = 0;
    data.gds.forEach((g) => g.items.forEach((x) => { tv += x.value; rows.push([{ c: ++k, jc: 'center' }, String(x.gd), { c: x.hsDecl || x.hs, jc: 'center' }, x.desc, { c: fmtAmt(x.value), jc: 'right' }]); }));
    rows.push([{ c: 'Total', b: true, span: 4, jc: 'right' }, { c: fmtAmt(tv), b: true, jc: 'right' }]);
    body += table(rows, [600, 2500, 1300, 3460, 1500], { sz: 18, header: true, center: true });
    return docx(body, { title: 'Audit Notice' });
  }

  /* ---------- 2. Audit Observation ---------- */
  function observation(data, f) {
    needCheck(data);
    f = norm(f); const v = vars(data, f), type = f.issueType, replied = f.replied === 'yes', amt = fmtAmt(data.total.ev);
    let body = letterhead(f) + cnoLine(f.obsNo, f.obsDate) + addressee(f, 'obs') + subject('AUDIT OBSERVATION');
    body += p('Please refer to the subject cited above and this office\'s audit notice vide C. No. ' + f.noticeNo + ' dated ' + (fmtDate(f.noticeDate) || '__.__.____') + ' (copy enclosed)' +
      (replied ? ' and your reply letter dated ' + (fmtDate(f.replyDate) || '__.__.____') : '') + '. The Audit Notice had confronted you with prima facie ' + (ISSUE[type] || 'discrepancy') +
      (type === 'classification' && f.declPct ? ' of the subject goods cleared under PCT ' + f.declPct + (f.correctPct ? ' instead of correct PCT ' + f.correctPct : '') : ' of the subject goods') + '.', Object.assign({ first: 1440 }, BODY));
    let n = 2;
    if (replied) paras(fill(f.crux || T.crux, v)).forEach((t) => { body += numPara(n++, t); });
    else {
      let t = 'In the aforesaid notice, you were requested to provide documents pertaining to the Goods Declarations detailed in the Annexure enclosed. You were also afforded an opportunity to submit your written response along with relevant documentary evidence within seven (07) days of receipt of the said notice in favor of your claim/defense.';
      if (f.extDate) t += ' A request to allow additional time' + (f.extDays ? ' of ' + (Number(f.extDays) > 0 ? countText(Number(f.extDays)) : f.extDays) + ' days' : '') + ' was received in this office on ' + fmtDate(f.extDate) + '. However, despite lapse of the additional time period, you have been unable to rebut the audit finding.';
      else t += ' However, you made no reply to the notice and the audit finding remains unrebutted.';
      body += numPara(n++, t);
    }
    paras(fill(f.finding || T.finding[type], v)).forEach((t) => { body += numPara(n++, t); });
    paras(fill(f.rebuttal, v)).forEach((t) => { body += numPara(n++, t); });
    body += numPara(n++, 'In view of the above, you are hereby advised either to pay the short-levied amount of duty & taxes amounting to Rs. ' + amt + '/- or submit your written response along with relevant documentary evidence within seven (07) days of receipt of this audit observation in favor of your claim/defense. It is further informed that in case no satisfactory response is received within the stipulated time, the department shall proceed further in accordance with law, as per available evidence/documents.');
    body += encl() + sign(f.sigName, f.sigDesig);
    return docx(body, { title: 'Audit Observation' });
  }

  /* ---------- Builders ----------
     Each builder takes (data from collect(), form fields) and returns the .docx bytes.
     A further document (e.g. the Contravention Report) can be added here and
     to the Documents panel in index.html without changing the code above. */
  const BUILDERS = {
    notice: { title: 'Audit Notice', file: 'Audit_Notice', build: notice },
    observation: { title: 'Audit Observation', file: 'Audit_Observation', build: observation }
  };

  return { collect, defaults, notice, observation, BUILDERS, fmtAmt, fmtDate, zip, TEMPLATES: T, ISSUE };
});
