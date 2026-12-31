// Downloads: the browser queue, saving into a picked folder, course zips and merged PDFs.

// --- Picked save folder ---
// The downloads API can only write inside the Downloads folder. Browsers with a folder picker
// (Chrome and Edge, or Brave with its flag on) can save anywhere the user picks instead.
const canPickFolder = typeof window.showDirectoryPicker === 'function';
let saveFolder = null; // FileSystemDirectoryHandle, or null for Downloads

// Folder handles can't be stored in localStorage, so this one setting uses IndexedDB
function useFolderStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('guc-cms-downloader', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('handles', mode);
      const request = run(tx.objectStore('handles'));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

const saveFolderReady = !canPickFolder ? Promise.resolve() : useFolderStore('readonly', store => store.get('saveFolder'))
  .then(handle => { saveFolder = handle || null; })
  .catch(err => console.error('GUC CMS Downloader: could not load the save folder', err));

async function setSaveFolder(handle) {
  await useFolderStore('readwrite', store => handle ? store.put(handle, 'saveFolder') : store.delete('saveFolder'));
  saveFolder = handle;
}

async function hasSaveFolderAccess(folder) {
  const options = { mode: 'readwrite' };
  return await folder.queryPermission(options) === 'granted' ||
    await folder.requestPermission(options) === 'granted';
}

async function entryExists(dir, name) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (err) {
    if (err.name === 'NotFoundError') return false;
    if (err.name === 'TypeMismatchError') return true; // a folder has this name
    throw err;
  }
}

async function openFolder(root, parts) {
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
  return dir;
}

async function freeName(dir, name) {
  const dot = name.lastIndexOf('.');
  let candidate = name;
  for (let n = 1; await entryExists(dir, candidate); n++) {
    candidate = `${name.slice(0, dot)} (${n})${name.slice(dot)}`;
  }
  return candidate;
}

// write(writable) fills the file. A failed new file is removed again.
async function writeFile(path, conflictAction, write) {
  const parts = path.split('/');
  let name = parts.pop();
  const dir = await openFolder(saveFolder, parts);
  if (conflictAction !== 'overwrite') name = await freeName(dir, name);
  const existed = await entryExists(dir, name);
  const file = await dir.getFileHandle(name, { create: true });
  let writable;
  try {
    // Written to a temporary file and only swapped in when complete
    writable = await file.createWritable();
    await write(writable);
  } catch (err) {
    await writable?.abort().catch(() => {});
    if (!existed) await dir.removeEntry(name).catch(() => {});
    throw err;
  }
}

async function moveToOldVersions(path) {
  const parts = path.split('/');
  const name = parts.pop();
  const dir = await openFolder(saveFolder, parts);
  if (!await entryExists(dir, name)) return;
  const old = await (await dir.getFileHandle(name)).getFile();
  await writeFile([...parts, 'Old versions', name].join('/'), 'uniquify', async writable => {
    await writable.write(old);
    await writable.close();
  });
  await dir.removeEntry(name);
}

// --- Fetching from the CMS ---
async function fetchFile(item, signal) {
  const response = await fetch(item.url, { credentials: 'include', signal });
  if (response.status === 404 && item.isVideo) throw new Error('This video is only on the streaming site.');
  if (!response.ok) throw new Error(`The CMS answered with error ${response.status}.`);
  const isPage = (response.headers.get('content-type') || '').includes('text/html');
  if (isPage && !/\.html?$/i.test(item.filename)) {
    throw new Error("The CMS sent a web page instead of the file. Check that you're still signed in.");
  }
  return response;
}

// Some web pages are uploaded with a .pdf name so the CMS accepts them.
// The first bytes tell, so they can be saved as .html right away.
async function detectRealExtension(item) {
  if (item.realExtension || !item.filename.endsWith('.pdf')) return;
  try {
    const response = await fetch(item.url, { credentials: 'include', headers: { Range: 'bytes=0-511' } });
    const type = response.headers.get('content-type') || '';
    const { value } = await response.body.getReader().read();
    const start = new TextDecoder().decode(value).trimStart().toLowerCase();
    if (response.ok && !type.includes('text/html') && /^(<!doctype html|<html)/.test(start)) item.realExtension = '.html';
  } catch {
    // The download itself will report the problem
  }
}

