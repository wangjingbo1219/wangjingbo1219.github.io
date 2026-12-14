"""Shared startup markup for the two exported HTML decks."""
import hashlib
from pathlib import Path
import re


# Only the current slide needs layout at startup. Keep slides already shown
# or warmed in layout for the fade-out transition and SVG measurements.
LAYOUT = """<style id="deck-layout">
html:not(.mode-print, .deck-overview, .deck-frozen) .deck > .slide:not(.active, [data-at-step], [data-warm]) {
  display: none;
}
</style>"""

# Run immediately after the first section, while the rest of the HTML streams in.
# Mirror deck.js fit() until the navigation controls and resize handler take over.
TITLE = """<script id="deck-start">
(() => {
  if (location.search || (location.hash && location.hash !== '#1')) return;
  const deck = document.querySelector('.deck');
  const title = deck.querySelector('.slide');
  const video = title.querySelector('video[data-poster]');
  if (video) video.poster = video.dataset.poster;
  document.documentElement.classList.add('mode-main');
  const scale = Math.min(innerWidth / 1920, (innerHeight - 64) / 1080);
  deck.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
  title.classList.add('active');
})();
</script>"""


def player(early, engine):
    loader = Path(__file__).with_name("lecture-loader.js").read_text()
    return early + "\n;(function () {\n" + loader + "\nstartLecture(function () {\n" + engine + "\n});\n})();\n"


def write_bundle(folder, prefix, contents):
    name = prefix + hashlib.sha256(contents.encode()).hexdigest()[:12] + ".js"
    (folder / name).write_text(contents)
    for old in folder.glob(prefix + "*.js"):
        if old.name != name:
            old.unlink()
    return name


def prepare_start(html, script, figures):
    # Replace the export's script tags or our own previous build.
    html, count = re.subn(r'<script\b[^>]*src="assets/[^"<>]+"[^>]*>\s*</script>\n?', '', html)
    assert count and '</head>' in html and '</section>' in html, "Unexpected lecture markup"
    html = re.sub(r'<link rel="preload" as="script" [^>]+>\n?', '', html)
    html = re.sub(r'<style id="deck-layout">.*?</style>\n?', '', html, flags=re.S)
    html = re.sub(r'\n<script id="deck-start">.*?</script>', '', html, flags=re.S)
    html = html.replace('</head>', f'{LAYOUT}\n<script defer src="{script}" data-figures="{figures}"></script>\n</head>', 1)
    # Attach video URLs only when the slide needs them.
    html = re.sub(r'<video\b[^>]*>', lambda m: m[0].replace(' src="assets/video/', ' data-src="assets/video/'), html)
    return html.replace('</section>', '</section>\n' + TITLE, 1)
