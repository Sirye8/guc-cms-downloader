// The settings window, opened from the page header, the course panel or the home overview.

const onWindows = /win/i.test(navigator.platform);

const general = (name, onchange) => value => {
  saveSetting(KEYS.general, name, value);
  onchange?.(value);
  settingsChanged();
};
const folder = (name, onchange) => value => {
  saveSetting(KEYS.folders, name, value);
  onchange?.(value);
};

const settingsListeners = new Set();
const settingsChanged = () => settingsListeners.forEach(listener => listener());

const section = (title, ...rows) => el('section', {}, title && el('h3', {}, title), rows);
const option = (name, label, hint, onchange) => toggleRow(label, hint, getGeneralSettings()[name], general(name, onchange));

// --- Appearance ---
function appearanceControls() {
  const theme = getTheme();
  const styles = el('div', { class: 'guc-row' }, el('span', { class: 'guc-row-text' }, 'Dark style'),
    segmented('Dark style', DARK_STYLES, theme.darkStyle, value => setTheme({ darkStyle: value })));
  const look = el('div', {},
    toggleRow('Modern look', 'Cleaner cards, tables, buttons and spacing', theme.modern, value => setTheme({ modern: value })),
    styles);
  const accents = el('div', { class: 'guc-swatches', role: 'radiogroup', 'aria-label': 'Accent colour' },
    Object.entries(ACCENTS).map(([key, name]) => el('button', {
      type: 'button', role: 'radio', class: 'guc-swatch', 'data-guc-accent': key, 'aria-label': name, title: name,
      'aria-checked': key === theme.accent,
      onclick: event => {
        accents.querySelectorAll('button').forEach(node => node.setAttribute('aria-checked', node === event.currentTarget));
        setTheme({ accent: key });
      }
    }, icon('check'))));
  const showStyles = mode => {
    styles.hidden = mode === 'light' || mode === 'original';
    look.hidden = mode === 'original';
  };
  showStyles(theme.mode);
  return [
    segmented('Theme', { system: 'System', light: 'Light', dark: 'Dark', original: 'Original' }, theme.mode, value => { showStyles(value); setTheme({ mode: value }); }),
    look,
    el('div', { class: 'guc-row' }, el('span', { class: 'guc-row-text' }, 'Accent'), accents),
    toggleRow('Animations', 'Your system\'s reduced motion setting is always followed', theme.animations, value => setTheme({ animations: value }))
  ];
}

