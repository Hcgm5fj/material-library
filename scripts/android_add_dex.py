"""Insert D8's classes*.dex files into the aapt2 output APK without changing other entries."""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("usage: android_add_dex.py <base.apk> <output.apk> <dex-dir>")
    base_apk = Path(sys.argv[1])
    output_apk = Path(sys.argv[2])
    dex_dir = Path(sys.argv[3])
    dex_files = sorted(dex_dir.glob("classes*.dex"))
    if not dex_files:
        raise SystemExit("No classes*.dex files were produced by D8")

    with zipfile.ZipFile(base_apk, "r") as source, zipfile.ZipFile(output_apk, "w") as target:
        for info in source.infolist():
            if info.filename.startswith("classes") and info.filename.endswith(".dex"):
                continue
            target.writestr(info, source.read(info.filename))
        for dex in dex_files:
            target.write(dex, dex.name, compress_type=zipfile.ZIP_DEFLATED)
    print(f"added {', '.join(dex.name for dex in dex_files)} to {output_apk.name}")


if __name__ == "__main__":
    main()
