// Shared interface pieces: element builder, icons, notices, dialogs and form controls.

const ICONS = {
  archive: ['M4 5h16v3.5H4z', 'M5.5 8.5V18A1.5 1.5 0 0 0 7 19.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5', 'M10 12.5h4'],
  bookmark: ['M7 4.5h10a1 1 0 0 1 1 1V20l-6-4-6 4V5.5a1 1 0 0 1 1-1z'],
  check: ['m5 12.5 4.5 4.5L19 7.5'],
  chevron: ['m7 10 5 5 5-5'],
  close: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  copy: ['M9 9h10v10H9z', 'M5.5 15H5V5h10v.5'],
  download: ['M12 4.5v10.5', 'm7.5 10.5 4.5 4.5 4.5-4.5', 'M5 19.5h14'],
  external: ['M13 5h6v6', 'M19 5l-8 8', 'M17 14v5H5V7h5'],
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  folder: ['M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z'],
  merge: ['M7 4.5V8a5 5 0 0 0 5 5 5 5 0 0 0 5-5V4.5', 'M12 13v6.5', 'm8.5 16 3.5 3.5 3.5-3.5'],
  next: ['m10 7 5 5-5 5'],
  note: ['M5 5h14v9l-5 5H5z', 'M14 19v-5h5'],
  palette: ['M12 20a8 8 0 1 1 8-8c0 2.5-2 3.5-4 3.5h-1.5a1.7 1.7 0 0 0-1.2 2.9A1 1 0 0 1 12 20z', 'M8 11h.01', 'M11 8h.01', 'M15 9h.01'],
  previous: ['m14 7-5 5 5 5'],
  refresh: ['M19 12a7 7 0 1 1-2-5l2 2', 'M19 4.5V9h-4.5'],
  search: ['M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z', 'm16 16 4 4'],
  settings: ['M4 8h9', 'M18 8h2', 'M4 16h2', 'M11 16h9', 'M15.5 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M8.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  undo: ['M8 5 4 9l4 4', 'M4 9h9a6 6 0 0 1 0 12h-2']
};

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('guc-icon');
  ICONS[name].forEach(d => {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  });
  return svg;
}

const PROPERTIES = new Set(['value', 'checked', 'disabled', 'hidden', 'indeterminate', 'open']);

// Text is always added as text nodes, so page content and user input can't become markup
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([name, value]) => {
    if (value === undefined || value === null) return;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (PROPERTIES.has(name)) node[name] = value;
    else if (value === false && !name.startsWith('aria-')) return;
    else node.setAttribute(name, value === true && !name.startsWith('aria-') ? '' : value);
  });
  node.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
  return node;
}

// The whole CMS page is one form, so buttons need an explicit type or they submit it
function button(label, { icon: iconName, kind = '', onclick, ...props } = {}) {
  return el('button', { type: 'button', class: `guc-btn ${kind}`.trim(), onclick, ...props },
    iconName && icon(iconName), label && el('span', {}, label));
}

function iconButton(label, iconName, onclick, props = {}) {
  return el('button', { type: 'button', class: 'guc-btn guc-icon-btn', 'aria-label': label, title: label, onclick, ...props }, icon(iconName));
}

function setButton(node, label) {
  const text = node.querySelector('span');
  if (text.textContent !== label) text.textContent = label;
}

const isTyping = target => target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName) &&
  !/^(checkbox|radio|button|submit)$/.test(target.type);

// Pressing Enter in a text field would submit the CMS form
document.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches?.('.guc-ui input')) event.preventDefault();
}, true);

// --- Notices ---
let noticeArea = null;
const notices = new Map();