// --- Jobs ---
// url -> { item, status: 'queued' | 'active' | 'done' | 'failed' | 'canceled', error }
const jobs = new Map();
let abortController = new AbortController();
let folderQueue = Promise.resolve();
const downloadListeners = new Set();

const isBusy = job => job.status === 'queued' || job.status === 'active';
const busyJobs = () => [...jobs.values()].filter(isBusy);

function setJob(url, status, error = '') {
  const job = jobs.get(url);
  if (!job || !isBusy(job)) return;
  Object.assign(job, { status, error });
  if (status === 'done' && getGeneralSettings().autoMarkDownloaded) markItems([job.item], 'extension');
  downloadListeners.forEach(listener => listener(job));
  showProgress();
}

// The file this one replaces, if an earlier upload of it was downloaded
function findReplaced(item, history) {
  return Object.entries(history).some(([url, entry]) => entry.cid && entry.cid === item.cid && url !== item.url);
}

async function startDownloads(items, { unattended = false } = {}) {
  const fresh = items.filter(item => !jobs.has(item.url) || !isBusy(jobs.get(item.url)));
  if (!fresh.length) {
    notify({ title: 'Nothing to download', message: items.length ? 'These files are already downloading.' : 'There are no files here.' });
    return;
  }
  const settings = getGeneralSettings();

  // Ask first, while the click still counts as permission to show the prompt
  await saveFolderReady;
  if (saveFolder && !await allowSaveFolder()) return;

  if (!busyJobs().length) {
    jobs.clear();
    abortController = new AbortController();
  }
  fresh.forEach(item => jobs.set(item.url, { item, status: 'queued', error: '' }));
  downloadListeners.forEach(listener => listener(null));
  showProgress();

  if (settings.fixFileTypes) await runPool(fresh, 6, detectRealExtension);
  let waiting = fresh.filter(item => jobs.get(item.url).status === 'queued');

  if (saveFolder) {
    folderQueue = folderQueue.then(() => saveToFolder(waiting, abortController.signal));
    return;
  }
  if (getFolderSettings().saveMenu && !unattended) {
    folderQueue = folderQueue.then(() => saveWithMenu(waiting, abortController.signal));
    return;
  }

  await saveCorrected(waiting.filter(item => item.realExtension), abortController.signal);
  waiting = waiting.filter(item => !item.realExtension);
  if (!waiting.length) return;

  const history = getHistory();
  const result = await browserAPI.runtime.sendMessage({
    action: 'download',
    delayMs: settings.downloadDelayMs,
    items: waiting.map(item => ({
      url: item.url,
      path: buildDownloadPath(item),
      conflictAction: settings.replacedFiles === 'replace' && findReplaced(item, history) ? 'overwrite' : settings.conflictAction
    }))
  }).catch(err => ({ error: err.message }));
  if (result?.error) waiting.forEach(item => setJob(item.url, 'failed', result.error));
}

// The browser names a download after the type the server reports, so it would turn a corrected
// .html back into .pdf. These small files are fetched here and handed over with the right type.
async function saveCorrected(items, signal) {
  for (const item of items) {
    if (signal.aborted) return;
    setJob(item.url, 'active');
    try {
      const response = await fetchFile(item, signal);
      await saveBlob(new Blob([await response.arrayBuffer()], { type: 'text/html' }), buildDownloadPath(item));
      setJob(item.url, 'done');
    } catch (err) {
      setJob(item.url, 'failed', err.message);
    }
  }
}

// When an extension suggests a path, the browser opens its save menu inside Downloads. A download
// started by the page only suggests a name, so the menu opens on the last folder used.
const pageSaves = new Map(); // blob url -> { resolve, reject }
const canceledError = () => new DOMException('Canceled', 'AbortError');

function saveFromPage(blob, name, signal) {
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    pageSaves.set(url, { resolve, reject });
    signal?.addEventListener('abort', () => reject(canceledError()), { once: true });
    el('a', { href: url, download: name }).click();
    if (busyJobs().length) showProgress();
  }).finally(() => {
    pageSaves.delete(url);
    URL.revokeObjectURL(url);
  });
}

