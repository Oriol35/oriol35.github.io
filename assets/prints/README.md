# 3D prints

Each model has five files, plus `render.js`, the renderer shared by the site and the poster tool:

- `name.bin`: the mesh, simplified to about 12,000 triangles at most.
- `name-186.png` and `name-118.png`: the still poster the viewer shows before the model loads (desktop and phone).
- `name-61.png` and `name-27.png`: the thumbnail tile (desktop and phone).

## Mesh format

Little-endian. The model is centred, scaled to fit the unit sphere and stored Y up.

| Bytes | Content |
|---|---|
| 4 | `P3D1` |
| 4 | vertex count (u32) |
| 4 | triangle count (u32) |
| 6 per vertex | x, y, z as int16 (value / 32767) |
| 0–2 | padding to a multiple of 4 |
| 6 per triangle | three u16 indices (u32 when there are 65,536 vertices or more) |

The posters are rendered with the same shader as the viewer, at the model's starting
view (`data-view` on its tile) and in its four colours (`data-ramp`), so the swap from
poster to live model is seamless.

## Adding a model

1. Pack the STL: `python3 tools/pack-print.py path/to/model.stl assets/prints/name.bin`.
   It prints the original triangle count, which goes in the tile's `data-polygons`.
2. In `index.html`, copy a `.prints-tile` button and set `data-model="name"`, the title,
   dates, `data-polygons`, `data-ramp` (four colours, dark to light), `--hue` (the second
   colour) and `data-view` (starting turn and tilt).
3. Serve the site locally, open `/tools/print-posters.html` and save the four images it
   shows for the new model into this folder. Then shrink them (same pixels, about a
   quarter of the size): `python3 tools/shrink-png.py assets/prints/name-*.png`.

The image addresses in `index.html` end in a version tag, such as `?v=2`. When you
re-render stills that already exist (a new zoom, new colours), raise the number on every
`assets/prints/*.png` address, so no browser keeps showing its old copy. A new model can
use the current number.