// Notices with the same key replace each other in place
function notify({ key = `n${Date.now()}`, title, message = '', tone = 'info', progress = null, sticky = false, actions = [] }) {
  if (!getGeneralSettings().showToasts && tone !== 'error' && !actions.length) return;
  if (!noticeArea) {
    noticeArea = el('div', { class: 'guc-ui guc-notices', role: 'status', 'aria-live': 'polite' });
    document.body.append(noticeArea);
  }

  let notice = notices.get(key);
  if (!notice) {
    notice = { node: el('div', { class: 'guc-notice' }) };
    notices.set(key, notice);
    noticeArea.append(notice.node);
  }
  clearTimeout(notice.timer);
  const close = () => {
    clearTimeout(notice.timer);
    if (notices.get(key) !== notice) return;
    notices.delete(key);
    notice.node.classList.add('is-leaving');
    setTimeout(() => notice.node.remove(), 180);
  };

  const signature = JSON.stringify([tone, title.replace(/\d+/g, ''), actions.map(action => action.label), progress === null]);
  if (notice.signature === signature && progress !== null) {
    // Same notice moving along: update it without rebuilding, so the bar can glide
    notice.node.querySelector('strong').textContent = title;
    notice.node.querySelector('p').textContent = message;
  } else {
    notice.signature = signature;
    notice.node.dataset.tone = tone;
    notice.node.replaceChildren(
      el('div', { class: 'guc-notice-text' }, el('strong', {}, title), el('p', { hidden: !message && progress === null }, message)),
      iconButton('Close', 'close', close),
      progress !== null && el('div', { class: 'guc-bar' }, el('i')) || '',
      actions.length ? el('div', { class: 'guc-notice-actions' }, actions.map(action =>
        button(action.label, { onclick: () => { close(); action.run(); } }))) : ''
    );
  }
  if (progress !== null) notice.node.querySelector('.guc-bar i').style.scale = `${Math.max(0.02, progress)} 1`;
  if (!sticky) notice.timer = setTimeout(close, actions.length ? 9000 : 5000);
}

// Runs a change to the download history and offers to undo it
function changeHistory(title, message, change) {
  const before = localStorage.getItem(KEYS.history) || '{}';
  change();
  historyChanged();
  notify({
    key: 'history', title, message,
    actions: [{ label: 'Undo', run: () => { localStorage.setItem(KEYS.history, before); historyChanged(); } }]
  });
}

// Pages listen to this to redraw their marks
const historyListeners = new Set();
const historyChanged = () => historyListeners.forEach(listener => listener());
window.addEventListener('storage', event => { if (event.key === KEYS.history) historyChanged(); });