async function saveWithMenu(items, signal) {
  pageWork++;
  try {
    // One at a time, so each save menu is answered before the next one opens
    for (const item of items) {
      if (signal.aborted) return;
      setJob(item.url, 'active');
      try {
        const response = await fetchFile(item, signal);
        const type = item.realExtension ? 'text/html' : response.headers.get('content-type') || '';
        await saveFromPage(new Blob([await response.blob()], { type }), buildDownloadPath(item).split('/').pop(), signal);
        setJob(item.url, 'done');
      } catch (err) {
        setJob(item.url, err.name === 'AbortError' ? 'canceled' : 'failed', err.message);
      }
    }
  } finally {
    pageWork--;
  }
}

async function allowSaveFolder() {
  if (await hasSaveFolderAccess(saveFolder).catch(() => false)) return true;
  notify({
    tone: 'error',
    title: 'Folder access needed',
    message: `Allow access to "${saveFolder.name}" to save there, or switch back to Downloads in Folders.`
  });
  return false;
}

async function saveToFolder(items, signal) {
  const { conflictAction, replacedFiles, downloadDelayMs } = getGeneralSettings();
  for (const item of items) {
    if (signal.aborted) return;
    setJob(item.url, 'active');
    try {
      const response = await fetchFile(item, signal);
      const path = buildDownloadPath(item, true);
      const replaced = replacedFiles !== 'keep' && findReplaced(item, getHistory());
      if (replaced && replacedFiles === 'archive') await moveToOldVersions(path);
      await writeFile(path, replaced ? 'overwrite' : conflictAction, writable => response.body.pipeTo(writable, { signal }));
      setJob(item.url, 'done');
    } catch (err) {
      const missing = err.name === 'NotFoundError';
      setJob(item.url, 'failed', missing ? `The folder "${saveFolder?.name}" could not be found.` : err.message);
    }
    await new Promise(resolve => setTimeout(resolve, downloadDelayMs));
  }
}

function cancelDownloads() {
  abortController.abort();
  if (!saveFolder) browserAPI.runtime.sendMessage({ action: 'cancel' }).catch(() => {});
  busyJobs().forEach(job => setJob(job.item.url, 'canceled'));
}

function showProgress() {
  const all = [...jobs.values()];
  if (!all.length) return;
  const failed = all.filter(job => job.status === 'failed');
  const done = all.filter(job => job.status === 'done').length;
  const settled = all.filter(job => !isBusy(job)).length;

  if (settled < all.length) {
    const current = all.find(job => job.status === 'active') || all.find(isBusy);
    notify({
      key: 'downloads',
      title: `Downloading ${settled + 1} of ${all.length}`,
      message: current.item.title + (pageSaves.size && all.length > 1 ? '. If the browser asks, allow this site to download several files.' : ''),
      progress: settled / all.length,
      sticky: true,
      actions: [{ label: 'Cancel', run: cancelDownloads }]
    });
    return;
  }

  const place = saveFolder ? ` to ${saveFolder.name}` : '';
  if (failed.length) {
    notify({
      key: 'downloads',
      tone: 'error',
      title: `${plural(failed.length, 'file')} didn't download`,
      message: `${failed.length === 1 ? failed[0].item.title + ': ' : ''}${failed[0].error} ${done ? `${plural(done, 'file')} saved.` : ''}`,
      sticky: true,
      actions: [{ label: 'Try again', run: () => startDownloads(failed.map(job => job.item)) }]
    });
  } else if (all.some(job => job.status === 'canceled')) {
    notify({ key: 'downloads', title: 'Download canceled', message: `${plural(done, 'file')} saved before you canceled.` });
  } else {
    notify({ key: 'downloads', tone: 'success', title: `${plural(done, 'file')} saved${place}`, message: done === 1 ? all[0].item.title : '' });
  }
}

browserAPI.runtime.onMessage.addListener(message => {
  const pageSave = pageSaves.get(message.url);
  if (pageSave) {
    if (message.type === 'finished') pageSave.resolve();
    if (message.type === 'failed') pageSave.reject(/cancel/i.test(message.error) ? canceledError() : new Error(`The browser reported: ${message.error}.`));
    return;
  }
  if (message.type === 'started') setJob(message.url, 'active');
  if (message.type === 'finished') setJob(message.url, 'done');
  if (message.type === 'failed') {
    const canceled = message.error === 'USER_CANCELED' || /cancel/i.test(message.error);
    const missing = message.error === 'SERVER_BAD_CONTENT' && jobs.get(message.url)?.item.isVideo;
    setJob(message.url, canceled ? 'canceled' : 'failed', missing ? 'This video is only on the streaming site.' : `The browser reported: ${message.error}.`);
  }
  if (message.type === 'canceled') message.urls.forEach(url => setJob(url, 'canceled'));
});

