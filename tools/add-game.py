#!/usr/bin/env python3
"""Add a game to "Games I enjoyed playing".

Run it from anywhere:  python3 tools/add-game.py

It asks for the game's details, shows the entry it will write and only changes
index.html (and copies the icon into assets/games/) once you say yes. Order
does not matter: the page sorts the list A to Z and counts it by itself.

The icon must be a 16x16 PNG in one colour on a transparent background: the
page uses only its shape and paints it in the row's colour (orange for indie
games). It is copied as assets/games/<title>.png (lowercase, no accents) and
shrunk without changing a pixel.
"""

import html
import importlib.util
import re
import shutil
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
ICONS = ROOT / "assets" / "games"

sys.dont_write_bytecode = True  # no __pycache__ folder next to the tools
# The prompts, paths and PNG reading are shared with the book tool.
_spec = importlib.util.spec_from_file_location("add_book", Path(__file__).with_name("add-book.py"))
book_tool = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(book_tool)
ask, ask_number, yes, slug, local_path, read_png = (book_tool.ask, book_tool.ask_number, book_tool.yes,
                                                    book_tool.slug, book_tool.local_path, book_tool.read_png)
shrink = book_tool.shrink

LIST = re.compile(r'(<ul class="games-list"[^>]*>)(?P<items>.*?)(?P<indent>[ \t]*)</ul>', re.S)


def ask_icon(title):
    """Returns (source, target) for the icon, or (None, None) to leave it empty."""
    while True:
        answer = ask("Icon PNG (16x16, one colour on transparent; Enter for none yet)", required=False)
        if not answer:
            return None, None
        source = local_path(answer)
        if not source.is_file():
            print(f"  Can't find {source}.")
            continue
        try:
            width, height, pixels = read_png(source)
        except (ValueError, KeyError, zlib.error) as error:
            print(f"  Can't read it: {error}.")
            continue
        if (width, height) != (16, 16):
            print(f"  It is {width}x{height}; icons are 16x16 at 1x.")
            if not yes("  Use it anyway?", default=False):
                continue
        opaque = {px[:3] for row in pixels for px in row if px[3] > 0}
        if not opaque:
            print("  It is completely transparent.")
            continue
        if len(opaque) > 1:
            print(f"  It has {len(opaque)} colours; only its shape shows, painted in the row's colour.")
        if any(0 < px[3] < 255 for row in pixels for px in row):
            print("  Some pixels are half transparent; they will look faded.")
        name = ask("File name in assets/games/", f"{slug(title)}.png")
        if not name.endswith(".png"):
            name += ".png"
        target = ICONS / name
        if target.exists() and target.resolve() != source.resolve() and not yes(f"  {name} already exists. Replace it?", default=False):
            continue
        return source, target


def entry(indent, fields):
    """The <li> for one game, in the same layout as the ones already there."""
    inner = indent + "  "
    head = inner + "  "
    cls = "game indie" if fields["indie"] else "game"
    icon = f' style="--icon: url(assets/games/{fields["icon"]})"' if fields["icon"] else ""
    title = html.escape(fields["title"], quote=False)
    if fields["link"]:
        title_html = (f'<a class="game-title" href="{html.escape(fields["link"])}" target="_blank" '
                      f'rel="noopener noreferrer">{title}<span class="game-arrow" aria-hidden="true">&nbsp;↗</span></a>')
    else:
        title_html = f'<span class="game-title">{title}</span>'
    meta = html.escape(f'{fields["studio"]} ({fields["year"]})', quote=False)
    quote = html.escape(fields["quote"], quote=False)
    return "\n".join([
        f'{inner}<li class="{cls}">',
        f'{head}<span class="game-icon"{icon} aria-hidden="true"></span>',
        f'{head}<div class="game-head">',
        f'{head}  {title_html}',
        f'{head}  <p class="game-meta">{meta}</p>',
        f'{head}</div>',
        f'{head}<p class="game-quote">“{quote}”</p>',
        f'{inner}</li>',
    ])


def main():
    text = INDEX.read_text(encoding="utf-8")
    found = LIST.search(text)
    if not found:
        sys.exit("No games list found in index.html.")
    titles = [html.unescape(re.sub(r"<[^>]+>", "", t)).replace("\u00a0↗", "").strip()
              for t in re.findall(r'class="game-title"[^>]*>(.*?)</(?:a|span)>', found.group("items"), re.S)]
    print("Games now:", ", ".join(titles))
    print()
    title = ask("Title")
    if title.lower() in (t.lower() for t in titles) and not yes("  It is already on the list. Add it again?", default=False):
        sys.exit("Nothing changed.")
    link = ask("MobyGames page (Enter to skip)", required=False)
    studio = ask("Studio")
    year = ask_number("Year it came out", 1950, 2100)
    indie = yes("Indie game? (shown in orange)", default=False)
    source, target = ask_icon(title)
    quote = ask("Your quote (**bold** and [text](https://...) work; no need for quotation marks)")
    quote = quote.strip().strip("“”\"").strip()
    fields = {"title": title, "link": link, "studio": studio, "year": year, "indie": indie,
              "icon": target.name if target else "", "quote": quote}
    indent = found.group("indent")
    new = entry(indent, fields)
    print(f"\n{new}")
    if source:
        print(f"Icon: {source} -> {target.relative_to(ROOT)}")
    if not yes("Write it?"):
        sys.exit("Nothing changed.")
    if source:
        ICONS.mkdir(parents=True, exist_ok=True)
        if source.resolve() != target.resolve():
            shutil.copyfile(source, target)
        shrink(target)
    at = found.start("indent")
    INDEX.write_text(text[:at] + new + "\n" + text[at:], encoding="utf-8")
    print("Done. Reload the page to see it, then commit index.html and the icon.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("\nNothing changed.")
