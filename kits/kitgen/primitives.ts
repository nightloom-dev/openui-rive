// The shared drawing of the KIT.md primitives (ADR-0021 p.3): one function each, in the theme's colors, motion and
// Tokens. A kit replaces any of them with its own (kits/kitgen/kits/<kit>/); what it does not replace is drawn here.
import { centered, clear, DEFAULTS, FILL, K, margin, middle, pad, PILL, SIZES, UNBOUNDED, X, type Draw, type Key,
  type Look, type Primitive, type Track } from './draw.ts';
import { defs } from './riv.ts';

const CORNERS = ['cornerRadiusTL', 'cornerRadiusTR', 'cornerRadiusBR', 'cornerRadiusBL'] as const;
// Stroke width of the Arc band: it reaches from the hole to past the circle, where the clip cuts it.
// ponytail: a ring thicker than BAND px (a pie over 512 px across) misses its outer edge; a wider band leaves
// pinholes near the center of a pie (SwiftShader, 384 px and up), so a bigger Arc needs another construction.
const BAND = 256;

export const DRAW: Record<Primitive, Draw> = {
  // Theme options: `drawOutline` trims the outline from 0 to 1 while entering; `edge` adds a toned stripe at the
  // left (hidden with the rest by `clear`), the root clips it to the corners.
  Surface: ({ th, f, artboard, layout, token, bindVm, fill, stroke, surface, line, mark }) => {
    const ab = artboard('Surface', ...SIZES.Surface!);
    const root = layout('surface', ab, { ...FILL, cornerRadiusTL: th.tokens.radius }, th.edge ? { clip: true } : {});
    token(K.radius, 'radius');
    // `plate` carries the look and fades with `reveal` (root's opacity belongs to enter, exit and patched).
    const plate = f.add('LayoutComponent', { name: 'plate', parentId: root, styleId: f.peek('slot') + 1 });
    bindVm(K.opacity, 'reveal');
    f.add('LayoutComponentStyle', { parentId: plate, ...FILL, cornerRadiusTL: th.tokens.radius });
    token(K.radius, 'radius');
    const bg = fill(plate, surface('card').bg);
    const border = stroke(plate, line('neutral'), surface('card').border);
    const variant = (v: string): Key[] => [[bg, K.color, 'color', surface(v).bg],
      [border.stroke, K.thickness, 'double', surface(v).border]];
    const tone = (t: string): Key[] => [[border.color, K.color, 'color', line(t)]];
    const look: Look = { root, switches: { variant, tone } };
    if (th.drawOutline) {
      const trim = f.add('TrimPath', { parentId: border.stroke, end: 1, modeValue: 1 });
      look.enter = [[[], [{ object: trim, key: defs.TrimPath.props.end[0], field: 'double',
        frames: [[0, 0], [th.motion.enter, 1]] }]]];
    }
    if (th.edge) {
      const edge = layout('edge', plate, { layoutHeightScaleType: 1 }, { width: th.edge });
      const c = fill(edge, mark('neutral'));
      look.switches = { variant: (v) => [...variant(v), [edge, K.opacity, 'double', v === 'clear' ? 0 : 1]],
        tone: (t) => [...tone(t), [c, K.color, 'color', mark(t)]] };
    }
    return look;
  },
  // Hugs its height (KIT.md, Exception 1): the artboard and `box` measure the text at the width the host gives.
  // The text sits in a layout, not on the artboard, because only a layout hands its width to the text it draws.
  Text: ({ th, ids, artboard, layout, text, ink, INK }) => {
    const ab = artboard('Text', ...SIZES.Text!, { flexDirectionValue: 0, intrinsicallySizedValue: true,
      layoutHeightScaleType: 2 });
    const box = layout('box', ab, { layoutWidthScaleType: 1, layoutHeightScaleType: 2, intrinsicallySizedValue: true });
    const wrap = { layoutWidthScaleType: 1, layoutHeightScaleType: 2, intrinsicallySizedValue: true };
    const body = layout('body', box, wrap);
    const t = text(body, 'text', th.type.body!, INK, { sizingValue: 1, width: UNBOUNDED }, true);
    // A FontAsset reference cannot be keyed, so a mono theme draws `code` in a second run of its own, and `style`
    // swaps the two (display none), as Ghost does with its kinds.
    const code = th.mono && layout('code', box, { ...wrap, displayValue: 1 });
    const c = code ? text(code, 'text', th.type.code!, INK, { sizingValue: 1, width: UNBOUNDED }, true, ids.mono) : undefined;
    return { root: box, switches: {
      style: (s) => [[t.paint, K.fontSize, 'double', th.type[s]!.size], [t.paint, K.lineHeight, 'double', th.type[s]!.lineHeight],
        ...(code ? [[body + 1, K.display, 'uint', s === 'code' ? 1 : 0] as Key, [code + 1, K.display, 'uint', s === 'code' ? 0 : 1] as Key] : [])],
      tone: (tn) => [[t.color, K.color, 'color', ink(tn)], ...(c ? [[c.color, K.color, 'color', ink(tn)] as Key] : [])],
    } };
  },
  Divider: ({ toned, line }) => toned('Divider', line),
  Tag: ({ th, artboard, layout, token, fill, text, tone, ink, RUN_STYLES, SPACE }) => {
    const ab = artboard('Tag', ...SIZES.Tag!);
    const root = layout('tag', ab, { ...FILL, cornerRadiusTL: th.tokens.radius, ...pad(SPACE, X) });
    token(K.radius, 'radius');
    token(K.padLeft, 'space');
    token(K.padRight, 'space');
    const bg = fill(root, tone('neutral').tint);
    const t = text(root, 'label', RUN_STYLES.Tag!, ink('neutral'), centered);
    return { root, switches: { tone: (tn) => [[bg, K.color, 'color', tone(tn).tint], [t.color, K.color, 'color', ink(tn)]] } };
  },
  // The fill's width is `value` in percent of the track, through the ×100 converter.
  Progress: ({ th, f, ids, artboard, layout, token, bindVm, fill, tone, mark }) => {
    const ab = artboard('Progress', ...SIZES.Progress!);
    const track = layout('track', ab, { ...FILL, layoutAlignmentType: 3, cornerRadiusTL: th.tokens.radius });
    token(K.radius, 'radius');
    fill(track, tone('neutral').tint);
    const bar = f.add('LayoutComponent', { name: 'fill', parentId: track, width: 100 * Number(DEFAULTS.Progress!.value),
      styleId: f.peek('slot') + 1 });
    bindVm(K.width, 'value', ids.percent);
    f.add('LayoutComponentStyle', { parentId: bar, widthUnitsValue: 2, layoutHeightScaleType: 1,
      cornerRadiusTL: th.tokens.radius });
    token(K.radius, 'radius');
    fill(bar, mark('accent'));
    return { root: track };
  },
  // The host sizes the rect to `value` (SPEC §5.3: height through the rect), so the kit fills the rect, rounds the
  // end the bar grows to and grows it from its base on enter; `value` itself is not drawn.
  Bar: ({ th, f, artboard, fill, mark }) => {
    const ab = artboard('Bar', ...SIZES.Bar!, { flexDirectionValue: 0, layoutAlignmentType: 6 });
    const root = f.add('LayoutComponent', { name: 'bar', parentId: ab, width: 100, height: 100,
      styleId: f.peek('slot') + 1 });
    const style = f.add('LayoutComponentStyle', { parentId: root, widthUnitsValue: 2, heightUnitsValue: 2,
      linkCornerRadius: false, cornerRadiusTL: th.barRadius, cornerRadiusTR: th.barRadius });
    const c = fill(root, mark('neutral'));
    const grow = (key: number): Track[] => [{ object: root, key, field: 'double',
      frames: th.motion.grow.map(([frame, v]) => [frame, 100 * v]) }];
    return {
      root,
      switches: {
        tone: (t) => [[c, K.color, 'color', mark(t)]],
        // Rounded corners at the growing end: top when vertical, right when horizontal.
        horizontal: (h) => CORNERS.map((corner, i): Key => [style,
          defs.LayoutComponentStyle.props[corner][0], 'double', (h === 'true' ? [1, 2] : [0, 1]).includes(i) ? th.barRadius : 0]),
      },
      enter: [[[{ prop: 'horizontal', is: false }], grow(K.height)], [[{ prop: 'horizontal', is: true }], grow(K.width)]],
    };
  },
  Dot: ({ toned, mark }) => toned('Dot', mark, PILL),
  // Length is the rect width and the host rotates it; round ends join segments of a line smoothly.
  Segment: ({ toned, mark }) => toned('Segment', mark, PILL),
  Scrim: ({ toned, scrim }) => toned('Scrim', scrim),
  Fallback: ({ th, artboard, layout, token, fill, stroke, text, surface, RUN_STYLES, SPACE, LINE, MUTED }) => {
    const ab = artboard('Fallback', ...SIZES.Fallback!);
    const root = layout('fallback', ab, { ...FILL, cornerRadiusTL: th.tokens.radius, ...pad(SPACE, X) });
    token(K.radius, 'radius');
    token(K.padLeft, 'space');
    token(K.padRight, 'space');
    fill(root, surface('panel').bg);
    stroke(root, LINE, th.border);
    text(root, 'text', RUN_STYLES.Fallback!, MUTED, centered);
    return { root };
  },
  Button: ({ th, control, layout, padX, fill, stroke, veils, text, interactive, button, RUN_STYLES, SPACE }) => {
    const c = control('Button', { layoutAlignmentType: 4, ...pad(SPACE, X) }, th.buttonRadius);
    padX();
    const bg = fill(c.body, button('primary').bg);
    const border = stroke(c.body, button('primary').border, th.border);
    const v = veils(c.body);
    const t = text(layout('label', c.body, FILL), 'label', RUN_STYLES.Button!, button('primary').ink, centered);
    return interactive(c, { ...v, variant: (x) => [[bg, K.color, 'color', button(x).bg],
      [border.color, K.color, 'color', button(x).border], [t.color, K.color, 'color', button(x).ink]] });
  },
  // One text box holds the value and the placeholder runs; the placeholder shows only while `text` is "". The caret
  // is a bar after a gap of `caretX` px (the host measures the text before the caret), both flex items of `scroll`; the text box is not a flex item (a text
  // takes the whole box of its layout, padding included, hence the layouts inside the padded body), so it lies under
  // them. `scroll` hugs the caret but is never narrower than `line`, which clips it and holds it at its right end:
  // a single line text longer than the field scrolls to the caret while focused. Blurred or multiline, `scroll` is
  // as wide as `line` (max width 100 %): the text shows from its start, or wraps at the field's width.
  Input: ({ th, f, control, layout, padX, bindVm, fill, stroke, veils, run, interactive, mark, RUN_STYLES, SPACE,
    INK, PAPER, LINE, MUTED, ACCENT }) => {
    const c = control('Input', { ...pad(SPACE, X), ...pad(6, ['Top', 'Bottom']) });
    padX();
    fill(c.body, PAPER);
    const border = stroke(c.body, LINE, th.border);
    const v = veils(c.body);
    const line = layout('line', c.body, { ...FILL, layoutAlignmentType: 5 }, { clip: true });
    const scroll = layout('scroll', line, { layoutWidthScaleType: 2, layoutHeightScaleType: 1, layoutAlignmentType: 3,
      minWidth: 100, minWidthUnitsValue: 2, maxWidth: 100, maxWidthUnitsValue: 2 });
    const box = f.add('Text', { name: 'text', parentId: scroll, ...middle, wrapValue: 1, overflowValue: 2 });
    run(box, RUN_STYLES.Input!, INK, 'text');
    const hint = run(box, RUN_STYLES.Input!, MUTED, 'placeholder');
    // Selection: a gap of `selX` px, then a translucent bar `selW` px wide (0: none), before the caret's gap. With a
    // selection the host sends caretX 0: the caret then stands at the right end of the bar.
    const selGap = f.add('LayoutComponent', { name: 'selX', parentId: scroll, styleId: f.peek('slot') + 1 });
    bindVm(K.width, 'selX');
    f.add('LayoutComponentStyle', { parentId: selGap });
    const sel = f.add('LayoutComponent', { name: 'selW', parentId: scroll, styleId: f.peek('slot') + 1,
      height: RUN_STYLES.Input!.lineHeight });
    bindVm(K.width, 'selW');
    f.add('LayoutComponentStyle', { parentId: sel });
    fill(sel, (ACCENT & 0xffffff) | 0x47000000);
    const gap = f.add('LayoutComponent', { name: 'caretX', parentId: scroll, styleId: f.peek('slot') + 1 });
    bindVm(K.width, 'caretX');
    f.add('LayoutComponentStyle', { parentId: gap });
    const caret = layout('caret', scroll, {}, { width: 1.5, height: RUN_STYLES.Input!.lineHeight, opacity: 0 });
    fill(caret, INK);
    const maxWidth = (units: number): Key[] => [[scroll + 1, K.maxWidthUnits, 'uint', units]];
    return interactive(c, {
      ...v,
      focused: (on) => [c.focus(on), [caret, K.opacity, 'double', on === 'true' ? 1 : 0]],
      invalid: (on) => [[border.color, K.color, 'color', on === 'true' ? mark('negative') : LINE]],
      // Single line: centered, no wrap, clipped at the edge; multiline: from the top, wrapped, a line that does not
      // fit is hidden (enums in text_engine.hpp). The overflow change also makes the runtime lay the text out again:
      // vertical align and wrap alone have no change handler (rive-runtime text.cpp).
      multiline: (on) => on === 'true'
        ? [[line + 1, K.align, 'uint', 0], [scroll + 1, K.align, 'uint', 0], [box, K.vAlign, 'uint', 0],
          [box, K.wrap, 'uint', 0], [box, K.overflow, 'uint', 1]]
        : [[line + 1, K.align, 'uint', 5], [scroll + 1, K.align, 'uint', 3], [box, K.vAlign, 'uint', 2],
          [box, K.wrap, 'uint', 1], [box, K.overflow, 'uint', 2]],
    }, { empty: [['yes', [{ prop: 'text', is: '' }], [[hint.color, K.color, 'color', MUTED]]],
      ['no', [{ prop: 'text', is: '', not: true }], [[hint.color, K.color, 'color', clear(MUTED)]]]],
    // Units 0: no max width, `scroll` grows with the caret.
    scroll: [['on', [{ prop: 'multiline', is: false }, { prop: 'focused', is: true }], maxWidth(0)],
      ['blurred', [{ prop: 'multiline', is: false }, { prop: 'focused', is: false }], maxWidth(2)],
      ['multiline', [{ prop: 'multiline', is: true }], maxWidth(2)]] });
  },
  // The mark sits after a spacer whose flex grow is 0 (unchecked) or 1 (checked). The track's padding leaves a
  // checkbox or radio mark no room, so it stays centered; a switch knob slides across its wider track.
  Toggle: ({ control, layout, fill, stroke, veils, text, interactive, toggle, mark, spec, RUN_STYLES, SPACE, INK,
    PAPER, LINE, ACCENT }) => {
    const c = control('Toggle', { layoutAlignmentType: 3, gapHorizontal: SPACE, gapHorizontalUnitsValue: 1 });
    const [w, r, p, m, mr] = toggle('checkbox');
    const track = layout('track', c.body, { ...pad(p), cornerRadiusTL: r }, { width: w, height: 16 });
    const bg = fill(track, LINE);
    const edge = stroke(track, mark('neutral'), 1.5);
    const v = veils(track);
    const spacer = layout('spacer', track, { layoutWidthScaleType: 1 }, { fractionalWidth: 0 });
    const dot = layout('mark', track, { cornerRadiusTL: mr }, { width: m, height: m, opacity: 0 });
    fill(dot, PAPER);
    text(layout('label', c.body, FILL), 'label', RUN_STYLES.Toggle!, INK, middle);
    const isSwitch = { prop: 'kind', is: spec('Toggle').enums.kind!.indexOf('switch') };
    const shown = (on: boolean): Key[] => [[dot, K.opacity, 'double', on ? 1 : 0]];
    return interactive(c, {
      ...v,
      kind: (k) => {
        const [w, r, p, m, mr] = toggle(k);
        return [[track, K.width, 'double', w], [track + 1, K.radius, 'double', r],
          ...([K.padLeft, K.padRight, K.padTop, K.padBottom] as const).map((key): Key => [track + 1, key, 'double', p]),
          [dot, K.width, 'double', m], [dot, K.height, 'double', m], [dot + 1, K.radius, 'double', mr]];
      },
      checked: (on) => [[bg, K.color, 'color', on === 'true' ? ACCENT : LINE],
        [edge.color, K.color, 'color', on === 'true' ? ACCENT : mark('neutral')], [spacer, K.frac, 'double', on === 'true' ? 1 : 0]],
    }, { mark: [['knob', [isSwitch], shown(true)],
      ['checked', [{ ...isSwitch, not: true }, { prop: 'checked', is: true }], shown(true)],
      ['unchecked', [{ ...isSwitch, not: true }, { prop: 'checked', is: false }], shown(false)]] });
  },
  // The rail is [done, thumb, rest]: done and rest fill the row with flex grow `value` and 1 - `value` (clamped), so
  // the thumb's left edge sits at value × (rail - thumb).
  Slider: ({ f, ids, control, layout, bindVm, fill, stroke, veils, text, interactive, RUN_STYLES, INK, PAPER, LINE,
    ACCENT }) => {
    const c = control('Slider', { flexDirectionValue: 0 });
    const label = layout('label', c.body, { layoutWidthScaleType: 1 }, { height: RUN_STYLES.Slider!.lineHeight });
    text(label, 'label', RUN_STYLES.Slider!, INK, middle);
    const rail = layout('rail', c.body, { layoutWidthScaleType: 1, layoutAlignmentType: 3 }, { height: 16 });
    const part = (name: string, converterId: number, color: number) => {
      const id = f.add('LayoutComponent', { name, parentId: rail, height: 4,
        fractionalWidth: Number(DEFAULTS.Slider!.value), styleId: f.peek('slot') + 1 });
      bindVm(K.frac, 'value', converterId);
      f.add('LayoutComponentStyle', { parentId: id, layoutWidthScaleType: 1, cornerRadiusTL: 2 });
      fill(id, color);
    };
    part('done', ids.clamped, ACCENT);
    const thumb = layout('thumb', rail, { cornerRadiusTL: PILL }, { width: 16, height: 16 });
    fill(thumb, PAPER);
    const v = veils(thumb);
    stroke(thumb, ACCENT, 2);
    part('rest', ids.flipped, LINE);
    return interactive(c, v);
  },
  // The chevron is a path (ADR-0016, ibn): the same in every kit, whatever the font has. A 12x12 box that the row
  // centers; the Shape sits at its middle, the points are relative to the Shape.
  Select: ({ th, f, control, layout, padX, fill, stroke, veils, text, interactive, mark, RUN_STYLES, SPACE, INK,
    PAPER, LINE, MUTED, ACCENT }) => {
    const c = control('Select', { layoutAlignmentType: 3, ...pad(SPACE, X) });
    padX();
    fill(c.body, PAPER);
    const border = stroke(c.body, LINE, th.border);
    const v = veils(c.body);
    text(layout('label', c.body, FILL), 'label', RUN_STYLES.Select!, INK, middle);
    const box = layout('chevron', c.body, {}, { width: 12, height: 12 });
    const shape = f.add('Shape', { name: 'chevron-shape', parentId: box, x: 6, y: 6 });
    const arrow = f.add('PointsPath', { parentId: shape });
    for (const [x, y] of [[-4, -2], [0, 2], [4, -2]] as const) f.add('StraightVertex', { parentId: arrow, x, y });
    const ink = f.add('Stroke', { parentId: shape, thickness: 1.5, cap: 1, join: 1 });
    const chevron = { color: f.add('SolidColor', { parentId: ink, colorValue: MUTED }) };
    return interactive(c, { ...v, open: (on) => [[border.color, K.color, 'color', on === 'true' ? ACCENT : LINE],
      [chevron.color, K.color, 'color', on === 'true' ? ACCENT : MUTED]],
    invalid: (on) => [[border.color, K.color, 'color', on === 'true' ? mark('negative') : LINE]] });
  },
  MenuItem: ({ control, layout, padX, fill, veils, text, interactive, tone, RUN_STYLES, SPACE, INK, ACCENT }) => {
    const c = control('MenuItem', { layoutAlignmentType: 3, ...pad(SPACE, X) });
    padX();
    const tint = tone('accent').tint;
    const bg = fill(c.body, clear(tint));
    const v = veils(c.body);
    const t = text(layout('label', c.body, FILL), 'label', RUN_STYLES.MenuItem!, INK, middle);
    return interactive(c, { ...v, selected: (on) => [[bg, K.color, 'color', on === 'true' ? tint : clear(tint)],
      [t.color, K.color, 'color', on === 'true' ? ACCENT : INK]] });
  },
  Tab: ({ control, layout, fill, veils, text, interactive, RUN_STYLES, INK, MUTED, ACCENT }) => {
    const c = control('Tab', { flexDirectionValue: 0 });
    const v = veils(c.body);
    const t = text(layout('label', c.body, FILL), 'label', RUN_STYLES.Tab!, MUTED, centered);
    const indicator = fill(layout('indicator', c.body, { layoutWidthScaleType: 1 }, { height: 2 }), clear(ACCENT));
    return interactive(c, { ...v, active: (on) => [[t.color, K.color, 'color', on === 'true' ? INK : MUTED],
      [indicator, K.color, 'color', on === 'true' ? ACCENT : clear(ACCENT)]] });
  },
  // prefix, the value and suffix are runs of one line; the value run counts up through the countUp converter.
  Number: ({ f, ids, artboard, layout, bindVm, run, RUN_STYLES, INK }) => {
    const ab = artboard('Number', ...SIZES.Number!);
    const root = layout('number', ab, FILL);
    const box = f.add('Text', { name: 'value', parentId: root, ...middle, wrapValue: 1 });
    run(box, RUN_STYLES.Number!, INK, 'prefix');
    run(box, RUN_STYLES.Number!, INK, undefined, '0');
    bindVm(K.text, 'value', ids.countUp);
    run(box, RUN_STYLES.Number!, INK, 'suffix');
    return { root };
  },
  // The circle is the largest square of the rect, which clips to its round shape. Inside it the hole (1 - thickness
  // of its size, centered) carries a band BAND/2 px wider on each side, stroked BAND wide: the stroke covers from
  // the hole's edge outwards and the clip cuts it at the circle. The trim path draws start..end of the band,
  // clockwise from 12 o'clock, so its ends are radial: Arcs of one rect tile a pie or a ring.
  Arc: ({ f, ids, artboard, layout, bindVm, stroke, mark }) => {
    const ab = artboard('Arc', ...SIZES.Arc!, { layoutAlignmentType: 4 });
    // A square fills its parent's main axis, takes the same size across (aspect ratio 1, auto cross size, so it
    // stays centered) and stops at 100 % of it: in the row it is w × w when w <= h, else w × h, and the circle in
    // the column inside makes that h × h.
    const AUTO = 3;
    const square = layout('square', ab, { layoutWidthScaleType: 1, heightUnitsValue: AUTO, aspectRatio: 1,
      maxHeight: 100, maxHeightUnitsValue: 2, flexDirectionValue: 0, layoutAlignmentType: 4 });
    const circle = layout('circle', square, { layoutHeightScaleType: 1, widthUnitsValue: AUTO, aspectRatio: 1,
      maxWidth: 100, maxWidthUnitsValue: 2, layoutAlignmentType: 4, cornerRadiusTL: PILL }, { clip: true });
    const hole = f.add('LayoutComponent', { name: 'hole', parentId: circle, styleId: f.peek('slot') + 1 });
    for (const key of [K.width, K.height]) bindVm(key, 'thickness', ids.holeSize);
    f.add('LayoutComponentStyle', { parentId: hole, widthUnitsValue: 2, heightUnitsValue: 2 });
    const band = layout('band', hole, { ...FILL, cornerRadiusTL: PILL, ...margin(-BAND / 2) });
    const s = stroke(band, mark('neutral'), BAND);
    // The path of a round layout starts at 9 o'clock; offset 0.25 turns 0 to 12 o'clock.
    f.add('TrimPath', { parentId: s.stroke, end: Number(DEFAULTS.Arc!.end), offset: 0.25, modeValue: 1 });
    for (const prop of ['start', 'end'] as const) bindVm(defs.TrimPath.props[prop][0], prop, ids.clamped);
    return { root: circle, switches: { tone: (t) => [[s.color, K.color, 'color', mark(t)]] } };
  },
  // A placeholder while a reference streams in: `block` one rounded box, `line` a bar of text, `chart` bars of
  // several heights. The kinds not shown are `display: none`; the bars pulse between the theme's ghost colors.
  Ghost: ({ th, artboard, layout, token, fill, SPACE }) => {
    const ab = artboard('Ghost', ...SIZES.Ghost!);
    const root = layout('ghost', ab, FILL);
    const bars: number[] = [];
    const bar = (parentId: number, style = {}, props = {}) => {
      const id = layout('bar', parentId, { cornerRadiusTL: th.tokens.radius, ...style }, props);
      token(K.radius, 'radius');
      bars.push(fill(id, th.ghost[0]));
    };
    const block = layout('block', root, FILL);
    bar(block, FILL);
    const line = layout('line', root, { ...FILL, layoutAlignmentType: 3, displayValue: 1 });
    bar(line, { widthUnitsValue: 2, heightUnitsValue: 2 }, { width: 100, height: 60 });
    const chart = layout('chart', root, { ...FILL, layoutAlignmentType: 6, gapHorizontal: SPACE,
      gapHorizontalUnitsValue: 1, displayValue: 1 });
    for (const height of [45, 70, 55, 90, 65]) bar(chart, { layoutWidthScaleType: 1, heightUnitsValue: 2 }, { height });
    const kinds: Record<string, number> = { block, line, chart };
    return { root, switches: { kind: (k) => Object.entries(kinds).map(([kind, id]): Key =>
      [id + 1, K.display, 'uint', kind === k ? 0 : 1]) },
    loop: bars.map((object) => ({ object, key: K.color, field: 'color' as const,
      frames: [[0, th.ghost[0]], [th.motion.pulse / 2, th.ghost[1]], [th.motion.pulse, th.ghost[0]]] })) };
  },
  // The placeholder panel shows until the host sets `src`; the image covers the rect (cropped, centered) and is
  // clipped to its rounded corners.
  Image: ({ th, f, artboard, layout, token, bindVm, fill, surface }) => {
    const ab = artboard('Image', ...SIZES.Image!);
    const root = layout('image', ab, { ...FILL, cornerRadiusTL: th.tokens.radius }, { clip: true });
    token(K.radius, 'radius');
    fill(root, surface('inset').bg);
    f.add('Image', { name: 'src', parentId: root, originX: 0, originY: 0, fit: 2 });
    bindVm(defs.Image.props.assetId[0], 'src');
    return { root };
  },
  // One glyph of the icon font, centered in the rect; `name` is the glyph, `size` its font size (see KIT.md).
  Icon: ({ f, ids, artboard, layout, bindVm, fill, ink, INK }) => {
    const ab = artboard('Icon', ...SIZES.Icon!);
    const root = layout('icon', ab, FILL);
    const box = f.add('Text', { name: 'name', parentId: root, ...centered });
    const paint = f.add('TextStylePaint', { parentId: box, fontSize: Number(DEFAULTS.Icon!.size), lineHeight: -1,
      fontAssetId: ids.icons });
    bindVm(K.fontSize, 'size');
    const color = fill(paint, INK);
    f.add('TextValueRun', { parentId: box, styleId: paint, text: String(DEFAULTS.Icon!.name) });
    bindVm(K.text, 'name');
    return { root, switches: { tone: (tn) => [[color, K.color, 'color', ink(tn)]] } };
  },
};
