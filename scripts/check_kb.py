"""Check a bigbang project folder: knowledge base pages, manifest, HTML and project skill.

Usage: python scripts/check_kb.py <project folder>     e.g. projects/sample
Needs: pip install pyyaml

Checks:
- every page has frontmatter with title, summary, sources and updated;
- links between pages resolve;
- manifest.json lists exactly the pages on disk, and each page's hash matches (LF line endings);
- citations use a source id the manifest knows, in the form [<id>:<path>#L<a>[-L<b>]];
- every page has an HTML page when the project has an html/ folder;
- the project skill's frontmatter, description length, links and placeholders.

It does not open the cited source files; bigbang's own citation check does that during a run.
"""
import hashlib, json, os, re, sys
import yaml

if len(sys.argv) != 2:
    sys.exit(__doc__)
root = sys.argv[1]
kb = os.path.join(root, "knowledgebase")
errors = 0


def error(*msg):
    global errors
    errors += 1
    print("ERROR", *msg)


def frontmatter(text):
    m = re.match(r"---\r?\n(.*?)\r?\n---\r?\n", text, re.S)
    return yaml.safe_load(m.group(1)) if m else None


def lf_hash(path):
    data = open(path, "rb").read().replace(b"\r\n", b"\n")
    return "sha256:" + hashlib.sha256(data).hexdigest()


# Pages on disk (markdown only, not the html/ folder)
pages = {}
for d, dirs, files in os.walk(kb):
    dirs[:] = [x for x in dirs if not (d == kb and x == "html")]
    for f in files:
        if f.endswith(".md"):
            p = os.path.join(d, f)
            pages[os.path.relpath(p, kb).replace(os.sep, "/")] = p

man = json.load(open(os.path.join(kb, "manifest.json"), encoding="utf-8"))
listed = {p["path"]: p for p in man["pages"]}
source_ids = {s["id"] for s in man.get("sources", [])} | {"T0"}

for rel in sorted(set(listed) ^ set(pages)):
    error("manifest and disk differ:", rel, "(in manifest only)" if rel in listed else "(on disk only)")

cite = re.compile(r"\[([a-z0-9][a-z0-9_-]*|T0):([^\]\s]+)\]")
for rel, path in sorted(pages.items()):
    text = open(path, encoding="utf-8").read()
    fm = frontmatter(text)
    if fm is None:
        error("no frontmatter:", rel)
        continue
    for k in ("title", "summary", "sources", "updated"):
        if k not in fm:
            error("frontmatter misses", k + ":", rel)
    for link in re.findall(r"\]\(([^)#\s]+\.md)(?:#[^)]*)?\)", text):
        if not link.startswith("http") and not os.path.exists(os.path.normpath(os.path.join(os.path.dirname(path), link))):
            error("broken link:", rel, "->", link)
    for sid, target in cite.findall(text):
        if sid not in source_ids:
            error("citation with unknown source id:", rel, f"[{sid}:{target}]")
        elif sid != "T0" and "#" in target and not re.fullmatch(r"[^#]+#L\d+(-L\d+)?", target):
            error("malformed line range:", rel, f"[{sid}:{target}]")
    if rel in listed and listed[rel].get("hash") != lf_hash(path):
        error("hash differs from manifest:", rel)
    if os.path.isdir(os.path.join(kb, "html")) and not os.path.exists(os.path.join(kb, "html", rel[:-3] + ".html")):
        error("no HTML page:", rel)

# Project skill: the one folder under skills/
skills_dir = os.path.join(root, "skills")
slugs = os.listdir(skills_dir) if os.path.isdir(skills_dir) else []
if len(slugs) != 1:
    error("expected one folder in", skills_dir, "found", slugs)
else:
    slug = slugs[0]
    skill = os.path.join(skills_dir, slug, "SKILL.md")
    text = open(skill, encoding="utf-8").read()
    fm = frontmatter(text) or {}
    if fm.get("name") != slug:
        error("skill name", repr(fm.get("name")), "differs from its folder", slug)
    desc = fm.get("description", "")
    if not desc or len(desc) > 1024:
        error("skill description length", len(desc))
    if "{{" in text:
        error("placeholder left in", skill)
    for link in re.findall(r"\]\(([^)#\s]+)\)", text):
        if not link.startswith("http") and not os.path.exists(os.path.normpath(os.path.join(os.path.dirname(skill), link))):
            error("broken skill link:", link)
    print(f"skill: /{slug}, description {len(desc)} chars")

print(f"pages: {len(pages)}  in manifest: {len(listed)}  errors: {errors}")
sys.exit(1 if errors else 0)
