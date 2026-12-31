# Build

The extension is plain JavaScript with no bundler. You need Python 3.10 or newer to build and Node 22 or newer to run the tests.

## Run from source

- **Brave, Chrome, Edge:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the repository folder.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick `manifest.json`.

## Test and build

```sh
node --test tests/*.test.js
python build.py
```

`dist/` then has `guc-cms-downloader.zip` for Chromium browsers, `guc-cms-downloader-unsigned.xpi` for Firefox, and a `.sha256` file for each.

## Files

| Path | What it does |
| --- | --- |
| `src/core.js` | Settings, history, file names, folders, and reading course pages |
| `src/theme.js` | Applies the theme before the page is drawn |
| `src/ui.js` | Buttons, notices, dialogs and form controls |
| `src/downloads.js` | Download jobs, picked folders, zips and merged PDFs |
| `src/settings.js` | The settings window |
| `src/page.js` | Header buttons, sidebar and update notices on every page |
| `src/course.js` | The course page |
| `src/home.js` | The home page overview and the All Courses page |
| `src/background.js` | Browser downloads, the toolbar button and the version check |
| `css/ui.css`, `css/theme.css` | Theme colours and the extension's interface, then the CMS itself |
| `updater/` | The update scripts that go in the Chromium zip |

## Release

1. Set the version in `manifest.json`. It isn't written anywhere else.
2. Update `docs/changelog.md` and add `docs/release-notes/vX.Y.md`.
3. Run the tests and `python build.py`.
4. Sign `guc-cms-downloader-unsigned.xpi` on [addons.mozilla.org](https://addons.mozilla.org/developers/) as a self-distributed ("On your own") add-on, and download the signed file.
5. Run `python build.py --signed path/to/signed.xpi`. It checks the signature and version, writes the checksum and adds the version to `docs/updates.json`.
6. Tag `vX.Y` and create the release with the zip, the xpi and both `.sha256` files. The updater needs the zip and its checksum.
   If the signed xpi isn't ready, release the zip first and add the xpi and its checksum to the same release later.
7. Push `docs/updates.json` only after the release exists, because Firefox reads it to find updates.
