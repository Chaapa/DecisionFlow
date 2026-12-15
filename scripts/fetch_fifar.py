"""Fetch the public FiFAR v1 archive explicitly. The demo never calls this script."""

import shutil
import urllib.request
from hashlib import file_digest
from pathlib import Path
from zipfile import ZipFile

from decisionflow.data import ARCHIVE_SHA256

URL = "https://ndownloader.figshare.com/files/52147616"
DATA = Path("data")
ARCHIVE = DATA / "FiFAR.zip"


def check(path):
    with path.open("rb") as f:
        digest = file_digest(f, "sha256").hexdigest()
    if digest != ARCHIVE_SHA256:
        raise ValueError(f"FiFAR v1 SHA-256 mismatch: {digest}")
    print(f"Verified FiFAR v1 SHA-256 {digest}")


if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    if not ARCHIVE.exists():
        temp = ARCHIVE.with_suffix(".part")
        with (
            urllib.request.urlopen(URL, timeout=120) as source,
            temp.open("wb") as target,
        ):
            shutil.copyfileobj(source, target)
        check(temp)
        temp.replace(ARCHIVE)
    else:
        check(ARCHIVE)
    if (DATA / "FiFAR").exists():
        print("Keeping the existing extracted directory.")
    else:
        with ZipFile(ARCHIVE) as z:
            files = [p for p in z.namelist() if p.startswith("FiFAR/")]
            z.extractall(DATA, files)
        print(f"Extracted {len(files)} entries into data/FiFAR")
