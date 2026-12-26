#!/usr/bin/env python3
"""Pack an STL into the site's small mesh format.

Usage: python3 tools/pack-print.py model.stl assets/prints/name.bin [max_triangles]

Format (little-endian): "P3D1", u32 vertex count, u32 triangle count,
int16 xyz per vertex (unit sphere scaled to 32767, Y up), padded to 4 bytes,
then u16 (or u32 when there are 65536+ vertices) indices, 3 per triangle.
Meshes over max_triangles are simplified by vertex clustering.
"""
import struct, sys, re, math


def read_stl(path):
    data = open(path, "rb").read()
    n = struct.unpack_from("<I", data, 80)[0] if len(data) >= 84 else 0
    tris = []
    if 84 + n * 50 == len(data):
        for i in range(n):
            v = struct.unpack_from("<9f", data, 84 + i * 50 + 12)
            tris.append((v[0:3], v[3:6], v[6:9]))
    else:
        vs = [tuple(map(float, m.groups())) for m in re.finditer(rb"vertex\s+(\S+)\s+(\S+)\s+(\S+)", data)]
        tris = [tuple(vs[i:i + 3]) for i in range(0, len(vs) - 2, 3)]
    # Z up (slicers) to Y up (viewer)
    return [tuple((p[0], p[2], -p[1]) for p in t) for t in tris]


def weld(tris, key):
    idx, verts, faces = {}, [], []
    for t in tris:
        f = []
        for p in t:
            k = key(p)
            if k not in idx:
                idx[k] = len(verts)
                verts.append([0.0, 0.0, 0.0, 0])
            v = verts[idx[k]]
            v[0] += p[0]; v[1] += p[1]; v[2] += p[2]; v[3] += 1
            f.append(idx[k])
        if f[0] != f[1] and f[1] != f[2] and f[0] != f[2]:
            faces.append(tuple(f))
    seen, out = set(), []
    for f in faces:
        s = tuple(sorted(f))
        if s not in seen:
            seen.add(s)
            out.append(f)
    return [(v[0] / v[3], v[1] / v[3], v[2] / v[3]) for v in verts], out


def main():
    src, dst = sys.argv[1], sys.argv[2]
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 12000
    tris = read_stl(src)
    mn = [min(p[k] for t in tris for p in t) for k in range(3)]
    mx = [max(p[k] for t in tris for p in t) for k in range(3)]
    c = [(a + b) / 2 for a, b in zip(mn, mx)]
    r = math.dist(mn, mx) / 2 or 1
    tris = [tuple(tuple((p[k] - c[k]) / r for k in range(3)) for p in t) for t in tris]
    verts, faces = weld(tris, lambda p: tuple(round(x * 1e5) for x in p))
    grid = 256
    while len(faces) > limit and grid > 8:
        grid = int(grid * 0.85)
        verts, faces = weld([tuple(verts[i] for i in f) for f in faces], lambda p, g=grid: tuple(math.floor((x + 1) * g / 2) for x in p))
    big = len(verts) >= 65536
    out = bytearray(b"P3D1" + struct.pack("<II", len(verts), len(faces)))
    for v in verts:
        out += struct.pack("<3h", *(max(-32767, min(32767, round(x * 32767))) for x in v))
    while len(out) % 4:
        out += b"\0"
    fmt = "<3I" if big else "<3H"
    for f in faces:
        out += struct.pack(fmt, *f)
    open(dst, "wb").write(out)
    print(f"{src.rsplit('/', 1)[-1]}: {len(tris)} -> {len(faces)} triangles, {len(verts)} vertices, {len(out) / 1024:.1f} KB")


main()
