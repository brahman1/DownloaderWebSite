// Checks the content files and the built pages. Run after: node build.js
// Exits with code 1 and one line per problem.
'use strict';
const fs = require('fs');
const path = require('path');
const { loadContent, dirOf, urlOf, ORDER, PAGE_KEYS, EXTRA_KEYS, BASE, build } = require('./build.js');

const ROOT = __dirname;
const problems = [];
const fail = message => problems.push(message);

const all = loadContent();
const reference = all[0];

// 1. Every language has the same structure as the first one.
function compare(a, b, where, code) {
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return fail(`${code}: ${where} should be a list of ${a.length} items`);
    a.forEach((item, index) => compare(item, b[index], `${where}[${index}]`, code));
  } else if (a && typeof a === 'object') {
    if (!b || typeof b !== 'object') return fail(`${code}: ${where} is missing`);
    const keysA = Object.keys(a).join(',');
    const keysB = Object.keys(b).join(',');
    if (keysA !== keysB) fail(`${code}: ${where} has keys [${keysB}], expected [${keysA}]`);
    for (const key of Object.keys(a)) compare(a[key], b[key], `${where}.${key}`, code);
  } else {
    if (typeof b !== 'string') return fail(`${code}: ${where} should be a text`);
    if (!b.trim() && a.trim()) fail(`${code}: ${where} is empty`);
    if (where.endsWith('.icon') && a !== b) fail(`${code}: ${where} must stay "${a}"`);
  }
}

all.forEach((content, index) => {
  const code = ORDER[index];
  if (content.lang.code !== code) fail(`${code}: lang.code is "${content.lang.code}"`);
  compare(reference, content, 'content', code);

  // 2. Titles and descriptions fit what a search result shows.
  const pages = [['home', content.home], ...PAGE_KEYS.map(key => [key, content.pages[key]]), ...EXTRA_KEYS.map(key => [key, content[key]])];
  const titles = new Set();
  for (const [key, page] of pages) {
    const title = [...page.title].length;
    const description = [...page.description].length;
    if (title > 60) fail(`${code}: ${key}.title is ${title} characters (60 at most)`);
    if (description < 120 || description > 160) fail(`${code}: ${key}.description is ${description} characters (120 to 160)`);
    if (titles.has(page.title)) fail(`${code}: ${key}.title is used twice`);
    titles.add(page.title);
  }
  const slugs = [...PAGE_KEYS.map(key => content.pages[key].slug), ...EXTRA_KEYS.map(key => content[key].slug)];
  if (new Set(slugs).size !== slugs.length) fail(`${code}: two pages share a slug`);
  for (const slug of slugs) if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(`${code}: slug "${slug}" must be lowercase words joined by hyphens`);
  if (JSON.stringify(content.pages.idm.table.head.slice(1)) !== JSON.stringify(['Aval', 'Internet Download Manager'])) fail(`${code}: the comparison table header changed`);
});

// 3. The pages on disk are the ones the content produces, and their links resolve.
const before = new Map();
const files = [];
for (const content of all) for (const key of ['home', ...PAGE_KEYS, ...EXTRA_KEYS]) files.push([content, key, `${dirOf(content, key)}index.html`]);
for (const [, , file] of files) before.set(file, fs.existsSync(path.join(ROOT, file)) ? fs.readFileSync(path.join(ROOT, file), 'utf8') : null);
build();

for (const [content, key, file] of files) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  if (before.get(file) !== html) fail(`${file}: was not up to date (rebuilt now, commit the result)`);
  const count = pattern => (html.match(pattern) || []).length;
  if (count(/<h1[ >]/g) !== 1) fail(`${file}: needs exactly one h1`);
  if (!html.includes(`<html lang="${content.lang.hreflang}">`)) fail(`${file}: wrong lang attribute`);
  if (!html.includes(`<link rel="canonical" href="${urlOf(content, key)}">`)) fail(`${file}: wrong canonical link`);
  if (count(/rel="alternate" hreflang=/g) !== all.length + 1) fail(`${file}: needs ${all.length + 1} hreflang links`);
  if (/Live_and_VOD|undefined|\[object Object\]/.test(html)) fail(`${file}: contains a leftover ("Live_and_VOD", "undefined" or "[object Object]")`);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
  if (new Set(ids).size !== ids.length) fail(`${file}: an id is used twice`);

  // Local links and images exist; anchors point to an id of the target page.
  for (const match of html.matchAll(/ (?:href|src|srcset)="([^"]+)"/g)) {
    const target = match[1];
    if (/^https?:\/\/(www\.)?github\.com\//.test(target) && !/\/releases\/latest\/download\/[\w.-]+$/.test(target)) fail(`${file}: links to GitHub (${target}); only installer downloads may`);
    if (/^(https?:|mailto:)/.test(target)) {
      if (target.startsWith(BASE) && !/assets\//.test(target)) {
        const local = path.join(ROOT, target.slice(BASE.length), 'index.html');
        if (!fs.existsSync(local)) fail(`${file}: ${target} has no page`);
      }
      continue;
    }
    const [relative, anchor] = target.split('#');
    const resolved = path.join(ROOT, path.dirname(file), relative);
    const onDisk = relative === '' ? path.join(ROOT, file) : (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory() ? path.join(resolved, 'index.html') : resolved);
    if (!fs.existsSync(onDisk)) { fail(`${file}: ${target} does not exist`); continue; }
    if (anchor && !fs.readFileSync(onDisk, 'utf8').includes(` id="${anchor}"`)) fail(`${file}: ${target} points to a missing id`);
  }
}

const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const indexed = files.filter(([, key]) => key !== 'download');
if ((sitemap.match(/<loc>/g) || []).length !== indexed.length) fail('sitemap.xml: one entry per indexed page expected');
for (const [content] of files.filter(([, key]) => key === 'download')) if (sitemap.includes(urlOf(content, 'download'))) fail('sitemap.xml: the download pages are not indexed');
if (!fs.existsSync(path.join(ROOT, '404.html'))) fail('404.html is missing');
// The private download counter must stay out of search engines.
if (!/<meta name="robots" content="noindex, nofollow">/.test(fs.readFileSync(path.join(ROOT, 'stats.html'), 'utf8'))) fail('stats.html: must not be indexed');
if (sitemap.includes('stats.html')) fail('sitemap.xml: stats.html is private');
for (const extra of ['privacy.html', '404.html']) if (/github\.com\/brahman1\/DownloaderWebSite\/(issues|tree|blob)/.test(fs.readFileSync(path.join(ROOT, extra), 'utf8'))) fail(`${extra}: links to the GitHub repository`);

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`OK: ${all.length} languages, ${files.length} pages`);
