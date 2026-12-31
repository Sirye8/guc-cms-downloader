// Loads the content scripts the way a browser does, in one shared scope, with just enough of a page to start.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8');

module.exports = function load(names) {
  const store = new Map();
  const listeners = { addEventListener() {} };
  const context = vm.createContext({
    console, URL, URLSearchParams, structuredClone, setTimeout, clearTimeout, Blob, TextEncoder, TextDecoder, AbortController, Response,
    window: listeners,
    document: listeners,
    location: { href: 'https://cms.guc.edu.eg/apps/student/CourseViewStn.aspx?id=1&sid=70', pathname: '/apps/student/CourseViewStn.aspx' },
    localStorage: {
      getItem: key => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, value),
      removeItem: key => store.delete(key)
    },
    chrome: { runtime: { getManifest: () => ({ version: '4.0' }), getURL: name => `chrome-extension://test/${name}`, onMessage: { addListener() {} } } }
  });
  // const and function declarations stay inside the scripts' scope, so hand the wanted ones out
  vm.runInContext(['core.js', 'downloads.js'].map(source).join('\n'), context);
  return Object.fromEntries(names.map(name => [name, vm.runInContext(name, context)]));
};
