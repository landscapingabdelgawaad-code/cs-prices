#!/usr/bin/env node
'use strict';
/* Cairo Scape prices build
   الأرقام بتتحسب من جداول الصفحة نفسها (landing-cs.html) وقت البناء، مش مكتوبة بإيد.
   بتتحدّث في: العنوان، الوصف، og، الأرقام الظاهرة، JSON-LD، llms.txt. */

const fs = require('fs');
const FILE = 'landing-cs.html';

const html = fs.readFileSync(FILE, 'utf8');
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fmt = v => Number(v).toLocaleString('en-US');

const parts = html.split(/<h3 id="([a-z-]+)"[^>]*>([\s\S]*?)<\/h3>/);
const sections = [];
let items = 0, prices = 0;
for (let i = 1; i < parts.length - 1; i += 3) {
  const slug = parts[i];
  const title = strip(parts[i + 1]).replace(/\s*\([^)]*(ج\.م|السعر عند الطلب)[^)]*\)\s*$/, '').trim();
  const block = parts[i + 2];
  const tbl = block.match(/<table[\s\S]*?<\/table>/);
  if (!tbl) continue;
  let n = 0;
  tbl[0].replace(/<tr>([\s\S]*?)<\/tr>/g, (m, row) => {
    const cell = row.match(/<td><strong[^>]*>([\s\S]*?)<\/strong>[\s\S]*?<\/td>\s*<td class="sizes">([\s\S]*?)<\/td>/);
    if (!cell) return m;
    n++;
    const segs = cell[2].split(/<br\s*\/?>/i).filter(s => strip(s));
    prices += segs.length;
    return m;
  });
  if (!n) continue;
  items += n;
  sections.push({ slug, title, items: n });
}
const SECTIONS = sections.length;
console.log('[build] من جداول الصفحة: ' + items + ' صنف · ' + prices + ' سعر · ' + SECTIONS + ' قسم');

let out = html;
let hits = 0;

out = out.replace(/(—\s*)[\d,]+(\s*سعر · )[\d,]+(\s*صنف)/g, (m, a, b, c) => { hits++; return a + fmt(prices) + b + fmt(items) + c; });
out = out.replace(/قائمة أسعار Cairo Scape الكاملة: [\d,]+ صنف و[\d,]+ سعر في [\d,]+ قسمًا/g, () => { hits++; return 'قائمة أسعار Cairo Scape الكاملة: ' + fmt(items) + ' صنف و' + fmt(prices) + ' سعر في ' + SECTIONS + ' قسمًا'; });
out = out.replace(/<div class="hero-stats"><div><b>[\d,]+<\/b><span>سعر معلن<\/span><\/div><div><b>[\d,]+<\/b><span>صنف<\/span><\/div><div><b>[\d,]+<\/b><span>قسم<\/span><\/div><\/div>/,
  () => { hits++; return '<div class="hero-stats"><div><b>' + fmt(prices) + '</b><span>سعر معلن</span></div><div><b>' + fmt(items) + '</b><span>صنف</span></div><div><b>' + SECTIONS + '</b><span>قسم</span></div></div>'; });
out = out.replace(/[\d,]+ صنفًا و[\d,]+ سعرًا في [\d,]+ قسمًا/g, () => { hits++; return fmt(items) + ' صنفًا و' + fmt(prices) + ' سعرًا في ' + SECTIONS + ' قسمًا'; });

out = out.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (m, body) => {
  if (body.indexOf('"@type":"ItemList"') === -1) return m;
  let obj;
  try { obj = JSON.parse(body); } catch (e) { console.log('[build] ItemList مش JSON سليم — ما اتلمسش'); return m; }
  const have = new Set();
  const list = [];
  (obj.itemListElement || []).forEach(e => {
    const slug = String(e.url || '').split('/s/')[1];
    if (!slug || have.has(slug)) return;
    have.add(slug);
    const nm = String(e.name || '').replace(/\s*\([^)]*(ج\.م|السعر عند الطلب)[^)]*\)\s*$/, '').trim();
    list.push({ '@type': 'ListItem', position: 0, name: nm || e.name, url: 'https://cs-prices.pages.dev/s/' + slug });
  });
  sections.forEach(x => {
    if (have.has(x.slug)) return;
    have.add(x.slug);
    list.push({ '@type': 'ListItem', position: 0, name: x.title, url: 'https://cs-prices.pages.dev/s/' + x.slug });
  });
  list.forEach((e, i) => { e.position = i + 1; });
  obj.itemListElement = list;
  obj.numberOfItems = list.length;
  obj.description = 'قائمة أسعار Cairo Scape: ' + fmt(items) + ' صنف و' + fmt(prices) + ' سعر في ' + SECTIONS + ' قسمًا — الأرقام محسوبة من جداول الصفحة وقت البناء';
  hits++;
  return '<script type="application/ld+json">' + JSON.stringify(obj) + '</script>';
});

if (hits) fs.writeFileSync(FILE, out);

try {
  const t = fs.readFileSync('llms.txt', 'utf8');
  const t2 = t.replace(/- قائمة الأسعار الكاملة \([\d,]+ صنف، [\d,]+ سعر، [\d,]+ قسمًا\)/g,
    '- قائمة الأسعار الكاملة (' + fmt(items) + ' صنف، ' + fmt(prices) + ' سعر، ' + SECTIONS + ' قسمًا)');
  if (t2 !== t) { fs.writeFileSync('llms.txt', t2); console.log('[build] llms.txt اتظبط'); }
} catch (e) { console.log('[build] llms.txt مش موجود'); }

console.log('[build] عدّاد التعديلات: ' + hits);
