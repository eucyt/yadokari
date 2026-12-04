import assert from 'node:assert/strict';
import { test } from 'node:test';

import { existingTabFor, isBlankPage, opensFresh } from '../src/lib/link-tabs.js';

const PAGE = 'https://example.com/a';

test('a tab created without a URL is going somewhere new; one created with its URL came back with its history', () => {
  // What Chrome reports for a new tab from a link, a script and another app.
  assert.equal(opensFresh({ url: '', pendingUrl: PAGE }), true);
  assert.equal(opensFresh({ url: '' }), true);
  // A duplicate and a restored tab.
  assert.equal(opensFresh({ url: PAGE, pendingUrl: PAGE }), false);
});

test('the new tab page and empty documents are not pages to switch to', () => {
  for (const url of ['', 'about:blank', 'chrome://newtab/', 'chrome://new-tab-page/']) assert.equal(isBlankPage(url), true, url);
  for (const url of [PAGE, 'chrome://history/', 'file:///tmp/a.html']) assert.equal(isBlankPage(url), false, url);
});

test('a new tab gives way to a tab already on the same page', () => {
  const tabs = [
    { id: 1, url: 'https://www.example.com/a/' },
    { id: 2, url: 'https://example.com/b' },
    { id: 9, url: '', pendingUrl: PAGE },
  ];
  assert.equal(existingTabFor(9, PAGE, tabs)?.id, 1);
  assert.equal(existingTabFor(9, 'https://example.com/c', tabs), null);
  assert.equal(existingTabFor(9, 'https://example.com/a?x=1', tabs), null);
});

test('a new tab never gives way to itself, nor to a blank page', () => {
  assert.equal(existingTabFor(9, PAGE, [{ id: 9, url: PAGE }]), null);
  const blank = [{ id: 1, url: 'about:blank' }, { id: 9, url: '' }];
  assert.equal(existingTabFor(9, 'about:blank', blank), null);
});

test('only tabs in normal windows take part', () => {
  // The new tab is in a popup window when it is missing from the normal windows' tabs.
  assert.equal(existingTabFor(9, PAGE, [{ id: 1, url: PAGE }]), null);
});

test('normal and incognito windows do not mix', () => {
  const tabs = [
    { id: 1, url: PAGE, incognito: true },
    { id: 9, url: '', incognito: false },
  ];
  assert.equal(existingTabFor(9, PAGE, tabs), null);
  assert.equal(existingTabFor(9, PAGE, [...tabs, { id: 2, url: PAGE }])?.id, 2);
});

test('of two tabs opened on the same page together, the later one gives way', () => {
  const tabs = [
    { id: 8, url: '', pendingUrl: PAGE },
    { id: 9, url: '', pendingUrl: PAGE },
  ];
  assert.equal(existingTabFor(8, PAGE, tabs, new Set([9])), null);
  assert.equal(existingTabFor(9, PAGE, tabs, new Set())?.id, 8);
});

test('with several tabs on the page, the one used last is chosen', () => {
  const tabs = [
    { id: 1, url: PAGE, lastAccessed: 100 },
    { id: 2, url: PAGE, lastAccessed: 300 },
    { id: 9, url: '' },
  ];
  assert.equal(existingTabFor(9, PAGE, tabs)?.id, 2);
});
