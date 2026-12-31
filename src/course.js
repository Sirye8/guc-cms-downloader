// The course page: panel, file cards, week headers, preview, notes and keyboard shortcuts.

const VIEWS = { all: 'All', new: 'New', todo: 'Not downloaded', done: 'Downloaded', pinned: 'Pinned' };
const PREVIEWABLE = /\.(pdf|png|jpe?g|gif|webp|svg|txt|html?|mp4|webm)$/i;

let course = null;
let changes = { added: new Set(), changed: new Set(), texts: new Set() };
let visitRecorded = false;
let panel = null;
let activeItem = null; // the card the keyboard is on
const selected = new Set(); // urls
const filters = { view: 'all', categories: [], query: '' };

const isNew = item => changes.added.has(item.cid) || changes.changed.has(item.cid);

function loadFilters() {
  const settings = getGeneralSettings();
  filters.view = settings.defaultView === 'all' ? 'all' : 'todo';
  const saved = settings.rememberFilters && readStore(KEYS.filters)[course.id];
  if (saved) Object.assign(filters, { view: saved.view in VIEWS ? saved.view : 'all', categories: saved.categories || [] });
}

function saveFilters() {
  if (!getGeneralSettings().rememberFilters) return;
  writeStore(KEYS.filters, { ...readStore(KEYS.filters), [course.id]: { view: filters.view, categories: filters.categories } });
}

function matchesView(item, view, history, notes) {
  if (view === 'new') return isNew(item);
  if (view === 'todo') return !history[item.url];
  if (view === 'done') return Boolean(history[item.url]);
  if (view === 'pinned') return Boolean(notes[item.cid]?.pin);
  return true;
}

const searchText = (item, notes) => `${item.rawTitle} ${item.itemType} ${item.category} week ${item.weekNumber} ${notes[item.cid]?.text || ''}`;

function visibleItems() {
  const history = getHistory();
  const notes = readStore(KEYS.notes);
  return course.items.filter(item => matchesView(item, filters.view, history, notes) &&
    (!filters.categories.length || filters.categories.includes(item.category)) &&
    matchesSearch(searchText(item, notes), filters.query));
}

// Videos can be hundreds of MB, so the bulk buttons only take them when they were picked on purpose
const withoutVideos = items => filters.categories.includes('Videos') ? items : items.filter(item => !item.isVideo);
const selectedItems = () => course.items.filter(item => selected.has(item.url));
const notDownloaded = items => { const history = getHistory(); return items.filter(item => !history[item.url]); };

// --- Marks, pins and notes ---
function toggleMark(items) {
  const history = getHistory();
  const marking = items.some(item => !history[item.url]);
  const changing = marking ? items.filter(item => !history[item.url]) : items;
  changeHistory(marking ? `${plural(changing.length, 'file')} marked as downloaded` : `${plural(changing.length, 'file')} marked as not downloaded`,
    changing.length === 1 ? changing[0].title : '',
    () => marking ? markItems(changing, 'manual') : unmarkItems(changing));
}

function updateNote(item, change) {
  const notes = readStore(KEYS.notes);
  const note = { ...notes[item.cid], ...change };
  if (note.pin || note.text) notes[item.cid] = note;
  else delete notes[item.cid];
  writeStore(KEYS.notes, notes);
}

function togglePin(item) {
  updateNote(item, { pin: !readStore(KEYS.notes)[item.cid]?.pin });
  refresh();
}

function editNote(item) {
  const { noteBox } = item.ui;
  if (noteBox.querySelector('textarea')) return;
  const area = el('textarea', { class: 'guc-field', rows: 2, maxlength: 500, 'aria-label': `Note for ${item.title}`, placeholder: 'Write a note' });
  area.value = readStore(KEYS.notes)[item.cid]?.text || '';
  const save = () => {
    updateNote(item, { text: area.value.trim() });
    noteBox.replaceChildren();
    refresh();
  };
  area.addEventListener('blur', save, { once: true });
  area.addEventListener('keydown', event => {
    if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) {
      event.preventDefault();
      event.stopPropagation();
      area.blur();
    }
  });
  noteBox.hidden = false;
  noteBox.replaceChildren(area);
  area.focus();
}

