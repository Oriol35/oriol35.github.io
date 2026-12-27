#!/usr/bin/env python3
"""Add a pixel art piece to the "Pixel art" section.

Run it from anywhere:  python3 tools/add-pixel.py

It asks for the folder the image is in (a Linux path, or a Windows one such as
D:\\ORDINADOR\\Imatges\\PixelArt\\Pixel), lets you pick the PNG and where it
goes (before or after any piece), shows what it will write and only changes
index.html (and copies the image into assets/pixel/) once you say yes.

- Size: read from the PNG itself, any size works (the page scales each piece
  to fill the frame on its own).
- Date: the month the file was last saved. You can type another month, or the
  path of another file to take its date (an older copy, an .ase file...).
- Note: Enter leaves a placeholder ("TODO: ...") to fill in later in
  index.html; the script prints the line it is on.

The image is copied as assets/pixel/<title>.png (lowercase, no accents) and
shrunk without changing a pixel. The line under the slideshow shows the years of
the first and last pieces by itself.
"""

import datetime
import html
import importlib.util
import re
import shutil
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
PIECES = ROOT / "assets" / "pixel"

sys.dont_write_bytecode = True  # no __pycache__ folder next to the tools
# The prompts, slugs and Windows paths are shared with the book tool.
_spec = importlib.util.spec_from_file_location("add_book", Path(__file__).with_name("add-book.py"))
book_tool = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(book_tool)
ask, yes, slug, shrink = book_tool.ask, book_tool.yes, book_tool.slug, book_tool.shrink

SLIDE = re.compile(r'^(?P<indent>[ \t]*)<div class="pixel-slide">.*</div>$', re.M)
MARK = re.compile(r'^(?P<indent>[ \t]*)<span class="pixel-mark"[^\n]*</span>$', re.M)
MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]
PLACEHOLDER = "TODO: write a note about this piece."


def local_path(text):
    """A Linux path, a Windows one (D:\\...) or a WSL share (\\\\wsl.localhost\\Arch\\...)."""
    text = text.strip().strip('"').strip("'")
    share = re.match(r"^[\\/]{2}wsl(?:\.localhost|\$)[\\/][^\\/]+(.*)$", text, re.I)
    if share:
        return Path(share.group(1).replace("\\", "/") or "/")
    return book_tool.local_path(text)


