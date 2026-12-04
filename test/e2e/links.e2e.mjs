// A link that opens a page already open in a tab goes to that tab instead of a new one.

import { expect, finish, launch, pressGlobal, serve, sleep, step, waitFor } from './harness.mjs';

const site = await serve({
  '/home': {
    title: 'Home',
    body: [
      '<p><a id="blank" href="/open-page" target="_blank">new tab</a></p>',
      '<p><a id="plain" href="/open-page">plain link</a></p>',
      '<p><a id="redirect" href="/go" target="_blank">redirect</a></p>',
      '<p><a id="fresh" href="/not-open" target="_blank">not open</a></p>',
      '<p><a id="far" href="/far-page" target="_blank">other window</a></p>',
      `<p><button id="popup" onclick="window.open('/open-page', '', 'width=400,height=300')">popup</button></p>`,
    ].join(''),
  },
  '/open-page': { title: 'Open page', body: '<p>open</p>' },
  '/far-page': { title: 'Far page', body: '<p>far</p>' },
  '/not-open': { title: 'Not open', body: '<p>new</p>' },
  '/go': { redirect: '/open-page' },
});
const origin = site.origin;
const chrome = await launch();
const { browser, inWorker, activeTab, allTabs } = chrome;

const home = (await browser.pages())[0];
await home.goto(`${origin}/home`);
const open = await browser.newPage();
await open.goto(`${origin}/open-page`);
const initial = await allTabs();
const openId = initial.find((t) => t.url.endsWith('/open-page')).id;
const homeWindowId = initial.find((t) => t.url.endsWith('/home')).windowId;
const tabsOn = async (path) => (await allTabs()).filter((t) => (t.url || t.pendingUrl || '').endsWith(path));
const setSwitch = (on) =>
  inWorker(async (on) => {
    const stored = (await chrome.storage.local.get('preferences')).preferences;
    await chrome.storage.local.set({ preferences: { ...stored, switchToOpenTab: on } });
  }, on);

/** Clicks on the home page and waits until the tab already showing the page is in front, with no tab added. */
async function expectSwitch(click, targetId = openId) {
  await home.bringToFront();
  const before = (await allTabs()).length;
  await click();
  // The new tab can be in front for a moment, on the same URL, before it closes.
  await waitFor(async () => (await activeTab()).id === targetId, 'the open tab to come to the front');
  await waitFor(async () => (await allTabs()).length === before, 'the new tab to close');
}

await step('a link opened in a new tab goes to the tab already showing the page', async () => {
  await expectSwitch(() => home.click('#blank'));
  expect((await tabsOn('/open-page')).length === 1, `tabs: ${JSON.stringify(await tabsOn('/open-page'))}`);
});

await step('a link opened in the background goes there too', async () => {
  await expectSwitch(() => home.click('#plain', { button: 'middle' }));
});

await step('a link that redirects to the open page goes there too', async () => {
  await expectSwitch(() => home.click('#redirect'));
});

await step('a new tab opened by an extension, as a link from another app is, goes there too', async () => {
  await expectSwitch(() => inWorker((url) => chrome.tabs.create({ url }), `${origin}/open-page`));
});

await step('the tab in another window comes to the front with its window', async () => {
  const far = await inWorker(async (url) => {
    const win = await chrome.windows.create({ url });
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { windowId: win.id, tabId: win.tabs[0].id };
  }, `${origin}/far-page`);
  await inWorker((id) => chrome.windows.update(id, { focused: true }), homeWindowId);
  await expectSwitch(() => home.click('#far'), far.tabId);
  const focused = await inWorker(async () => (await chrome.windows.getLastFocused()).id);
  expect(focused === far.windowId, `focused window ${focused}, expected ${far.windowId}`);
  await inWorker((id) => chrome.windows.remove(id), far.windowId);
});

await step('a page that is not open opens in a new tab as usual', async () => {
  await home.bringToFront();
  await home.click('#fresh');
  const [tab] = await waitFor(() => tabsOn('/not-open').then((tabs) => tabs.length && tabs), 'the new tab');
  await sleep(500);
  expect((await tabsOn('/not-open')).length === 1, 'the new tab closed');
  await inWorker((id) => chrome.tabs.remove(id), tab.id);
});

await step('a duplicated tab and a reopened closed tab stay, though the page is open', async () => {
  const duplicate = await inWorker(async (id) => (await chrome.tabs.duplicate(id)).id, openId);
  await sleep(800);
  expect((await tabsOn('/open-page')).length === 2, `tabs: ${JSON.stringify(await tabsOn('/open-page'))}`);
  await inWorker((id) => chrome.tabs.remove(id), duplicate);
  await sleep(300);
  pressGlobal('ctrl+shift+t');
  await waitFor(async () => (await tabsOn('/open-page')).length === 2, 'the closed tab to come back');
  await sleep(800);
  const tabs = await tabsOn('/open-page');
  expect(tabs.length === 2, `tabs: ${JSON.stringify(tabs)}`);
  await inWorker((id) => chrome.tabs.remove(id), tabs.find((t) => t.id !== openId).id);
});

await step('a popup window opened by the page is left alone', async () => {
  await home.bringToFront();
  await home.click('#popup');
  const popup = await waitFor(async () => (await inWorker(() => chrome.windows.getAll({ populate: true }))).find((w) => w.type === 'popup'), 'the popup window');
  await sleep(800);
  const still = await inWorker((id) => chrome.windows.get(id, { populate: true }).catch(() => null), popup.id);
  expect(still?.tabs?.[0]?.url?.endsWith('/open-page'), `popup: ${JSON.stringify(still)}`);
  await inWorker((id) => chrome.windows.remove(id), popup.id);
});

await step('with the setting off, the new tab stays', async () => {
  await setSwitch(false);
  await home.bringToFront();
  await home.click('#blank');
  await waitFor(async () => (await tabsOn('/open-page')).length === 2, 'the second tab');
  await sleep(800);
  const tabs = await tabsOn('/open-page');
  expect(tabs.length === 2, `tabs: ${JSON.stringify(tabs)}`);
  await inWorker((id) => chrome.tabs.remove(id), tabs.find((t) => t.id !== openId).id);
  await setSwitch(true);
});

await finish(chrome, site);