// --- File cards ---
function setSelected(items, on) {
  items.forEach(item => on ? selected.add(item.url) : selected.delete(item.url));
  refresh();
}

function decorateCard(item) {
  const card = item.element;
  const body = card.querySelector('.card-body');
  card.querySelectorAll('.guc-ui').forEach(node => node.remove());
  card.classList.add('guc-card');
  card.querySelector('a[id="download"]')?.classList.add('guc-replaced');

  const check = el('input', { type: 'checkbox', class: 'guc-check', 'aria-label': `Select ${item.title}`, onchange: event => setSelected([item], event.target.checked) });
  const badges = el('span', { class: 'guc-ui guc-badges' });
  const noteBox = el('div', { class: 'guc-ui guc-note', hidden: true });
  const download = button('Download', { icon: 'download', kind: 'is-soft', onclick: () => startDownloads([item]) });
  const mark = button('', { onclick: () => toggleMark([item]) });
  mark.append(el('span'));
  const pin = iconButton('Pin', 'bookmark', () => togglePin(item));
  const actions = el('div', { class: 'guc-ui guc-actions' },
    download,
    PREVIEWABLE.test(item.filename) && button('Preview', { icon: 'eye', onclick: () => openPreview(item) }),
    mark, pin, iconButton('Note', 'note', () => editNote(item)));

  body.prepend(el('label', { class: 'guc-ui guc-check-area' }, check));
  const title = body.querySelector('div[id^="content"]');
  title.append(badges);
  title.after(noteBox, actions);
  item.ui = { check, badges, noteBox, download, mark, pin };
}

function drawCard(item, history, notes) {
  const { check, badges, noteBox, download, mark, pin } = item.ui;
  const entry = history[item.url];
  const job = jobs.get(item.url);
  const note = notes[item.cid] || {};
  const chosen = selected.has(item.url);

  check.checked = chosen;
  item.element.classList.toggle('is-selected', chosen && getGeneralSettings().highlightSelectedCards);
  item.element.classList.toggle('is-active', item === activeItem);
  item.element.classList.toggle('is-new', isNew(item));

  const status = job && isBusy(job) ? el('span', { class: 'guc-badge', 'data-tone': 'info' }, job.status === 'active' ? 'Downloading' : 'Waiting')
    : job?.status === 'failed' ? el('span', { class: 'guc-badge', 'data-tone': 'bad', title: job.error }, 'Failed')
      : entry ? el('span', { class: 'guc-badge', 'data-tone': 'good', 'data-source': entry.source || 'extension', title: describeSource(entry) }, icon('check'), SOURCE_LABELS[entry.source] || SOURCE_LABELS.extension)
        : null;
  badges.replaceChildren(...[
    changes.added.has(item.cid) && el('span', { class: 'guc-badge', 'data-tone': 'new' }, 'New'),
    changes.changed.has(item.cid) && el('span', { class: 'guc-badge', 'data-tone': 'new' }, 'Replaced'),
    el('span', { class: 'guc-badge' }, item.category),
    status
  ].filter(Boolean));

  download.disabled = Boolean(job && isBusy(job));
  setButton(download, job?.status === 'failed' ? 'Try again' : entry ? 'Download again' : 'Download');
  download.classList.toggle('is-soft', !entry);
  setButton(mark, entry ? 'Unmark' : 'Mark');
  mark.title = entry ? 'Mark as not downloaded' : 'Mark as downloaded';
  pin.setAttribute('aria-pressed', Boolean(note.pin));
  pin.title = note.pin ? 'Unpin' : 'Pin';
  if (!noteBox.querySelector('textarea')) {
    noteBox.hidden = !note.text;
    noteBox.replaceChildren(note.text ? el('button', { type: 'button', title: 'Edit note', onclick: () => editNote(item) }, note.text) : '');
  }
}

