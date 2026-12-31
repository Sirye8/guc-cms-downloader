// The home page overview, search in all courses, and downloads of whole past semesters.

const CHECK_EVERY_MS = 60 * 60 * 1000;
let overview = null;

// Rows of the CMS course tables. The last two (hidden) cells hold the course and season ids.
function readCourseTable(table, season) {
  return [...table.rows].slice(1).map(row => {
    const cells = [...row.cells].map(cell => cell.textContent.trim());
    const nameCell = cells.find(text => /\(\|.+\|\)/.test(text)) || cells[1];
    if (!nameCell || cells.length < 4) return null;
    const [id, sid] = cells.slice(-2);
    return /^\d+$/.test(id) && /^\d+$/.test(sid) ? { id, sid, season, ...parseCourseName(nameCell) } : null;
  }).filter(Boolean);
}

// Remember names right away, so the sidebar and overview have them before the first check
function rememberCourses(list) {
  const courses = readStore(KEYS.courses);
  list.forEach(course => { courses[course.id] = { files: {}, texts: [], ...courses[course.id], ...course }; });
  writeStore(KEYS.courses, courses);
}

// --- Checking ---
async function checkCourses(list, onprogress) {
  const found = [];
  await runPool(list, 2, async course => {
    onprogress?.(course, 'checking');
    try {
      const fetched = await fetchCourse(course);
      const known = Boolean(readStore(KEYS.courses)[course.id]?.seen);
      const before = readStore(KEYS.courses)[course.id];
      const change = recordCourse(fetched, false);
      const added = known ? Object.keys(readStore(KEYS.courses)[course.id].files).filter(cid => before.files[cid]?.u !== fetched.items.find(item => item.cid === cid).url) : [];
      found.push({ course: fetched, change, fresh: fetched.items.filter(item => added.includes(item.cid)) });
      onprogress?.(course, 'done');
    } catch (err) {
      onprogress?.(course, 'failed', err.message);
    }
  });
  return found;
}

async function runCheck() {
  // Only one tab checks at a time. A check never takes this long, so an older mark is from a closed tab.
  if (Date.now() - (readStore(KEYS.update).checkingSince || 0) < 2 * 60 * 1000) return;
  writeStore(KEYS.update, { ...readStore(KEYS.update), checkingSince: Date.now() });
  overview.checking = true;
  overview.errors.clear();
  drawOverview();
  const found = await checkCourses(overview.courses, (course, state, error) => {
    if (state === 'failed') overview.errors.set(course.id, error);
    drawOverview();
  });
  overview.checking = false;
  writeStore(KEYS.update, { ...readStore(KEYS.update), checkingSince: 0, coursesCheckedAt: Date.now() });
  coursesChanged();
  drawOverview();
  announce(found);
}

function announce(found) {
  const settings = getGeneralSettings();
  const withNew = found.filter(({ fresh }) => fresh.length);
  if (settings.desktopNotices && withNew.length && Notification.permission === 'granted') {
    const count = withNew.reduce((sum, { fresh }) => sum + fresh.length, 0);
    const notice = new Notification(`${plural(count, 'new file')} on the CMS`, {
      body: withNew.map(({ course, fresh }) => `${course.name}: ${fresh.length}`).join('\n'), tag: 'guc-cms', icon: browserAPI.runtime.getURL('icons/icon-128.png')
    });
    notice.onclick = () => { window.focus(); notice.close(); };
  }
  if (!settings.autoDownload) return;
  const history = getHistory();
  const items = withNew.filter(({ course }) => !settings.autoDownloadSkip[course.id])
    .flatMap(({ fresh }) => fresh).filter(item => !item.isVideo && !history[item.url]);
  if (items.length) startDownloads(items, { unattended: true });
}

