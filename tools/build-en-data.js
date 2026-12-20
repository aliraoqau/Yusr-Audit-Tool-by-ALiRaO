#!/usr/bin/env node
/* Builds en-data.js for the HS flags from Ali's Explanatory Notes (repository HS-Code-Pakistan-Explanatory-Notes).
 *
 * Usage:  node tools/build-en-data.js <folder of the HS-Code-Pakistan-Explanatory-Notes repository> [output file]
 *
 * The repository holds the notes as web pages, one per chapter (explanatory-notes/chapter-NN/index.html), made by
 * Ali's builder from his Word files. assets/search-index.js lists the chapters and which of them have a page.
 * Nothing is typed in by hand: every heading, title and note in the output is copied from those pages.
 *  - Each heading is the page's <section class="hd" id="h-84.19"> block: its title, its subheadings and its note.
 *    A heading the page marks "Deleted" is kept as deleted.
 *  - The Chapter Notes (id="top-notes") of each chapter and the Section Notes (id="sec-notes"), kept once per Section.
 *  - Pictures (chemical structures) are copied in from assets/img, so the notes open without the repository.
 *  - Links to other headings are kept as plain text (the heading number), since the pages are not beside the tool.
 * Only a small set of tags is kept (paragraphs, tables, lists, sub/superscripts, pictures, the subheading list); any
 * other tag is dropped and its text kept, and no script, button, link or event attribute is copied.
 * When Ali adds a chapter to the repository, run this again and the new chapter is picked up.
 */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const dir = process.argv[2];
const out = process.argv[3] || path.join(__dirname, '..', 'en-data.js');
if (!dir) { console.error('Give the folder of the HS-Code-Pakistan-Explanatory-Notes repository, e.g. node tools/build-en-data.js ..\\HS-Code-Pakistan-Explanatory-Notes'); process.exit(1); }
const idxFile = path.join(dir, 'assets', 'search-index.js');
if (!fs.existsSync(idxFile)) { console.error('No assets/search-index.js in ' + dir); process.exit(1); }

const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m));
const plain = (html) => txt(decode(String(html).replace(/<[^>]*>/g, ' ')));

function readIndex(file) {
  const s = fs.readFileSync(file, 'utf8');
  const j = JSON.parse(s.slice(s.indexOf('=') + 1).trim().replace(/;\s*$/, ''));
  return j;
}

// the element that opens at index `at` (its opening tag starts there), up to and including its matching closing tag
function element(html, at) {
  const open = /^<([a-zA-Z0-9]+)/.exec(html.slice(at));
  if (!open) return '';
  const name = open[1].toLowerCase(), re = new RegExp('<(/?)' + name + '\\b[^>]*>', 'gi');
  re.lastIndex = at;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    if (/\/>$/.test(m[0])) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(at, m.index + m[0].length);
  }
  return html.slice(at);
}
const byId = (html, id) => { const m = new RegExp('<[a-zA-Z0-9]+\\b[^>]*\\bid="' + id + '"').exec(html); return m ? element(html, m.index) : ''; };
const inner = (el) => el.replace(/^<[^>]*>/, '').replace(/<\/[a-zA-Z0-9]+>\s*$/, '');