def png_size(path):
    """Width and height from the PNG header, without reading the pixels."""
    with open(path, "rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n" or head[12:16] != b"IHDR":
        raise ValueError(f"{path.name} is not a PNG.")
    return struct.unpack(">II", head[16:24])


def attrs(line):
    return {k: html.unescape(v) for k, v in re.findall(r'([\w-]+)="([^"]*)"', line)}


def ask_image():
    """Asks for a folder (or a file) and lets you pick one of its PNGs."""
    while True:
        place = local_path(ask("Image folder, or the image itself (Linux or Windows path)"))
        if place.is_file():
            return place
        if not place.is_dir():
            print(f"  Cannot find {place}. (Is the drive mounted under /mnt?)")
            continue
        pngs = sorted((p for p in place.iterdir() if p.suffix.lower() == ".png" and p.is_file()),
                      key=lambda p: p.stat().st_mtime, reverse=True)
        if not pngs:
            print("  No PNG files in that folder.")
            continue
        print("  PNGs there, newest first:")
        for i, p in enumerate(pngs, 1):
            try:
                w, h = png_size(p)
                size = f"{w}x{h}"
            except (OSError, ValueError):
                size = "not readable"
            saved = datetime.date.fromtimestamp(p.stat().st_mtime).isoformat()
            print(f"  {i:>3}. {p.name}  ({size}, saved {saved})")
        while True:
            pick = ask("  Number or file name", default="1")
            if pick.isdigit() and 1 <= int(pick) <= len(pngs):
                return pngs[int(pick) - 1]
            named = [p for p in pngs if p.name.lower() in (pick.lower(), pick.lower() + ".png")]
            if named:
                return named[0]
            print("  Not one of the files listed.")


def month_of(path):
    saved = datetime.date.fromtimestamp(path.stat().st_mtime)
    return saved.year, saved.month


def parse_month(text):
    """'Dec 2019', 'December 2019', '2019-12' or '12/2019' -> (2019, 12)."""
    text = text.strip()
    iso = re.match(r"^(\d{4})-(\d{1,2})(?:-\d{1,2})?$", text)
    if iso:
        year, month = int(iso.group(1)), int(iso.group(2))
    else:
        slash = re.match(r"^(\d{1,2})/(\d{4})$", text)
        named = re.match(r"^([A-Za-z]+)\.?\s+(\d{4})$", text)
        if slash:
            month, year = int(slash.group(1)), int(slash.group(2))
        elif named:
            word = named.group(1).lower()
            found = [i for i, m in enumerate(MONTHS, 1) if len(word) >= 3 and m.lower().startswith(word)]
            if not found:
                return None
            month, year = found[0], int(named.group(2))
        else:
            return None
    return (year, month) if 1 <= month <= 12 and 1900 <= year <= 2100 else None


def ask_date(image):
    year, month = month_of(image)
    default = f"{MONTHS[month - 1][:3]} {year}"
    print(f"Date: the file was saved in {MONTHS[month - 1]} {year}.")
    while True:
        answer = ask("  Month it was made (e.g. Dec 2019), or a file to take the date from", default=default)
        parsed = parse_month(answer)
        if parsed:
            return parsed
        other = local_path(answer)
        if other.is_file():
            y, m = month_of(other)
            print(f"  {other.name} was saved in {MONTHS[m - 1]} {y}.")
            return y, m
        print("  Type a month and year, such as Dec 2019 or 2019-12, or a file's path.")


def piece_month(mark):
    """(year, month) of an existing mark, for the age-order check."""
    return parse_month(mark.get("data-long-date", "")) or parse_month(mark.get("data-date", "")) or (0, 0)


def ask_position(marks):
    total = len(marks)
    print("\nPieces now:")
    for i, m in enumerate(marks, 1):
        print(f"  {i:>2}. {m.get('data-title', '?')} — {m.get('data-date', '?')}")
    print("Where does it go? 'before 4', 'after 3', 'start', 'end' or just a number")
    print(f"(the position it will have, 1 to {total + 1}).")
    while True:
        answer = ask("  Position", default="end").lower().strip()
        if answer in ("start", "first"):
            return 0
        if answer in ("end", "last"):
            return total
        rel = re.match(r"^(before|after|b|a)\s*(\d+)$", answer)
        if rel and 1 <= int(rel.group(2)) <= total:
            n = int(rel.group(2))
            return n - 1 if rel.group(1).startswith("b") else n
        if answer.isdigit() and 1 <= int(answer) <= total + 1:
            return int(answer) - 1
        print("  Try 'before 4', 'after 3', 'start', 'end' or a number in range.")


def main():
    text = INDEX.read_text(encoding="utf-8")
    slides = list(SLIDE.finditer(text))
    marks = list(MARK.finditer(text))
    if not slides or len(slides) != len(marks):
        sys.exit(f"index.html has {len(slides)} pixel slides and {len(marks)} marks; they should match.")
    mark_attrs = [attrs(m.group(0)) for m in marks]

    image = ask_image()
    width, height = png_size(image)
    print(f"Picked {image.name}: {width} x {height} px.")
    if max(width, height) > 256 and not yes(
            "  That is big for pixel art: the page scales every piece to fit the frame, so a "
            "piece this size is shrunk and its pixels no longer show. Use it anyway?", default=False):
        sys.exit("Nothing changed.")

    default_title = re.sub(r"[-_]+", " ", image.stem).strip().capitalize()
    title = ask("Title", default=default_title)
    target = PIECES / f"{slug(title)}.png"
    if target.exists() and not yes(f"  {target.relative_to(ROOT)} already exists. Overwrite it?", default=False):
        sys.exit("Nothing changed.")
    year, month = ask_date(image)
    short, long = f"{MONTHS[month - 1][:3]} {year}", f"{MONTHS[month - 1]} {year}"
    note = ask(f"Note (**bold** and [text](https://...) work; Enter leaves a placeholder)", required=False)
    note = note.replace('"', "'") or PLACEHOLDER
    at = ask_position(mark_attrs)

    # Pieces are meant to be oldest first: say so if this one breaks the order.
    before = [piece_month(m) for m in mark_attrs[:at]]
    after = [piece_month(m) for m in mark_attrs[at:]]
    if any(d > (year, month) for d in before) or any((0, 0) < d < (year, month) for d in after):
        print(f"\n  Note: {short} breaks the oldest-first order of the pieces around it.")

    src = f"assets/pixel/{target.name}"
    esc = lambda s: html.escape(s, quote=True)
    indent_s, indent_m = slides[0].group("indent"), marks[0].group("indent")
    slide = (f'{indent_s}<div class="pixel-slide"><img class="pixel-image" src="{src}" '
             f'alt="{esc(title)}, pixel art, {long}" width="{width}" height="{height}" loading="lazy"></div>')
    mark = (f'{indent_m}<span class="pixel-mark" data-src="{src}" data-title="{esc(title)}" '
            f'data-date="{short}" data-long-date="{long}" data-note="{esc(note)}"></span>')
    print(f"\n{slide.strip()}\n{mark.strip()}")
    print(f"Image: {image} -> {target.relative_to(ROOT)}")
    print(f"Position {at + 1} of {len(marks) + 1}")
    if not yes("Write it?"):
        sys.exit("Nothing changed.")

    # Insert from the end of the file backwards so earlier offsets stay valid.
    def spot(matches):
        return matches[at].start() if at < len(matches) else matches[-1].end() + 1
    s_at, m_at = spot(slides), spot(marks)
    for pos, line in sorted([(s_at, slide), (m_at, mark)], reverse=True):
        if pos > len(text) or text[pos - 1] != "\n":
            pos = text.index("\n", pos - 1) + 1
        text = text[:pos] + line + "\n" + text[pos:]

    # The first piece's counter and the slider's total.
    new_total = len(marks) + 1
    text = re.sub(r'(<p class="pixel-count">\d+ / )\d+(</p>)', rf"\g<1>{new_total:02d}\g<2>", text, count=1)
    text = re.sub(r'(class="pixel-track"[^>]*aria-valuemax=")\d+', rf"\g<1>{new_total}", text, count=1)
    text = re.sub(r'(class="pixel-track"[^>]*aria-valuetext="[^"]*, 1 of )\d+', rf"\g<1>{new_total}", text, count=1)
    if at == 0:
        # A new first piece: it becomes the current mark, and the details shown
        # before the script runs describe it.
        text = text.replace(" data-current ", " ", 1).replace(mark.strip(), mark.strip().replace(
            '<span class="pixel-mark" ', '<span class="pixel-mark" data-current ', 1), 1)
        mark = mark.replace('<span class="pixel-mark" ', '<span class="pixel-mark" data-current ', 1)
        text = re.sub(r'(<p class="pixel-name">)[^<]*', lambda m: m.group(1) + esc(title), text, count=1)
        text = re.sub(r'(<span class="pixel-date">)[^<]*', rf"\g<1>{short}", text, count=1)
        text = re.sub(r'(<span class="pixel-size">)[^<]*', rf"\g<1>· {width} × {height} px", text, count=1)
        plain = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", note).replace("**", "")
        text = re.sub(r'(<p class="pixel-note">).*?(</p>)', lambda m: m.group(1) + esc(plain) + m.group(2),
                      text, count=1, flags=re.S)
        text = re.sub(r'(class="pixel-track"[^>]*aria-valuetext=")[^,"]*, [^,"]*,',
                      lambda m: f"{m.group(1)}{esc(title)}, {short},", text, count=1)

    PIECES.mkdir(parents=True, exist_ok=True)
    if image.resolve() != target.resolve():
        shutil.copyfile(image, target)
    shrink(target)
    INDEX.write_text(text, encoding="utf-8")
    line_no = text[:text.index(mark)].count("\n") + 1
    if note == PLACEHOLDER:
        print(f"Fill in its note: index.html line {line_no} (search for {PLACEHOLDER!r}).")
    print("Done. Reload the page to see it, then commit index.html and the image.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("\nNothing changed.")