function decorateWeek(week) {
  const header = week.element.querySelector('.card-header');
  if (!header) return;
  header.querySelectorAll(':scope > .guc-ui').forEach(node => node.remove());
  header.classList.add('guc-week-header');
  // "Week: 2026-10-31" becomes "Week 5, 31 October 2026". The original text stays for the next read.
  const heading = header.querySelector('.text-big');
  const [year, month, day] = week.date.split('-').map(Number);
  if (heading && day && !heading.querySelector('.guc-week-original')) {
    const original = el('span', { class: 'guc-ui guc-week-original', hidden: true }, heading.textContent);
    const date = new Date(year, month - 1, day);
    heading.replaceChildren(original, el('span', { class: 'guc-ui guc-week-title', style: 'font:inherit' }, `Week ${week.number}`,
      el('small', {}, date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))));
  }
  if (!week.items.length) return;
  const select = button('Select week', { onclick: () => {
    const shown = week.items.filter(item => !item.element.hidden);
    setSelected(shown, !shown.every(item => selected.has(item.url)));
  } });
  const download = button('Download week', { icon: 'download', onclick: () => {
    const shown = week.items.filter(item => !item.element.hidden);
    const files = withoutVideos(shown);
    const todo = notDownloaded(files);
    startDownloads(todo.length ? todo : files);
  } });
  header.append(el('div', { class: 'guc-ui guc-group' }, select, download));
  week.ui = { select, download };
}

// --- Panel ---
function buildPanel() {
  const views = segmented('Show', VIEWS, filters.view, view => { filters.view = view; saveFilters(); refresh(); });
  const search = searchField('Search this course', query => { filters.query = query; refresh(); }, { 'data-guc-search': '' });
  const chips = el('div', { class: 'guc-chips', role: 'group', 'aria-label': 'Categories' });
  const main = button('Download', { icon: 'download', kind: 'is-primary', onclick: () => startDownloads(panel.mainItems) });
  const selectShown = button('Select shown', { onclick: () => {
    const items = visibleItems();
    setSelected(items, !items.every(item => selected.has(item.url)));
  } });
  const bar = el('i');
  const progress = el('span', { class: 'guc-muted' });
  const shown = el('span', { class: 'guc-muted', 'aria-live': 'polite' });
  const node = el('section', { class: 'guc-ui guc-panel', 'aria-label': 'Course files' },
    el('header', {},
      el('div', { class: 'guc-panel-title' }, el('h2', {}, 'Course files'), progress),
      el('div', { class: 'guc-group' },
        button('Shortcuts', { onclick: showShortcuts, title: 'Press ? to see them' }),
        button('Zip course', { icon: 'archive', onclick: () => askAndZip(async () => course) }),
        iconButton('Settings', 'settings', () => openSettings('folders', course)))),
    el('div', { class: 'guc-bar', 'aria-hidden': 'true' }, bar),
    el('div', { class: 'guc-toolbar' }, search, views),
    chips,
    el('footer', {}, main, selectShown, shown));

  const count = el('strong');
  const selectionBar = el('div', { class: 'guc-ui guc-selection', role: 'region', 'aria-label': 'Selected files', inert: true },
    count,
    button('Download', { icon: 'download', kind: 'is-primary', onclick: () => startDownloads(selectedItems()) }),
    button('Mark', { icon: 'check', onclick: () => toggleMark(selectedItems()) }),
    button('Merge PDFs', { icon: 'merge', onclick: () => mergeSelected() }),
    iconButton('Clear selection', 'close', () => setSelected(selectedItems(), false)));
  document.body.append(selectionBar);
  return { node, views, chips, main, selectShown, bar, progress, shown, selectionBar, count, mainItems: [] };
}

function mergeSelected() {
  const pdfs = selectedItems().filter(item => item.filename.endsWith('.pdf'));
  runPageWork('Merging PDFs', (report, signal) => mergePdfs(pdfs, report, signal));
}