// --- Overview ---
const ago = time => {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${plural(hours, 'hour')} ago` : new Date(time).toLocaleDateString();
};

function buildOverview(courses, season) {
  const state = el('span', { class: 'guc-muted', 'aria-live': 'polite' });
  const refreshButton = iconButton('Check now', 'refresh', runCheck);
  const downloadAll = button('Download new files', { icon: 'download', kind: 'is-primary', onclick: () => startDownloads(overview.newItems) });
  const list = el('ul', { class: 'guc-courses' });
  const results = el('div', { class: 'guc-results', hidden: true });
  const search = searchField('Find a file in any course', query => drawResults(query), { 'data-guc-search': '' });
  const node = el('section', { class: 'guc-ui guc-panel guc-overview', 'aria-label': 'Your courses' },
    el('header', {},
      el('div', { class: 'guc-panel-title' }, el('h2', {}, 'Your courses'), state),
      el('div', { class: 'guc-group' }, downloadAll, refreshButton, iconButton('Settings', 'settings', () => openSettings('updates')))),
    search, results, list);
  return { node, state, list, results, refreshButton, downloadAll, courses, season, errors: new Map(), checking: false, newItems: [] };
}

function drawOverview() {
  const stored = readStore(KEYS.courses);
  const history = getHistory();
  const { coursesCheckedAt } = readStore(KEYS.update);
  const seasonName = getFolderSettings().seasonNames[overview.season];
  overview.state.textContent = [seasonName ? `${seasonName}, ${overview.season}` : overview.season,
    overview.checking ? 'checking' : coursesCheckedAt ? `checked ${ago(coursesCheckedAt)}` : 'not checked yet'].filter(Boolean).join(' · ');
  overview.refreshButton.disabled = overview.checking;
  overview.refreshButton.classList.toggle('is-spinning', overview.checking);

  overview.newItems = [];
  const opened = new Set([...overview.list.querySelectorAll('details[open]')].map(node => node.dataset.id));
  overview.list.replaceChildren(...overview.courses.map(course => {
    const entry = stored[course.id];
    const items = itemsFromStore(entry).filter(item => !item.isVideo);
    const change = changesOf(entry);
    const fresh = itemsFromStore(entry).filter(item => change.added.has(item.cid) || change.changed.has(item.cid));
    const done = items.filter(item => history[item.url]).length;
    const todo = fresh.filter(item => !item.isVideo && !history[item.url]);
    overview.newItems.push(...todo);
    const error = overview.errors.get(course.id);
    const texts = [...change.texts];

    return el('li', {},
      el('div', { class: 'guc-course' },
        el('a', { href: courseUrl(course), class: 'guc-course-name' }, course.name, el('small', {}, course.code)),
        el('span', { class: 'guc-badges' },
          fresh.length ? el('span', { class: 'guc-badge', 'data-tone': 'new' }, plural(fresh.length, 'new file')) : '',
          texts.length ? el('span', { class: 'guc-badge', 'data-tone': 'new' }, 'Announcement updated') : '',
          error ? el('span', { class: 'guc-badge', 'data-tone': 'bad', title: error }, 'Check failed') : ''),
        el('span', { class: 'guc-course-progress', title: `${done} of ${items.length} downloaded` },
          el('span', { class: 'guc-bar' }, el('i', { style: `scale:${items.length ? done / items.length : 0} 1` })),
          el('small', {}, items.length ? `${done}/${items.length}` : 'No files')),
        el('span', { class: 'guc-group' },
          items.length > done ? button(todo.length ? `Download ${todo.length} new` : `Download ${items.length - done}`, { icon: 'download', onclick: () => startDownloads(todo.length ? todo : items.filter(item => !history[item.url])) }) : '',
          iconButton(`Zip ${course.name}`, 'archive', () => askAndZip(() => fetchCourse(course))))),
      fresh.length || texts.length ? el('details', { class: 'guc-details', 'data-id': course.id, open: opened.has(course.id) },
        el('summary', {}, 'What changed'),
        el('ul', { class: 'guc-changes' },
          texts.slice(0, 6).map(text => el('li', { class: 'guc-fresh' }, text.length > 240 ? `${text.slice(0, 240)}…` : text)),
          fresh.map(item => el('li', {}, el('a', { href: `${courseUrl(course)}#content${item.cid}` }, item.title),
            el('small', {}, `${item.category}, week ${item.weekNumber}${change.changed.has(item.cid) ? ', replaced' : ''}`))))) : '');
  }));
  overview.downloadAll.hidden = !overview.newItems.length;
  setButton(overview.downloadAll, `Download ${plural(overview.newItems.length, 'new file')}`);
}

const MAX_RESULTS = 40;

function drawResults(query) {
  const searching = query.trim().length > 1;
  overview.results.hidden = !searching;
  overview.list.hidden = searching;
  if (!searching) return;
  const history = getHistory();
  const notes = readStore(KEYS.notes);
  const items = Object.values(readStore(KEYS.courses)).sort((a, b) => b.sid - a.sid).flatMap(itemsFromStore)
    .filter(item => matchesSearch(`${item.title} ${item.category} ${item.course.code} ${item.course.name} week ${item.weekNumber} ${notes[item.cid]?.text || ''}`, query));
  overview.results.replaceChildren(
    el('p', { class: 'guc-muted' }, items.length ? `${plural(items.length, 'file')} found${items.length > MAX_RESULTS ? `, showing ${MAX_RESULTS}` : ''}` : 'No files found. Past semesters are included once you index them on the All Courses page.'),
    el('ul', { class: 'guc-courses' }, items.slice(0, MAX_RESULTS).map(item => el('li', {}, el('div', { class: 'guc-course' },
      el('a', { href: `${courseUrl(item.course)}#content${item.cid}`, class: 'guc-course-name' }, item.title, el('small', {}, `${item.course.name}, week ${item.weekNumber}`)),
      el('span', { class: 'guc-badges' }, el('span', { class: 'guc-badge' }, item.category),
        history[item.url] ? el('span', { class: 'guc-badge', 'data-tone': 'good' }, icon('check'), SOURCE_LABELS[history[item.url].source] || SOURCE_LABELS.extension) : ''),
      iconButton(`Download ${item.title}`, 'download', () => startDownloads([item])))))));
}

function readHomeCourses(doc) {
  const table = doc.getElementById(`${PAGE_ID}GridViewcourses`);
  const season = doc.getElementById(`${PAGE_ID}Labelseasonactive`)?.textContent.trim() || '';
  return { table, season, courses: table ? readCourseTable(table, season) : [] };
}

