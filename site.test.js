// Tests of the size calculator and of the checks themselves. Run: node --test
// Nothing is downloaded and no address outside this folder is contacted.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const calculator = require('./assets/calculator.js');
const audit = require('./seo-audit.js');
const { loadContent, rich, PRICING } = require('./build.js');
const texts5 = require('./content/calculator.json');

const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, `${value} instead of ${expected}`);
const size = (bitrate, hours, minutes = 0, sessions = 1, margin = 0) => calculator.compute({ bitrate, hours, minutes, sessions, margin });
const texts = values => ({ bitrate: '6', hours: '4', minutes: '0', sessions: '1', margin: '0', ...values });

// A price is a decision of the publisher: changing it means changing this line too, on purpose.
test('the prices are the ones decided: 19 EUR for one year, 39 EUR for life', () => {
  assert.deepEqual(PRICING, { year: 19, life: 39, currency: 'EUR' });
});

test('6 Mbit/s for four hours is 10.8 GB, and the margin comes on top', () => {
  near(size(6, 4).raw, 10.8);
  near(size(6, 4).advised, 10.8);
  near(size(6, 4, 0, 1, 20).advised, 12.96);
});

test('minutes and several streams are counted', () => {
  near(size(8, 2, 30, 3, 10).raw, 27);
  near(size(8, 2, 30, 3, 10).advised, 29.7);
  near(size(4.5, 0, 30, 2).raw, 2.025);
});

test('GB and GiB are two units: 10.8 GB is 10.06 GiB', () => {
  assert.equal(calculator.show(10.8 / calculator.GB_PER_GIB, 'en'), '10.06');
});

test('both decimal separators are read, in both languages', () => {
  for (const language of ['en', 'fr']) for (const text of ['4.5', '4,5', ' 4.5 ']) assert.equal(calculator.parse(text, language), 4.5, `${language} "${text}"`);
});

test('a number that could mean two things is refused rather than guessed', () => {
  assert.ok(Number.isNaN(calculator.parse('6,000', 'en')));
  for (const language of ['de', 'es', 'pt-BR']) { assert.ok(Number.isNaN(calculator.parse('6.000', language)), language); assert.equal(calculator.parse('6,5', language), 6.5); assert.equal(calculator.parse('6.16', language), 6.16); }
  assert.equal(calculator.parse('6.000', 'fr'), 6);
});

test('spaces group thousands, and nothing else', () => {
  assert.equal(calculator.parse('10 000', 'fr'), 10000);
  assert.equal(calculator.parse('10\u202f000', 'fr'), 10000);
  for (const text of ['6 5', '6 , 5', '1 00', '10 0000']) assert.ok(Number.isNaN(calculator.parse(text, 'fr')), text);
});

test('a size too small for two decimals is not written as zero', () => {
  const { raw } = size(0.1, 0, 1);
  near(raw, 0.00075);
  assert.equal(calculator.show(raw, 'en', texts5.en.tiny), 'less than 0.01');
  assert.equal(calculator.show(raw, 'fr', texts5.fr.tiny), 'moins de 0,01');
  assert.equal(calculator.show(0.005, 'en', texts5.en.tiny), '0.01');
});

// Every calculation written in the texts ("8 × 2.5 × 0.45 × 3 = 27") is done again here.
for (const [language, page] of Object.entries(texts5)) test(`the calculations written in the ${language} page are right`, () => {
  const number = text => Number(text.replace(',', '.'));
  const all = JSON.stringify(page).match(/\d+(?:[.,]\d+)?(?: [×÷+] \d+(?:[.,]\d+)?)+ = \d+(?:[.,]\d+)?/g) || [];
  assert.equal(all.length, 4, 'one of the calculations is gone, or is written another way');
  for (const line of all) {
    const [left, right] = line.split(' = ');
    const [first, ...rest] = left.split(' ');
    let value = number(first);
    for (let at = 0; at < rest.length; at += 2) { const next = number(rest[at + 1]); value = rest[at] === '×' ? value * next : rest[at] === '÷' ? value / next : value + next; }
    near(value, number(right));
  }
  // And the figures given in a sentence.
  const written = value => calculator.show(value, language);
  const says = (text, ...values) => values.forEach(value => assert.ok(text.includes(written(value)), `"${text}" should give ${written(value)}`));
  const example = size(8, 2, 30, 3, 10);
  says(page.formula.example, example.raw, example.advised);
  says(page.lead, size(6, 1).raw);
  says(page.sections[1].p[0], size(6, 4).raw, size(6, 4).raw / calculator.GB_PER_GIB);
});

