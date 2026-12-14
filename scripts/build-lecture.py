"""Rebuild the Physics lecture player and its on-demand animation bundle."""
from pathlib import Path
from lecture_start import prepare_start, player, write_bundle

root = Path(__file__).resolve().parents[1] / "physics_animation_lecture"
assets = root / "assets"


def concat(sources):
    return "\n".join(";/* Source: " + str(p.relative_to(root)) + " */\n" + p.read_text()
                     for p in sources)


early = concat([assets / "katex/katex.min.js", assets / "katex/auto-render.min.js", assets / "anim.js"])
figures = concat(sorted((assets / "anim").glob("*.js")))
engine = player(early, (assets / "deck.js").read_text())
script = write_bundle(assets, "lecture.", engine)
lazy = write_bundle(assets, "figures.", figures)
page = root / "index.html"
page.write_text(prepare_start(page.read_text(), 'assets/' + script, 'assets/' + lazy))
print(f"Player: {script} ({len(engine.encode()):,} bytes), figures: {lazy} ({len(figures.encode()):,} bytes)")
