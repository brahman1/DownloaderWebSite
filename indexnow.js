'use strict';
// Tells IndexNow which pages of the site changed, once they are online.
// IndexNow reaches Bing, Yandex and a few other engines. It does not reach Google.
//
//   node indexnow.js --dry-run                 every page of the sitemap, nothing sent
//   node indexnow.js --since <commit> --dry-run   only the pages changed since that commit
//   node indexnow.js --since <commit> --wait   wait until the site serves them, then send
//
// The list comes from sitemap.xml, which build.js writes: a page that is not in
// the sitemap is never sent. The key is public: it is the name of a file at the root.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = __dirname;
const KEY = 'eaa38d5c04ed5fa92216c4ed5bc44b5c';
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const TRIES = 40;
const PAUSE_MS = 15000;

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => (args.includes(name) ? args[args.indexOf(name) + 1] : '');

// 'https://host/fr/' -> 'fr/index.html'
function fileOf(url) {
  const pathname = decodeURIComponent(new URL(url).pathname).replace(/^\//, '');
  return pathname === '' || pathname.endsWith('/') ? `${pathname}index.html` : pathname;
}

function sitemapUrls() {
  const xml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
}

// The files changed since a commit, or null when git cannot tell (a rewritten
// history, a shallow clone): the caller then sends every page.
function changedSince(commit) {
  try {
    const out = execFileSync('git', ['diff', '--name-only', commit, 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return new Set(out.split('\n').filter(Boolean));
  } catch {
    return null;
  }
}

async function isOnline(url) {
  try {
    const response = await fetch(url, { cache: 'no-store', redirect: 'manual' });
    if (response.status !== 200) return false;
    return Buffer.from(await response.arrayBuffer()).equals(fs.readFileSync(path.join(ROOT, fileOf(url))));
  } catch {
    return false;
  }
}

async function waitUntilOnline(urls, tries) {
  for (let attempt = 1; attempt <= tries; attempt++) {
    const late = [];
    for (const url of urls) if (!(await isOnline(url))) late.push(url);
    if (!late.length) return;
    console.log(`Waiting for the site (${attempt}/${tries}): ${late.length} of ${urls.length} pages are not the new ones yet, first ${late[0]}`);
    if (attempt < tries) await new Promise(resolve => setTimeout(resolve, PAUSE_MS));
  }
  throw new Error('The site does not serve the new pages: nothing was sent.');
}

async function main() {
  const all = sitemapUrls();
  if (!all.length) throw new Error('sitemap.xml lists no page.');
  const host = new URL(all[0]).host;
  const stray = all.filter(url => new URL(url).host !== host || !fs.existsSync(path.join(ROOT, fileOf(url))));
  if (stray.length) throw new Error(`sitemap.xml lists a page that is not in the site: ${stray[0]}`);
  if (fs.readFileSync(path.join(ROOT, `${KEY}.txt`), 'utf8') !== KEY) throw new Error(`${KEY}.txt must contain the key and nothing else.`);

  const since = value('--since');
  const changed = since && !/^0+$/.test(since) ? changedSince(since) : null;
  const urlList = changed ? all.filter(url => changed.has(fileOf(url))) : all;
  const payload = { host, key: KEY, keyLocation: `https://${host}/${KEY}.txt`, urlList };

  if (!urlList.length) return console.log(`IndexNow: no page of the sitemap changed since ${since}, nothing to send.`);
  if (flag('--wait')) await waitUntilOnline(urlList, Number(value('--tries')) || TRIES);
  if (flag('--dry-run')) return console.log(JSON.stringify({ ...payload, count: urlList.length, sitemap: all.length }, null, 2));

  const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  if (![200, 202].includes(response.status)) throw new Error(`IndexNow ${response.status}: ${await response.text()}`);
  console.log(`IndexNow: ${urlList.length} of ${all.length} pages sent (${response.status}).`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
