# Lucide subset

`lucide.ttf`: the icon font of every kit (ADR-0016). Source: npm `lucide-static@1.94.0`, `font/lucide.ttf`.
Licence: `LICENSE` (Lucide: ISC; Feather part: MIT), copied as is from the package.
`icons.json`: icon name → code point, the ~145 names in the font subset (a name is the one in `lucide-static`
`font/codepoints.json`; the brand icons `github` and `twitter` are not in the font). `circle-help` is the neutral glyph.

How the subset was made (fonttools 4.69; the ligature table of the original breaks the subsetter, so it is dropped first):

```bash
python3 -c "from fontTools.ttLib import TTFont; f=TTFont('lucide.ttf', lazy=True); [f.__delitem__(t) for t in ('GSUB','GPOS','GDEF') if t in f]; f.save('nolig.ttf')"
pyftsubset nolig.ttf --unicodes=<code points of icons.json, hex, comma separated> --layout-features= --no-hinting --output-file=lucide.ttf
```

Adding an icon: add `name: code point` to `icons.json`, run the two commands, `npm run kitgen`.
