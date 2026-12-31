// Shared logic: settings, history, names, folders and reading course pages.
// Content scripts on a page share one scope, so the other files use these directly.

const browserAPI = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;
const extensionVersion = browserAPI.runtime.getManifest().version;
// Only Firefox extension pages have moz-extension addresses
const isFirefox = browserAPI.runtime.getURL('').startsWith('moz-extension:');
const REPO_URL = 'https://github.com/Sirye8/guc-cms-downloader';

// --- Storage ---
// Everything lives in the CMS site's localStorage. Bump a key's version when its shape changes.
const KEYS = {
  history: 'guc_cms_downloaded_items_v2',
  folders: 'guc_cms_folder_settings_v3',
  general: 'guc_cms_general_settings_v1',
  theme: 'guc_cms_theme_v1',
  filters: 'guc_cms_view_filters_v1',
  courses: 'guc_cms_courses_v1',
  notes: 'guc_cms_notes_v1',
  sizes: 'guc_cms_sizes_v1',
  update: 'guc_cms_update_check_v1'
};

function readStore(key, fallback = {}) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.error('GUC CMS Downloader: could not save', key, err);
    return false;
  }
}

// --- Settings ---
const FOLDER_DEFAULTS = {
  enabled: true,
  mainFolder: 'GUC CMS',
  includeSeason: true,
  seasonNames: {}, // "Winter 2026" -> "Semester 3"
  courseFormat: 'brackets', // 'brackets' (CODE) Name | 'dash' CODE - Name | 'name' Name
  subjectMappings: {}, // course code -> custom folder name
  includeCategoryFolders: false,
  includeWeekFolders: false,
  weekFormat: 'week_and_date', // 'week_and_date' | 'week_only' | 'date_only'
  filenamePattern: '{title}',
  linkTarget: '', // the folder a link in Downloads leads to
  folderLink: false, // save through that link. Never on together with saveMenu.
  coursePaths: {}, // course code -> its folder inside the student's own folder
  saveMenu: false // let the browser's save menu open on the last folder used
};

function getFolderSettings() {
  const saved = readStore(KEYS.folders, null);
  if (!saved) return structuredClone(FOLDER_DEFAULTS);
  // Settings saved before 4.0 keep the folder layout they were made with
  const before4 = 'courseFormat' in saved ? {} : { includeSeason: false, courseFormat: 'dash' };
  const settings = { ...structuredClone(FOLDER_DEFAULTS), ...before4, ...saved };
  settings.folderLink = settings.folderLink && Boolean(linkFolderName(settings.linkTarget));
  if (settings.folderLink) Object.assign(settings, { enabled: true, saveMenu: false });
  return settings;
}

const GENERAL_DEFAULTS = {
  downloadDelayMs: 350,
  conflictAction: 'uniquify', // 'uniquify' | 'overwrite' | 'prompt'
  replacedFiles: 'keep', // 'keep' | 'replace' | 'archive' (archive needs a picked folder)
  fixFileTypes: true,
  autoMarkDownloaded: true,
  highlightSelectedCards: true,
  highlightNew: true,
  showToasts: true,
  defaultView: 'all', // 'all' | 'todo'
  rememberFilters: true,
  shortcuts: true,
  sidebarNames: true,
  hideCourseTable: true,
  autoCheckCourses: true,
  desktopNotices: false,
  autoDownload: false,
  autoDownloadSkip: {}, // course id -> true
  checkForUpdates: true
};

function getGeneralSettings() {
  return { ...structuredClone(GENERAL_DEFAULTS), ...readStore(KEYS.general) };
}

function saveSetting(key, name, value) {
  const current = key === KEYS.folders ? getFolderSettings() : key === KEYS.general ? getGeneralSettings() : readStore(key);
  current[name] = value;
  writeStore(key, current);
}

// --- Download history ---
// url -> { downloadedAt, filename, source, cid, path }
// source: 'extension' | 'folder' (found in the student's own folder) | 'manual'. Older entries have none.
function getHistory() {
  return readStore(KEYS.history);
}

function markItems(items, source, extra = () => ({})) {
  const history = getHistory();
  items.forEach(item => {
    history[item.url] = { downloadedAt: Date.now(), filename: item.filename, source, cid: item.cid, ...extra(item) };
  });
  writeStore(KEYS.history, history);
}

