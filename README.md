<h1 align="center">GUC CMS Downloader</h1>

<p align="center">
  <b>A browser extension for the GUC CMS</b> that names and sorts your course files,<br>
  shows what's new in every course, and gives the site a proper dark mode.
</p>

<p align="center">
  <a href="https://github.com/Sirye8/guc-cms-downloader/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Sirye8/guc-cms-downloader?label=release"></a>
  <a href="LICENSE"><img alt="License: MPL-2.0" src="https://img.shields.io/badge/license-MPL--2.0-blue"></a>
  <img alt="Brave, Chrome, Edge and Firefox" src="https://img.shields.io/badge/browser-Brave%20%7C%20Chrome%20%7C%20Edge%20%7C%20Firefox-lightgrey">
</p>

<p align="center">
  <a href="#why">Why</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="#install">Install</a> ·
  <a href="#usage">Usage</a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="#documentation">Documentation</a>
</p>

<p align="center">
  <img src="screenshots/overview.webp" alt="A course page split between the light and dark theme, with the course files panel, category filters and a button to download the missing files" width="860">
</p>

## Why

The CMS saves files under names like `GUC_576_70_73059_2026-10-12T13_26_21.pdf`, one click at a time. This extension saves the same file as `Lecture 5 - Exoplanets.pdf` in the right course folder, a whole course at once if you want.

It also remembers what you already have, so anything a lecturer adds or replaces stands out.

## Highlights

- **Clean names and folders.** Files go into main folder, semester and course folders, such as `Semester 3/(ASTR101) Introduction to Astronomy`. You can rename or turn off each level, and add category or week folders.
- **Uses the folders you already have.** Pick your university folder once. The extension recognises the semester and course folders in it, marks the files you have, and can save new ones there too.
- **Every course on the home page.** New files, replaced files and announcement changes are listed for all your courses, with one button to download what's new.
- **Search everything.** Find a file in any course from the home page. Past semesters can be added to the search or downloaded whole.
- **Know what you have.** Each mark says whether the extension downloaded the file, found it in your folder, or you marked it yourself.
- **A course in one zip.** It holds the files sorted by week and a page with the announcement, descriptions and links. You see the size first and choose whether to include videos.
- **Preview, merge, pin and note.** Open a PDF beside the page, join several into one for printing, pin files and write short notes.
- **Themes for the whole CMS.** Light, dark, midnight and pure black, with six accent colours and an optional modern look. **Original** gives you the normal CMS colours back.
- **Private.** Everything is stored in your browser. The only outside request asks GitHub for the latest version, and you can turn it off.

## Install

### Brave, Chrome and Edge

1. Download `guc-cms-downloader.zip` from the [latest release](https://github.com/Sirye8/guc-cms-downloader/releases/latest) and extract it to a folder you'll keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder.

From version 4.0 on, you update by running `update.cmd` (Windows) or `update.sh` (macOS and Linux) in that folder. On Windows it can also check every day for you. See [updating](docs/user-guide.md#updating).

### Firefox

The `.xpi` isn't signed by Mozilla, so the normal version of Firefox can only load it until you close the browser:

1. Download `guc-cms-downloader.xpi` from the [latest release](https://github.com/Sirye8/guc-cms-downloader/releases/latest).
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick the file.

To keep it installed, use Firefox Developer Edition, Nightly or ESR. Set `xpinstall.signatures.required` to `false` in `about:config`, then open the file in the browser. The extension tells you when a new version is out, and you load it the same way.

## Usage

Open the [CMS](https://cms.guc.edu.eg/apps/student/HomePageStn.aspx). Your courses are listed at the top of the home page, and get checked once an hour at most while you have it open.

<p align="center">
  <img src="screenshots/home.webp" alt="The home page overview in dark mode, listing new files and an updated announcement for two courses" width="860">
</p>

If you already have course files on your computer, open **Settings → Downloads** and use **Set up from my whole folder**. To save new files in that folder too, [set up a folder link](docs/user-guide.md#save-outside-downloads) first.

On a course page, filter by category or search, then press **Download**. Videos are left out of bulk downloads until you pick the **Videos** category.

| Files, notes and selection | Preview beside the page |
| :---: | :---: |
| <img src="screenshots/files.webp" alt="Two selected files, one pinned with a note, and a bar with Download, Mark and Merge PDFs" width="420"> | <img src="screenshots/preview.webp" alt="A PDF open in a panel beside the course page" width="420"> |

The palette button in the header changes the theme, and the one beside it opens the settings. Press **?** on a course page to see the keyboard shortcuts.

| Set up from your own folder | A folder for each course |
| :---: | :---: |
| <img src="screenshots/setup.webp" alt="A window listing five recognised course folders in two semesters, with switches for semester folders and past semesters" width="420"> | <img src="screenshots/settings.webp" alt="The Folders tab in Settings, with the folder of each course" width="420"> |

<p align="center">
  <img src="screenshots/themes.webp" alt="The same course page in the light, dark, midnight and black themes" width="860">
</p>

The courses in these screenshots are made up.

### Good to know

- Browsers only let extensions save inside Downloads. Chrome and Edge can use any folder you pick, and every browser can use [its save menu or a folder link](docs/user-guide.md#save-outside-downloads). Both the picked folder and the link can use the course folders you already have.
- Some CMS videos can only be streamed, so they can't be downloaded.
- New files are found while a CMS page is open, not in the background.

## Documentation

| Page | What's in it |
| --- | --- |
| [User guide](docs/user-guide.md) | Folders, new files, zips, themes, shortcuts, backup and updating |
| [Build](docs/build.md) | Building, testing and releasing |
| [Changelog](docs/changelog.md) | What changed in each version |

## License

[Mozilla Public License 2.0](LICENSE). This is a student project and isn't affiliated with the German University in Cairo.

<details>
<summary>Third-party notices</summary>

[pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 by Andrew Dillon merges PDFs. It's under the MIT License, in [licenses/LICENSE-pdf-lib](licenses/LICENSE-pdf-lib). See also [NOTICE](NOTICE).

</details>
