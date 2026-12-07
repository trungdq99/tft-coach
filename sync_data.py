"""Sync minimal JSON datasets from ../data into web/data for self-contained Vercel deploys."""

from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path

REQUIRED_DATA_FILES = (
    "champions.json",
    "items.json",
    "traits.json",
    "augments.json",
    "meta_comps_extended.json",
    "synergy_combos.json",
    "item_holders_and_flex.json",
)

OPTIONAL_DATA_FILES = (
    "assets_manifest.json",
)


def _atomic_copy(src: Path, dst: Path) -> None:
    """Copy src to dst atomically using a temporary file in dst.parent."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{dst.name}.", suffix=".tmp", dir=str(dst.parent))
    os.close(fd)
    tmp_path = Path(tmp_name)
    try:
        shutil.copy2(src, tmp_path)
        os.replace(tmp_path, dst)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def sync_data(source_dir: Path | None = None, target_dir: Path | None = None) -> dict[str, object]:
    """Copy minimal JSON data files from source_dir (repo/data) to target_dir (web/data)."""
    web_root = Path(__file__).resolve().parent
    repo_root = web_root.parent
    src_root = Path(source_dir) if source_dir else (repo_root / "data")
    dst_root = Path(target_dir) if target_dir else (web_root / "data")
    dst_root.mkdir(parents=True, exist_ok=True)

    copied: list[dict[str, object]] = []
    missing_required: list[str] = []
    skipped_optional: list[str] = []

    for filename in REQUIRED_DATA_FILES:
        src_file = src_root / filename
        if not src_file.is_file():
            missing_required.append(filename)
            continue
        dst_file = dst_root / filename
        _atomic_copy(src_file, dst_file)
        copied.append({"file": filename, "bytes": dst_file.stat().st_size})

    for filename in OPTIONAL_DATA_FILES:
        src_file = src_root / filename
        if not src_file.is_file():
            skipped_optional.append(filename)
            continue
        dst_file = dst_root / filename
        _atomic_copy(src_file, dst_file)
        copied.append({"file": filename, "bytes": dst_file.stat().st_size})

    if missing_required:
        raise FileNotFoundError(
            f"Missing required data files in {src_root}: {', '.join(missing_required)}"
        )

    total_bytes = sum(int(entry["bytes"]) for entry in copied)
    return {
        "source_dir": str(src_root),
        "target_dir": str(dst_root),
        "copied": copied,
        "skipped_optional": skipped_optional,
        "total_bytes": total_bytes,
    }


if __name__ == "__main__":
    summary = sync_data()
    print(f"Synced {len(summary['copied'])} files to {summary['target_dir']} ({summary['total_bytes']:,} bytes):")
    for item in summary["copied"]:
        print(f"  - {item['file']}: {item['bytes']:,} bytes")
    if summary["skipped_optional"]:
        print(f"  (optional not yet present: {', '.join(summary['skipped_optional'])})")
