# Fonts

Self-hosted and trimmed to the characters the site uses. All four are under the SIL Open Font License (see the `OFL-*.txt` files).

| File | Source | Kept |
|---|---|---|
| `portfolio-sans.woff2` | IBM Plex Sans | weights 400–500 |
| `portfolio-serif.woff2` | IBM Plex Serif | weight 400 |
| `jetbrains-mono.woff2` | JetBrains Mono | weights 400–500, code ligatures |
| `unbounded.woff2` | Unbounded | weight 300 |

The two Plex files are renamed "Portfolio Sans" and "Portfolio Serif" because "Plex" is a Reserved Font Name: a modified copy, such as this subset, may not use it.

## Adding characters

Characters outside the set below fall back to a system font. To add some, start from the full fonts (Google Fonts or each project's releases), add the code points to `U`, and rebuild. Needs `fonttools` and `brotli` (`pip install fonttools brotli`).

```bash
U="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+20AC"

fonttools varLib.instancer IBMPlexSans.ttf wght=400:500 -o sans.ttf
fonttools varLib.instancer JetBrainsMono.ttf wght=400:500 -o mono.ttf

pyftsubset sans.ttf --unicodes="$U" --flavor=woff2 --no-hinting --layout-features='kern,liga,calt' --output-file=portfolio-sans.woff2
```

Repeat `pyftsubset` for each font. After rebuilding a Plex file, rename it again (name IDs 1, 3, 4, 6 and the named-instance names) so "Plex" does not appear.
