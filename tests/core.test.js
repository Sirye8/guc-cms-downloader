const assert = require('node:assert/strict');
const { test } = require('node:test');
const core = require('./load.js')([
  'KEYS', 'writeStore', 'readStore', 'saveSetting', 'getFolderSettings', 'cleanTitle', 'generateCleanFilename', 'classifyItemCategory',
  'getWeekNumbers', 'parseCourseName', 'buildDownloadPath', 'assignOverwriteFilenames', 'compareCourse', 'matchLocalFiles',
  'foldersOf', 'matchCourseFolders', 'nameFit', 'sharedFolder', 'learnLayout',
  'isNewerVersion', 'formatSize', 'sanitizePath', 'getHistory', 'markItems', 'unmarkItems'
]);

const plain = value => JSON.parse(JSON.stringify(value));
const course = { id: '1', code: 'ASTR101', name: 'Introduction to Astronomy', season: 'Winter 2026' };
const item = (filename, extra = {}) => ({ filename, category: 'Lectures', weekNumber: 5, weekDate: '2026-11-07', url: `https://cms.guc.edu.eg/${filename}`, course, ...extra });
const reset = () => Object.values(core.KEYS).forEach(key => core.writeStore(key, null));

test('titles lose their list number but keep hyphens', () => {
  assert.equal(core.cleanTitle('3 - Lecture 5 - Spread-Spectrum'), 'Lecture 5 - Spread-Spectrum');
});

test('file names keep the extension of the real file', () => {
  assert.match(core.generateCleanFilename('1 - Lecture 1', 'Lecture slides', 'https://cms.guc.edu.eg/Uploads/x.pptx'), /^Lecture 1.*\.pptx$/);
});

test('categories match whole words', () => {
  assert.equal(core.classifyItemCategory('lecture 3', 'lecture slides'), 'Lectures');
  assert.equal(core.classifyItemCategory('worksheet 3 solution', 'solution'), 'Solutions');
  assert.equal(core.classifyItemCategory('syllabus', 'others'), 'Other');
});

test('week 1 is the oldest week, even without zero-padded dates', () => {
  const week = date => ({ querySelector: selector => selector === '.guc-week-original' ? null : { textContent: `Week: ${date}` } });
  assert.deepEqual(plain(core.getWeekNumbers([week('2026-10-17'), week('2026-10-3'), week('2026-9-26')])), [3, 2, 1]);
});

test('course names split into code and name', () => {
  assert.deepEqual(plain(core.parseCourseName('(|ASTR101|) Introduction to Astronomy (303)')), { code: 'ASTR101', name: 'Introduction to Astronomy' });
});

test('new users get main, semester and course folders', () => {
  reset();
  assert.equal(core.buildDownloadPath(item('Lecture 5.pdf')), 'GUC CMS/Winter 2026/(ASTR101) Introduction to Astronomy/Lecture 5.pdf');
  core.saveSetting(core.KEYS.folders, 'seasonNames', { 'Winter 2026': 'Semester 3' });
  assert.equal(core.buildDownloadPath(item('Lecture 5.pdf'), true), 'Semester 3/(ASTR101) Introduction to Astronomy/Lecture 5.pdf');
});

test('settings from before 4.0 keep their folder layout', () => {
  reset();
  core.writeStore(core.KEYS.folders, { enabled: true, mainFolder: 'Uni', includeWeekFolders: true, weekFormat: 'week_only', subjectMappings: {} });
  assert.equal(core.buildDownloadPath(item('Lecture 5.pdf')), 'Uni/ASTR101 - Introduction to Astronomy/Week 5/Lecture 5.pdf');
});

