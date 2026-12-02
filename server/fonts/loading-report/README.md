# Invoice loading report fonts

The loading report renderer embeds only the glyphs used in each PDF. The server reads these repository assets directly from `server/fonts/loading-report`, the same deployment layout used by the other server PDF fonts. Font installation and network access are unnecessary at runtime.

- `DejaVuSans.ttf` and `DejaVuSans-Bold.ttf` are unmodified DejaVu Sans 2.37 faces from Debian's `fonts-dejavu-core` package. Its included license covers the Bitstream Vera and Arev portions.
- `NotoSansCJKsc-Regular.otf.br` contains the full Simplified Chinese face from Noto Sans CJK 2.004, as distributed in Debian's `fonts-noto-cjk` package. FontTools extracted face 2 (zero-based) from `NotoSansCJK-Regular.ttc` as an OpenType file, and Node compressed the complete result using Brotli in font mode at quality 11. The decompressed 16,437,340-byte OpenType file has SHA-256 `b7b6dfe5fac72f800ee595b050cad6716c155e7cc65ff05b620968860c2d1f68`. The accompanying file contains the SIL Open Font License.
- `coverage.json` records both faces' Unicode character maps as regular-expression character classes. For each FontTools `TTFont.getBestCmap()` result, exclude `.notdef`, sort the code points, and combine consecutive points. Encode single points as `\u{hex}` and ranges as `\u{first}-\u{last}`. Keep the map in sync when replacing either font.
