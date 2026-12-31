// Things that appear on every CMS page: header buttons, sidebar names and update notices.

const CHECK_UPDATE_MS = 6 * 60 * 60 * 1000;

function addHeaderButtons() {
  const host = document.querySelector('.app-header__content .app-header-right');
  if (!host || host.querySelector('.guc-header')) return;
  const popover = el('div', { class: 'guc-ui guc-popover', popover: 'auto', id: 'guc-appearance', 'aria-label': 'Appearance' });
  popover.addEventListener('beforetoggle', event => {
    if (event.newState === 'open') popover.replaceChildren(...appearanceControls());
  });
  document.body.append(popover);
  host.prepend(el('div', { class: 'guc-ui guc-header' },
    iconButton('Appearance', 'palette', null, { popovertarget: 'guc-appearance' }),
    iconButton('Downloader settings', 'settings', () => openSettings())));
}

// --- Courses known so far ---
function itemsFromStore(entry) {
  const course = { id: entry.id, sid: entry.sid, code: entry.code, name: entry.name, season: entry.season };
  const items = Object.entries(entry.files || {}).map(([cid, file]) => ({
    cid, title: file.t, category: file.c, weekNumber: file.w, weekDate: file.d, filename: file.f, url: file.u,
    isVideo: file.c === 'Videos', course
  }));
  assignOverwriteFilenames(items);
  return items;
}

const changesOf = entry => compareCourse(entry, entry.seen);
const countChanges = ({ added, changed }) => added.size + changed.size;

// The current season is the one with the highest id
function isCurrent(entry) {
  const newest = Math.max(...Object.values(readStore(KEYS.courses)).map(course => Number(course.sid) || 0));
  return Number(entry.sid) === newest;
}

// The CMS cuts sidebar names to "(|ASTR101|..."
function improveSidebar() {
  const on = getGeneralSettings().sidebarNames;
  const courses = readStore(KEYS.courses);
  document.querySelectorAll('.app-sidebar a > .badge').forEach(badge => badge.classList.toggle('guc-zero', badge.textContent.trim() === '0'));
  document.querySelectorAll('.app-sidebar ul ul a[href*="id="]').forEach(link => {
    const course = courses[new URL(link.href, location.href).searchParams.get('id')];
    if (!link.dataset.gucText) link.dataset.gucText = link.textContent.trim();
    if (!on && !link.querySelector('.guc-side-name')) return;
    [...link.childNodes].forEach(node => { if (node.nodeType === Node.TEXT_NODE) node.remove(); });
    link.querySelectorAll('.guc-side-name, .guc-side-count').forEach(node => node.remove());
    if (!on || !course) {
      link.append(link.dataset.gucText);
      return;
    }
    link.append(el('span', { class: 'guc-side-name', title: `${course.name}${course.code ? ` (${course.code})` : ''}` }, course.name));
    const count = link.href.includes('CourseViewStn') ? countChanges(changesOf(course)) : 0;
    if (count) link.append(el('b', { class: 'guc-side-count', title: plural(count, 'new file') }, count));
  });
}

function updateBadge() {
  const count = Object.values(readStore(KEYS.courses)).filter(isCurrent).reduce((sum, entry) => sum + countChanges(changesOf(entry)), 0);
  browserAPI.runtime.sendMessage({ action: 'badge', count }).catch(() => {});
}

function coursesChanged() {
  improveSidebar();
  updateBadge();
}

// --- Updates ---
async function checkForUpdate() {
  if (!getGeneralSettings().checkForUpdates) return;
  let state = readStore(KEYS.update);
  const askGitHub = Date.now() - (state.checkedAt || 0) > CHECK_UPDATE_MS;
  const result = await browserAPI.runtime.sendMessage({ action: 'checkForUpdate', askGitHub }).catch(() => null);
  if (result?.reloading) {
    notify({ key: 'update', title: 'The extension was updated', message: 'Reload the page to use the new version.', sticky: true,
      actions: [{ label: 'Reload', run: () => location.reload() }] });
    return;
  }
  if (result?.latest) {
    state = { ...readStore(KEYS.update), latest: result.latest, checkedAt: Date.now() };
    writeStore(KEYS.update, state);
  }
  if (!state.latest || !isNewerVersion(state.latest, extensionVersion) || state.dismissed === state.latest) return;
  notify({
    key: 'update', title: `Version ${state.latest} is out`, message: `You have ${extensionVersion}.`, sticky: true,
    actions: [
      { label: 'How to update', run: () => openSettings('about') },
      { label: 'Skip this one', run: () => writeStore(KEYS.update, { ...readStore(KEYS.update), dismissed: state.latest }) }
    ]
  });
}

addHeaderButtons();
improveSidebar();
settingsListeners.add(improveSidebar);
checkForUpdate();
