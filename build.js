#!/usr/bin/env node
'use strict';
/* Cairo Scape prices build
   الأرقام المعلنة = نفس أرقام NCC بالظبط (قاعدة: القوائم متطابقة).
   بتتقرا من api/v1/index.json بتاع ncc وقت كل بناء، ولو الشبكة وقعت بنستخدم آخر نسخة محفوظة في numbers.json.
   بتتحدّث في: العنوان، الوصف، og، الأرقام الظاهرة، JSON-LD، llms.txt. */

const fs = require('fs');
const FILE = 'landing-cs.html';
const API_URL = 'https://ncc-prices.pages.dev/api/v1/index.json';
const SNAPSHOT = 'numbers.json';

const html = fs.readFileSync(FILE, 'utf8');
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fmt = v => Number(v).toLocaleString('en-US');
const cleanName = s => String(s || '')
  .replace(/\s*\([^)]*(ج\.م|السعر عند الطلب)[^)]*\)\s*$/, '')
  .trim();

// ---------- عدّ من جداول الصفحة (للمقارنة والسجل) ----------
const parts = html.split(/<h3 id="([a-z-]+)"[^>]*>([\s\S]*?)<\/h3>/);
const sections = [];
let tItems = 0, tPrices = 0;
for (let i = 1; i < parts.length - 1; i += 3) {
  const slug = parts[i];
  const title = cleanName(strip(parts[i + 1]));
  const tbl = parts[i + 2].match(/<table[\s\S]*?<\/table>/);
  if (!tbl) continue;
  let n = 0;
  tbl[0].replace(/<tr>([\s\S]*?)<\/tr>/g, (m, row) => {
    const cell = row.match(/<td><strong[^>]*>([\s\S]*?)<\/strong>[\s\S]*?<\/td>\s*<td class="sizes">([\s\S]*?)<\/td>/);
    if (!cell) return m;
    n++;
    tPrices += cell[2].split(/<br\s*\/?>/i).filter(s => strip(s)).length;
    return m;
  });
  if (!n) continue;
  tItems += n;
  sections.push({ slug, title });
}
console.log('[build] جداول الصفحة: ' + tItems + ' صنف · ' + tPrices + ' سعر · ' + sections.length + ' قسم');

function readSnapshot() {
  try {
    const j = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
    if (j && j.items > 0 && j.prices > 0 && j.sections > 0) return j;
  } catch (e) {}
  return null;
}

async function fetchApi() {
  for (let i = 0; i < 3; i++) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(API_URL + '?t=' + Date.now(), { signal: ctl.signal, headers: { 'cache-control': 'no-cache' } });
      clearTimeout(t);
      const j = await r.json();
      if (j && j.items > 0 && j.prices > 0 && Array.isArray(j.sections)) {
        return { items: j.items, prices: j.prices, sections: j.sections.length, source: 'ncc-api', updated: j.generated || '' };
      }
    } catch (e) {
      console.log('[build] محاولة ' + (i + 1) + ' لقراءة الـAPI فشلت: ' + (e && e.message));
    }
  }
  return null;
}

async function main() {
  let nums = await fetchApi();
  let from = 'api NCC';
  if (!nums) { nums = readSnapshot(); from = 'numbers.json (آخر نسخة محفوظة)'; }
  if (!nums) { nums = { items: tItems, prices: tPrices, sections: sections.length, source: 'tables' }; from = 'جداول الصفحة'; }

  const ITEMS = nums.items, PRICES = nums.prices, SECS = nums.sections;
  console.log('[build] الأرقام المعلنة من ' + from + ': ' + ITEMS + ' صنف · ' + PRICES + ' سعر · ' + SECS + ' قسم');
  if (nums.source === 'ncc-api') {
    try { fs.writeFileSync(SNAPSHOT, JSON.stringify(nums, null, 2) + '\n'); } catch (e) {}
  }

  let out = html;
  let hits = 0;

  out = out.replace(/(—\s*)[\d,]+(\s*سعر · )[\d,]+(\s*صنف)/g, (m, a, b, c) => { hits++; return a + fmt(PRICES) + b + fmt(ITEMS) + c; });
  out = out.replace(/قائمة أسعار Cairo Scape الكاملة: [\d,]+ صنف و[\d,]+ سعر في [\d,]+ قسمًا/g, () => { hits++; return 'قائمة أسعار Cairo Scape الكاملة: ' + fmt(ITEMS) + ' صنف و' + fmt(PRICES) + ' سعر في ' + SECS + ' قسمًا'; });
  out = out.replace(/<div class="hero-stats"><div><b>[\d,]+<\/b><span>سعر معلن<\/span><\/div><div><b>[\d,]+<\/b><span>صنف<\/span><\/div><div><b>[\d,]+<\/b><span>قسم<\/span><\/div><\/div>/,
    () => { hits++; return '<div class="hero-stats"><div><b>' + fmt(PRICES) + '</b><span>سعر معلن</span></div><div><b>' + fmt(ITEMS) + '</b><span>صنف</span></div><div><b>' + SECS + '</b><span>قسم</span></div></div>'; });
  out = out.replace(/[\d,]+ صنفًا و[\d,]+ سعرًا في [\d,]+ قسمًا/g, () => { hits++; return fmt(ITEMS) + ' صنفًا و' + fmt(PRICES) + ' سعرًا في ' + SECS + ' قسمًا'; });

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
      list.push({ '@type': 'ListItem', position: 0, name: cleanName(e.name) || e.name, url: 'https://cs-prices.pages.dev/s/' + slug });
    });
    sections.forEach(x => {
      if (have.has(x.slug)) return;
      have.add(x.slug);
      list.push({ '@type': 'ListItem', position: 0, name: x.title, url: 'https://cs-prices.pages.dev/s/' + x.slug });
    });
    list.forEach((e, i) => { e.position = i + 1; });
    obj.itemListElement = list;
    obj.numberOfItems = list.length;
    obj.description = 'قائمة أسعار Cairo Scape: ' + fmt(ITEMS) + ' صنف و' + fmt(PRICES) + ' سعر في ' + SECS + ' قسمًا — نفس أرقام قائمة NCC (/api/v1/index.json)';
    hits++;
    return '<script type="application/ld+json">' + JSON.stringify(obj) + '</script>';
  });

  if (hits) fs.writeFileSync(FILE, out);
  console.log('[build] تعديلات في الصفحة: ' + hits);

  try {
    const t = fs.readFileSync('llms.txt', 'utf8');
    const t2 = t.replace(/- قائمة الأسعار الكاملة \([\d,]+ صنف، [\d,]+ سعر، [\d,]+ قسمًا\)/g,
      '- قائمة الأسعار الكاملة (' + fmt(ITEMS) + ' صنف، ' + fmt(PRICES) + ' سعر، ' + SECS + ' قسمًا)');
    if (t2 !== t) { fs.writeFileSync('llms.txt', t2); console.log('[build] llms.txt اتظبط'); }
  } catch (e) { console.log('[build] llms.txt مش موجود'); }
}

main().catch(e => { console.error('[build] فشل:', e && e.message); process.exit(1); });
