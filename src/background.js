// Talks to the browser's downloads, toolbar button and GitHub for the page scripts.

const browserAPI = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;
const CMS_PAGES = 'https://cms.guc.edu.eg/*';
const HOME_PAGE = 'https://cms.guc.edu.eg/apps/student/HomePageStn.aspx';
const LATEST_RELEASE = 'https://api.github.com/repos/Sirye8/guc-cms-downloader/releases/latest';

// runtime.getBrowserInfo only exists in Firefox
const isFirefox = typeof browserAPI.runtime.getBrowserInfo === 'function';

// Tabs may close or reload while a queue is running, so delivery errors don't matter
async function tellPages(message) {
  const tabs = await browserAPI.tabs.query({ url: CMS_PAGES });
  await Promise.all(tabs.map(tab => browserAPI.tabs.sendMessage(tab.id, message).catch(() => {})));
}

// --- Download queue ---
let cancelRequested = false;
let queueRunning = false;
let queue = Promise.resolve();

// Downloads this extension started, or that its page scripts started from a blob
const isOurs = download => download.byExtensionId === browserAPI.runtime.id || download.url.startsWith('blob:https://cms.guc.edu.eg/');

async function startDownload(item) {
  const options = { url: item.url, filename: item.path, conflictAction: item.conflictAction };
  // Firefox rejects conflictAction "prompt", so open its Save As dialog instead
  if (isFirefox && options.conflictAction === 'prompt') {
    options.conflictAction = 'uniquify';
    options.saveAs = true;
  }
  return browserAPI.downloads.download(options);
}

async function runQueue(items, delayMs) {
  for (let i = 0; i < items.length; i++) {
    if (cancelRequested) {
      await tellPages({ type: 'canceled', urls: items.slice(i).map(item => item.url) });
      return;
    }
    try {
      await startDownload(items[i]);
      await tellPages({ type: 'started', url: items[i].url });
    } catch (err) {
      await tellPages({ type: 'failed', url: items[i].url, error: err.message });
    }
    if (i < items.length - 1) await new Promise(resolve => setTimeout(resolve, delayMs));
  }
}

async function cancelDownloads() {
  cancelRequested = true;
  const running = await browserAPI.downloads.search({ state: 'in_progress' });
  await Promise.all(running
    .filter(isOurs)
    .map(download => browserAPI.downloads.cancel(download.id).catch(() => {})));
}

browserAPI.downloads.onChanged.addListener(async (delta) => {
  const state = delta.state && delta.state.current;
  if (state !== 'complete' && state !== 'interrupted') return;
  const [download] = await browserAPI.downloads.search({ id: delta.id });
  if (!download || !isOurs(download)) return;
  await tellPages(state === 'complete'
    ? { type: 'finished', url: download.url }
    : { type: 'failed', url: download.url, error: download.error || 'Interrupted' });
});

// Downloads that finished while no CMS page was open
async function finishedSince(time) {
  const downloads = await browserAPI.downloads.search({ state: 'complete', endedAfter: new Date(time).toISOString() });
  return downloads.filter(download => download.byExtensionId === browserAPI.runtime.id).map(download => download.url);
}

// --- Updates ---
// An unpacked extension keeps running its old code until reloaded. If the updater script has
// replaced the files on disk, their manifest has a newer version than the one running.
async function checkForUpdate({ askGitHub }) {
  const running = browserAPI.runtime.getManifest().version;
  try {
    const onDisk = await (await fetch(browserAPI.runtime.getURL('manifest.json'), { cache: 'no-store' })).json();
    if (onDisk.version !== running && !queueRunning) {
      setTimeout(() => browserAPI.runtime.reload(), 200);
      return { reloading: true };
    }
    if (isFirefox || !askGitHub) return {}; // Firefox updates the add-on itself through docs/updates.json
    const response = await fetch(LATEST_RELEASE);
    if (!response.ok) return {};
    return { latest: (await response.json()).tag_name.replace(/^v/, '') };
  } catch {
    return {};
  }
}

const handlers = {
  download: ({ items, delayMs }) => {
    cancelRequested = false;
    queue = queue.then(async () => {
      queueRunning = true;
      await runQueue(items, delayMs);
    }).catch(console.error).finally(() => { queueRunning = false; });
    return {};
  },
  cancel: cancelDownloads,
  downloadBlob: async ({ url, blob, path }) => {
    await startDownload({ url: url || URL.createObjectURL(blob), path, conflictAction: 'uniquify' });
    return {};
  },
  finishedSince: ({ time }) => finishedSince(time),
  checkForUpdate,
  badge: async ({ count }) => {
    await browserAPI.action.setBadgeBackgroundColor({ color: '#3f6ad8' });
    await browserAPI.action.setBadgeText({ text: count ? String(count) : '' });
  }
};

browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = handlers[message.action];
  if (!handler) return false;
  Promise.resolve()
    .then(() => handler(message))
    .then(result => sendResponse(result ?? {}), err => sendResponse({ error: err.message }));
  return true;
});

// The toolbar button opens the CMS, or goes to a tab that already has it
browserAPI.action.onClicked.addListener(async () => {
  const [tab] = await browserAPI.tabs.query({ url: HOME_PAGE + '*' });
  if (tab) {
    await browserAPI.tabs.update(tab.id, { active: true });
    await browserAPI.windows.update(tab.windowId, { focused: true });
  } else {
    await browserAPI.tabs.create({ url: HOME_PAGE });
  }
});