test('the live guide gives the size the calculator computes, in every language', () => {
  for (const content of loadContent()) {
    const text = content.pages.live.sections[5].p[0];
    assert.ok(text.includes(calculator.show(size(6, 4).raw, content.lang.hreflang)), `${content.lang.code}: ${text}`);
  }
});

test('links in the texts: one page of the site or one https address, or the build stops', () => {
  const en = loadContent()[0], de = loadContent()[2];
  assert.equal(rich(en, '../', 'See [this <guide>](page:live).'), 'See <a href="../record-live-streams/">this &lt;guide&gt;</a>.');
  assert.equal(rich(en, '', '[x](https://example.com/?a=1&b="2")').includes('"2"'), false);
  assert.match(rich(en, '', '[x](https://example.com/a)'), /^<a href="https:\/\/example\.com\/a" rel="noopener">x<\/a>$/);
  for (const text of ['[x](page:ui)', '[x](page:lang)', '[x](page:nowhere)', '[x](javascript:alert)', '[x](http://example.com)', '[x](https://example.com/a_(b))']) assert.throws(() => rich(en, '', text), undefined, text);
  assert.match(rich(de, '../', '[x](page:calculator)'), /^<a href="\.\.\/de\/aufnahmegroesse-livestream-berechnen\/">x<\/a>$/);
});

test('results are written the way each language writes them', () => {
  assert.equal(calculator.show(12.96, 'en'), '12.96');
  assert.equal(calculator.show(12.96, 'fr'), '12,96');
});

test('empty hours, minutes and margin count as zero', () => {
  const { numbers, errors } = calculator.read(texts({ minutes: '', margin: '' }), 'en');
  assert.deepEqual(errors, []);
  assert.equal(numbers.minutes, 0);
  assert.equal(numbers.margin, 0);
});

test('impossible values are refused, each on its own field', () => {
  const wrong = { bitrate: ['', '0', '-6', 'abc', '1001', 'Infinity', '1e999'], hours: ['-1', 'x', '8761'], minutes: ['60', '-1', '2.5'], sessions: ['', '0', '1.5', '-2', '10001'], margin: ['-5', '501', 'NaN'] };
  for (const [name, values] of Object.entries(wrong)) for (const value of values) {
    const { numbers, errors } = calculator.read(texts({ [name]: value }), 'en');
    assert.equal(numbers, null);
    assert.deepEqual(errors, [name], `${name} "${value}"`);
  }
});

test('no duration at all is refused, also next to another error', () => {
  assert.deepEqual(calculator.read(texts({ hours: '0', minutes: '0', sessions: '0' }), 'en').errors, ['sessions', 'duration']);
  const { errors } = calculator.read(texts({ hours: '0', minutes: '0' }), 'en');
  assert.deepEqual(errors, ['duration']);
});

test('the built pages show the sizes the calculator computes', () => {
  for (const [file, expected] of [['stream-recording-size-calculator/index.html', ['10.8', '2.7', '129.6']], ['fr/calculer-taille-enregistrement-live/index.html', ['10,8', '2,7', '129,6']]]) {
    const html = fs.readFileSync(path.join(__dirname, file), 'utf8');
    for (const value of expected) assert.ok(html.includes(`<td>${value}</td>`), `${file}: ${value}`);
  }
});

// ---- The audit finds the faults it is there for: each one is put in a copy of the site.
const PUBLISHED = name => !name.startsWith('.') && name !== 'content' && !/\.(js|mp4)$/.test(name);
function copySite() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'aval-site-'));
  for (const name of fs.readdirSync(__dirname).filter(PUBLISHED)) fs.cpSync(path.join(__dirname, name), path.join(folder, name), { recursive: true });
  return folder;
}
const root = copySite();
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

test('the site as built has no problem', () => assert.deepEqual(audit.problems(root), []));