// --- Folders ---
function folderControls(course) {
  const settings = getFolderSettings();
  const preview = el('code', { class: 'guc-path' });
  const sample = course?.items[0] || {
    filename: 'Lecture 5 - Routing.pdf', category: 'Lectures', weekNumber: 5, weekDate: '2026-11-07',
    course: course || { code: 'ASTR101', name: 'Introduction to Astronomy', season: 'Winter 2026' }
  };
  const usesMenu = () => getFolderSettings().saveMenu && !saveFolder;
  const updatePreview = () => {
    const path = buildDownloadPath(sample, Boolean(saveFolder)).split('/');
    if (usesMenu()) {
      preview.textContent = `The last folder you used › ${path.pop()}`;
      return;
    }
    preview.textContent = [saveFolder ? saveFolder.name : 'Downloads', ...path].join(' › ');
  };
  const set = (name, after) => folder(name, value => { after?.(value); updatePreview(); });

  const layers = el('div');
  const drawLayers = () => {
    const now = getFolderSettings();
    const seasons = [...new Set([course?.season, ...Object.values(readStore(KEYS.courses)).map(entry => entry.season)])].filter(Boolean);
    const renameSeason = season => value => {
      const names = { ...getFolderSettings().seasonNames, [season]: value.trim() };
      if (!names[season]) delete names[season];
      set('seasonNames')(names);
    };
    layers.replaceChildren(...[
      saveFolder || now.folderLink ? '' : textRow('Main folder', 'Use / for a folder inside a folder. Leave empty for none.', now.mainFolder, set('mainFolder'), { placeholder: 'No main folder' }),
      toggleRow('Semester folder', 'Goes above the course folders', now.includeSeason, set('includeSeason', drawLayers)),
      now.includeSeason ? el('div', { class: 'guc-nested' }, seasons.map(season =>
        textRow(season, '', now.seasonNames[season] || '', renameSeason(season), { placeholder: season, 'aria-label': `Folder name for ${season}` }))) : '',
      selectRow('Course folder', '', { brackets: '(ASTR101) Introduction to Astronomy', dash: 'ASTR101 - Introduction to Astronomy', name: 'Introduction to Astronomy' }, now.courseFormat, set('courseFormat')),
      ...(saveFolder || now.folderLink ? ownFolderControls(course, updatePreview, redraw) : []),
      course && !saveFolder && !now.folderLink ? textRow('Name for this course', course.name, now.subjectMappings[course.code || course.name] || '', value => {
        const names = { ...getFolderSettings().subjectMappings, [course.code || course.name]: value.trim() };
        if (!value.trim()) delete names[course.code || course.name];
        set('subjectMappings')(names);
      }, { placeholder: courseFolderName(course, { ...now, subjectMappings: {} }) }) : '',
      toggleRow('Category folders', 'Lectures, Tutorials, Solutions and so on', now.includeCategoryFolders, set('includeCategoryFolders')),
      toggleRow('Week folders', '', now.includeWeekFolders, set('includeWeekFolders', drawLayers)),
      now.includeWeekFolders ? el('div', { class: 'guc-nested' },
        selectRow('Week folder name', '', { week_and_date: 'Week 5 (2026-11-07)', week_only: 'Week 5', date_only: '2026-11-07' }, now.weekFormat, set('weekFormat'))) : ''
    ].filter(Boolean));
  };

  const place = el('div');
  const drawPlace = () => {
    place.replaceChildren(el('div', { class: 'guc-row' },
      el('span', { class: 'guc-row-text' }, 'Save to', el('small', {}, saveFolder ? `The folder "${saveFolder.name}"` : getFolderSettings().folderLink ? `${getFolderSettings().linkTarget}, through the link` : 'Your browser\'s Downloads folder')),
      canPickFolder ? el('span', { class: 'guc-group' },
        saveFolder && button('Use Downloads', { onclick: async () => { await setSaveFolder(null); redraw(); } }),
        button(saveFolder ? 'Change folder' : 'Choose any folder', { icon: 'folder', onclick: async () => {
          try {
            await setSaveFolder(await window.showDirectoryPicker({ id: 'guc-cms', mode: 'readwrite', startIn: 'documents' }));
            saveFolderSettings({ enabled: true, folderLink: false, saveMenu: false });
            redraw();
          } catch (err) {
            if (err.name !== 'AbortError') notify({ tone: 'error', title: "Couldn't use that folder", message: err.message });
          }
        } })) : ''));
  };

  // A link inside Downloads can point anywhere on the drive, in every browser
  const command = el('code', { class: 'guc-path' });
  const target = el('input', { type: 'text', class: 'guc-field', value: settings.linkTarget, spellcheck: 'false',
    placeholder: onWindows ? 'D:\\University' : '/Users/you/University', 'aria-label': 'Folder to save in', oninput: event => {
      const wasOn = getFolderSettings().folderLink;
      saveFolderSettings({ linkTarget: event.target.value, folderLink: false }); // a new place needs a new link
      if (wasOn) redraw(); else drawLink();
    } });
  const copy = button('Copy command', { icon: 'copy', onclick: async () => {
    await navigator.clipboard.writeText(command.textContent);
    setButton(copy, 'Copied');
    setTimeout(() => setButton(copy, 'Copy command'), 1500);
  } });
  const stepsHint = el('p', { class: 'guc-muted' });
  const linkSwitch = el('div');
  const steps = el('div', { class: 'guc-stack' }, command, el('div', {}, copy), stepsHint, linkSwitch);
  function drawLink() {
    // Quotes would end the path early in the command, and % or $ would be replaced by something else
    const path = target.value.trim().replace(onWindows ? /["%<>|]/g : /["$`\\]/g, '').replace(/(?<=[^:\\/])[\\/]+$/, '');
    const name = linkFolderName(path);
    const { folderLink } = getFolderSettings();
    steps.hidden = !name;
    command.textContent = onWindows
      ? `cmd /k mklink /J "%USERPROFILE%\\Downloads\\${name}" "${path}"`
      : `ln -s "${path}" "$HOME/Downloads/${name}"`;
    stepsHint.textContent = `${onWindows ? 'Press Win + R, paste it and press Enter' : 'Paste it in a terminal'}. "${name}" in Downloads then leads to your folder. If Downloads already has a "${name}", rename or move that one first.`;
    linkSwitch.replaceChildren(toggleRow('Save through this link', 'Turn it on after running the command. It can\'t be used together with the last folder option.', folderLink, on => {
      saveFolderSettings({ folderLink: on, ...(on && { saveMenu: false }) });
      redraw();
    }));
  }
  const linkHelp = el('details', { class: 'guc-details', open: Boolean(settings.linkTarget) },
    el('summary', {}, 'Save to your own folder with a link'),
    el('div', { class: 'guc-stack' },
      el('p', {}, 'Browsers only let extensions save inside Downloads. A folder link gets around that: you run one command once, and every file lands in the folder you name here.'),
      target, steps,
      el('a', { href: `${REPO_URL}/blob/main/docs/user-guide.md#save-outside-downloads`, target: '_blank', rel: 'noopener' }, 'How this works')));

  const body = el('div');
  const menuRow = el('div');
  const drawMenuRow = () => menuRow.replaceChildren(toggleRow('Start in the last folder I used',
    'The browser\'s save menu opens there with the file name filled in. Turn on "Ask where to save each file" in your browser first. It can\'t be used together with a folder link.',
    getFolderSettings().saveMenu, on => {
      saveFolderSettings({ saveMenu: on, ...(on && { folderLink: false }) });
      redraw();
    }));
  const sortRow = toggleRow('Sort files into folders', '', settings.enabled, folder('enabled', redraw));
  function redraw() {
    const now = getFolderSettings();
    drawPlace();
    drawLayers();
    drawLink();
    drawMenuRow();
    updatePreview();
    menuRow.hidden = linkHelp.hidden = Boolean(saveFolder);
    sortRow.hidden = usesMenu() || now.folderLink;
    body.hidden = usesMenu() || !now.enabled;
  }
  body.append(place, layers);
  redraw();
  return [
    el('div', { class: 'guc-preview-path' }, el('small', {}, 'A file will be saved as'), preview),
    menuRow,
    linkHelp,
    sortRow,
    body
  ];
}

const saveFolderSettings = changes => Object.entries(changes).forEach(([name, value]) => saveSetting(KEYS.folders, name, value));

// --- Course folders the student already has ---
let ownFolders = []; // folders seen in the last search, suggested while typing

function ownFolderControls(course, updatePreview, redraw) {
  const settings = getFolderSettings();
  const known = Object.values(readStore(KEYS.courses));
  const shown = known.filter(entry => isCurrent(entry) || settings.coursePaths[courseKey(entry)]);
  if (course && !shown.some(entry => courseKey(entry) === courseKey(course))) shown.unshift(course);
  const setPath = entry => value => {
    const paths = { ...getFolderSettings().coursePaths, [courseKey(entry)]: value.trim().replaceAll('\\', '/') };
    if (!value.trim()) delete paths[courseKey(entry)];
    saveSetting(KEYS.folders, 'coursePaths', paths);
    updatePreview();
  };
  return [
    el('div', { class: 'guc-row' },
      el('span', { class: 'guc-row-text' }, 'My course folders', el('small', {}, 'Pick your folder once, and each course is saved in the folder you already have for it')),
      button('Find them', { icon: 'folder', onclick: () => pickFiles(files => findCourseFolders(files, redraw)) })),
    el('datalist', { id: 'guc-own-folders' }, ownFolders.map(path => el('option', { value: path }))),
    el('div', { class: 'guc-nested' }, shown.map(entry => textRow(entry.name, entry.code, settings.coursePaths[courseKey(entry)] || '', setPath(entry), {
      placeholder: coursePath(entry, settings, false), list: 'guc-own-folders', 'aria-label': `Folder for ${entry.name}`
    })))
  ];
}

async function findCourseFolders(files, redraw) {
  const settings = getFolderSettings();
  const root = files[0]?.webkitRelativePath.split('/')[0] || '';
  const expected = saveFolder ? saveFolder.name : linkFolderName(settings.linkTarget);
  if (root.toLowerCase() !== expected.toLowerCase()) {
    notify({ tone: 'error', title: 'That is a different folder', message: `Pick "${expected}" itself, the folder your files are saved in. You picked "${root}".` });
    return;
  }
  const inside = file => file.webkitRelativePath.slice(root.length + 1);
  const courses = Object.values(readStore(KEYS.courses));
  await runPageWork('Looking for your course folders', async (report, signal) => {
    ownFolders = foldersOf([...files].map(inside));
    const { sure: paths, likely } = matchCourseFolders(courses, ownFolders);
    // The files inside say more than a short name does, and also find folders named after something else
    const missing = courses.filter(entry => isCurrent(entry) && !paths[courseKey(entry)]);
    if (missing.length) {
      report('Comparing file sizes for folders with other names.', 0.3);
      const items = missing.flatMap(itemsFromStore);
      await getSizes(items.map(item => item.url));
      signal.throwIfAborted();
      const local = [...files].map(file => ({ name: file.name, size: file.size, path: inside(file) }));
      const matches = matchLocalFiles(items, local, readStore(KEYS.sizes));
      missing.forEach(entry => {
        const shared = sharedFolder(matches.filter(({ item }) => item.course.id === entry.id).map(match => match.path), Object.values(paths));
        if (shared) paths[courseKey(entry)] = shared;
      });
    }
    const guessed = courses.filter(entry => !paths[courseKey(entry)] && likely[courseKey(entry)]);
    guessed.forEach(entry => { paths[courseKey(entry)] = likely[courseKey(entry)]; });
    // A folder the student typed or corrected stays, as long as it is still there
    const kept = Object.fromEntries(Object.entries(settings.coursePaths).filter(([key, path]) => !paths[key] || ownFolders.includes(path)));
    const coursePaths = { ...paths, ...kept };
    saveFolderSettings({ coursePaths, ...learnLayout(courses, coursePaths, settings) });
    redraw();
    const current = courses.filter(isCurrent);
    const left = current.filter(entry => !coursePaths[courseKey(entry)]);
    return {
      title: `${current.length - left.length} of ${plural(current.length, 'course')} matched to your folders`,
      message: [
        guessed.length && `Matched by a similar name, so check them in the list: ${guessed.map(entry => entry.name).join(', ')}.`,
        left.length && `These get a new folder unless you name one: ${left.map(entry => entry.name).join(', ')}.`
      ].filter(Boolean).join(' ') || 'New files go straight into them.'
    };
  });
}

// --- Files already on the computer ---
async function findOwnFiles(files) {
  const local = [...files].map(file => ({ name: file.name, size: file.size, path: file.webkitRelativePath || file.name }));
  const history = getHistory();
  const items = Object.values(readStore(KEYS.courses)).flatMap(itemsFromStore).filter(item => !history[item.url]);
  if (!items.length) {
    notify({ title: 'No files left to look for', message: 'Every file the extension knows about is already marked. Open the CMS home page first if you haven\'t yet.' });
    return;
  }
  await runPageWork('Looking for your files', async (report, signal) => {
    report(`Comparing ${plural(local.length, 'file')} on your computer with ${items.length} on the CMS.`, 0.1);
    const urls = items.map(item => item.url);
    for (let i = 0; i < urls.length; i += 30) {
      signal.throwIfAborted();
      await getSizes(urls.slice(i, i + 30));
      report('Reading file sizes from the CMS.', (i + 30) / urls.length);
    }
    signal.throwIfAborted();
    const matches = matchLocalFiles(items, local, readStore(KEYS.sizes));
    if (matches.length) {
      const paths = new Map(matches.map(match => [match.item, match.path]));
      changeHistory(`${plural(matches.length, 'file')} found in your folder`, 'They are marked "In your folder".',
        () => markItems([...paths.keys()], 'folder', item => ({ path: paths.get(item) })));
    }
    return { title: 'Search finished', message: matches.length ? `${matches.length} of ${items.length} files matched.` : 'None of your files matched. Matching needs the same size and name.' };
  });
}

function pickFiles(use) {
  const input = el('input', { type: 'file', webkitdirectory: true, multiple: true });
  input.addEventListener('change', () => use(input.files));
  input.click();
}

// --- Backup ---
function exportBackup() {
  const { update, sizes, ...kept } = KEYS;
  const data = Object.fromEntries(Object.values(kept).map(key => [key, readStore(key, null)]).filter(([, value]) => value));
  const link = el('a', {
    href: URL.createObjectURL(new Blob([JSON.stringify({ app: 'guc-cms-downloader', version: extensionVersion, data }, null, 2)], { type: 'application/json' })),
    download: `guc-cms-backup-${new Date().toISOString().slice(0, 10)}.json`
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function readBackup(text) {
  const backup = JSON.parse(text);
  if (backup.app !== 'guc-cms-downloader' || !isPlainObject(backup.data)) throw new Error('This is not a backup from this extension.');
  const allowed = new Set(Object.values(KEYS));
  const data = Object.fromEntries(Object.entries(backup.data).filter(([key, value]) => allowed.has(key) && isPlainObject(value)));
  // A backup file could have been edited, so only keep courses whose files are on the CMS
  const courses = data[KEYS.courses];
  if (courses) {
    data[KEYS.courses] = Object.fromEntries(Object.entries(courses).filter(([, course]) => isPlainObject(course.files) && Array.isArray(course.texts) &&
      Object.values(course.files).every(file => typeof file.u === 'string' && file.u.startsWith('https://cms.guc.edu.eg/'))));
  }
  return data;
}

async function importBackup(file) {
  try {
    const data = readBackup(await file.text());
    const count = Object.keys(data[KEYS.history] || {}).length;
    if (!await confirmDialog('Restore this backup?', `It has ${plural(count, 'downloaded file')}. Its history and notes are added to yours, and its settings replace yours.`, 'Restore')) return;
    Object.entries(data).forEach(([key, value]) => {
      const merge = [KEYS.history, KEYS.notes, KEYS.courses].includes(key);
      writeStore(key, merge ? { ...value, ...readStore(key) } : value);
    });
    location.reload();
  } catch (err) {
    notify({ tone: 'error', title: "Couldn't restore the backup", message: err instanceof SyntaxError ? 'The file is not valid JSON.' : err.message });
  }
}

// --- Window ---
function newFilesControls() {
  const settings = getGeneralSettings();
  const courses = Object.values(readStore(KEYS.courses)).filter(course => isCurrent(course));
  const perCourse = el('div', { class: 'guc-nested', hidden: !settings.autoDownload }, courses.map(course =>
    toggleRow(course.name, course.code, !settings.autoDownloadSkip[course.id], on => {
      const skip = { ...getGeneralSettings().autoDownloadSkip };
      if (on) delete skip[course.id]; else skip[course.id] = true;
      general('autoDownloadSkip')(skip);
    })));
  return [
    section('Checking',
      option('autoCheckCourses', 'Check all courses on the home page', 'In the background, once an hour at most'),
      option('highlightNew', 'Highlight what changed since my last visit', 'New and changed files, and new parts of announcements'),
      toggleRow('Desktop notifications', 'When a check finds something new', settings.desktopNotices, async (on, input) => {
        if (on && await Notification.requestPermission() !== 'granted') {
          input.checked = false;
          notify({ tone: 'error', title: 'Notifications are blocked', message: 'Allow them for cms.guc.edu.eg in your browser\'s site settings.' });
          return;
        }
        general('desktopNotices')(on);
      })),
    section('Automatic downloads',
      option('autoDownload', 'Download new files automatically', 'When a check finds files that weren\'t there before', on => { perCourse.hidden = !on; }),
      perCourse)
  ];
}

function downloadControls() {
  const settings = getGeneralSettings();
  return [
    section('Files',
      selectRow('If a file already exists', '', { uniquify: 'Keep both', overwrite: 'Replace it', prompt: 'Ask me' }, settings.conflictAction, general('conflictAction')),
      selectRow('When a lecturer replaces a file', saveFolder ? '' : 'Moving to "Old versions" needs a chosen folder',
        { keep: 'Keep both', replace: 'Replace mine', ...(saveFolder ? { archive: 'Move mine to "Old versions"' } : {}) },
        !saveFolder && settings.replacedFiles === 'archive' ? 'keep' : settings.replacedFiles, general('replacedFiles')),
      option('fixFileTypes', 'Fix wrong file types', 'Saves web pages uploaded as .pdf with the .html ending'),
      textRow('File name', '{title} {week} {category} {code}', getFolderSettings().filenamePattern, folder('filenamePattern'), { placeholder: '{title}' }),
      selectRow('Pause between files', '', { 100: '0.1 seconds', 350: '0.35 seconds', 750: '0.75 seconds', 1500: '1.5 seconds' }, String(settings.downloadDelayMs), value => general('downloadDelayMs')(Number(value)))),
    section('Marks',
      option('autoMarkDownloaded', 'Mark files once they finish downloading'),
      el('div', { class: 'guc-row' },
        el('span', { class: 'guc-row-text' }, 'Files you already have', el('small', {}, 'Pick your course folder. Files are only compared by name and size, never uploaded.')),
        button('Find them', { icon: 'folder', onclick: () => pickFiles(findOwnFiles) })))
  ];
}

function pageControls() {
  return [section('On the page',
    selectRow('Files shown first', '', { all: 'All files', todo: 'Not downloaded' }, getGeneralSettings().defaultView === 'all' ? 'all' : 'todo', general('defaultView')),
    option('rememberFilters', 'Remember filters for each course'),
    option('sidebarNames', 'Full course names in the sidebar', 'With the number of new files'),
    option('hideCourseTable', 'Hide the CMS course table', 'The overview above it shows the same courses'),
    option('shortcuts', 'Keyboard shortcuts', 'Press ? on a course page to see them'),
    option('showToasts', 'Show notices', 'Errors are always shown'))];
}

function backupControls() {
  const file = el('input', { type: 'file', accept: '.json', hidden: true, onchange: event => { importBackup(event.target.files[0]); event.target.value = ''; } });
  return [
    section('',
      el('div', { class: 'guc-row' }, el('span', { class: 'guc-row-text' }, 'Export', el('small', {}, 'History, notes, pins and settings in one file')), button('Export', { onclick: exportBackup })),
      el('div', { class: 'guc-row' }, el('span', { class: 'guc-row-text' }, 'Import', el('small', {}, 'From a file you exported before')), button('Import', { onclick: () => file.click() }), file),
      el('div', { class: 'guc-row' }, el('span', { class: 'guc-row-text' }, 'Clear download history', el('small', {}, 'Your files stay where they are')),
        button('Clear', { kind: 'is-danger', onclick: () => changeHistory('History cleared', 'Every file counts as not downloaded.', () => writeStore(KEYS.history, {})) })))
  ];
}

function aboutControls() {
  return [
    section('',
      el('div', { class: 'guc-row' }, el('span', { class: 'guc-row-text' }, `Version ${extensionVersion}`, el('small', { id: 'guc-update-state' }, isFirefox ? 'Firefox updates it by itself' : '')),
        el('a', { class: 'guc-btn', href: `${REPO_URL}/releases`, target: '_blank', rel: 'noopener' }, 'Releases')),
      option('checkForUpdates', 'Tell me about new versions', 'Asks GitHub at most every 6 hours')),
    isFirefox ? '' : section('Updating',
      el('p', {}, 'This browser can\'t update an extension that isn\'t from its store, but the extension folder has an updater. Run ',
        el('code', {}, onWindows ? 'update.cmd' : 'update.sh'), ' there to get the latest release from GitHub. It can also set itself up to do that every day. The extension notices the new files and restarts itself.')),
    section('Links',
      el('p', { class: 'guc-links' },
        el('a', { href: `${REPO_URL}/blob/main/docs/user-guide.md`, target: '_blank', rel: 'noopener' }, 'User guide'),
        el('a', { href: `${REPO_URL}/issues`, target: '_blank', rel: 'noopener' }, 'Report a problem'),
        el('a', { href: REPO_URL, target: '_blank', rel: 'noopener' }, 'Source code')))
  ];
}

async function openSettings(tab = 'folders', course = window.gucCourse) {
  await saveFolderReady;
  const tabs = {
    folders: ['Folders', () => folderControls(course)],
    downloads: ['Downloads', downloadControls],
    updates: ['New files', newFilesControls],
    appearance: ['Appearance', appearanceControls],
    page: ['Page', pageControls],
    backup: ['Backup', backupControls],
    about: ['About', aboutControls]
  };
  const panel = el('div', { class: 'guc-tab-panel', role: 'tabpanel', tabindex: 0 });
  const list = el('nav', { class: 'guc-tabs', role: 'tablist', 'aria-orientation': 'vertical' }, Object.entries(tabs).map(([key, [name]]) =>
    el('button', { type: 'button', role: 'tab', 'data-key': key, onclick: () => show(key) }, name)));
  const show = key => {
    list.querySelectorAll('button').forEach(node => node.setAttribute('aria-selected', node.dataset.key === key));
    panel.replaceChildren(...tabs[key][1]().filter(Boolean));
    panel.scrollTop = 0;
  };
  show(tab);
  await openDialog({ title: 'Settings', wide: true, body: [list, panel] });
  settingsChanged();
}
