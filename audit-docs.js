/*
 * audit-docs.js
 * Documents module: builds editable Word (.docx) files in the approved departmental style
 *   - Notice u/s 26A (the approved layout: total short payment in para 03, Annexure of GDs on its own page)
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
  // the same GD written with other spacing or case is the same GD (as in audit-decisions.js)
  const gdKey = (gd) => String(gd == null ? '' : gd).trim().replace(/\s+/g, ' ').toUpperCase();
  // one importer: by NTN where the file gives one, else by name
  const importerKey = (x) => { const n = String(x.ntn || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase(); return n ? 'NTN:' + n : 'NAME:' + String(x.importer || '').trim().replace(/\s+/g, ' ').toUpperCase(); };
  // the importers among the items kept (opts.only as in collect), each with its GDs
  function importers(models, opts) {
    opts = opts || {};
    const map = new Map();
    models.forEach((m) => {
      const d = m.docItems; if (!d) return;
      d.items.forEach((x) => {
        if (opts.only && !opts.only(x.gd)) return;
        const k = importerKey(x);
        let e = map.get(k);
        if (!e) { e = { key: k, importer: String(x.importer || '').trim(), ntn: String(x.ntn || '').trim(), gds: new Set() }; map.set(k, e); }
        e.gds.add(gdKey(x.gd));
      });
    });
    return [...map.values()].map((e) => ({ key: e.key, importer: e.importer, ntn: e.ntn, gds: e.gds.size }));
  }
  // models: one or more AuditEngine.build results (several when subsets are consolidated)
  // opts.only(gd): keep only these GDs (the notice keeps the accepted findings); opts.importer: keep one importer (importerKey)
  function collect(models, opts) {
    opts = opts || {};
    const heads = [], items = [];
    let auditHs = '';
    const aspects = { valuation: false, classification: false, exemption: false, gst: false };
    models.forEach((m) => {
      const d = m.docItems; if (!d) return;
      d.heads.forEach((k) => { if (!heads.includes(k)) heads.push(k); });
      d.items.forEach((x) => {
        if (opts.only && !opts.only(x.gd)) return;
        if (opts.importer && importerKey(x) !== opts.importer) return;
        items.push(x);
      });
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
    const pr = FONT + (o.b ? '<w:b/><w:bCs/>' : '') + (o.i ? '<w:i/>' : '') + (o.u ? '<w:u w:val="single"/>' : '') + (o.caps ? '<w:caps/>' : '') + (o.hl ? '<w:highlight w:val="yellow"/>' : '') + '<w:sz w:val="' + (o.sz || 24) + '"/><w:szCs w:val="' + (o.sz || 24) + '"/>';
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
    const sect = o.sect || '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="' + (o.top || 1080) + '" w:right="1440" w:bottom="1080" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>';
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + body + sect + '</w:body></w:document>';
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' + FONT + '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';
    return zip([
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + X(o.title || '') + '</dc:title><dc:creator>Yusr Audit Tool</dc:creator></cp:coreProperties>' },
      { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'word/document.xml', data: doc },
      { name: 'word/styles.xml', data: styles }
    ]);
  }

  /* ---------- default wording ---------- */
  const ISSUE = { classification: 'misclassification', valuation: 'mis-declaration of value (under-valuation)', exemption: 'unlawful availing of exemption/concession', gst: 'short payment of sales tax on retail price (Third Schedule goods)' };
  const T = {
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
      phone: '', noticeNo: '', noticeDate: '', obsNo: '', obsDate: '',
      importer: data ? data.importer : '', ntn: data ? data.ntn : '', address: '',
      issueType: type, goods: '', declPct: data ? data.declaredPct : '', correctPct: data ? data.auditHs : '',
      docsList: 'invoices, LC/Bank contract, Product Brochure/Catalogue and all other relevant documents',
      replied: 'no', replyDate: '', crux: '', extDate: '', extDays: '', finding: '', rebuttal: '',
      sigName: '', sigDesig: ''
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

  /* ---------- 1. Notice u/s 26A ----------
     The approved layout (the newest Directorate notices, August to October 2026, and the drafts Ali approved on
     21 December 2026): letterhead, C. No. line, addressee, subject, an unnumbered first paragraph, paras 02 to 04,
     Encl, signature, then the Annexure (Sr., GD No, Goods Description, PCT Code (assessed), Import Value (PKR))
     on its own page. Whatever the officer has not typed is printed as a yellow [placeholder] to fill in Word;
     the tool never puts in a C. No., date, address, phone or signer of its own. */
  const DOCS_26A = 'invoices, LC/Bank contract, Product Brochure/Catalogue and all other relevant documents';
  // the ground in the first paragraph, by case type: only the one the samples settle is filled in
  // (Ali, 21 December 2026; {EX_REF} is filled in and flagged yellow)
  const GROUND_26A = { classification: 'mis-classification', valuation: 'non-application of relevant Valuation Ruling', exemption: 'inadmissible exemption of {EX_REF}' };
  const T26 = {
    p1: 'Whereas, during scrutiny of import transactions conducted in terms of section 26A & section 155M of the Customs Act, 1969 read with SRO 1655(I)/2025 dated 30-08-2025, certain import consignments cleared by your firm have been selected for post-clearance audit, prima facie, on account of {GROUND}.',
    p1one: 'Whereas, during scrutiny of import transactions conducted in terms of section 26A & section 155M of the Customs Act, 1969 read with SRO 1655(I)/2025 dated 30-08-2025, an import consignment vide no. {GD} cleared by your firm has been selected for post-clearance audit, prima facie, on account of {GROUND}.',
    p02: {
      classification: 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported "{GOODS}", which were declared and cleared under PCT Code {DECL_PCT} at the time of import, as reflected from the available documents and preliminary examination, prima facie appear to merit classification under PCT Code {CORRECT_PCT} other than the one declared by you, attracting higher rate of customs duties and allied taxes.',
      valuation: 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported "{GOODS}", which were declared and cleared under PCT Code {DECL_PCT} without the application of the relevant Valuation Ruling {VR_REF}.',
      exemption: 'And whereas, scrutiny of the Goods Declarations detailed in the Annexure enclosed reveals that you imported "{GOODS}", which were declared and cleared under PCT Code {DECL_PCT} with inadmissible benefit of {EX_REF}.'
    },
    p03: {
      classification: 'Accordingly based on scrutiny, the Directorate of PCA-IA is of the opinion that the subject goods have been misclassified at the time of clearance, resulting in short payment of duty/taxes amounting to approximately Rs. {AMOUNT}/-. However, before finalization of the issue your version is to be incorporated.',
      // valuation ruling and exemption cases (Ali, 21 December 2026)
      other: 'Accordingly based on scrutiny, the Directorate of PCA-IA is of the opinion that the clearance of the subject goods has resulted in short payment of the legitimate duty and taxes due to the national exchequer. However, before finalization of the issue your version is to be incorporated.'
    },
    p04: 'In view of the above, you are hereby advised to share all documents pertaining to {DOC_SCOPE} including copies of {DOCS}. You are also afforded an opportunity to submit your written response along with relevant documentary evidence within seven (07) days of receipt of this notice. You may furnish any additional documents/details in favor of your claim/defense. It is further informed that in case no satisfactory response is received within the stipulated time, the department shall proceed further in accordance with law, as per available evidence/documents.'
  };
  const NOTICE_TYPES = { classification: 'Classification', valuation: 'Valuation ruling', exemption: 'Exemption', other: 'Other (type paras 02 and 03)' };
  const s26 = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  // C. No. as typed, without a "C. No." the officer typed in front (the template prints it)
  const cnoOf = (v) => s26(v).replace(/^C\s*\.?\s*No\s*\.?\s*/i, '').trim();

  // the Annexure: one row per item, the GD number repeated for each item of a GD (Ali, 21 December 2026), with its description,
  // assessed PCT and assessed import value in PKR
  function annexRows(data) {
    const out = [];
    data.gds.forEach((g) => g.items.forEach((x) => out.push({ gd: String(g.gd), desc: s26(x.desc), pct: s26(x.hs), value: r0(x.value) })));
    return out;
  }

  // the form's starting values for the notice, from the figures (never a C. No., date, address, phone or signer)
  function noticeDefaults(data) {
    const type = data && data.aspects.classification ? 'classification' : data && data.aspects.valuation ? 'valuation' : data && data.aspects.exemption ? 'exemption' : 'other';
    const descs = data ? [...new Set(data.gds.flatMap((g) => g.items.map((x) => s26(x.desc))).filter(Boolean))] : [];
    const decl = data ? [...new Set(data.gds.flatMap((g) => g.items.map((x) => s26(x.hsDecl))).filter(Boolean))] : [];
    return {
      importer: data ? data.importer : '', ntn: data ? data.ntn : '', address: '', issueType: type, ground: GROUND_26A[type] || '',
      goods: descs.length === 1 ? descs[0] : '', declPct: decl.join(' and '), correctPct: data ? data.auditHs : '', vrRef: '', exRef: '',
      phone: '', noticeNo: '', noticeDate: '', sigName: '', sigDesig: '', n02: '', n03: '', docsList: DOCS_26A
    };
  }

  /* The notice as paragraphs of runs: [{ t, hl }] where hl marks a yellow placeholder. Used for the Word file, the tests and the
     saved record, so they cannot differ. f = the form (see noticeDefaults). */
  function noticeParts(data, f) {
    needCheck(data);
    if (!data.gds.length) throw new Error('No GD to put in the notice.');
    f = f || {};
    const type = NOTICE_TYPES[f.issueType] ? f.issueType : 'other';
    const one = data.gds.length === 1;
    const ph = (label) => ({ t: '[' + label + ']', hl: true });
    const V = {
      GROUND: ph('ground'), GOODS: s26(f.goods) || ph('goods'), DECL_PCT: s26(f.declPct) || ph('declared PCT'),
      CORRECT_PCT: s26(f.correctPct) || ph('PCT proposed'), VR_REF: s26(f.vrRef) ? { t: s26(f.vrRef), hl: true } : ph('Valuation Ruling No. and date'), EX_REF: s26(f.exRef) ? { t: s26(f.exRef), hl: true } : ph('exemption, SRO or Schedule and serial'),
      AMOUNT: fmtAmt(data.total.ev), GD: String(data.gds[0].gd), DOC_SCOPE: one ? 'the GD No. ' + data.gds[0].gd : 'the enclosed list of GDs',
      DOCS: s26(f.docsList) || DOCS_26A
    };
    // a template with {KEYS} -> runs; a value is plain text or a placeholder run
    const runs = (tpl) => {
      const out = [];
      String(tpl).split(/(\{[A-Z0-9_]+\})/).forEach((part) => {
        const m = part.match(/^\{([A-Z0-9_]+)\}$/);
        const v = m && Object.prototype.hasOwnProperty.call(V, m[1]) ? V[m[1]] : part;
        if (v === '') return;
        if (Array.isArray(v)) v.forEach((r) => out.push(r)); else if (typeof v === 'object') out.push(v); else out.push({ t: String(v) });
      });
      return out.reduce((a, r) => { const l = a[a.length - 1]; if (l && !l.hl && !r.hl) l.t += r.t; else a.push(Object.assign({}, r)); return a; }, []);
    };
    // the ground may name {EX_REF} (exemption cases)
    if (s26(f.ground)) V.GROUND = runs(s26(f.ground));
    const typed02 = String(f.n02 || '').trim(), typed03 = String(f.n03 || '').trim();
    const p02 = typed02 ? runs(typed02.replace(/\s*\n\s*/g, ' ')) : T26.p02[type] ? runs(T26.p02[type]) : [ph('para 02: type it in the form')];
    const p03 = typed03 ? runs(typed03.replace(/\s*\n\s*/g, ' ')) : runs(T26.p03[type === 'classification' ? 'classification' : 'other']);
    const lines = String(f.address || '').split('\n').map((x) => s26(x).replace(/[,.]+$/, '')).filter(Boolean);
    const cno = cnoOf(f.noticeNo);
    return {
      type: type, one: one,
      phone: s26(f.phone) ? [{ t: 'Tel: ' + s26(f.phone) }] : [{ t: 'Tel: ' }, ph('office phone')],
      cno: cno ? [{ t: 'C. No. ' + cno }] : [{ t: 'C. No. ' }, ph('C. No.')],
      date: f.noticeDate ? [{ t: fmtDate(f.noticeDate) }] : [ph('date')],
      to: [{ t: 'M/s ' + (s26(f.importer) || '').toUpperCase() + ' (NTN No. ' }].concat(s26(f.ntn) ? [{ t: s26(f.ntn) + '),' }] : [ph('NTN'), { t: '),' }]),
      address: lines.length ? lines.map((l, i) => [{ t: l + (i === lines.length - 1 ? '.' : ',') }]) : [[ph('address'), { t: '.' }]],
      paras: [runs(one ? T26.p1one : T26.p1), p02, p03, runs(T26.p04)],
      signer: s26(f.sigName) ? [{ t: '(' + s26(f.sigName) + ')' }] : [{ t: '(' }, ph('name'), { t: ')' }],
      desig: s26(f.sigDesig) ? [{ t: s26(f.sigDesig) }] : [ph('designation')],
      annex: annexRows(data)
    };
  }
  // plain text of a list of runs (placeholders keep their brackets)
  const plain = (rs) => rs.map((r) => r.t).join('');

  // A4, as the approved drafts: the letter page with 0.9" sides, the Annexure page with 0.79" sides
  const A4 = (left) => '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1020" w:right="' + left + '" w:bottom="1020" w:left="' + left + '" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>';
  function notice(data, f) {
    const N = noticeParts(data, f);
    const rr = (list, o) => list.map((r) => R(r.t, Object.assign({}, o || {}, r.hl ? { hl: true } : {})));
    const W1 = 11906 - 2 * 1304;
    let body = p('GOVERNMENT OF PAKISTAN', { jc: 'center', r: { b: true, sz: 30 } }) +
      p('DIRECTORATE OF POST CLEARANCE & INTERNAL AUDIT (EAST)', { jc: 'center', r: { b: true, sz: 22 } }) +
      p('4TH FLOOR, CUSTOM HOUSE, EDULJEE DINSHAW ROAD, KARACHI', { jc: 'center', r: { sz: 18 } }) +
      p(rr(N.phone, { sz: 18 }), { jc: 'center', after: 280 });
    body += p(rr(N.cno).concat([R('\tDated: ')], rr(N.date)), { tabs: [{ v: 'right', pos: W1 }], after: 240 });
    body += p(rr(N.to, { b: true }));
    N.address.forEach((l, i) => { body += p(rr(l), { after: i === N.address.length - 1 ? 240 : 0 }); });
    body += p([R('Subject:', { b: true }), R('\t'), R('NOTICE U/S 26A OF THE CUSTOMS ACT, 1969.', { b: true, u: true })], { tabs: [{ pos: 1417 }], after: 240 });
    const B = { jc: 'both', after: 160, line: 264 };
    N.paras.forEach((runs, i) => {
      body += i === 0 ? p(rr(runs), Object.assign({ first: 1417 }, B)) : p([R(pad2(i + 1) + '.\t')].concat(rr(runs)), Object.assign({ tabs: [{ pos: 1417 }] }, B));
    });
    body += p([R('Encl: '), R('(As above)', { u: true })], { before: 120 });
    body += p(rr(N.signer, { b: true }), { jc: 'center', left: 4819, before: 720 }) + p(rr(N.desig, { b: true }), { jc: 'center', left: 4819 });
    // the Annexure on its own page (a new section, so its margins can be narrower)
    body += '<w:p><w:pPr>' + A4(1304) + '</w:pPr></w:p>';
    body += p([R('Annexure', { b: true, u: true })], { jc: 'right', after: 160 });
    const H = (t) => ({ c: t, b: true, jc: 'center' });
    const rows = [[H('Sr.'), H('GD No'), H('Goods Description'), H('PCT Code'), H('Import Value (PKR)')]];
    let tv = 0;
    N.annex.forEach((a, i) => { tv += a.value; rows.push([{ c: i + 1, jc: 'center' }, a.gd, a.desc, { c: a.pct, jc: 'center' }, { c: fmtAmt(a.value), jc: 'right' }]); });
    rows.push([{ c: 'Total', b: true, span: 4, jc: 'right' }, { c: fmtAmt(tv), b: true, jc: 'right' }]);
    body += table(rows, [567, 2381, 4309, 1247, 1134], { sz: 18, header: true, mar: 80 });
    return docx(body, { title: 'Notice u/s 26A', sect: A4(1134) });
  }

  /* What later stages (the observation, the contravention report) reuse, saved with the audit each time a notice is made:
     C. No., date, importer, case type and reason, and for each GD its value and the paid, payable and difference of every
     duty and tax with the rates used. */
  function noticeRecord(data, f, at) {
    const N = noticeParts(data, f);
    const heads = data.heads.slice();
    return {
      cno: cnoOf(f.noticeNo), date: String(f.noticeDate || ''), at: at || new Date().toISOString(),
      importer: s26(f.importer), ntn: s26(f.ntn), type: N.type, ground: s26(f.ground), goods: s26(f.goods), declPct: s26(f.declPct), correctPct: s26(f.correctPct),
      vrRef: N.type === 'valuation' ? s26(f.vrRef) : '', exRef: N.type === 'exemption' ? s26(f.exRef) : '',
      heads: heads,
      total: { value: r0(data.gds.reduce((a, g) => a + g.value, 0)), paid: data.total.paid, pay: data.total.pay, ev: data.total.ev,
        lev: heads.reduce((o, k) => { o[k] = Object.assign({}, data.total.lev[k]); return o; }, {}) },
      gds: data.gds.map((g) => {
        const a = N.annex.filter((x) => x.gd === String(g.gd));
        return { gd: String(g.gd), date: fmtDate(g.date), desc: [...new Set(a.map((x) => x.desc).filter(Boolean))].join('; '), pct: [...new Set(a.map((x) => x.pct).filter(Boolean))].join(', '), items: g.items.length, value: r0(g.value), paid: g.paid, pay: g.pay, ev: g.ev,
          lev: heads.reduce((o, k) => { const L = g.lev[k]; o[k] = { paid: L.paid, pay: L.pay, diff: L.diff, rate: L.prates.join('/'), auditedRate: L.arates.join('/') }; return o; }, {}) };
      }),
      text: { p1: plain(N.paras[0]), p02: plain(N.paras[1]), p03: plain(N.paras[2]) }
    };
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
    notice: { title: 'Notice u/s 26A', file: 'Notice_26A', build: notice },
    observation: { title: 'Audit Observation', file: 'Audit_Observation', build: observation }
  };

  return { collect, importers, gdKey, importerKey, defaults, noticeDefaults, noticeParts, noticeRecord, annexRows, notice, observation, BUILDERS, fmtAmt, fmtDate, zip, TEMPLATES: T, NOTICE_TEMPLATES: T26, NOTICE_TYPES, DOCS_26A, ISSUE };
});