// Leaving would stop work that runs in the page itself. The browser's own queue carries on.
let pageWork = 0;
window.addEventListener('beforeunload', event => {
  if (pageWork || (saveFolder && busyJobs().length)) event.preventDefault();
});

// Marks files that finished after their page was closed
async function syncFinished(items) {
  const { autoMarkDownloaded } = getGeneralSettings();
  const state = readStore(KEYS.update);
  const urls = await browserAPI.runtime.sendMessage({ action: 'finishedSince', time: state.syncedAt || Date.now() }).catch(() => []);
  writeStore(KEYS.update, { ...readStore(KEYS.update), syncedAt: Date.now() });
  if (!autoMarkDownloaded || !Array.isArray(urls)) return;
  const history = getHistory();
  const finished = items.filter(item => urls.includes(item.url) && !history[item.url]);
  if (finished.length) markItems(finished, 'extension');
}

// --- Files made in the page (zip, merged PDF, backup) ---
async function saveBlob(blob, path) {
  if (saveFolder) {
    await writeFile(path, 'uniquify', async writable => {
      await writable.write(blob);
      await writable.close();
    });
    return;
  }
  if (getFolderSettings().saveMenu) {
    await saveFromPage(blob, path.split('/').pop());
    return;
  }
  // Firefox can't download a page's blob link, but it can send the blob itself. Chromium is the other way around.
  const url = isFirefox ? '' : URL.createObjectURL(blob);
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  const result = await browserAPI.runtime.sendMessage({ action: 'downloadBlob', path, ...(isFirefox ? { blob } : { url }) });
  if (result?.error) throw new Error(result.error);
}

async function runPageWork(title, task) {
  await saveFolderReady;
  if (saveFolder && !await allowSaveFolder()) return;
  const controller = new AbortController();
  const report = (message, progress) => notify({
    key: 'work', title, message, progress, sticky: true,
    actions: [{ label: 'Cancel', run: () => controller.abort() }]
  });
  pageWork++;
  try {
    const summary = await task(report, controller.signal);
    notify({ key: 'work', tone: summary.problems ? 'error' : 'success', sticky: Boolean(summary.problems), title: summary.title, message: summary.message });
  } catch (err) {
    if (controller.signal.aborted || err.name === 'AbortError') notify({ key: 'work', title: 'Canceled', message: 'Nothing was saved.' });
    else notify({ key: 'work', tone: 'error', sticky: true, title: `${title} failed`, message: err.message });
  } finally {
    pageWork--;
  }
}

// --- Zip ---
// Course files are already compressed (PDF, PPTX, MP4), so entries are stored as they are.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function updateCrc(crc, bytes) {
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return crc;
}

const MAX_ZIP_BYTES = 0xFFFFFFFF; // plain zip files end at 4 GB

class ZipBuilder {
  parts = [];
  directory = [];
  offset = 0;
  names = new Set();

  uniqueName(path) {
    const dot = path.lastIndexOf('.');
    let name = path;
    for (let n = 1; this.names.has(name.toLowerCase()); n++) name = `${path.slice(0, dot)} (${n})${path.slice(dot)}`;
    this.names.add(name.toLowerCase());
    return name;
  }

  async add(path, stream) {
    const chunks = [];
    let crc = 0xFFFFFFFF;
    let size = 0;
    const reader = stream.getReader();
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      crc = updateCrc(crc, read.value);
      size += read.value.length;
      chunks.push(read.value);
      // Blobs can live on disk, so long videos don't fill the memory
      if (chunks.length > 256) chunks.splice(0, chunks.length, new Blob(chunks));
    }
    const name = this.uniqueName(path);
    const nameBytes = new TextEncoder().encode(name);
    if (this.offset + size + nameBytes.length + 30 > MAX_ZIP_BYTES) throw new Error('The zip would be larger than 4 GB. Leave the videos out.');

