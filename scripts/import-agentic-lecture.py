"""Import an exported agentic_robotics_lecture/ package and tune how it loads.

    python3 scripts/import-agentic-lecture.py /path/to/agentic_robotics_lecture

The export already fetches media slide by slide. This adds what it lacks:
  * clips of slides left behind give their decoder and buffer back (217 clips otherwise pile up),
  * with Data Saver on, the next slide's clips are not fetched ahead,
  * the fonts of the first slide are preloaded instead of waiting for the stylesheet.
"""
from pathlib import Path
import hashlib
import json
import re
import shutil
import sys

src = Path(sys.argv[1]).resolve()
dst = Path(__file__).resolve().parents[1] / "agentic_robotics_lecture"
assert (src / "index.html").exists(), f"No index.html in {src}"
if dst.exists():
    shutil.rmtree(dst)
shutil.copytree(src, dst)
for p in dst.rglob("*"):
    p.chmod(0o755 if p.is_dir() else 0o644)

pub = dst / "assets/pub"
(old,) = pub.glob("deck-*.js")
bundle = old.read_text()


def patch(text, anchor, new, after=True):
    """Insert `new` after (or instead of) `anchor` inside the JSON-quoted deck.js of the bundle."""
    a, n = json.dumps(anchor)[1:-1], json.dumps(new)[1:-1]
    assert text.count(a) == 1, f"Anchor not found exactly once: {anchor!r}"
    return text.replace(a, a + n if after else n)


# 1. release(): a slide that is no longer near hands its clips back; posters stay, a revisit loads them again (HTTP cache)
bundle = patch(bundle, "  if (EAGER) warmAll();\n", """\
  function release(s) {
    s._hot = false; s._cold = true;
    Array.prototype.forEach.call(s.querySelectorAll('video[src]'), function (v) {
      if (!v._buf && !v._live) return;
      v._buf = v._live = v._started = false;
      v.pause(); v.setAttribute('data-src', v.getAttribute('src'));
      v.removeAttribute('src'); v.load();                // with src left in place, Chrome fetches the clip again whatever preload says
    });
  }
  function restore(s) {                                  // near again: src back (figures look clips up by it), nothing fetched yet
    if (!s._cold) return;
    s._cold = false;
    Array.prototype.forEach.call(s.querySelectorAll('video[data-src]'), function (v) {
      v.preload = 'none'; v.setAttribute('src', v.getAttribute('data-src')); v.removeAttribute('data-src');
    });
  }
  var SAVE = !!(navigator.connection && navigator.connection.saveData);
""")
bundle = patch(bundle, "    if (!s) return;                                      // waiting:",
               "    if (!s) return; s._hot = true;                       // waiting:", after=False)
bundle = patch(bundle, "    var limit = step > 0 ? st.keys[step - 1] : -Infinity;\n", """\
    S._hot = true;
    if (!EAGER && !overview) slides.forEach(function (s) { if (s._hot && near.indexOf(s) < 0) release(s); });
    near.forEach(restore);
""")
bundle = patch(bundle, "        var p = v.play(); if (p && p.catch)", "        v._live = true; var p = v.play(); if (p && p.catch)", after=False)
# 2. Data Saver: only what the shown slide needs
bundle = patch(bundle, "      buffer(slides[at], true);", "\n      if (SAVE) return;")

name = "deck-" + hashlib.sha256(bundle.encode()).hexdigest()[:12] + ".js"
old.unlink()
(pub / name).write_text(bundle)

# 3. index.html: new bundle name, fonts of the title slide preloaded
page = dst / "index.html"
html = page.read_text().replace(old.name, name)
css = next(pub.glob("deck-*.css")).read_text()
fonts = []
for family, weight in (("NVIDIA Sans", "400"), ("NVIDIA Sans", "500"), ("NVIDIA Sans", "700"), ("Deck Mono", "400"), ("Deck Mono", "700")):
    m = re.search(r"@font-face\s*\{\s*font-family:\s*'" + family + r"';\s*src:\s*url\('(f-[^']+\.woff2)'\)[^}]*?font-weight:\s*"
                  + weight + r";(?![^}]*font-style)", css)
    assert m, f"No woff2 for {family} {weight}"
    fonts.append(m.group(1))
links = "".join(f'<link rel="preload" as="font" type="font/woff2" href="assets/pub/{f}" crossorigin>\n' for f in fonts)
marker = '<link rel="stylesheet"'
assert html.count(marker) == 1 and 'as="font"' not in html
page.write_text(html.replace(marker, links + marker))
print(f"Imported {sum(1 for _ in dst.rglob('*'))} files; bundle assets/pub/{name}; preloaded fonts: {', '.join(fonts)}")
