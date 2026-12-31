const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ZipBuilder } = require('./load.js')(['ZipBuilder']);

test('zips open elsewhere, with UTF-8 names and no lost duplicates', async () => {
  const zip = new ZipBuilder();
  const big = 'x'.repeat(300000);
  await zip.add('Week 1/Übung.txt', new Blob(['first']).stream());
  await zip.add('Week 1/übung.txt', new Blob(['second']).stream());
  await zip.add('big.txt', new Blob([big]).stream());
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'guc-zip-')), 'test.zip');
  fs.writeFileSync(file, Buffer.from(await zip.finish().arrayBuffer()));

  const script = 'import json,sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps([z.testzip(),{n:len(z.read(n)) for n in z.namelist()}]))';
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const [damaged, sizes] = JSON.parse(execFileSync(python, ['-c', script, file]));
  assert.equal(damaged, null);
  assert.deepEqual(sizes, { 'Week 1/Übung.txt': 5, 'Week 1/übung (1).txt': 6, 'big.txt': 300000 });
});
