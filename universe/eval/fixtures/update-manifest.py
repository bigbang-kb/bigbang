"""Refreshes the page hashes in the fixture's manifest.json after its pages are edited.

    python universe/eval/fixtures/update-manifest.py

Then check it the way bigbang checks a knowledge base:

    python scripts/check_kb.py universe/eval/fixtures/hub/projects/harbor-bikes
"""
import hashlib
import json
import pathlib

KB = pathlib.Path(__file__).parent / "hub" / "projects" / "harbor-bikes" / "knowledgebase"


def lf_hash(path: pathlib.Path) -> str:
    data = path.read_bytes().replace(b"\r\n", b"\n")
    return "sha256:" + hashlib.sha256(data).hexdigest()


manifest_path = KB / "manifest.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
for page in manifest["pages"]:
    page["hash"] = lf_hash(KB / page["path"])
manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(f"updated {len(manifest['pages'])} page hashes in {manifest_path}")