// The sidebar cuts course names short. If one isn't known yet, the home page has them all.
async function learnCourseNames() {
  const known = readStore(KEYS.courses);
  const missing = [...document.querySelectorAll('.app-sidebar ul ul a[href*="CourseViewStn"]')]
    .some(link => !known[new URL(link.href, location.href).searchParams.get('id')]);
  if (!missing || !getGeneralSettings().sidebarNames || sessionStorage.getItem('guc_names_asked')) return;
  sessionStorage.setItem('guc_names_asked', '1');
  try {
    const response = await fetch('/apps/student/HomePageStn.aspx', { credentials: 'include' });
    const { courses } = readHomeCourses(new DOMParser().parseFromString(await response.text(), 'text/html'));
    if (!courses.length) return;
    rememberCourses(courses);
    coursesChanged();
  } catch (err) {
    console.warn('GUC CMS Downloader: could not read the course names', err);
  }
}

function startHomePage() {
  const { table, season, courses } = readHomeCourses(document);
  if (!courses.length) return;
  rememberCourses(courses);
  overview = buildOverview(courses, season);
  const card = table.closest('.card');
  card.closest('.row').before(overview.node);
  const showTable = () => { card.hidden = getGeneralSettings().hideCourseTable; };
  showTable();
  settingsListeners.add(() => { showTable(); drawOverview(); });
  historyListeners.add(drawOverview);
  downloadListeners.add(job => { if (!job || !isBusy(job)) drawOverview(); });
  coursesChanged();
  drawOverview();
  syncFinished(Object.values(readStore(KEYS.courses)).flatMap(itemsFromStore)).then(drawOverview);

  document.addEventListener('keydown', event => {
    if (event.key !== '/' || isTyping(event.target) || !getGeneralSettings().shortcuts) return;
    event.preventDefault();
    overview.node.querySelector('[data-guc-search]').focus();
  });
  const { coursesCheckedAt = 0 } = readStore(KEYS.update);
  if (getGeneralSettings().autoCheckCourses && Date.now() - coursesCheckedAt > CHECK_EVERY_MS) runCheck();
}

// --- All Courses page ---
async function readSemester(courses, title) {
  const found = [];
  const failed = [];
  await runPageWork(title, async (report, signal) => {
    let done = 0;
    await runPool(courses, 2, async course => {
      if (signal.aborted) return;
      report(course.name, done / courses.length);
      const [result] = await checkCourses([course], (_, state) => { if (state === 'failed') failed.push(course.name); });
      if (result) found.push(result.course);
      done++;
    });
    signal.throwIfAborted();
    return { title: `${plural(found.length, 'course')} read`, message: failed.length ? `Couldn't read: ${failed.join(', ')}` : 'Their files can now be found from the home page.', problems: failed.length };
  });
  return found;
}

async function downloadSemester(courses, season) {
  const found = await readSemester(courses, `Reading ${season}`);
  if (!found.length) return;
  const items = found.flatMap(course => course.items);
  const files = notDownloaded(items.filter(item => !item.isVideo));
  const videos = notDownloaded(items.filter(item => item.isVideo));
  if (!files.length && !videos.length) {
    notify({ title: 'Nothing left to download', message: `Every file of ${season} is already marked as downloaded.` });
    return;
  }
  let withVideos = false;
  const confirmed = await openDialog({
    title: `Download ${season}`,
    body: [
      el('p', {}, `${plural(files.length, 'file')} from ${plural(found.length, 'course')}, sorted into your folders. Files you already have are left out.`),
      videos.length ? toggleRow(`Include ${plural(videos.length, 'video')}`, 'Videos can be several hundred MB each.', false, on => { withVideos = on; }) : ''
    ],
    actions: [{ label: 'Cancel', value: false }, { label: 'Download', primary: true }]
  });
  if (confirmed) startDownloads(withVideos ? [...files, ...videos] : files);
}

// One entry for each semester on the page
function readAllCourses(doc) {
  return [...doc.querySelectorAll(`table[id^="${PAGE_ID}r1_GridView1_"]`)].map(table => {
    const header = table.closest('.card').querySelector('.menu-header-content');
    // The heading reads like "Season : 70 , Title: Winter 2026"
    const season = header.textContent.match(/(winter|spring|summer|fall|autumn)\s*\d{4}/i)?.[0] || header.textContent.replace(/\s+/g, ' ').trim();
    return { header, season, courses: readCourseTable(table, season) };
  }).filter(({ courses }) => courses.length);
}

function startAllCoursesPage() {
  readAllCourses(document).forEach(({ header, season, courses }) => {
    rememberCourses(courses);
    header.append(el('div', { class: 'guc-ui guc-group guc-season' },
      button('Download semester', { icon: 'download', onclick: () => downloadSemester(courses, season) }),
      button('Add to search', { icon: 'search', onclick: () => readSemester(courses, `Reading ${season}`) })));
  });
  coursesChanged();
}

if (/HomePageStn/i.test(location.pathname)) startHomePage();
else learnCourseNames();
if (/ViewAllCourseStn/i.test(location.pathname)) startAllCoursesPage();
