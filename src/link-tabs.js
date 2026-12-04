// Service worker side: a tab opened on a page that is open already closes, and
// the tab that had the page comes to the front.

import { existingTabFor, opensFresh } from './lib/link-tabs.js';
import { loadPreferences } from './preferences.js';

/**
 * New tabs still loading their first page, with the order they were opened in.
 * In memory only: a service worker restart at the wrong moment means one tab
 * goes unchecked, which is no worse than not having the feature.
 * @type {Map<number, number>}
 */
const watching = new Map();
let opened = 0;
let queue = Promise.resolve();

export function watchLinks() {
  chrome.tabs.onCreated.addListener((tab) => {
    if (!opensFresh(tab)) return;
    watching.set(tab.id, ++opened);
    // Known now when the browser started the load (another app, a middle-click),
    // so the tab can go before it has loaded anything.
    if (tab.pendingUrl) check(tab.id, tab.pendingUrl);
  });
  chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (!watching.has(tabId)) return;
    // A redirect shows up as the first URL the tab commits.
    if (change.url) check(tabId, change.url);
    // Past its first page, a tab that moves on is being taken somewhere on purpose.
    if (change.status === 'complete' && tab.url) watching.delete(tabId);
  });
  chrome.tabs.onRemoved.addListener((tabId) => watching.delete(tabId));
}

/** One check at a time, so that two tabs opened together are judged in the order they came. */
function check(tabId, url) {
  const order = watching.get(tabId) ?? 0;
  queue = queue
    .then(() => switchIfOpen(tabId, url, order))
    .catch((error) => console.warn('[yadokari] could not switch to the open tab:', error?.message ?? error));
}

async function switchIfOpen(tabId, url, order) {
  if (!(await loadPreferences()).switchToOpenTab) return;
  const tabs = await chrome.tabs.query({ windowType: 'normal' });
  const newer = new Set([...watching].filter(([, o]) => o > order).map(([id]) => id));
  const target = existingTabFor(tabId, url, tabs, newer);
  if (!target) return;
  watching.delete(tabId);
  // The old tab goes to the front before the new one closes, so Chrome does not show a neighbour in between.
  await chrome.tabs.update(target.id, { active: true });
  await chrome.windows.update(target.windowId, { focused: true });
  await chrome.tabs.remove(tabId);
}
