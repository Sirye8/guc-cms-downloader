"""Builds the release files in dist/. The version comes from manifest.json.

python build.py                  build the zip (Chromium) and the unsigned xpi (Firefox)
python build.py --signed X.xpi   take the xpi signed by Mozilla and add it to docs/updates.json
"""
import argparse
import hashlib
import json
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
NAME = "guc-cms-downloader"
RELEASES = "https://github.com/Sirye8/guc-cms-downloader/releases/download"
FOLDERS = ["src", "css", "lib", "icons", "licenses"]
FILES = ["LICENSE", "NOTICE", "README.md"]


def read_manifest():
    return json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))


def write_checksum(path):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    path.with_name(path.name + ".sha256").write_text(f"{digest}  {path.name}\n", encoding="ascii", newline="\n")
    return digest


def write_package(path, manifest, extra=()):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as package:
        package.writestr("manifest.json", json.dumps(manifest, indent=2))
        for folder in FOLDERS:
            for file in sorted((ROOT / folder).rglob("*")):
                if file.is_file():
                    package.write(file, file.relative_to(ROOT).as_posix())
        for name in FILES:
            package.write(ROOT / name, name)
        for file in extra:
            package.write(file, file.name)
    write_checksum(path)
    print(f"Created {path.relative_to(ROOT)}")


def build():
    DIST.mkdir(exist_ok=True)
    manifest = read_manifest()
    background = manifest["background"]

    chromium = {**manifest, "background": {"service_worker": background["service_worker"]}}
    del chromium["browser_specific_settings"]
    write_package(DIST / f"{NAME}.zip", chromium, sorted((ROOT / "updater").iterdir()))

    firefox = {**manifest, "background": {"scripts": background["scripts"]}}
    del firefox["minimum_chrome_version"]
    write_package(DIST / f"{NAME}-unsigned.xpi", firefox)


def add_signed(signed):
    manifest = read_manifest()
    version = manifest["version"]
    with zipfile.ZipFile(signed) as package:
        if not any(name.startswith("META-INF/") for name in package.namelist()):
            raise SystemExit("This xpi is not signed. Upload it to addons.mozilla.org first.")
        inside = json.loads(package.read("manifest.json"))["version"]
    if inside != version:
        raise SystemExit(f"The xpi has version {inside}, but manifest.json has {version}.")

    DIST.mkdir(exist_ok=True)
    target = DIST / f"{NAME}.xpi"
    shutil.copyfile(signed, target)
    digest = write_checksum(target)

    # Firefox reads this file to find updates. The id must match the manifest exactly, including case.
    path = ROOT / "docs" / "updates.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    updates = data["addons"][manifest["browser_specific_settings"]["gecko"]["id"]]["updates"]
    updates[:] = [entry for entry in updates if entry["version"] != version]
    updates.append({
        "version": version,
        "update_link": f"{RELEASES}/v{version}/{NAME}.xpi",
        "update_hash": f"sha256:{digest}",
    })
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Added {version} to docs/updates.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--signed", type=Path, metavar="XPI")
    args = parser.parse_args()
    add_signed(args.signed) if args.signed else build()
