#!/usr/bin/env python3
"""Add a book to the Reading shelf, or update the page of the current one.

Run it from anywhere:  python3 tools/add-book.py

It asks for everything it needs, shows the line it will write and only changes
index.html (and copies the cover into assets/reading/) once you say yes.

- Start a new book: it goes first on the shelf with its page numbers, and the
  book you were reading becomes the first "read" one.
- Add a book already read: it goes right after the current book (the most
  recent read) or at the end of the shelf (the oldest).
- Update progress: asks for the page you are on now.

The cover must be a 32x48 PNG. It is copied as assets/reading/<title>.png
(lowercase, no accents) and shrunk without changing a pixel, and the spine colour is read from its spine strip
(the three columns on its left edge); you can type another one.
"""

import html
import importlib.util
import re
import shutil
import struct
import sys
import unicodedata
import zlib
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
COVERS = ROOT / "assets" / "reading"
BOOK_LINE = re.compile(r'^(?P<indent>[ \t]*)<button class="book"[^\n]*</button>$', re.M)
ORDER = ["title", "author", "author-link", "cover", "colour", "link", "page", "pages", "note"]


def shrink(path):
    """Shrinks a copied image with tools/shrink-png.py (same pixels, fewer bytes)."""
    spec = importlib.util.spec_from_file_location("shrink_png", Path(__file__).with_name("shrink-png.py"))
    tool = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(tool)
    before, after = tool.shrink(path)
    if after < before:
        print(f"  Shrunk {path.name}: {before} -> {after} bytes, same pixels.")


def ask(prompt, default=None, required=True):
    """Asks until it gets an answer (or the default, shown in brackets)."""
    shown = f" [{default}]" if default else ""
    while True:
        answer = input(f"{prompt}{shown}: ").strip()
        if answer:
            return answer
        if default is not None:
            return default
        if not required:
            return ""
        print("  This one is needed.")


def ask_number(prompt, low=1, high=None):
    while True:
        answer = ask(prompt)
        if answer.isdigit() and int(answer) >= low and (high is None or int(answer) <= high):
            return int(answer)
        limit = f" between {low} and {high}" if high else f" of at least {low}"
        print(f"  Type a whole number{limit}.")


def yes(prompt, default=True):
    answer = input(f"{prompt} [{'Y/n' if default else 'y/N'}]: ").strip().lower()
    return default if not answer else answer in ("y", "yes", "s", "si", "sí")


def slug(title):
    plain = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-") or "book"


def local_path(text):
    """Accepts a Linux path, or a Windows one such as D:\\Pictures\\cover.png."""
    text = text.strip().strip('"').strip("'")
    drive = re.match(r"^([A-Za-z]):[\\/](.*)$", text)
    if drive:
        text = f"/mnt/{drive.group(1).lower()}/{drive.group(2).replace(chr(92), '/')}"
    return Path(text).expanduser()


