#!/bin/sh
# Replaces the extension files in this folder with the latest GitHub release.
# To check every day, add this file to cron.
set -eu
folder=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
base=https://github.com/Sirye8/guc-cms-downloader/releases/latest/download
[ -e "$folder/.git" ] && { echo "This is a git clone. Update it with: git pull"; exit 1; }

temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
curl -fsSL "$base/guc-cms-downloader.zip" -o "$temp/new.zip"
curl -fsSL "$base/guc-cms-downloader.zip.sha256" -o "$temp/new.sha256"
expected=$(cut -d ' ' -f 1 "$temp/new.sha256")
actual=$( (sha256sum "$temp/new.zip" 2>/dev/null || shasum -a 256 "$temp/new.zip") | cut -d ' ' -f 1)
[ "$expected" = "$actual" ] || { echo "The download is damaged. Nothing was changed."; exit 1; }

unzip -q "$temp/new.zip" -d "$temp/new"
if cmp -s "$temp/new/manifest.json" "$folder/manifest.json"; then echo "You have the latest version."; exit 0; fi
# The manifest goes last: the extension restarts itself once it sees the new version there
mv "$temp/new/manifest.json" "$temp/manifest.json"
cp -R "$temp/new/." "$folder/"
cp "$temp/manifest.json" "$folder/manifest.json"
echo "Updated. Open or reload the CMS and the extension restarts itself."