    const fields = this.fields((crc ^ 0xFFFFFFFF) >>> 0, size, nameBytes.length);
    const header = new Uint8Array(30);
    new DataView(header.buffer).setUint32(0, 0x04034B50, true);
    header.set(fields, 4);
    this.directory.push({ fields, nameBytes, offset: this.offset });
    this.parts.push(header, nameBytes, new Blob(chunks));
    this.offset += 30 + nameBytes.length + size;
    return name;
  }

  // The 26 bytes shared by an entry's header and its directory record
  fields(crc, size, nameLength) {
    const now = new Date();
    const bytes = new Uint8Array(26);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, 20, true);
    view.setUint16(2, 0x0800, true); // names are UTF-8
    view.setUint16(6, now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, true);
    view.setUint16(8, now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate(), true);
    view.setUint32(10, crc, true);
    view.setUint32(14, size, true);
    view.setUint32(18, size, true);
    view.setUint16(22, nameLength, true);
    return bytes;
  }

  finish() {
    const start = this.offset;
    this.directory.forEach(({ fields, nameBytes, offset }) => {
      const record = new Uint8Array(46);
      const view = new DataView(record.buffer);
      view.setUint32(0, 0x02014B50, true);
      view.setUint16(4, 20, true);
      record.set(fields, 6);
      view.setUint32(42, offset, true);
      this.parts.push(record, nameBytes);
      this.offset += 46 + nameBytes.length;
    });
    const end = new Uint8Array(22);
    const view = new DataView(end.buffer);
    view.setUint32(0, 0x06054B50, true);
    view.setUint16(8, this.directory.length, true);
    view.setUint16(10, this.directory.length, true);
    view.setUint32(12, this.offset - start, true);
    view.setUint32(16, start, true);
    return new Blob([...this.parts, end], { type: 'application/zip' });
  }
}

const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

// Keeps the announcement's formatting and links, without anything that can run
function safeHtml(element) {
  const copy = element.cloneNode(true);
  copy.querySelectorAll('script, style, iframe, object, embed, form, input, button, link, meta').forEach(node => node.remove());
  copy.querySelectorAll('*').forEach(node => {
    [...node.attributes].forEach(({ name }) => {
      if (!['href', 'src', 'alt', 'colspan', 'rowspan'].includes(name)) node.removeAttribute(name);
    });
    ['href', 'src'].forEach(name => {
      if (!node.hasAttribute(name)) return;
      const url = new URL(node.getAttribute(name), 'https://cms.guc.edu.eg/apps/student/');
      if (/^(https?|mailto):$/.test(url.protocol)) node.setAttribute(name, url.href);
      else node.removeAttribute(name);
    });
  });
  return copy.innerHTML;
}