function drawChips(items) {
  const counts = {};
  items.forEach(item => { counts[item.category] = (counts[item.category] || 0) + 1; });
  filters.categories = filters.categories.filter(category => course.items.some(item => item.category === category));
  const present = CATEGORIES.filter(category => course.items.some(item => item.category === category));
  panel.chips.hidden = present.length < 2;
  if (panel.chips.childElementCount !== present.length) {
    panel.chips.replaceChildren(...present.map(category => el('button', {
      type: 'button', class: 'guc-chip', 'data-category': category, onclick: () => {
        filters.categories = filters.categories.includes(category) ? filters.categories.filter(name => name !== category) : [...filters.categories, category];
        saveFilters();
        refresh();
      }
    }, category, el('b'))));
  }
  panel.chips.querySelectorAll('button').forEach(chip => {
    chip.setAttribute('aria-pressed', filters.categories.includes(chip.dataset.category));
    chip.querySelector('b').textContent = counts[chip.dataset.category] || 0;
  });
}

function refresh() {
  if (!panel) return;
  const history = getHistory();
  const notes = readStore(KEYS.notes);
  const visible = new Set(visibleItems());

  course.items.forEach(item => {
    drawCard(item, history, notes);
    item.element.hidden = !visible.has(item);
  });
  const filtering = filters.view !== 'all' || filters.categories.length > 0 || filters.query.trim() !== '';
  course.weeks.forEach(week => {
    const shown = week.items.filter(item => visible.has(item));
    week.element.hidden = filtering && !shown.length;
    if (!week.ui) return;
    setButton(week.ui.select, shown.length && shown.every(item => selected.has(item.url)) ? 'Unselect week' : 'Select week');
    week.ui.select.disabled = week.ui.download.disabled = !shown.length;
  });

  Object.keys(VIEWS).forEach(view => panel.views.count(view, course.items.filter(item => matchesView(item, view, history, notes)).length));
  panel.views.select(filters.view);
  drawChips(course.items.filter(item => matchesView(item, filters.view, history, notes)));

  const done = course.items.filter(item => history[item.url]).length;
  panel.progress.textContent = `${done} of ${course.items.length} downloaded`;
  panel.bar.style.scale = `${course.items.length ? done / course.items.length : 0} 1`;

  // One main button: what is missing among the files shown, or all of them once nothing is missing
  const shownItems = [...visible];
  const files = withoutVideos(shownItems);
  const missing = files.filter(item => !history[item.url]);
  panel.mainItems = missing.length ? missing : files;
  setButton(panel.main, !files.length ? 'Download' : !missing.length ? `Download ${files.length} again`
    : missing.length === files.length ? `Download ${plural(missing.length, 'file')}` : `Download ${missing.length} missing`);
  panel.main.disabled = !files.length;
  panel.selectShown.disabled = !shownItems.length;
  setButton(panel.selectShown, shownItems.length && shownItems.every(item => selected.has(item.url)) ? 'Unselect shown' : 'Select shown');
  const videos = shownItems.length - files.length;
  panel.shown.textContent = !shownItems.length ? 'No files match' : [
    filtering && `Showing ${shownItems.length} of ${course.items.length}`,
    videos && `${plural(videos, 'video')} left out. Pick the Videos category to include ${videos === 1 ? 'it' : 'them'}.`
  ].filter(Boolean).join('. ');

  const chosen = selectedItems();
  panel.count.textContent = chosen.length ? `${chosen.length} selected` : panel.count.textContent;
  panel.selectionBar.classList.toggle('is-open', chosen.length > 0);
  panel.selectionBar.inert = !chosen.length;
  panel.selectionBar.querySelectorAll('button')[2].hidden = chosen.filter(item => item.filename.endsWith('.pdf')).length < 2;
}

// --- Preview ---
let preview = null;