function unmarkItems(items) {
  const history = getHistory();
  items.forEach(item => delete history[item.url]);
  writeStore(KEYS.history, history);
}

const SOURCE_LABELS = {
  extension: 'Downloaded',
  folder: 'In your folder',
  manual: 'Marked by you'
};

function describeSource(entry) {
  const when = entry.downloadedAt ? new Date(entry.downloadedAt).toLocaleDateString() : '';
  if (entry.source === 'folder') return `Found in your folder on ${when}: ${entry.path}`;
  if (entry.source === 'manual') return `You marked this as downloaded on ${when}`;
  return `Downloaded with this extension${when ? ` on ${when}` : ''}`;
}

// --- Names ---
function sanitizeFilename(name) {
  if (!name) return "";
  return name
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizePath(pathStr) {
  if (!pathStr) return "";
  return pathStr
    .split('/')
    // Browsers reject folder names that start or end with a dot, including ".."
    .map(segment => segment.replace(/[<>:"/\\|?*]/g, '_').replace(/^[.\s]+|[.\s]+$/g, ''))
    .filter(Boolean)
    .join('/');
}

function cleanTitle(rawTitle) {
  if (!rawTitle) return "Content";

  // 1. Remove leading numbering (e.g., "1 - ", "02. ", "3: ") but keep decimals like "2.5"
  let title = rawTitle.replace(/^\d+\s*(?:[-:)]|\.(?!\d))\s*/, '').trim();

  // 2. Replace unicode replacement char or funky dashes/colons/pipes
  title = title
    .replace(/[\uFFFD\u0096\u0097\u2013\u2014]/g, ' - ')
    .replace(/\s*:\s*/g, ' - ')
    .replace(/\s*;\s*/g, ' - ')
    .replace(/\s*\|\s*/g, ' - ')
    .replace(/\s*_\s*/g, ' - ');

  // 3. Separate words glued to digits (e.g., "Lecture5" -> "Lecture 5", "Sheet1" -> "Sheet 1")
  title = title.replace(/\b(Lecture|Lectures|Tutorial|Tutorials|Sheet|Sheets|Lab|Labs|Quiz|Quizzes|Assignment|Assignments|Example|Project|Exam)(\d+)/gi, '$1 $2');

  // Treat a hyphen right after an item number as a separator ("Lecture 5-Example" -> "Lecture 5 - Example")
  title = title.replace(/\b((?:Lecture|Tutorial|Sheet|Lab|Quiz|Assignment|Example|Project|Exam)s?\s+\d+)-(?=[A-Za-z])/gi, '$1 - ');

  // 4. Fix numbers glued together with ampersand like "9&10" -> "9 & 10"
  title = title.replace(/(\d+)&(\d+)/g, '$1 & $2');

  // 5. Expand PascalCase like "Example1DetailedSolution", leaving "2nd", "3D", "MySQL" and "WiFi" alone
  title = title.replace(/\S+/g, word => /JavaScript|TypeScript|PowerPoint|PowerShell/.test(word)
    ? word
    : word.replace(/([a-z]{3})(?=[A-Z][a-z]{2})/g, '$1 '));
  title = title.replace(/(\d)(?=[A-Z][a-z]{2})/g, '$1 ');

  // 6. Normalize spaced hyphens (leave intra-word hyphens like In-lab and "LLR- and SNR-Based" untouched)
  title = title.replace(/\s*-{2,}\s*|\s+-\s*|\s*-\s+(?!(?:and|or)\b)/g, ' - ');
  title = title.replace(/(?:\s+-)+\s+/g, ' - ');

  // 7. Clean up multiple spaces
  title = title.replace(/\s+/g, ' ').trim();

  return title.replace(/^[-\s._]+|[-\s._]+$/g, '');
}

function generateCleanFilename(rawTitle, itemType, downloadUrl) {
  let baseTitle = cleanTitle(rawTitle);
  if (!baseTitle) baseTitle = "Document";

  const urlPath = (downloadUrl || "").split('?')[0];
  const lastSlash = urlPath.lastIndexOf('/');
  const serverFilename = lastSlash !== -1 ? urlPath.substring(lastSlash + 1) : urlPath;
  const lastDot = serverFilename.lastIndexOf('.');

  let extension = lastDot !== -1 ? serverFilename.substring(lastDot).toLowerCase() : "";

  // Fallbacks if no valid extension
  const isRealExtension = /^\.(?=.*[a-z])[a-z0-9]{1,10}$/.test(extension) && extension !== ".file";
  if (!isRealExtension) {
    const it = (itemType || "").toLowerCase();
    const bt = baseTitle.toLowerCase();
    if (it.includes('project') || it.includes('assignment') || it.includes('sheet') || it.includes('exercise')) {
      extension = ".pdf";
    } else if (it.includes('lecture') || it.includes('tutorial')) {
      if (urlPath.toLowerCase().includes('.pptx')) extension = ".pptx";
      else if (urlPath.toLowerCase().includes('.ppt')) extension = ".ppt";
      else extension = ".pdf";
    } else {
      extension = ".pdf";
    }
  }

  const sanitized = sanitizeFilename(baseTitle);
  const maxBaseLen = 200 - extension.length;
  const finalBase = sanitized.length > maxBaseLen ? sanitized.substring(0, maxBaseLen).trim() : sanitized;

  return `${finalBase}${extension}`;
}

function getAbsoluteUrl(hrefOrDataUrl) {
  if (!hrefOrDataUrl) return null;
  if (hrefOrDataUrl.startsWith('http://') || hrefOrDataUrl.startsWith('https://')) {
    return hrefOrDataUrl;
  }
  if (hrefOrDataUrl.startsWith('/')) {
    return `https://cms.guc.edu.eg${hrefOrDataUrl}`;
  }
  return `https://cms.guc.edu.eg/${hrefOrDataUrl}`;
}

// --- Categories ---
const CATEGORIES = ['Lectures', 'Tutorials', 'Labs & Quizzes', 'Sheets & Exercises', 'Solutions', 'Assignments', 'Projects', 'Videos', 'Other'];

function isSolutionItem(title, itemType) {
  const t = (title || "").toLowerCase();
  const it = (itemType || "").toLowerCase();

  // If itemType explicitly indicates a solution or model answer
  if (
    it.includes('solution') ||
    it.includes('model answer') ||
    it.includes('quiz solution') ||
    it.includes('exam solution')
  ) {
    return true;
  }

  // Strip academic topic occurrences of "solution" (e.g. "graphical solution", "numerical solution")
  // These represent subjects being taught rather than answer keys or model answers
  const topicalPattern = /\b(graphical|numerical|analytical|solid|buffer|feasible|basic|optimal|approximate|exact|closed[-\s]?form|general|particular|aqueous|chemical)\s+solutions?\b|\bsolution\s+spaces?\b/gi;
  const tClean = t.replace(topicalPattern, '');

  return (
    tClean.includes('model answer') ||
    tClean.includes('detailedsolution') ||
    /\b(solutions?|solved)\b/.test(tClean)
  );
}

function classifyItemCategory(title, itemType) {
  const t = (title || "").toLowerCase();
  const it = (itemType || "").toLowerCase();

  // Whole words only, so "syllabus" or "available" don't count as labs
  const mentionsLab = /\blabs?\b/.test(t);
  const isInLab = /\bin[-\s]lab\b/.test(t) && !it.includes('lab');

  // 1. Solution (takes precedence over sheet, lecture, or quiz)
  if (isSolutionItem(t, it)) {
    return "Solutions";
  }

  // 2. Projects (explicitly separated from Assignments)
  if (it.includes('project') || /\bprojects?\b/.test(t)) {
    return "Projects";
  }

  // 3. Assignments
  if ((it.includes('assignment') || t.includes('assignment') || isInLab) &&
      !t.startsWith('lecture') && !t.startsWith('tutorial')) {
    return "Assignments";
  }

  // 4. Lectures
  if ((it.includes('lecture') || t.startsWith('lecture') || t.startsWith('lectures')) &&
      !mentionsLab && !t.includes('tutorial')) {
    return "Lectures";
  }

  // 5. Tutorials
  if (it.includes('tutorial') || t.startsWith('tutorial') || /\btut\b/.test(t)) {
    return "Tutorials";
  }

  // 6. Labs & Quizzes
  if (it.includes('lab') || mentionsLab || t.includes('quiz') || t.includes('vm installation')) {
    return "Labs & Quizzes";
  }

  // 7. Sheets & Exercises
  if (/\b(?:work)?sheets?\b/.test(t) || it.includes('sheet') || it.includes('exercise') || t.includes('exercise')) {
    return "Sheets & Exercises";
  }

  // 8. Other (research papers, workload distributions, schedules, etc.)
  return "Other";
}

// --- Reading a course page ---
// Works on the open page and on course pages fetched in the background.
const PAGE_ID = 'ContentPlaceHolderright_ContentPlaceHoldercontent_';

function parseCourseName(text) {
  const raw = (text || '').trim();
  const match = raw.match(/\(\|([A-Z0-9]+)\|\)\s*(.+?)\s*(?:\(\d+\))?$/i);
  return match
    ? { code: match[1], name: match[2] }
    : { code: '', name: raw.replace(/[()|]/g, '').trim() || 'Course' };
}

function getWeekDateText(weekBlock) {
  const weekHeader = weekBlock.querySelector('.guc-week-original') || weekBlock.querySelector('div.card-header h2.text-big');
  return weekHeader ? weekHeader.textContent.trim().replace(/^Week:\s*/i, '').trim() : "";
}

// Week 1 is the oldest week. The CMS lists the newest week first, so number by date,
// or count up from the bottom of the page if a date can't be read.
function getWeekNumbers(weekBlocks) {
  const blocks = Array.from(weekBlocks);
  const times = blocks.map(block => {
    const match = getWeekDateText(block).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return match ? Date.UTC(+match[1], +match[2] - 1, +match[3]) : NaN;
  });
  const order = blocks.map((_, index) => index).reverse();
  if (!times.some(Number.isNaN)) order.sort((a, b) => times[a] - times[b]);

  const numbers = [];
  order.forEach((blockIndex, position) => { numbers[blockIndex] = position + 1; });
  return numbers;
}

const isHidden = element => !element || element.style.display === 'none';

function parseItem(card, week, course) {
  const titleDiv = card.querySelector('div[id^="content"]');
  if (!titleDiv) return null;
  const link = card.querySelector('a[id="download"]');
  const videoButton = card.querySelector('input.vodbutton');
  const strong = titleDiv.querySelector('strong');
  const rawTitle = (strong || titleDiv).textContent.trim();
  // The page is read again when weeks are added, so leave out the badges added to the title before
  const ownText = [...titleDiv.childNodes].filter(node => !node.classList?.contains('guc-ui')).map(node => node.textContent).join('');
  const itemType = (ownText.replace(rawTitle, '').match(/\(([^)]+)\)\s*$/)?.[1] || '').toLowerCase().trim();

  const isVideo = itemType.includes('vod') || (!isHidden(videoButton) && (!link || isHidden(link)));
  const url = getAbsoluteUrl(isVideo ? videoButton?.dataset.url : link?.getAttribute('href'));
  if (!url) return null;

  return {
    cid: titleDiv.id.replace('content', ''),
    rawTitle,
    title: cleanTitle(rawTitle) || 'Document',
    itemType,
    category: isVideo ? 'Videos' : classifyItemCategory(cleanTitle(rawTitle).toLowerCase(), itemType),
    isVideo,
    streamUrl: isVideo && videoButton.id ? `https://player.dacast.com/js/player.js?contentId=${encodeURIComponent(videoButton.id)}` : '',
    url,
    filename: generateCleanFilename(rawTitle, itemType, url),
    weekNumber: week.number,
    weekDate: week.date,
    course,
    element: card
  };
}

function parseCourse(doc, params) {
  const courseLabel = doc.getElementById(PAGE_ID + 'LabelCourseName');
  const { code, name } = parseCourseName(courseLabel?.dataset.gucText || courseLabel?.textContent);
  const course = {
    id: params.get('id') || doc.getElementById('HiddenFieldcourseid')?.value || '',
    sid: params.get('sid') || doc.getElementById('HiddenFieldseasonid')?.value || '',
    code,
    name,
    season: doc.getElementById(PAGE_ID + 'LabelseasonName')?.textContent.trim() || ''
  };

  const blocks = [...doc.querySelectorAll('div.card.weeksdata')];
  const numbers = getWeekNumbers(blocks);
  const weeks = blocks.map((element, i) => {
    const week = { number: numbers[i], date: getWeekDateText(element), element, texts: [], items: [] };
    element.querySelectorAll('.p-3 > div').forEach(section => {
      const text = section.querySelector('p.p2');
      if (text && !isHidden(section) && text.textContent.trim()) {
        week.texts.push({ label: section.querySelector('strong')?.textContent.trim() || '', element: text });
      }
    });
    week.items = [...element.querySelectorAll('.card.mb-4')].map(card => parseItem(card, week, course)).filter(Boolean);
    return week;
  });

  const items = weeks.flatMap(week => week.items);
  assignOverwriteFilenames(items);
  return { ...course, weeks, items, announcement: doc.getElementById(PAGE_ID + 'desc') };
}

// Different files in a course can end up with the same clean name. In overwrite mode they would
// replace each other, so give later ones a fixed "(2)" name. Oldest first keeps names stable.
function assignOverwriteFilenames(items) {
  const usedNames = new Set(items.map(it => it.filename.toLowerCase()));
  const urlByName = new Map();
  [...items].sort((a, b) => a.weekNumber - b.weekNumber).forEach(item => {
    const key = item.filename.toLowerCase();
    item.overwriteFilename = item.filename;
    if (!urlByName.has(key)) {
      urlByName.set(key, item.url);
    } else if (urlByName.get(key) !== item.url) {
      const dot = item.filename.lastIndexOf('.');
      let n = 2;
      let candidate;
      do {
        candidate = `${item.filename.slice(0, dot)} (${n++})${item.filename.slice(dot)}`;
      } while (usedNames.has(candidate.toLowerCase()));
      usedNames.add(candidate.toLowerCase());
      item.overwriteFilename = candidate;
    }
  });
}

function courseUrl(course) {
  return `/apps/student/CourseViewStn.aspx?id=${course.id}&sid=${course.sid}`;
}

async function fetchCourse(course) {
  const response = await fetch(courseUrl(course), { credentials: 'include' });
  if (!response.ok) throw new Error(`The CMS answered with error ${response.status}.`);
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  if (!doc.getElementById(PAGE_ID + 'LabelCourseName')) throw new Error('The CMS did not return the course page.');
  return parseCourse(doc, new URLSearchParams({ id: course.id, sid: course.sid }));
}

// --- What changed since the last visit ---
// Text pieces of the announcement and week descriptions, outermost element per piece
function textBlocks(course) {
  const roots = [course.announcement, ...course.weeks.flatMap(week => week.texts.map(text => text.element))].filter(Boolean);
  return roots.flatMap(root => {
    const parts = [...root.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, tr, blockquote')]
      .filter(element => !element.parentElement.closest('p, li, tr, blockquote'));
    return (parts.length ? parts : [root])
      .map(element => ({ element, text: element.textContent.replace(/\s+/g, ' ').trim() }))
      .filter(block => block.text && !/^[-_=*\s]+$/.test(block.text));
  });
}

function summarizeCourse(course) {
  const files = {};
  course.items.forEach(item => {
    files[item.cid] = { u: item.url, t: item.title, c: item.category, w: item.weekNumber, d: item.weekDate, f: item.filename };
  });
  return { files, texts: textBlocks(course).map(block => block.text) };
}

// seen: what the student last saw. Null on the first visit, when nothing counts as new.
function compareCourse(current, seen) {
  const result = { added: new Set(), changed: new Set(), texts: new Set() };
  if (!seen) return result;
  Object.entries(current.files).forEach(([cid, file]) => {
    if (!seen.files[cid]) result.added.add(cid);
    else if (seen.files[cid] !== file.u) result.changed.add(cid);
  });
  const seenTexts = new Set(seen.texts);
  current.texts.forEach(text => { if (!seenTexts.has(text)) result.texts.add(text); });
  return result;
}

const toSeen = summary => ({
  files: Object.fromEntries(Object.entries(summary.files).map(([cid, file]) => [cid, file.u])),
  texts: summary.texts
});

const VISIT_GAP_MS = 30 * 60 * 1000;

// Saves what is on the page now. With isVisit, returns what is new compared to the previous visit.
// Reloading within half an hour is the same visit, so highlights don't vanish on refresh.
function recordCourse(course, isVisit) {
  const courses = readStore(KEYS.courses);
  const previous = courses[course.id] || {};
  const summary = summarizeCourse(course);
  const entry = {
    ...previous,
    id: course.id, sid: course.sid, code: course.code, name: course.name, season: course.season,
    checkedAt: Date.now(),
    ...summary
  };
  if (isVisit) {
    if (!previous.visitedAt || Date.now() - previous.visitedAt > VISIT_GAP_MS) entry.baseline = previous.seen || null;
    entry.seen = toSeen(summary);
    entry.visitedAt = Date.now();
  } else if (!previous.seen) {
    entry.seen = toSeen(summary); // first time we hear of this course
  }
  courses[course.id] = entry;
  writeStore(KEYS.courses, courses);
  return compareCourse(summary, isVisit ? entry.baseline : entry.seen);
}

// --- Folders ---
const courseKey = course => course.code || course.name;

// The link in Downloads has the name of the folder it leads to
const linkFolderName = target => sanitizePath((target.trim().split(/[\\/]/).filter(Boolean).pop() || '').replace(/:$/, ''));

function courseFolderName(course, settings) {
  const custom = settings.subjectMappings[courseKey(course)];
  if (custom) return custom;
  if (!course.code || settings.courseFormat === 'name') return course.name;
  return settings.courseFormat === 'dash' ? `${course.code} - ${course.name}` : `(${course.code}) ${course.name}`;
}

const cleanFolder = name => sanitizePath(sanitizeFilename(name));

function weekFolderName(item, format) {
  if (format === 'date_only' && item.weekDate) return item.weekDate;
  return format === 'week_only' || !item.weekDate ? `Week ${item.weekNumber}` : `Week ${item.weekNumber} (${item.weekDate})`;
}

// Where a course goes inside the main folder. Its own path only counts in the student's own folder.
function coursePath(course, settings, inOwnFolder) {
  const own = inOwnFolder && sanitizePath(settings.coursePaths[courseKey(course)]);
  return own || [
    settings.includeSeason ? sanitizePath(settings.seasonNames[course.season] || course.season) : '',
    cleanFolder(courseFolderName(course, settings))
  ].filter(Boolean).join('/');
}

// Folders above the files of a course. A picked folder already is the main folder.
function courseFolders(course, settings, hasPickedFolder) {
  if (!settings.enabled) return [];
  const main = settings.folderLink ? linkFolderName(settings.linkTarget) : sanitizePath(settings.mainFolder);
  return [hasPickedFolder ? '' : main, coursePath(course, settings, hasPickedFolder || settings.folderLink)]
    .join('/').split('/').filter(Boolean);
}

// --- Course folders the student already has ---
const parentFolder = path => path.split('/').slice(0, -1).join('/');

// Folders that hold these files, down to four levels. Names the browser would change are left out.
function foldersOf(filePaths) {
  const folders = new Set();
  filePaths.forEach(path => {
    const parts = path.split('/').slice(0, -1);
    for (let depth = 1; depth <= Math.min(parts.length, 4); depth++) folders.add(parts.slice(0, depth).join('/'));
  });
  return [...folders].filter(folder => sanitizePath(folder) === folder);
}

const nameWords = text => text.toLowerCase().match(/\p{L}+|\p{N}+/gu) || [];
const LINKING_WORDS = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'on', 'the', 'to', 'with']);
// Words that say what is in a folder, not which course it belongs to
const GENERAL_WORDS = new Set(['introduction', 'intro', 'course', 'lab', 'labs', 'lecture', 'lectures', 'tutorial', 'tutorials', 'sheet', 'sheets', 'project',
  'projects', 'assignment', 'assignments', 'quiz', 'quizzes', 'exam', 'exams', 'final', 'midterm', 'solution', 'solutions', 'notes', 'files', 'book', 'books', 'week', 'semester', 'old', 'new']);

// How well a folder name fits a course, from 0 to 1: "LAN", "Local Area" and "Local Nets" all fit "Local Area Networks"
function nameFit(folderName, courseName) {
  const all = nameWords(courseName);
  const course = all.filter(word => !LINKING_WORDS.has(word));
  const folder = nameWords(folderName).filter(word => !LINKING_WORDS.has(word));
  const telling = folder.filter(word => !GENERAL_WORDS.has(word));
  const initials = [course, all, course.filter(word => !GENERAL_WORDS.has(word))].map(words => words.map(word => word[0]).join('')).filter(text => text.length > 1);
  if (telling.length === 1 && initials.includes(telling[0])) return 0.95;

  const same = (short, word) => short === word || (short.length >= 3 && word.startsWith(short)) || (word.length >= 4 && short.startsWith(word)) ||
    (short.length >= 4 && short.endsWith('s') && word.startsWith(short.slice(0, -1)));
  const found = course.filter(word => folder.some(short => same(short, word)));
  const extra = telling.filter(short => !course.some(word => same(short, word)));
  const tells = telling.some(short => /\p{L}/u.test(short) && !extra.includes(short));
  if (!tells || (extra.length && found.length < course.length)) return 0;
  return found.length / course.length - Math.min(extra.length, 9) / 100;
}

// Finds each course's folder. sure: by the course code or the full name. likely: by a short or partial name
// that fits only one course. Both are course key -> path.
function matchCourseFolders(courses, folders) {
  const plainName = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const lastPart = folder => folder.split('/').pop();
  const pick = candidates => {
    // A repeated course can be in two semesters. Take the one beside its other courses, then the later one.
    const beside = (season, parent) => candidates.filter(({ course, found }) =>
      course.season === season && found.some(({ folder }) => parentFolder(folder) === parent)).length;
    const depth = ({ folder }) => folder.split('/').length;
    return Object.fromEntries(candidates.filter(({ found }) => found.length).map(({ course, found }) => [
      courseKey(course),
      [...found].sort((a, b) => depth(a) - depth(b) || b.fit - a.fit ||
        beside(course.season, parentFolder(b.folder)) - beside(course.season, parentFolder(a.folder)) ||
        b.folder.localeCompare(a.folder, undefined, { numeric: true }))[0].folder
    ]));
  };

  const sure = pick(courses.map(course => {
    const code = course.code.match(/^([a-z]+)(\d+)$/i);
    const hasCode = code && new RegExp(`(^|[^a-z0-9])${code[1]}[\\s_-]*${code[2]}(?![a-z0-9])`, 'i');
    let found = hasCode ? folders.filter(folder => hasCode.test(lastPart(folder))) : [];
    if (!found.length) found = folders.filter(folder => plainName(lastPart(folder)) === plainName(course.name));
    return { course, found: found.map(folder => ({ folder, fit: 1 })) };
  }));

  const taken = Object.values(sure);
  const free = folders.filter(folder => !taken.some(path => `${folder}/`.startsWith(`${path}/`) || path.startsWith(`${folder}/`)));
  const likely = new Map(courses.map(course => [course, []]));
  free.forEach(folder => {
    const [best, second] = courses.map(course => ({ course, folder, fit: nameFit(lastPart(folder), course.name) }))
      .filter(({ fit }) => fit > 0).sort((a, b) => b.fit - a.fit);
    // "Networks" could be several courses. Only a whole name may win over another course that also fits.
    if (best && (!second || (best.fit >= 0.9 && best.fit > second.fit)) && !sure[courseKey(best.course)]) likely.get(best.course).push(best);
  });
  return { sure, likely: pick([...likely].map(([course, found]) => ({ course, found }))) };
}

// The one folder that holds all of a course's files, for folders named after something else
function sharedFolder(filePaths, takenFolders) {
  if (filePaths.length < 2) return '';
  const all = filePaths.map(path => parentFolder(path).split('/'));
  let depth = 0;
  while (depth < all[0].length && all.every(parts => parts[depth] === all[0][depth])) depth++;
  const folder = all[0].slice(0, depth).join('/');
  const holdsOthers = takenFolders.some(taken => `${taken}/`.startsWith(`${folder}/`) || `${folder}/`.startsWith(`${taken}/`));
  return holdsOthers || sanitizePath(folder) !== folder ? '' : folder;
}

// Learns the semester folders and the way course folders are named, for courses without a folder yet
function learnLayout(courses, coursePaths, settings) {
  const placed = courses.filter(course => coursePaths[courseKey(course)]);
  if (!placed.length) return {};
  const mostCommon = values => [...groupBy(values, value => value).values()].sort((a, b) => b.length - a.length)[0]?.[0];
  const seasonNames = { ...settings.seasonNames };
  groupBy(placed, course => course.season).forEach((list, season) => {
    const parent = mostCommon(list.map(course => parentFolder(coursePaths[courseKey(course)])));
    if (parent) seasonNames[season] = parent;
  });
  const formats = placed.flatMap(course => ['brackets', 'dash', 'name'].filter(courseFormat =>
    cleanFolder(courseFolderName(course, { courseFormat, subjectMappings: {} })) === coursePaths[courseKey(course)].split('/').pop()));
  return {
    seasonNames,
    includeSeason: placed.some(course => coursePaths[courseKey(course)].includes('/')),
    courseFormat: mostCommon(formats.reverse()) || settings.courseFormat // courses come oldest first, so a tie goes to the newest
  };
}

function applyFilenamePattern(item, pattern, filename) {
  const dot = filename.lastIndexOf('.');
  const name = (pattern.includes('{title}') ? pattern : '{title}')
    .replaceAll('{title}', filename.slice(0, dot))
    .replaceAll('{week}', `W${String(item.weekNumber).padStart(2, '0')}`)
    .replaceAll('{category}', item.category)
    .replaceAll('{code}', item.course.code);
  return sanitizeFilename(name) + filename.slice(dot);
}

function buildDownloadPath(item, hasPickedFolder = false) {
  const settings = getFolderSettings();
  const overwrite = getGeneralSettings().conflictAction === 'overwrite';
  const base = overwrite ? (item.overwriteFilename || item.filename) : item.filename;
  const extension = item.realExtension || base.slice(base.lastIndexOf('.'));
  const filename = applyFilenamePattern(item, settings.filenamePattern, base.slice(0, base.lastIndexOf('.')) + extension);
  if (!settings.enabled) return filename;
  return [
    ...courseFolders(item.course, settings, hasPickedFolder),
    settings.includeCategoryFolders ? cleanFolder(item.category) : '',
    settings.includeWeekFolders ? cleanFolder(weekFolderName(item, settings.weekFormat)) : '',
    filename
  ].filter(Boolean).join('/');
}

// --- Small helpers ---
function isNewerVersion(candidate, current) {
  const a = candidate.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

function formatSize(bytes) {
  if (!bytes) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB'];
  const power = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** power;
  return `${value >= 10 || power === 0 ? Math.round(value) : value.toFixed(1)} ${units[power]}`;
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

async function runPool(items, size, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

// File sizes by url, asked with header-only requests and remembered
async function getSizes(urls) {
  const sizes = readStore(KEYS.sizes);
  const missing = urls.filter(url => !(url in sizes));
  await runPool(missing, 6, async url => {
    try {
      const response = await fetch(url, { method: 'HEAD', credentials: 'include' });
      sizes[url] = response.ok ? Number(response.headers.get('content-length')) || 0 : -1; // -1: not on the server
    } catch {
      // Offline. Leave it out so it is asked again.
    }
  });
  if (missing.length) writeStore(KEYS.sizes, sizes);
  return sizes;
}

// --- Files the student already has ---
// Same size and name is a match. A file saved under another name still counts when its size
// is unique on both sides, which is how files with the CMS's own long names are found.
function matchLocalFiles(items, localFiles, sizes) {
  const key = name => name.toLowerCase().replace(/ \(\d+\)(?=\.[^.]+$)/, '').replace(/[^a-z0-9.]+/g, '');
  const extension = name => name.slice(name.lastIndexOf('.')).toLowerCase();
  const localBySize = groupBy(localFiles, file => file.size);
  const itemsPerSize = {};
  items.forEach(item => { itemsPerSize[sizes[item.url]] = (itemsPerSize[sizes[item.url]] || 0) + 1; });

  const matches = [];
  items.forEach(item => {
    const size = sizes[item.url];
    if (!(size > 0)) return;
    const candidates = localBySize.get(size) || [];
    const serverName = decodeURIComponent(item.url.split('/').pop());
    const match = candidates.find(file => key(file.name) === key(item.filename) || key(file.name) === key(serverName)) ||
      (size > 1024 && candidates.length === 1 && itemsPerSize[size] === 1 && extension(candidates[0].name) === extension(item.filename)
        ? candidates[0] : null);
    if (match) matches.push({ item, path: match.path });
  });
  return matches;
}

function groupBy(list, getKey) {
  const groups = new Map();
  list.forEach(entry => {
    const key = getKey(entry);
    groups.set(key, [...(groups.get(key) || []), entry]);
  });
  return groups;
}