function coursePageHtml(course, savedAs) {
  const weeks = course.weeks.map(week => `
<section><h2>Week ${week.number}${week.date ? ` <small>${escapeHtml(week.date)}</small>` : ''}</h2>
${week.texts.map(text => `<h3>${escapeHtml(text.label)}</h3><div>${safeHtml(text.element)}</div>`).join('')}
<ul>${week.items.map(item => {
    const file = savedAs.get(item);
    const link = file ? file.split('/').map(encodeURIComponent).join('/') : item.isVideo ? item.streamUrl && courseLink(course) : item.url;
    const note = file ? '' : item.isVideo ? ' (watch on the CMS)' : ' (not in this zip)';
    return `<li><a href="${escapeHtml(link || item.url)}">${escapeHtml(item.title)}</a> <small>${escapeHtml(item.category)}${note}</small></li>`;
  }).join('')}</ul></section>`).join('');

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${escapeHtml(course.name)}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:3rem auto;padding:0 1.25rem}
h1{line-height:1.2}h2{margin-top:2.5rem;border-top:1px solid #8884;padding-top:1.5rem}h3{font-size:1rem;margin-bottom:.25rem}small{opacity:.7;font-weight:400}li{margin:.35rem 0}</style>
<h1>${escapeHtml(course.name)}</h1><p>${escapeHtml([course.code, course.season].filter(Boolean).join(', '))}. Saved on ${new Date().toLocaleDateString()}.</p>
${course.announcement ? safeHtml(course.announcement) : ''}${weeks}</html>`;
}

const courseLink = course => new URL(courseUrl(course), 'https://cms.guc.edu.eg').href;

// Files, videos and their sizes, for the question asked before zipping
async function measureCourse(course) {
  const sizes = await getSizes(course.items.map(item => item.url));
  const sum = items => items.reduce((total, item) => total + Math.max(0, sizes[item.url] || 0), 0);
  const files = course.items.filter(item => !item.isVideo);
  const videos = course.items.filter(item => item.isVideo && sizes[item.url] !== -1);
  return {
    files, filesSize: sum(files),
    videos, videosSize: sum(videos),
    streamOnly: course.items.filter(item => item.isVideo && sizes[item.url] === -1)
  };
}

async function zipCourse(course, withVideos, report, signal) {
  const items = course.items.filter(item => withVideos || !item.isVideo);
  const zip = new ZipBuilder();
  const savedAs = new Map();
  const problems = [];
  const encode = text => new Blob([text]).stream();

  for (const [index, item] of items.entries()) {
    report(item.title, index / items.length);
    try {
      if (getGeneralSettings().fixFileTypes) await detectRealExtension(item);
      const response = await fetchFile(item, signal);
      const name = item.filename.slice(0, item.filename.lastIndexOf('.')) + (item.realExtension || item.filename.slice(item.filename.lastIndexOf('.')));
      savedAs.set(item, await zip.add(`${cleanFolder(weekFolderName(item))}/${name}`, response.body));
    } catch (err) {
      if (signal.aborted || /4 GB/.test(err.message)) throw err;
      if (!item.isVideo) problems.push(`${item.title}: ${err.message}`);
    }
  }
  signal.throwIfAborted();

  await zip.add('Course page.html', encode(coursePageHtml(course, savedAs)));
  if (problems.length) await zip.add('Missing files.txt', encode(problems.join('\r\n')));

  const settings = getFolderSettings();
  const folders = courseFolders(course, settings, Boolean(saveFolder)).slice(0, -1);
  const name = `${cleanFolder(courseFolderName(course, settings))}.zip`;
  await saveBlob(zip.finish(), [...folders, name].join('/'));
  if (getGeneralSettings().autoMarkDownloaded) markItems([...savedAs.keys()], 'extension');
  downloadListeners.forEach(listener => listener(null));
  return { count: savedAs.size, problems: problems.length, name };
}

// --- Merged PDF ---
// Firefox runs the library outside the extension's own scope, where it can't read our byte arrays.
// Text passes between the two, so files go in and come out as base64.
function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function mergePdfs(items, report, signal) {
  const { PDFDocument } = await import(browserAPI.runtime.getURL('lib/pdf-lib.esm.min.js'));
  const ordered = items.filter(item => item.filename.endsWith('.pdf')).sort((a, b) => a.weekNumber - b.weekNumber);
  const merged = await PDFDocument.create();
  const skipped = [];
  for (const [index, item] of ordered.entries()) {
    report(item.title, index / ordered.length);
    try {
      const response = await fetchFile(item, signal);
      const source = await PDFDocument.load(isFirefox ? await readAsDataUrl(await response.blob()) : await response.arrayBuffer());
      const pages = await merged.copyPages(source, source.getPageIndices());
      for (let i = 0; i < pages.length; i++) merged.addPage(pages[i]);
    } catch (err) {
      if (signal.aborted) throw err;
      console.warn('GUC CMS Downloader: left out of the merged PDF', item.title, err);
      skipped.push(item.title);
    }
  }
  signal.throwIfAborted();
  if (!merged.getPageCount()) throw new Error('None of these files could be read as a PDF.');

  const course = ordered[0].course;
  const folders = courseFolders(course, getFolderSettings(), Boolean(saveFolder));
  const name = sanitizeFilename(`${course.code || course.name} - ${plural(ordered.length - skipped.length, 'file')} merged.pdf`);
  const blob = isFirefox
    ? await (await fetch(`data:application/pdf;base64,${await merged.saveAsBase64()}`)).blob()
    : new Blob([await merged.save()], { type: 'application/pdf' });
  await saveBlob(blob, [...folders, name].join('/'));
  return {
    title: `${plural(merged.getPageCount(), 'page')} merged`,
    message: skipped.length ? `Left out because they are locked or damaged: ${skipped.join(', ')}` : name,
    problems: skipped.length
  };
}