async function openPreview(item) {
  if (preview?.item === item) return closePreview();
  if (!preview) {
    const frame = el('div', { class: 'guc-preview-frame' });
    const title = el('strong');
    const node = el('aside', { class: 'guc-ui guc-preview', 'aria-label': 'Preview' },
      el('header', {}, title,
        el('div', { class: 'guc-group' },
          iconButton('Previous file', 'previous', () => stepPreview(-1)),
          iconButton('Next file', 'next', () => stepPreview(1)),
          iconButton('Download', 'download', () => startDownloads([preview.item])),
          iconButton('Close preview', 'close', closePreview))),
      frame);
    document.body.append(node);
    preview = { node, frame, title };
    node.offsetWidth; // let the panel start off screen so it can slide in
    document.documentElement.setAttribute('data-guc-preview', '');
  }
  preview.abort?.abort();
  URL.revokeObjectURL(preview.url);
  const abort = new AbortController();
  Object.assign(preview, { item, abort, url: '' });
  preview.title.textContent = item.title;
  setActive(item);

  if (item.isVideo) {
    preview.frame.replaceChildren(el('video', { src: item.url, controls: true, onerror: () => showPreviewError('This video is only on the streaming site. Use "Watch Video" on its card.') }));
    return;
  }
  preview.frame.replaceChildren(el('p', { class: 'guc-muted' }, 'Loading'));
  try {
    const blob = await (await fetchFile(item, abort.signal)).blob();
    const start = (await blob.slice(0, 512).text()).trimStart().toLowerCase();
    const isPage = /^(<!doctype html|<html)/.test(start);
    const type = isPage ? 'text/html' : item.filename.endsWith('.pdf') ? 'application/pdf' : blob.type;
    preview.url = URL.createObjectURL(blob.slice(0, blob.size, type));
    // A web page from a file must not run with the CMS sign-in, so it gets its own sandbox
    preview.frame.replaceChildren(type.startsWith('image/')
      ? el('img', { src: preview.url, alt: item.title })
      : el('iframe', { src: preview.url, title: item.title, sandbox: type === 'application/pdf' ? null : 'allow-scripts' }));
  } catch (err) {
    if (!abort.signal.aborted) showPreviewError(err.message);
  }
}

const showPreviewError = message => preview?.frame.replaceChildren(el('p', { class: 'guc-muted' }, message));

function stepPreview(step) {
  const items = visibleItems().filter(item => PREVIEWABLE.test(item.filename));
  const next = items[items.indexOf(preview.item) + step];
  if (next) openPreview(next);
}

function closePreview() {
  if (!preview) return;
  const { node, abort, url } = preview;
  abort?.abort();
  URL.revokeObjectURL(url);
  preview = null;
  document.documentElement.removeAttribute('data-guc-preview');
  setTimeout(() => node.remove(), 260);
}

// --- Keyboard ---
const SHORTCUTS = [
  ['/', 'Search'], ['J or K', 'Next or previous file'], ['X', 'Select'], ['D', 'Download the file, or the selected files'],
  ['P', 'Preview'], ['M', 'Mark or unmark'], ['B', 'Pin'], ['N', 'Write a note'], ['Esc', 'Close the preview or clear the selection'], ['?', 'Show this list']
];

function showShortcuts() {
  openDialog({ title: 'Keyboard shortcuts', body: [el('dl', { class: 'guc-keys' }, SHORTCUTS.flatMap(([key, text]) => [el('dt', {}, el('kbd', {}, key)), el('dd', {}, text)]))] });
}

function setActive(item, scroll = true) {
  activeItem?.element.classList.remove('is-active');
  activeItem = item;
  item.element.classList.add('is-active');
  if (scroll) item.element.scrollIntoView({ block: 'nearest', behavior: getTheme().animations ? 'smooth' : 'auto' });
}

function moveActive(step) {
  const items = visibleItems();
  const index = items.indexOf(activeItem);
  const next = items[index < 0 ? (step > 0 ? 0 : items.length - 1) : index + step];
  if (next) setActive(next);
}