def read_png(path):
    """Returns (width, height, pixels as rows of (r, g, b, a)) for 8-bit PNGs."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG file")
    pos, idat, palette, alpha = 8, b"", None, None
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        kind, chunk = data[pos + 4:pos + 8], data[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            width, height, depth, colour, _, _, interlace = struct.unpack(">IIBBBBB", chunk)
        elif kind == b"PLTE":
            palette = chunk
        elif kind == b"tRNS":
            alpha = chunk
        elif kind == b"IDAT":
            idat += chunk
        pos += 12 + length
    if interlace:
        raise ValueError("interlaced PNGs are not supported; export it without interlacing")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[colour]
    if depth != 8 and colour != 3:
        raise ValueError("export it as an 8-bit PNG")
    stride = (width * channels * depth + 7) // 8
    step = max(1, channels * depth // 8)
    raw, rows, previous, p = zlib.decompress(idat), [], bytearray(stride), 0
    for _ in range(height):
        kind, line = raw[p], bytearray(raw[p + 1:p + 1 + stride])
        p += 1 + stride
        for i in range(stride):
            a = line[i - step] if i >= step else 0
            b = previous[i]
            c = previous[i - step] if i >= step else 0
            if kind == 1:
                line[i] = (line[i] + a) & 255
            elif kind == 2:
                line[i] = (line[i] + b) & 255
            elif kind == 3:
                line[i] = (line[i] + (a + b) // 2) & 255
            elif kind == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(bytes(line))
        previous = line
    pixels = []
    for row in rows:
        out = []
        for x in range(width):
            if colour == 6:
                out.append(tuple(row[x * 4:x * 4 + 4]))
            elif colour == 2:
                out.append(tuple(row[x * 3:x * 3 + 3]) + (255,))
            elif colour == 0:
                out.append((row[x],) * 3 + (255,))
            elif colour == 4:
                out.append((row[x * 2],) * 3 + (row[x * 2 + 1],))
            else:
                bit = x * depth
                k = (row[bit // 8] >> (8 - depth - bit % 8)) & ((1 << depth) - 1)
                out.append(tuple(palette[k * 3:k * 3 + 3]) + ((alpha[k] if alpha and k < len(alpha) else 255),))
        pixels.append(out)
    return width, height, pixels


def spine_colour(pixels):
    strip = Counter(px[:3] for row in pixels for px in row[:3] if px[3] > 0)
    if not strip:
        return None
    r, g, b = strip.most_common(1)[0][0]
    return f"#{r:02x}{g:02x}{b:02x}"


def book_line(indent, fields):
    parts = [f'data-{k}="{html.escape(str(fields[k]), quote=True)}"' for k in ORDER if fields.get(k) not in (None, "")]
    return f'{indent}<button class="book" type="button" {" ".join(parts)}></button>'


def attrs(line):
    return {k: html.unescape(v) for k, v in re.findall(r'data-([a-z-]+)="([^"]*)"', line)}


def ask_cover(title):
    while True:
        source = local_path(ask("Cover PNG (32x48; a Windows path such as D:\\...\\cover.png works)"))
        if not source.is_file():
            print(f"  Can't find {source}.")
            continue
        try:
            width, height, pixels = read_png(source)
        except (ValueError, KeyError, zlib.error) as error:
            print(f"  Can't read it: {error}.")
            continue
        if (width, height) != (32, 48):
            print(f"  It is {width}x{height}; covers are 32x48 at 1x (shrink it with nearest-neighbour).")
            if not yes("  Use it anyway?", default=False):
                continue
        target = COVERS / f"{slug(title)}.png"
        name = ask("File name in assets/reading/", target.name)
        if not name.endswith(".png"):
            name += ".png"
        target = COVERS / name
        if target.exists() and target.resolve() != source.resolve() and not yes(f"  {name} already exists. Replace it?", default=False):
            continue
        return source, target, spine_colour(pixels)


def ask_book(current):
    print()
    title = ask("Title (as on your edition)")
    author = ask("Author")
    author_link = ask("Author's Wikipedia page (Enter to skip)", required=False)
    link = ask("Open Library page (Enter to skip)", required=False)
    source, target, colour = ask_cover(title)
    hint = f"read from its spine strip: {colour}" if colour else "Enter for an automatic one"
    colour = ask(f"Spine colour ({hint})", colour, required=False)
    if colour and not re.fullmatch(r"#[0-9a-fA-F]{6}", colour):
        print("  Not a #rrggbb colour; using an automatic one.")
        colour = ""
    fields = {"title": title, "author": author, "author-link": author_link, "link": link,
              "cover": f"assets/reading/{target.name}", "colour": colour}
    if current:
        fields["pages"] = ask_number("Pages in the book")
        fields["page"] = ask_number("Page you are on now", 0, fields["pages"])
    fields["note"] = ask("Note (optional; **bold** and [text](https://...) work)", required=False)
    return fields, source, target


def main():
    text = INDEX.read_text(encoding="utf-8")
    lines = list(BOOK_LINE.finditer(text))
    if not lines:
        sys.exit("No books found in index.html.")
    indent = lines[0].group("indent")
    first = attrs(lines[0].group(0))
    reading = "page" in first and "pages" in first
    print("Reading shelf:", ", ".join(attrs(m.group(0))["title"] for m in lines))
    if reading:
        print(f"Reading now: {first['title']}, page {first['page']} of {first['pages']}.")
    print("\n  1  Start a new book (it goes first; the current one becomes read)")
    print("  2  Add a book I've already read")
    print("  3  Update the page of my current book")
    choice = ask("Choose 1, 2 or 3")

    if choice == "3":
        if not reading:
            sys.exit("The first book has no page numbers, so there is no current book.")
        page = ask_number(f"Page you are on now (of {first['pages']})", 0, int(first["pages"]))
        first["page"] = page
        new = book_line(indent, first)
        print(f"\n{new.strip()}")
        if yes("Write it?"):
            INDEX.write_text(text[:lines[0].start()] + new + text[lines[0].end():], encoding="utf-8")
            print("Done. Reload the page to see it.")
        return

    if choice not in ("1", "2"):
        sys.exit("Nothing changed.")
    fields, source, target = ask_book(current=choice == "1")
    new = book_line(indent, fields)

    if choice == "1":
        # The book you were reading becomes the first read one.
        old = {k: v for k, v in first.items() if k not in ("page", "pages")}
        edits = [(lines[0], f"{new}\n{book_line(indent, old)}")]
        where = "first, as the book you are reading now"
    else:
        at_end = ask("Where: 1 right after the current book (read most recently), 2 at the end (oldest)", "1") == "2"
        if at_end:
            edits = [(lines[-1], f"{lines[-1].group(0)}\n{new}")]
        elif reading:
            edits = [(lines[0], f"{lines[0].group(0)}\n{new}")]
        else:
            edits = [(lines[0], f"{new}\n{lines[0].group(0)}")]
        where = "at the end of the shelf" if at_end else "right after the current book"

    print(f"\nIt goes {where}:\n{new.strip()}")
    print(f"Cover: {source} -> {target.relative_to(ROOT)}")
    if not yes("Write it?"):
        sys.exit("Nothing changed.")
    COVERS.mkdir(parents=True, exist_ok=True)
    if source.resolve() != target.resolve():
        shutil.copyfile(source, target)
    shrink(target)
    for match, replacement in sorted(edits, key=lambda e: e[0].start(), reverse=True):
        text = text[:match.start()] + replacement + text[match.end():]
    INDEX.write_text(text, encoding="utf-8")
    print("Done. Reload the page to see it, then commit index.html and the cover.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("\nNothing changed.")
