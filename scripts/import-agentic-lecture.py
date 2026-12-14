"""Import an exported agentic_robotics_lecture/ package and tune how it loads.

    python3 scripts/import-agentic-lecture.py /path/to/agentic_robotics_lecture

The export already fetches media slide by slide. This adds what it lacks:
  * clips of slides left behind give their decoder and buffer back (217 clips otherwise pile up),
  * slow connections and Data Saver skip speculative media downloads,
  * the title slide can paint while the deck is downloading.
"""
from pathlib import Path
import json
import re
import shutil
import sys
from lecture_start import prepare_start, player, write_bundle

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
""")
bundle = patch(bundle, "    if (!s) return;                                      // waiting:",
               "    if (!s) return; s._hot = true;                       // waiting:", after=False)
bundle = patch(bundle, "    var limit = step > 0 ? st.keys[step - 1] : -Infinity;\n", """\
    S._hot = true;
    if (!EAGER && !overview) slides.forEach(function (s) { if (s._hot && near.indexOf(s) < 0) release(s); });
    near.forEach(restore);
""")
bundle = patch(bundle, "        var p = v.play(); if (p && p.catch)", "        v._live = true; var p = v.play(); if (p && p.catch)", after=False)
# 2. Keep nearby slides measurable for animated figures. On the title slide
# let the current video start before requesting anything from the next slide.
bundle = patch(bundle, "    s._warm = true;", " s.setAttribute('data-warm', '');")
bundle = patch(bundle, "      if (!v.hasAttribute('poster'))", """\
      if (v.dataset.src) { v.src = v.dataset.src; v.removeAttribute('data-src'); }
      if (!v.hasAttribute('poster'))""", after=False)
bundle = patch(bundle, "if (p && p.catch) p.catch(function () {});",
               "if (p && p.catch) p.catch(function (err) { if (err.name === 'NotAllowedError') v.controls = true; });", after=False)
bundle = patch(bundle, "    for (j = cur - 1;", """\
    var currentOnly = !EAGER && (compact || cur === 0);
    if (currentOnly) { warm(S); near.push(S); }
    else for (j = cur - 1;""", after=False)
for direction in ("nx", "pv"):
    bundle = patch(bundle, f"    if ({direction} >= 0) {{ warm(",
                   f"    if (!currentOnly && {direction} >= 0) {{ warm(", after=False)
bundle = patch(bundle, "      if (at !== cur) return;", """
      if (!EAGER && (compact || document.hidden || Array.prototype.some.call(S.querySelectorAll('video'),
          function (v) { return v._started && v.readyState < 3; }))) return;""")
bundle = patch(bundle, "    }, EAGER ? 0 : 400);", "    }, EAGER ? 0 : 1200);", after=False)
bundle = patch(bundle, "  // ---------- boot ----------", """\
  document.addEventListener('visibilitychange', function () {
    if (MODE !== 'main') return;
    if (document.hidden) {
      clearTimeout(bufT);
      slides[cur].querySelectorAll('video').forEach(function (v) { v.pause(); });
    } else if (!overview) render(false);
  });
  // ---------- boot ----------""", after=False)

# Keep the export's per-figure script isolation. Only the introductory
# animations are needed before the viewer starts advancing through the deck.
prefix, sep, payload = bundle.partition("})([")
assert sep, "Unexpected agentic bundle wrapper"
files = json.loads("[" + payload[:payload.rindex("]);") + 1])
assert files[-1][0] == "assets/deck.js"
engine = files.pop()[1]
early, later = [], []
for path, code in files:
    target = early if path == "assets/anim.js" or path.startswith("assets/anim/hw-intro-") else later
    target.append((path, code))


def pack(scripts):
    return prefix + "})(" + json.dumps(scripts, ensure_ascii=False) + ");\n"


name = write_bundle(pub, "deck-", player(pack(early), engine))
figures = write_bundle(pub, "figures-", pack(later))

# 3. index.html: new bundle name, fonts of the title slide preloaded
page = dst / "index.html"
html = page.read_text().replace(old.name, name)
css = next(pub.glob("deck-*.css")).read_text()
fonts = []
for family, weight in (("NVIDIA Sans", "400"), ("NVIDIA Sans", "500"), ("NVIDIA Sans", "700")):
    m = re.search(r"@font-face\s*\{\s*font-family:\s*'" + family + r"';\s*src:\s*url\('(f-[^']+\.woff2)'\)[^}]*?font-weight:\s*"
                  + weight + r";(?![^}]*font-style)", css)
    assert m, f"No woff2 for {family} {weight}"
    fonts.append(m.group(1))
links = "".join(f'<link rel="preload" as="font" type="font/woff2" href="assets/pub/{f}" crossorigin>\n' for f in fonts)
marker = '<link rel="stylesheet"'
assert html.count(marker) == 1 and 'as="font"' not in html
page.write_text(prepare_start(html.replace(marker, links + marker), 'assets/pub/' + name, 'assets/pub/' + figures))
print(f"Imported {sum(1 for _ in dst.rglob('*'))} files; bundle assets/pub/{name}; preloaded fonts: {', '.join(fonts)}")
