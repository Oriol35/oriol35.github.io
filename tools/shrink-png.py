#!/usr/bin/env python3
"""Shrink PNGs without changing a single pixel.

Usage:  python3 tools/shrink-png.py image.png [more.png ...]

Pixel art uses few colours, so each image is rewritten as a palette PNG (1, 2,
4 or 8 bits per pixel) and compressed several ways; the smallest wins. A file
is only replaced when the result is smaller and decodes to exactly the same
pixels (fully transparent pixels count as one colour, whatever their RGB).
Images with more than 256 colours, interlacing, 16-bit channels or colour
profiles are left as they are.

The add-pixel, add-game and add-book tools run this on every image they copy.
"""

import struct
import sys
import zlib
from collections import Counter
from pathlib import Path

SIGNATURE = b"\x89PNG\r\n\x1a\n"
# Chunks that change how colours look: a file carrying one is left alone.
COLOUR_CHUNKS = {b"gAMA", b"iCCP", b"cHRM", b"sRGB"}


def chunks(data):
    pos = 8
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        yield data[pos + 4:pos + 8], data[pos + 8:pos + 8 + length]
        pos += 12 + length


def decode(data):
    """Returns (width, height, pixels as (r, g, b, a) tuples), or None if unsupported."""
    if data[:8] != SIGNATURE:
        return None
    idat, palette, alpha, head = b"", None, None, None
    for kind, body in chunks(data):
        if kind == b"IHDR":
            head = struct.unpack(">IIBBBBB", body)
        elif kind == b"PLTE":
            palette = body
        elif kind == b"tRNS":
            alpha = body
        elif kind == b"IDAT":
            idat += body
        elif kind in COLOUR_CHUNKS:
            return None
    width, height, depth, colour, _, _, interlace = head
    if interlace or depth == 16 or colour not in (0, 2, 3, 4, 6):
        return None
    if alpha and colour in (0, 2):
        return None  # a single transparent colour key: rare, not worth handling
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[colour]
    stride = (width * channels * depth + 7) // 8
    step = max(1, channels * depth // 8)
    raw = zlib.decompress(idat)
    previous, pixels, p = bytearray(stride), [], 0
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
        previous = line
        for x in range(width):
            if depth < 8:
                bit = x * depth
                value = (line[bit // 8] >> (8 - depth - bit % 8)) & ((1 << depth) - 1)
                samples = [value * (255 // ((1 << depth) - 1)) if colour == 0 else value]
            else:
                samples = list(line[x * channels:(x + 1) * channels])
            if colour == 3:
                k = samples[0]
                pixels.append(tuple(palette[k * 3:k * 3 + 3]) + ((alpha[k] if alpha and k < len(alpha) else 255),))
            elif colour == 6:
                pixels.append(tuple(samples))
            elif colour == 2:
                pixels.append(tuple(samples) + (255,))
            elif colour == 4:
                pixels.append((samples[0],) * 3 + (samples[1],))
            else:
                pixels.append((samples[0],) * 3 + (255,))
    return width, height, pixels


def same(pixels):
    """Fully transparent pixels all look the same, whatever their RGB."""
    return [(0, 0, 0, 0) if px[3] == 0 else px for px in pixels]


def chunk(kind, body):
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def encode(width, height, pixels):
    """The smallest palette PNG for these pixels, or None with over 256 colours."""
    counts = Counter(same(pixels))
    if len(counts) > 256:
        return None
    best = None
    # Transparent colours first, so tRNS stays short; two orders to try.
    for colours in (sorted(counts, key=lambda c: (c[3] == 255, -counts[c])),
                    sorted(counts, key=lambda c: (c[3] == 255, sum(c[:3])))):
        index = {c: i for i, c in enumerate(colours)}
        n = len(colours)
        depth = 1 if n <= 2 else 2 if n <= 4 else 4 if n <= 16 else 8
        rows = []
        flat = same(pixels)
        for y in range(height):
            row = bytearray((width * depth + 7) // 8)
            for x in range(width):
                bit = x * depth
                row[bit // 8] |= index[flat[y * width + x]] << (8 - depth - bit % 8)
            rows.append(bytes(row))
        alphas = bytes(c[3] for c in colours if c[3] < 255)
        for filter_type in (0, 1, 2):
            raw, above = bytearray(), bytes(len(rows[0]))
            for row in rows:
                raw.append(filter_type)
                if filter_type == 0:
                    raw += row
                elif filter_type == 1:
                    raw += bytes((row[i] - (row[i - 1] if i else 0)) & 255 for i in range(len(row)))
                else:
                    raw += bytes((a - b) & 255 for a, b in zip(row, above))
                above = row
            for strategy in range(5):
                for memory in (8, 9):
                    packer = zlib.compressobj(9, zlib.DEFLATED, 15, memory, strategy)
                    body = packer.compress(bytes(raw)) + packer.flush()
                    png = (SIGNATURE + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, depth, 3, 0, 0, 0))
                           + chunk(b"PLTE", b"".join(bytes(c[:3]) for c in colours))
                           + (chunk(b"tRNS", alphas) if alphas else b"")
                           + chunk(b"IDAT", body) + chunk(b"IEND", b""))
                    if best is None or len(png) < len(best):
                        best = png
    return best


def shrink(path):
    """Shrinks one PNG in place. Returns (bytes before, bytes after)."""
    path = Path(path)
    data = path.read_bytes()
    image = decode(data)
    packed = encode(*image) if image else None
    if not packed or len(packed) >= len(data):
        return len(data), len(data)
    check = decode(packed)
    if check[:2] != image[:2] or same(check[2]) != same(image[2]):
        return len(data), len(data)
    path.write_bytes(packed)
    return len(data), len(packed)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__.strip().split("\n\n")[1])
    for name in sys.argv[1:]:
        before, after = shrink(name)
        print(f"{name}: {before} -> {after} bytes" if after < before else f"{name}: kept ({before} bytes)")


if __name__ == "__main__":
    main()
