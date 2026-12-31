# User guide

[Folders](#folders) · [Save outside Downloads](#save-outside-downloads) · [Files you already have](#files-you-already-have) · [New files](#new-files) · [Course page](#course-page) · [Zips and merged PDFs](#zips-and-merged-pdfs) · [Past semesters](#past-semesters) · [Themes](#themes) · [Backup](#backup) · [Updating](#updating) · [Privacy](#privacy)

Settings open from the slider button in the page header.

## Folders

Files are saved as `main folder / semester / course / file`. **Settings → Folders** shows where the next file will go while you change things.

- **Main folder:** `GUC CMS` by default. Use `/` for a folder inside a folder, or leave it empty.
- **Semester folder:** starts as the CMS season, such as `Winter 2026`. Name it once, for example `Semester 3`, and every course of that season follows.
- **Course folder:** `(ASTR101) Introduction to Astronomy`, `ASTR101 - Introduction to Astronomy` or just the name. Open Settings from a course page to give that course its own name.
- **Category and week folders:** both are off by default.

If you used a version before 4.0, your old folder layout is kept.

**Settings → Downloads → File name** sets the pattern. `{title}` is the cleaned title, and you can add `{week}`, `{category}` and `{code}`. For example, `{week} - {title}` gives `W05 - Lecture 5.pdf`.

## Save outside Downloads

Browsers only let extensions save inside the Downloads folder. You have three ways around it.

**Pick a folder (Chrome and Edge).** Click **Choose any folder** in **Settings → Folders**. The browser may ask you to allow access again later. Files are saved one after another by the page, so keep the tab open until they finish. Brave turns this feature off unless you enable it in `brave://flags`.

**Use the save menu (every browser).** Turn on **Start in the last folder I used** in **Settings → Folders**, and "Ask where to save each file" in your browser's download settings. The save menu then opens on the folder you saved to last, with the clean file name filled in. You pick a course's folder once, and its other files start there.

The menu opens once for each file, so this suits a few files better than a whole course. The browser may also ask whether the site can download several files: choose **Allow**. Your folder settings aren't used in this mode, except for automatic downloads.

**Link a folder (every browser).** A link inside Downloads can point anywhere on your drive:

1. In **Settings → Folders**, open **Save to your own folder with a link** and type the folder you want, such as `D:\University`. The folder has to exist.
2. Copy the command. On Windows, press **Win + R**, paste it and press Enter. On macOS and Linux, paste it in a terminal.
3. Turn on **Save through this link**.

Downloads now has a link with the same name as your folder, and everything saved in it lands in your folder. If Downloads already has something with that name, move or rename it before you run the command. To undo it on Windows, delete the link in Downloads. The folder it points to stays.

The link and **Start in the last folder I used** can't be on together. Turning one on turns the other off.

### Use the course folders you already have

With a folder link or a picked folder, **My course folders** appears in **Settings → Folders**. Click **Find them** and pick your whole folder. This is the same as **Set up from my whole folder** in [Files you already have](#files-you-already-have).

Each course is matched to a folder by the first of these that works:

1. The course code or the full name.
2. The files inside, if at least two of them are on the CMS. This finds folders with a completely different name.
3. A short name, part of the name or its initials. `Astro` works for Introduction to Astronomy. If the name could mean two courses, it is left out.

You can change any match in the list, or type a folder yourself, such as `Semester 3/Astro`. Empty folders aren't found, because browsers only list files. A course without a folder gets a new one beside the others, named the same way.

## Files you already have

There are two buttons for this in **Settings → Downloads**. The browser may call it an upload when you pick a folder, but nothing leaves your computer.

- **Set up from my whole folder:** pick the folder that holds all your courses. The extension recognises your semester and course folders, shows you what it found, and asks whether you use semester folders and whether to include past semesters. Then it marks the files you already have. With a [folder link or a picked folder](#save-outside-downloads), new files go into the same folders.
- **Files you already have:** only marks files, from any folder you pick. It compares the courses the extension has already read, so open the home page first.

A file matches when it has the same size and name, or a size that no other file has.

The label on each file says where its mark came from:

| Label | Meaning |
| --- | --- |
| **Downloaded** | The extension downloaded it |
| **In your folder** | It was found in the folder you picked. Hover to see where. |
| **Marked by you** | You marked it yourself |

Every change to the marks has an **Undo** button for a few seconds.

## New files

The home page checks your current courses in the background, once an hour at most. The round arrow checks right away. **What changed** lists new files, replaced files and new parts of announcements.

On a course page, anything new since your last visit is labelled **New** or **Replaced**, and changed parts of the announcement are highlighted. Coming back within half an hour counts as the same visit. A file counts as replaced when its link on the CMS changes, so a new upload under exactly the same link isn't noticed.

Both of these are off by default, in **Settings → New files**:

- **Desktop notifications** when a check finds something.
- **Automatic downloads** of new files, with a switch for each course. Videos are never downloaded automatically.

When a lecturer replaces a file you have, **Settings → Downloads** decides whether to keep both or replace yours. With a picked folder, your old copy can also be moved to `Old versions`.

## Course page

The panel above the weeks has search, views and category filters. The main button downloads the shown files you don't have yet. Your filters are remembered for each course.

**Cancel** stops a bulk download, and **Try again** repeats the files that failed. A file is only marked once it has finished.

Some web pages are uploaded with a `.pdf` name. They are recognised by their contents and saved as `.html`.

**Preview** works for PDFs, images, text, web pages and videos that the CMS hosts itself. PowerPoint and Word files have to be downloaded.

| Key | Action |
| --- | --- |
| `/` | Search |
| `J` / `K` | Next or previous file. The arrow keys work too once a file is highlighted. |
| `X` | Select |
| `D` | Download the file, or the selected files |
| `P` | Preview |
| `M` | Mark or unmark |
| `B` | Pin |
| `N` | Write a note |
| `Esc` | Close the preview or clear the selection |
| `?` | Show the shortcuts |

## Zips and merged PDFs

**Zip course** saves everything in one file: a folder for each week and `Course page.html` with the announcement, descriptions and links. You see the size before it starts. Videos are optional, and streamed ones are added as links. A zip can hold up to 4 GB.

To merge PDFs, select at least two and click **Merge PDFs**. They are joined from the oldest week to the newest. Locked or damaged files are left out and named.

Keep the tab open while a zip or merged PDF is being made.

## Past semesters

Each semester on the **All Courses** page has two buttons:

- **Download semester** reads its courses, tells you how many files there are, and saves them into your folders.
- **Add to search** makes its files searchable from the home page.

## Themes

The palette button in the header has **System**, **Light**, **Dark** and **Original**. Dark comes in dark, midnight and black. **Modern look** changes the layout of cards, tables and buttons, and can be turned off separately. If you use Dark Reader, turn it off for the CMS so the two don't mix.

## Backup

**Settings → Backup** exports your history, notes, pins and settings to a file, and imports them on another computer or browser. Clearing the site data of `cms.guc.edu.eg` also clears all of these, so export first.

## Updating

**Firefox** needs the new `.xpi` from the [releases page](https://github.com/Sirye8/guc-cms-downloader/releases/latest), loaded the same way as the first time. The extension tells you when there is one.

**Brave, Chrome and Edge** can't update an extension that isn't from their store. Instead:

1. Open the folder you loaded the extension from and run `update.cmd` on Windows, or `update.sh` on macOS and Linux.
2. It downloads the latest release, compares its checksum and replaces the files. If anything is wrong, nothing is changed.
3. Open the CMS. The extension notices the new files and restarts itself, then asks you to reload the page.

On Windows, `update.cmd` offers to check every day at 19:00. Turn that on or off with `update.cmd -Daily on` and `update.cmd -Daily off`. Windows may warn you the first time, because the script came from the internet.

Coming from 3.x, extract the 4.0 zip over your old folder and click the reload button on the extensions page. Your history and settings are kept, because they are stored with the CMS site.

## Privacy

Your history, notes, course lists and settings stay in your browser, in the CMS site's own storage. The extension sends nothing about you anywhere. It asks GitHub for the latest version number, which you can turn off in **Settings → About**.

Reading a course in the background doesn't mark its content as seen on the CMS.