const activeOrSelected = () => selected.size ? selectedItems() : activeItem ? [activeItem] : [];
const KEY_ACTIONS = {
  '/': () => document.querySelector('[data-guc-search]').focus(),
  j: () => moveActive(1),
  k: () => moveActive(-1),
  x: () => activeItem && setSelected([activeItem], !selected.has(activeItem.url)),
  d: () => activeOrSelected().length && startDownloads(activeOrSelected()),
  p: () => activeItem && PREVIEWABLE.test(activeItem.filename) && openPreview(activeItem),
  m: () => activeOrSelected().length && toggleMark(activeOrSelected()),
  b: () => activeItem && togglePin(activeItem),
  n: () => activeItem && editNote(activeItem),
  '?': showShortcuts,
  escape: () => preview ? closePreview() : setSelected(selectedItems(), false)
};

function onKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open], .modal.show')) return;
  if (isTyping(event.target)) {
    if (event.key === 'Escape' && event.target.closest('.guc-panel')) event.target.blur();
    return;
  }
  if (!getGeneralSettings().shortcuts) return;
  // Once a file is highlighted, the arrow keys move between files too
  const key = activeItem && { ArrowDown: 'j', ArrowUp: 'k' }[event.key] || event.key.toLowerCase();
  const action = KEY_ACTIONS[key];
  if (!action) return;
  event.preventDefault();
  action();
}

// --- Setup ---
// Runs again when the CMS adds weeks, so it must be safe to repeat
function setupCourse() {
  const parsed = parseCourse(document, new URLSearchParams(location.search));
  if (!parsed.weeks.length) return;
  const first = !course;
  course = window.gucCourse = parsed;
  if (first) loadFilters();
  if (!visitRecorded) {
    visitRecorded = true;
    changes = recordCourse(course, true);
    if (!getGeneralSettings().highlightNew) changes = { added: new Set(), changed: new Set(), texts: new Set() };
    coursesChanged();
  }
  textBlocks(course).forEach(({ element, text }) => {
    if (changes.texts.has(text)) element.classList.add('guc-fresh');
  });

  // "(|ASTR101|) Introduction to Astronomy (303)" reads better as "Introduction to Astronomy"
  const label = document.getElementById(`${PAGE_ID}LabelCourseName`);
  if (label && !label.dataset.gucText) {
    label.dataset.gucText = label.textContent.trim();
    label.replaceChildren(course.name, course.code && el('small', { class: 'guc-course-code' }, course.code));
  }

  course.items.forEach(decorateCard);
  course.weeks.forEach(decorateWeek);
  if (!panel) panel = buildPanel();
  if (!panel.node.isConnected) course.weeks[0].element.before(panel.node);
  if (changes.texts.size && !document.querySelector('.guc-fresh-note')) {
    const firstFresh = document.querySelector('.guc-fresh');
    panel.node.querySelector('header').after(el('p', { class: 'guc-fresh-note' },
      `${plural(changes.texts.size, 'part')} of the announcement or week descriptions changed since your last visit. `,
      el('button', { type: 'button', class: 'guc-link', onclick: () => firstFresh.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, 'Show')));
  }
  refresh();
}

function startCoursePage() {
  setupCourse();
  document.addEventListener('keydown', onKey);
  downloadListeners.add(refresh);
  historyListeners.add(refresh);
  settingsListeners.add(refresh);
  if (course) {
    syncFinished(course.items).then(refresh);
    if (location.hash.startsWith('#content')) {
      const item = course.items.find(({ cid }) => `#content${cid}` === location.hash);
      if (item) setActive(item);
    }
  }

  let timer;
  new MutationObserver(records => {
    const added = records.some(record => [...record.addedNodes].some(node =>
      node.nodeType === Node.ELEMENT_NODE && (node.matches('.weeksdata') || node.querySelector('.weeksdata'))));
    if (!added) return;
    clearTimeout(timer);
    timer = setTimeout(setupCourse, 350);
  }).observe(document.body, { childList: true, subtree: true });
}

if (/CourseViewStn/i.test(location.pathname)) startCoursePage();
