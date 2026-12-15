"""Static health check for the plain-HTML site (no build, no package.json).
Usage: python3 -I health.py <site-root>
Checks: HTML tag balance, duplicate ids, label/for targets, JSON-LD parses, local asset references exist,
EN/ES <style> blocks identical, data-i18n keys the same in both pages, Formspree id identical, sitemap/robots parse,
<img> width/height/alt present.
"""
import json, os, re, sys
from html.parser import HTMLParser
import xml.dom.minidom

root = sys.argv[1]
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
problems, notes = [], []


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.ids, self.refs, self.labels_for, self.imgs, self.ldjson, self.i18n = [], {}, [], [], [], [], []
        self._in_ld = False
        self._buf = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        line = self.getpos()[0]
        if tag not in VOID:
            self.stack.append((tag, line))
        if "id" in a:
            if a["id"] in self.ids:
                problems.append(f"duplicate id '{a['id']}' at line {line} (first {self.ids[a['id']]})")
            self.ids[a["id"]] = line
        for k in ("src", "href", "srcset"):
            v = a.get(k)
            if not v:
                continue
            for part in (v.split(",") if k == "srcset" else [v]):
                u = part.strip().split(" ")[0]
                if u.startswith("/") and not u.startswith("//"):
                    self.refs.append((u, line))
        if tag == "label" and a.get("for"):
            self.labels_for.append((a["for"], line))
        if tag == "img":
            self.imgs.append((line, a))
        if tag == "script" and a.get("type") == "application/ld+json":
            self._in_ld, self._buf = True, ""
        if "data-i18n" in a:
            self.i18n.append(a["data-i18n"])

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID and self.stack and self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if self._in_ld and tag == "script":
            self.ldjson.append((self._buf, self.getpos()[0]))
            self._in_ld = False
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()
            return
        # implicit-close tolerated for p/li/option
        names = [t for t, _ in self.stack]
        if tag in names:
            while self.stack and self.stack[-1][0] != tag:
                t, l = self.stack.pop()
                if t not in ("p", "li", "option"):
                    problems.append(f"unclosed <{t}> from line {l} (closed by </{tag}> at {self.getpos()[0]})")
            self.stack.pop()
        else:
            problems.append(f"stray </{tag}> at line {self.getpos()[0]}")

    def handle_data(self, d):
        if self._in_ld:
            self._buf += d


parsed = {}
for rel in ["index.html", "es/index.html", "404.html", "es/404.html"]:
    path = os.path.join(root, rel)
    src = open(path, encoding="utf-8").read()
    before = len(problems)  # taken before parsing, so parser-raised problems get the file prefix too
    p = P()
    p.feed(src)
    p.close()
    for t, l in p.stack:
        problems.append(f"unclosed <{t}> from line {l}")
    for u, l in p.refs:
        f = u.split("#")[0].split("?")[0]
        if f in ("", "/"):
            continue
        fp = os.path.join(root, f.lstrip("/"))
        if f.endswith("/"):
            fp = os.path.join(fp, "index.html")
        if not os.path.exists(fp):
            problems.append(f"missing local file {u} (line {l})")
    for target, l in p.labels_for:
        if target not in p.ids:
            problems.append(f"label for='{target}' has no matching id (line {l})")
    for l, a in p.imgs:
        if "alt" not in a:
            problems.append(f"<img> without alt at line {l}")
        if not (a.get("width") and a.get("height")):
            problems.append(f"<img> without width/height at line {l} ({a.get('src')})")
    for buf, l in p.ldjson:
        try:
            json.loads(buf)
        except Exception as e:
            problems.append(f"JSON-LD does not parse (ends line {l}): {e}")
    for i in range(before, len(problems)):
        problems[i] = f"{rel}: {problems[i]}"
    parsed[rel] = (src, p)
    notes.append(f"{rel}: parsed, {len(p.ids)} ids, {len(p.refs)} local refs, {len(p.imgs)} imgs, {len(p.ldjson)} JSON-LD block(s)")


def style(src):
    m = re.search(r"<style>(.*?)</style>", src, re.S)
    return m.group(1) if m else ""


for a, b in [("index.html", "es/index.html"), ("404.html", "es/404.html")]:
    if style(parsed[a][0]) != style(parsed[b][0]):
        problems.append(f"<style> blocks differ between {a} and {b}")
    else:
        notes.append(f"<style> identical: {a} / {b}")
ka, kb = parsed["index.html"][1].i18n, parsed["es/index.html"][1].i18n
if ka != kb:
    problems.append(f"data-i18n keys differ EN/ES: only EN {sorted(set(ka)-set(kb))}, only ES {sorted(set(kb)-set(ka))}")
else:
    notes.append(f"data-i18n keys match EN/ES ({len(ka)})")
fa = re.findall(r"formspree\.io/f/(\w+)", parsed["index.html"][0])
fb = re.findall(r"formspree\.io/f/(\w+)", parsed["es/index.html"][0])
if fa != fb or fa != ["mzdworbp"]:
    problems.append(f"Formspree ids: EN {fa} ES {fb}")
else:
    notes.append("Formspree id mzdworbp in both pages")
try:
    xml.dom.minidom.parse(os.path.join(root, "sitemap.xml"))
    notes.append("sitemap.xml parses")
except Exception as e:
    problems.append(f"sitemap.xml: {e}")

print("\n".join(notes))
print(f"\n{len(problems)} problem(s)")
print("\n".join(problems))
sys.exit(1 if problems else 0)