const GUIDE = 'record-live-streams/index.html';
const CALCULATOR = 'stream-recording-size-calculator/index.html';
const faults = [
  ['two titles', GUIDE, html => html.replace('</title>', '</title><title>Again</title>'), /needs one title/],
  ['no h1', GUIDE, html => html.replace(/<h1[\s\S]*?<\/h1>/, ''), /needs one h1/],
  ['a canonical address that is another page', GUIDE, html => html.replace(/(<link rel="canonical" href=")[^"]+/, '$1https://avaldownloader.com/'), /canonical address must be its own/],
  ['the title of another page', GUIDE, html => html.replace(/<title>[\s\S]*?<\/title>/, /<title>[\s\S]*?<\/title>/.exec(fs.readFileSync(path.join(__dirname, 'idm-alternative/index.html'), 'utf8'))[0]), /same title as/],
  ['a dead link', GUIDE, html => html.replace('</main>', '<a href="../nowhere/">x</a></main>'), /dead link/],
  ['a missing anchor', GUIDE, html => html.replace('</main>', '<a href="../#nowhere">x</a></main>'), /missing id/],
  ['an image without alt', GUIDE, html => html.replace('</main>', '<img src="../assets/og.png" width="1" height="1"></main>'), /without alt/],
  ['a language that does not exist', CALCULATOR, html => html.replace('</head>', '<link rel="alternate" hreflang="de" href="https://avaldownloader.com/de/nichts/"></head>'), /has no page/],
  ['a language announced on one side only', CALCULATOR, html => html.replace(/<link rel="alternate" hreflang="fr"[^>]*>/, ''), /does not announce the same languages|language menu leads/],
  ['a script from another site', GUIDE, html => html.replace('</head>', '<script src="https://example.com/a.js"></script></head>'), /from another site/],
  ['a broken data block', GUIDE, html => html.replace('"@type":"BreadcrumbList"', '"@type":"BreadcrumbList",,'), /not valid JSON/],
  ['an indexable page kept out by mistake', GUIDE, html => html.replace('</head>', '<meta name="robots" content="noindex"></head>'), /asks not to be indexed/],
  ['a script that sends a request', GUIDE, html => html.replace('</head>', '<script>fetch("/x")</script></head>'), /can send a request/],
  ['a language announced twice in the sitemap', 'sitemap.xml', xml => xml.replace('hreflang="x-default"', 'hreflang="fr"'), /same languages as the page itself/],
  ['a default language that is not English', CALCULATOR, html => html.replace(/(hreflang="x-default" href=")[^"]+/, '$1https://avaldownloader.com/fr/calculer-taille-enregistrement-live/'), /x-default/],
  ['a page missing from the sitemap', 'sitemap.xml', xml => xml.replace(/<url>\s*<loc>https:\/\/avaldownloader\.com\/record-live-streams\/[\s\S]*?<\/url>/, ''), /missing from the sitemap/],
];
for (const [name, file, spoil, expected] of faults) test(`the audit finds ${name}`, () => {
  const target = path.join(root, file);
  const original = fs.readFileSync(target, 'utf8');
  const spoiled = spoil(original);
  assert.notEqual(spoiled, original, 'the fault was not put in the page');
  fs.writeFileSync(target, spoiled);
  try { assert.match(audit.problems(root).join('\n'), expected); } finally { fs.writeFileSync(target, original); }
});

test('the audit finds a working file at the root of the site', () => {
  const note = path.join(root, 'NOTES.md');
  fs.writeFileSync(note, 'x');
  try { assert.match(audit.problems(root).join('\n'), /NOTES\.md/); } finally { fs.rmSync(note); }
});

test('the check accepts pages with Windows line endings, and still finds one that is out of date', () => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'aval-site-crlf-'));
  try {
    fs.cpSync(__dirname, copy, { recursive: true, filter: source => !/^(\.git|\.claude|node_modules)$/.test(path.relative(__dirname, source)) && !/\.(exe|dmg|deb|AppImage)$/i.test(source) });
    const windows = folder => fs.readdirSync(folder, { withFileTypes: true }).forEach(entry => {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) windows(file);
      else if (/\.(html|js|css|json|md|xml|txt)$/.test(entry.name)) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\r?\n/g, '\r\n'));
    });
    const check = () => spawnSync(process.execPath, ['check.js'], { cwd: copy, encoding: 'utf8' });
    windows(copy);
    const first = check();
    assert.equal(first.status, 0, first.stderr);
    windows(copy);
    const page = path.join(copy, 'fr', 'index.html');
    fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('<h1', '<h1 data-old'));
    const second = check();
    assert.equal(second.status, 1);
    assert.match(second.stderr, /^fr\/index\.html: was not up to date[^\n]*\n\n1 problem/);
  } finally { fs.rmSync(copy, { recursive: true, force: true }); }
});
