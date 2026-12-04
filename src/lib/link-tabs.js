// When a tab that has just been opened shows a page that is open already, and
// which tab to go to instead. Pure functions.

import { findOpenTab } from './url.js';

/** The new tab page and empty documents: places a tab starts from, not pages anyone went to. */
export function isBlankPage(url) {
  return !url || /^(about:|chrome:\/\/(newtab|new-tab-page)\b)/i.test(url);
}

/**
 * Whether a tab that has just been created is going somewhere for the first
 * time: a link, a script opening a tab, another app or an extension. A
 * duplicated or restored tab comes back with its history, and so already has a URL.
 * @param {{url?: string}} tab as the tab-created event reports it
 */
export function opensFresh(tab) {
  return !tab.url;
}

/**
 * The tab to go to instead of the new tab `tabId` loading `url`, or null to keep the new tab.
 *
 * Only normal windows take part: a popup window is usually a sign-in or payment
 * step that the page which opened it is waiting on. Tabs opened after this one
 * are left out, so that two tabs opened on the same page at once do not each
 * give way to the other.
 *
 * @template {{id?: number, incognito?: boolean, url?: string, pendingUrl?: string, lastAccessed?: number}} T
 * @param {number} tabId
 * @param {string} url
 * @param {T[]} tabs the tabs in normal windows
 * @param {Set<number>} [newer] tabs opened after this one that are still loading their first page
 * @returns {T | null}
 */
export function existingTabFor(tabId, url, tabs, newer = new Set()) {
  const tab = tabs.find((t) => t.id === tabId);
  if (!tab || isBlankPage(url)) return null;
  const others = tabs.filter((t) => t.id !== tabId && !newer.has(t.id) && Boolean(t.incognito) === Boolean(tab.incognito));
  return findOpenTab(url, others);
}