// --- Dialogs ---
// Resolves with the chosen action's value, or null when closed
function openDialog({ title, body, actions = [], wide = false, onclose }) {
  return new Promise(resolve => {
    let result = null;
    const dialog = el('dialog', { class: `guc-ui guc-dialog${wide ? ' is-wide' : ''}`, 'aria-label': title });
    const finish = value => { result = value; dialog.close(); };
    dialog.append(
      el('header', {}, el('h2', {}, title), iconButton('Close', 'close', () => finish(null))),
      el('div', { class: 'guc-dialog-body' }, body),
      actions.length ? el('footer', {}, actions.map(action =>
        button(action.label, { kind: action.primary ? 'is-primary' : action.danger ? 'is-danger' : '', onclick: () => finish(action.value ?? true) }))) : ''
    );
    dialog.addEventListener('click', event => { if (event.target === dialog) finish(null); });
    dialog.addEventListener('close', () => {
      setTimeout(() => dialog.remove(), 200);
      onclose?.();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const confirmDialog = (title, text, label, danger = false) => openDialog({
  title,
  body: [el('p', {}, text)],
  actions: [{ label: 'Cancel', value: false }, { label, primary: !danger, danger }]
});

// --- Form controls ---
function toggleRow(label, hint, checked, onchange, props = {}) {
  return el('label', { class: 'guc-row' },
    el('span', { class: 'guc-row-text' }, label, hint && el('small', {}, hint)),
    el('input', { type: 'checkbox', class: 'guc-switch', role: 'switch', checked, onchange: event => onchange(event.target.checked, event.target), ...props }));
}

function selectRow(label, hint, options, value, onchange) {
  const select = el('select', { class: 'guc-field', onchange: event => onchange(event.target.value) },
    Object.entries(options).map(([key, text]) => el('option', { value: key }, text)));
  select.value = value;
  return el('label', { class: 'guc-row' }, el('span', { class: 'guc-row-text' }, label, hint && el('small', {}, hint)), select);
}

function textRow(label, hint, value, onchange, props = {}) {
  return el('label', { class: 'guc-row' },
    el('span', { class: 'guc-row-text' }, label, hint && el('small', {}, hint)),
    el('input', { type: 'text', class: 'guc-field', value, oninput: event => onchange(event.target.value), spellcheck: 'false', ...props }));
}

// One choice out of a few, with a thumb that slides to the chosen one
function segmented(label, options, value, onchange) {
  const thumb = el('i', { class: 'guc-thumb', 'aria-hidden': 'true' });
  const group = el('div', { class: 'guc-segmented', role: 'radiogroup', 'aria-label': label }, thumb,
    Object.entries(options).map(([key, text]) => el('button', {
      type: 'button', role: 'radio', 'data-key': key, onclick: () => { group.select(key); onchange(key); }
    }, el('span', {}, text), el('b', { hidden: true }))));
  const buttons = [...group.querySelectorAll('button')];
  const moveThumb = () => {
    const active = group.querySelector('[aria-checked="true"]');
    if (!active || !active.offsetWidth) return;
    thumb.style.width = `${active.offsetWidth}px`;
    thumb.style.height = `${active.offsetHeight}px`;
    thumb.style.translate = `${active.offsetLeft}px ${active.offsetTop}px`;
  };
  group.select = key => {
    buttons.forEach(node => {
      const active = node.dataset.key === key;
      node.setAttribute('aria-checked', active);
      node.tabIndex = active ? 0 : -1;
    });
    moveThumb();
  };
  group.count = (key, count) => {
    const badge = group.querySelector(`[data-key="${key}"] b`);
    badge.hidden = count === null;
    badge.textContent = count;
    moveThumb();
  };
  group.addEventListener('keydown', event => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const next = buttons[(buttons.indexOf(event.target.closest('button')) + step + buttons.length) % buttons.length];
    next.focus();
    next.click();
  });
  new ResizeObserver(moveThumb).observe(group);
  group.select(value);
  return group;
}

function searchField(placeholder, oninput, props = {}) {
  return el('div', { class: 'guc-search' }, icon('search'),
    el('input', { type: 'search', class: 'guc-field', placeholder, 'aria-label': placeholder, oninput: event => oninput(event.target.value), ...props }));
}

const words = text => text.toLowerCase().split(/\s+/).filter(Boolean);
const matchesSearch = (text, query) => words(query).every(word => text.toLowerCase().includes(word));

// --- Questions used on more than one page ---
async function askAndZip(getCourse) {
  notify({ key: 'work', title: 'Checking file sizes', message: 'This takes a few seconds.', sticky: true });
  let course;
  let size;
  try {
    course = await getCourse();
    size = await measureCourse(course);
  } catch (err) {
    notify({ key: 'work', tone: 'error', title: "Couldn't read the course", message: err.message, sticky: true });
    return;
  }
  notify({ key: 'work', title: 'Sizes checked' });

  let withVideos = false;
  const total = el('strong');
  const updateTotal = () => { total.textContent = `Zip size: about ${formatSize(size.filesSize + (withVideos ? size.videosSize : 0))}`; };
  updateTotal();
  const tooBig = size.filesSize + size.videosSize > MAX_ZIP_BYTES;
  const confirmed = await openDialog({
    title: `Zip ${course.name}`,
    body: [
      el('p', {}, `${plural(size.files.length, 'file')} (${formatSize(size.filesSize)}), plus a page with the announcement, week descriptions and links.`),
      size.videos.length ? toggleRow(
        `Include ${plural(size.videos.length, 'video')} (${formatSize(size.videosSize)})`,
        tooBig ? 'Too large: a zip can hold up to 4 GB.' : 'They are added as links otherwise.',
        false, checked => { withVideos = checked; updateTotal(); }, { disabled: tooBig }) : '',
      size.streamOnly.length ? el('p', { class: 'guc-muted' }, `${plural(size.streamOnly.length, 'video')} can only be streamed, so the page links to the course instead.`) : '',
      total
    ],
    actions: [{ label: 'Cancel', value: false }, { label: 'Create zip', primary: true }]
  });
  if (!confirmed) return;
  await runPageWork(`Zipping ${course.name}`, async (report, signal) => {
    const { count, problems, name } = await zipCourse(course, withVideos, report, signal);
    return {
      title: `${plural(count, 'file')} zipped`,
      message: problems ? `${plural(problems, 'file')} couldn't be added. See "Missing files.txt" in the zip.` : name,
      problems
    };
  });
  historyChanged();
}
