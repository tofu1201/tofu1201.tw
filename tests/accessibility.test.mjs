import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { renderPage } from '../src/page.mjs';
import { renderNotFound } from '../src/not-found.mjs';
import { renderLearningPage } from '../src/learning.mjs';

const attributes = (source) => Object.fromEntries(
  [...source.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
);
const links = (html) => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, source, content]) => ({
  ...attributes(source), text: content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
}));
const pages = new Map([['home', renderPage()], ['404', renderNotFound()]]);
for (const name of await readdir(new URL('../public/', import.meta.url))) {
  if (!name.endsWith('.html')) continue;
  const source = await readFile(new URL(`../public/${name}`, import.meta.url), 'utf8');
  pages.set(name, name === 'self.html' ? renderLearningPage(source) : source);
}

test('every new-window link announces the behavior in title and accessible name without repetitive visible text', () => {
  for (const [page, html] of pages) {
    for (const link of links(html).filter((link) => link.target === '_blank')) {
      const context = `${page}: ${link.href}`;
      assert.ok(!link.text.includes('另開新視窗'), `Repetitive visible warning: ${context}`);
      assert.ok(link.title?.includes('另開新視窗'), `Missing title warning: ${context}`);
      assert.ok((link['aria-label'] || link.text).includes('另開新視窗'), `Missing accessible warning: ${context}`);
      assert.ok(link.title.replace('（另開新視窗）', '').trim(), `Missing link purpose: ${context}`);
      assert.ok(link.rel?.split(/\s+/).includes('noopener'), `Missing opener protection: ${context}`);
    }
  }
});

test('fragment navigation explains the focus move and targets a programmatically focusable region', () => {
  for (const [page, html] of pages) {
    const targets = new Map([...html.matchAll(/<\w+\b([^>]*)>/g)]
      .map(([, source]) => attributes(source)).filter((attrs) => attrs.id).map((attrs) => [attrs.id, attrs]));
    for (const link of links(html).filter((link) => link.href?.startsWith('#'))) {
      const context = `${page}: ${link.href}`;
      assert.ok(link.title?.includes('移動焦點至'), `Missing title explanation: ${context}`);
      assert.ok(link['aria-label']?.includes('移動焦點至'), `Missing accessible explanation: ${context}`);
      assert.equal(targets.get(link.href.slice(1))?.tabindex, '-1', `Missing focus target: ${context}`);
    }
  }
});

test('email links describe opening the mail application without claiming a new window', () => {
  const mail = links(pages.get('home')).find((link) => link.href?.startsWith('mailto:'));
  assert.ok(mail);
  assert.equal(mail.target, undefined);
  assert.ok(mail.title.includes(mail.href.slice('mailto:'.length)));
  assert.ok(mail['aria-label'].includes('開啟電子郵件程式'));
  assert.ok(!mail.text.includes('另開新視窗'));
});

test('homepage shows the accessibility badge at the mandated size and links to its certification record', async () => {
  const [, link, image] = pages.get('home').match(/<a\b([^>]*accessibility-badge[^>]*)><img\b([^>]*)><\/a>/) ?? [];
  assert.ok(link, 'Missing accessibility badge');
  assert.equal(attributes(link).href, 'https://accessibility.moda.gov.tw/Applications/Detail?category=20261207203402');
  assert.equal(attributes(link).title, '無障礙網站');
  const { src, width, height, alt } = attributes(image);
  assert.deepEqual({ width, height, alt }, { width: '88', height: '31', alt: '通過A無障礙網頁檢測' });
  await readFile(new URL(`../public${src}`, import.meta.url));
});