test('category folders, name patterns and corrected types work together', () => {
  reset();
  core.saveSetting(core.KEYS.folders, 'includeCategoryFolders', true);
  core.saveSetting(core.KEYS.folders, 'filenamePattern', '{week} - {title}');
  core.saveSetting(core.KEYS.folders, 'includeSeason', false);
  assert.equal(core.buildDownloadPath(item('Quiz.pdf', { realExtension: '.html' })), 'GUC CMS/(ASTR101) Introduction to Astronomy/Lectures/W05 - Quiz.html');
});

test('folder names cannot climb out of the download folder', () => {
  assert.equal(core.sanitizePath('../../Windows/..'), 'Windows');
});

test('files with the same name get fixed names, oldest first', () => {
  const items = [item('Sheet.pdf', { url: 'b', weekNumber: 2 }), item('Sheet.pdf', { url: 'a', weekNumber: 1 })];
  core.assignOverwriteFilenames(items);
  assert.deepEqual(items.map(entry => entry.overwriteFilename), ['Sheet (2).pdf', 'Sheet.pdf']);
});

test('only changes since the last visit count as new', () => {
  const now = { files: { 1: { u: 'a' }, 2: { u: 'b2' }, 3: { u: 'c' } }, texts: ['old', 'fresh'] };
  const change = core.compareCourse(now, { files: { 1: 'a', 2: 'b' }, texts: ['old'] });
  assert.deepEqual([...change.added], ['3']);
  assert.deepEqual([...change.changed], ['2']);
  assert.deepEqual([...change.texts], ['fresh']);
  assert.equal(core.compareCourse(now, null).added.size, 0);
});

test('own files match by size and name, or by a size nothing else has', () => {
  const items = [item('Lecture 1.pdf'), item('Lecture 2.pdf'), item('Lecture 3.pdf')];
  const sizes = { [items[0].url]: 5000, [items[1].url]: 6000, [items[2].url]: 7000 };
  const local = [
    { name: 'lecture_1 (1).pdf', size: 5000, path: 'GUC/lecture_1 (1).pdf' },
    { name: 'my copy.pdf', size: 6000, path: 'GUC/my copy.pdf' },
    { name: 'Lecture 3.pdf', size: 7001, path: 'GUC/Lecture 3.pdf' }
  ];
  assert.deepEqual(plain(core.matchLocalFiles(items, local, sizes)).map(match => match.path), ['GUC/lecture_1 (1).pdf', 'GUC/my copy.pdf']);
});

const volcanoes = { id: '2', code: 'GEOL204', name: 'Volcanoes and Earthquakes', season: 'Winter 2026' };
const optics = { id: '3', code: 'PHYS130', name: 'Optics Lab', season: 'Spring 2026' };

test('courses find the folders the student already has', () => {
  const folders = plain(core.foldersOf([
    'Semester 2/PHYS 130 lab/a.pdf', 'Semester 2/(ASTR101) first try/a.pdf', 'Semester 3/(ASTR101) Introduction to Astronomy/Open Book/ASTR101 notes/b.pdf',
    'Semester 3/volcanoes and earthquakes/c.pdf', 'Internship/ASTR1011/d.pdf', 'loose.pdf'
  ]));
  assert.deepEqual(plain(core.matchCourseFolders([course, volcanoes, optics], folders).sure), {
    ASTR101: 'Semester 3/(ASTR101) Introduction to Astronomy',
    GEOL204: 'Semester 3/volcanoes and earthquakes',
    PHYS130: 'Semester 2/PHYS 130 lab'
  });
});

