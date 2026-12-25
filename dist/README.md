# SanctissiMissa release archive

Every successful canonical hosted build is verified and published to [GitHub Releases](https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05/releases) as a non-latest build candidate, then retained under its exact stamped project-root directory here. Older archives and older Release assets are preserved. This does not imply installation, paid purchase, Play publication or deployment acceptance.

- dist/vMAJOR.MINOR.BUILD/ contains the original binaries smaller than 100,000,000 bytes as ordinary Git blobs, all five platform manifests, SHA256SUMS, and the stamped archive index JSON.
- The archive index records every payload's exact filename, byte count, SHA-256, storage type, verified Release URL and precise asset download URL. The same index is also an original GitHub Release asset.
- Original payloads of 100,000,000 bytes or more remain in the matching Release, not as Git/LFS pointer files. Only these exact filenames are ignored inside their version directory. All payloads, including the raw APK, are Release assets.
- Each stamped filename at the root of dist/ is a relative link to that version directory. In a clean checkout links for Release-only payloads can be dangling until the original bytes are hydrated. dist/latest points to the newest completed reservation, never to a partially staged build.

## Hydrate and SHA-256 verify an archive

From the repository root, sign into GitHub CLI with authorized access to this private repository. Supply the exact version directory to the command below (replace vMAJOR.MINOR.BUILD with the real stamp visible in this directory). Existing bytes are never overwritten, and any mismatch causes failure. Do not use --clobber. Downloaded oversized bytes stay in their original version directory and are ignored by Git. Do not run a new build to recover an existing archive.

~~~sh
python3 - dist/vMAJOR.MINOR.BUILD <<'PY'
import hashlib, json, re, subprocess, sys
from pathlib import Path

folder = Path(sys.argv[1])
assert folder.parent == Path("dist") and re.fullmatch(r"v\d+\.\d+\.\d+", folder.name)
assert folder.is_dir() and not folder.is_symlink() and not folder.parent.is_symlink()
tag = folder.name
index = folder / f"sanctissimissa-{tag}-archive.json"
assert index.is_file() and not index.is_symlink()
doc = json.loads(index.read_text())
assert doc["schema"] == 1 and doc["product"] == "sanctissimissa"
assert doc["version"] == tag[1:]
for item in doc["entries"]:
    name = item["filename"]
    assert Path(name).name == name and name.startswith(f"sanctissimissa-{tag}-")
    path = folder / name
    assert not path.is_symlink()
    if item["storage"] == "release" and not path.exists():
        subprocess.run([
            "gh", "release", "download", tag,
            "--repo", "rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05",
            "--pattern", name, "--dir", str(folder)
        ], check=True)
    assert path.is_file() and not path.is_symlink()
    assert path.stat().st_size == item["bytes"], f"Size mismatch: {name}"
    with path.open("rb") as f:
        assert hashlib.file_digest(f, "sha256").hexdigest() == item["sha256"], f"SHA-256 mismatch: {name}"
    link = folder.parent / name
    assert link.is_symlink() and link.samefile(path), f"Root link mismatch: {name}"
print("All original versioned payloads, manifests, checksum and root links verified.")
PY
~~~

The published index itself is verified separately by the publisher against GitHub's recorded asset digest and Git's tracked blob. A GitHub Release by itself is not proof that the corresponding Git archive commit completed; verify both.