/* ---------- keeping only plain note markup ---------- */
const KEEP = new Set(['p', 'span', 'div', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'sub', 'sup', 'strong', 'em', 'b', 'i', 'u', 'br', 'h2', 'h4', 'ul', 'ol', 'li', 'details', 'summary', 'img']);
const imgCache = new Map();
let imgCount = 0, imgMissing = [];
function picture(src) {
  const m = /assets\/img\/([A-Za-z0-9_.-]+)$/.exec(src || '');
  if (!m) return '';
  if (imgCache.has(m[1])) return imgCache.get(m[1]);
  const f = path.join(dir, 'assets', 'img', m[1]);
  let uri = '';
  if (fs.existsSync(f)) {
    const ext = path.extname(f).slice(1).toLowerCase();
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : '';
    if (mime) { uri = 'data:' + mime + ';base64,' + fs.readFileSync(f).toString('base64'); imgCount++; }
  } else imgMissing.push(m[1]);
  imgCache.set(m[1], uri);
  return uri;
}
function attrsOf(s) { const a = {}; s.replace(/([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g, (m, k, v) => { a[k.toLowerCase()] = v; return m; }); return a; }
function clean(html) {
  html = html.replace(/<(script|style|button)\b[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  return html.replace(/<(\/?)([a-zA-Z0-9]+)([^>]*)>/g, (m, close, tag, rest) => {
    tag = tag.toLowerCase();
    if (tag === 'a') return close ? '</span>' : '<span class="enref">';
    if (tag === 'h3') tag = 'h4';
    if (!KEEP.has(tag)) return '';
    if (close) return tag === 'img' || tag === 'br' ? '' : '</' + tag + '>';
    const a = attrsOf(rest), keep = [];
    if (a.class && /^[\w -]*$/.test(a.class) && a.class.trim()) keep.push('class="' + a.class + '"');
    if (a.style && /^padding-left:\s*\d+(\.\d+)?em;?$/.test(a.style)) keep.push('style="' + a.style + '"');
    ['colspan', 'rowspan'].forEach((k) => { if (/^\d{1,2}$/.test(a[k] || '')) keep.push(k + '="' + a[k] + '"'); });
    if (a['data-label'] && /^[\w ,.'-]*$/.test(a['data-label'])) keep.push('data-label="' + a['data-label'] + '"');
    if (tag === 'img') {
      const uri = picture(a.src);
      if (!uri) return '<span class="muted">[picture not found]</span>';
      ['width', 'height'].forEach((k) => { if (/^\d{1,4}$/.test(a[k] || '')) keep.push(k + '="' + a[k] + '"'); });
      return '<img src="' + uri + '" alt="' + (a.alt && /^[\w ,.'()-]*$/.test(a.alt) ? a.alt : 'Picture in the note') + '"' + (keep.length ? ' ' + keep.join(' ') : '') + '>';
    }
    return '<' + tag + (keep.length ? ' ' + keep.join(' ') : '') + '>';
  }).replace(/\n{2,}/g, '\n').trim();
}

/* ---------- reading the pages ---------- */
const idx = readIndex(idxFile);
const chapters = {}, headings = {}, sections = {}, pages = [];
const hash = crypto.createHash('sha256');
(idx.chapters || []).forEach((c) => {
  const no = String(c[0]).padStart(2, '0');
  if (!c[2]) return;
  const file = path.join(dir, c[2]);
  if (!fs.existsSync(file)) { console.warn('Listed but not found: ' + c[2]); return; }
  const buf = fs.readFileSync(file);
  hash.update(buf);
  const s = buf.toString('utf8');
  const a = s.indexOf('<article'), b = s.indexOf('</article>');
  const doc = a >= 0 ? s.slice(a, b > a ? b : s.length) : s;
  // Section Notes: kept once per Section, by their heading ("Section VI Notes")
  const sec = byId(doc, 'sec-notes');
  let secKey = '';
  if (sec) {
    const h = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(sec);
    secKey = h ? plain(h[1]) : 'Section notes of chapter ' + no;
    if (!sections[secKey]) sections[secKey] = { title: secKey, html: clean(inner(sec)) };
  }
  const top = byId(doc, 'top-notes');
  const ch = { no: no, title: txt(c[1]), section: secKey, notes: top ? clean(inner(top)) : '', headings: 0 };
  const re = /<section\b[^>]*\bclass="hd"[^>]*\bid="h-(\d{2}\.\d{2})"[^>]*>/g;
  let m;
  while ((m = re.exec(doc))) {
    const code = m[1], el = element(doc, m.index);
    const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/.exec(el);
    const spans = h3 ? [...h3[1].replace(/<button[\s\S]*?<\/button>/g, '').matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/g)].map((x) => plain(x[1])) : [];
    const title = spans.length > 1 ? spans.slice(1).join(' ') : '';
    const body = clean(inner(el).replace(/<h3[\s\S]*?<\/h3>/, ''));
    const deleted = /^deleted\.?$/i.test(title) || /This heading has been deleted/i.test(body);
    headings[code] = { ch: no, title: title, deleted: deleted, html: body };
    ch.headings++;
  }
  chapters[no] = ch;
  pages.push(no);
});
// chapters the repository lists without a page yet ("Coming soon" on the notes site)
const soon = (idx.chapters || []).filter((c) => !c[2]).map((c) => String(c[0]).padStart(2, '0'));

const res = {
  format: 'yusr-en-data', version: 1, built: new Date().toISOString().slice(0, 10),
  from: 'Ali\'s Explanatory Notes (aliraoqau/HS-Code-Pakistan-Explanatory-Notes)',
  source: { pages: pages.length, sha256: hash.digest('hex').slice(0, 16) },
  chapters: chapters, sections: sections, headings: headings, soon: soon
};
fs.writeFileSync(out, '/* Generated by tools/build-en-data.js from Ali\'s Explanatory Notes. Do not edit by hand. */\n(function (g) { g.YUSR_EN_DATA = ' +
  JSON.stringify(res) + '; })(typeof self !== \'undefined\' ? self : this);\n');
const hs = Object.values(headings);
console.log('Wrote ' + out + ' (' + Math.round(fs.statSync(out).size / 1024) + ' KB): ' + pages.length + ' chapters (' + pages.join(', ') + '), ' + hs.length + ' headings (' +
  hs.filter((h) => h.deleted).length + ' deleted), ' + Object.keys(sections).length + ' Section Notes, ' + imgCount + ' pictures.' +
  (imgMissing.length ? ' Pictures not found: ' + imgMissing.join(', ') + '.' : ''));
