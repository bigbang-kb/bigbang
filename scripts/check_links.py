"""Check relative links and #anchors in the repo's markdown files.

Usage: python scripts/check_links.py
Skips web links, and links in templates that contain {{placeholders}}.
"""
import os, re, sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {".git", "node_modules", "html"}
errors = 0


def strip_code(text):
    """Drop fenced code blocks (also indented ones) line by line."""
    out, fence = [], None
    for line in text.split("\n"):
        s = line.lstrip()
        m = re.match(r"(`{3,}|~{3,})", s)
        if m and (fence is None or m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence)):
            fence = None if fence else m.group(1)
            continue
        if fence is None:
            out.append(line)
    return "\n".join(out)


def anchors(path):
    """GitHub-style heading anchors of a markdown file."""
    text = open(path, encoding="utf-8").read()
    text = strip_code(text)
    out = set()
    for h in re.findall(r"^#{1,6} (.+?)\s*#*$", text, re.M):
        a = h.strip().lower()
        a = re.sub(r"[^\w\- ]", "", a)
        out.add(a.replace(" ", "-"))
    return out


for d, dirs, files in os.walk(REPO):
    dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
    for f in files:
        if not f.endswith(".md"):
            continue
        path = os.path.join(d, f)
        text = open(path, encoding="utf-8").read()
        text = strip_code(text)
        text = re.sub(r"`[^`\n]*`", "", text)  # ignore inline code
        for link in re.findall(r"\]\(([^)\s]+)\)", text):
            if re.match(r"[a-z]+:", link) or "{{" in link:
                continue
            target, _, frag = link.partition("#")
            full = os.path.normpath(os.path.join(os.path.dirname(path), target)) if target else path
            rel = os.path.relpath(path, REPO)
            if not os.path.exists(full):
                print("BROKEN", rel, "->", link)
                errors += 1
            elif frag and full.endswith(".md") and frag not in anchors(full):
                print("BAD ANCHOR", rel, "->", link)
                errors += 1

print("link errors:", errors)
sys.exit(1 if errors else 0)