test('short, partial and initial names find their course', () => {
  const courses = ['Local Area Maps', 'Mobile Area Maps', 'Map Lab', 'Mathematics 1', 'Mathematics 2', 'Analysis and Design of Bridges', 'Introduction to Astronomy']
    .map((name, i) => ({ id: String(i), code: `TEST${i}00`, name, season: 'Winter 2026' }));
  const match = folder => {
    const { sure, likely } = core.matchCourseFolders(courses, [folder]);
    const key = Object.keys({ ...sure, ...likely })[0];
    return key ? courses.find(entry => entry.code === key).name : null;
  };
  assert.equal(match('LAM'), 'Local Area Maps');
  assert.equal(match('S3/local maps'), 'Local Area Maps');
  assert.equal(match('S3/Mobile'), 'Mobile Area Maps');
  assert.equal(match('Maps Lab'), 'Map Lab');
  assert.equal(match('Math 2'), 'Mathematics 2');
  assert.equal(match('ADB notes'), 'Analysis and Design of Bridges');
  assert.equal(match('Bridges'), 'Analysis and Design of Bridges');
  assert.equal(match('Astro'), 'Introduction to Astronomy');
  // Could be more than one course, or none
  ['Maps', 'Math', 'Area Maps', 'Lab 1', 'Week 1', 'Lectures', 'Internship', 'Introduction'].forEach(folder => assert.equal(match(folder), null, folder));
});

test('a folder inside a matched course folder is not taken for another course', () => {
  const { sure, likely } = core.matchCourseFolders([course, optics], plain(core.foldersOf(['S3/ASTR101/Optics/a.pdf'])));
  assert.deepEqual(plain({ sure, likely }), { sure: { ASTR101: 'S3/ASTR101' }, likely: {} });
});

test('a folder with another name is found by its files', () => {
  assert.equal(core.sharedFolder(['S3/Rocks/a.pdf', 'S3/Rocks/Labs/b.pdf'], ['S3/Stars']), 'S3/Rocks');
  assert.equal(core.sharedFolder(['S3/Rocks/a.pdf', 'S3/b.pdf'], ['S3/Stars']), '');
  assert.equal(core.sharedFolder(['S3/Rocks/a.pdf'], []), '');
});

test('new courses follow the layout of the existing folders', () => {
  const settings = core.getFolderSettings();
  const learned = plain(core.learnLayout([course, volcanoes], { ASTR101: 'Semester 3/ASTR101 - Introduction to Astronomy' }, settings));
  assert.deepEqual(learned, { seasonNames: { 'Winter 2026': 'Semester 3' }, includeSeason: true, courseFormat: 'dash' });
  const mixed = core.learnLayout([optics, course], { PHYS130: 'Semester 2/PHYS130 - Optics Lab', ASTR101: 'Semester 3/(ASTR101) Introduction to Astronomy' }, settings);
  assert.equal(mixed.courseFormat, 'brackets');
});

test('a folder link saves into existing course folders and turns the save menu off', () => {
  reset();
  core.writeStore(core.KEYS.folders, { enabled: false, saveMenu: true, folderLink: true, linkTarget: 'D:\\Study\\Uni\\', coursePaths: { ASTR101: 'Semester 3/Stars' }, seasonNames: { 'Winter 2026': 'Semester 3' } });
  assert.equal(core.getFolderSettings().saveMenu, false);
  assert.equal(core.buildDownloadPath(item('Lecture 1.pdf')), 'Uni/Semester 3/Stars/Lecture 1.pdf');
  assert.equal(core.buildDownloadPath(item('Lecture 1.pdf'), true), 'Semester 3/Stars/Lecture 1.pdf');
  reset();
});

test('history remembers where a mark came from', () => {
  reset();
  const file = item('Lecture 1.pdf', { cid: '7' });
  core.markItems([file], 'manual');
  assert.equal(core.getHistory()[file.url].source, 'manual');
  core.unmarkItems([file]);
  assert.deepEqual(plain(core.getHistory()), {});
});

test('versions compare as numbers', () => {
  assert.equal(core.isNewerVersion('4.10', '4.9'), true);
  assert.equal(core.isNewerVersion('4.0', '4.0'), false);
  assert.equal(core.isNewerVersion('4.0', '3.3.1'), true);
});

test('sizes read naturally', () => {
  assert.equal(core.formatSize(180 * 1024 * 1024), '180 MB');
  assert.equal(core.formatSize(1.5 * 1024 ** 3), '1.5 GB');
});
