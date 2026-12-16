import test from "node:test";
import assert from "node:assert/strict";
import {
  PRESETS, TYPES, LAYOUTS, SYMBOLS, preset, textLayer, renderStampSvg,
  escapeXml, validateStampConfig, limits, numeric, resize,
} from "../stamp.js";

const layer = (config, id) => config.layers.find(item => item.id === id);
const render = config => renderStampSvg(config).svg;
const glyphs = svg => [...svg.matchAll(/<text\b.*?<\/text>/gs)].map(m => m[0]);
const editable = config => renderStampSvg(config, { edit: true }).svg;
const geometry = svg => [...svg.matchAll(/<text\b[^>]+transform="translate\(([-.\d]+) ([-.\d]+)\) rotate\(([-.\d]+)\) scale\(([-.\d]+) ([-.\d]+)\)"/g)]
  .map(m => m.slice(1).map(Number));

test("each scene starts with its own valid, independently editable model", () => {
  const types = new Set();
  for (const key of Object.keys(PRESETS)) {
    const c = preset(key), fresh = preset(key);
    assert.deepEqual(c, fresh);
    assert.equal(validateStampConfig(c).valid, true, key);
    assert.equal(new Set(c.layers.map(l => l.id)).size, c.layers.length, key);
    assert.ok(layer(c, "main"), key);
    assert.ok(layer(c, "code"), key);
    assert.deepEqual([c.width, c.height], [PRESETS[key].width, PRESETS[key].height]);
    const { svg, width, height, fitted } = renderStampSvg(c);
    assert.deepEqual([width, height], [c.width, c.height]);
    assert.ok(svg.includes(`width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`));
    assert.doesNotMatch(svg, /NaN|Infinity|undefined|data-layer|pointer-events/);
    assert.ok(Array.isArray(fitted));
    assert.match(svg, ({circle: /<circle /, ellipse: /<ellipse /, square: /<rect /, personal: /<rect /})[c.type]);
    assert.ok(glyphs(svg).length, key);
    types.add(c.type);
    c.layers[0].x += 5;
    assert.notEqual(c.layers[0].x, fresh.layers[0].x);
    assert.deepEqual(preset(key), fresh);
  }
  assert.deepEqual(types, new Set(Object.keys(TYPES)));
  assert.throws(() => preset("__proto__"));
});

test("the default circle is 200 px and round scenes have distinct parameters", () => {
  const c = preset();
  assert.deepEqual([c.type, c.width, c.height], ["circle", 200, 200]);
  const profiles = ["company", "contract", "finance"].map(id => {
    const { layers, outer, inner, gap, showInner } = preset(id);
    const numbers = layers.map(({ size, spacing, margin, sx, sy, x, y }) => [size, spacing, margin, sx, sy, x, y]);
    return JSON.stringify({ outer, inner, gap, showInner, numbers });
  });
  assert.equal(new Set(profiles).size, profiles.length);
});

test("all visible layers move independently, including inverse and rectangular seals", () => {
  for (const key of Object.keys(PRESETS)) {
    const original = preset(key), initial = render(original);
    const preview = editable(original);
    assert.deepEqual(glyphs(preview), glyphs(initial), key);
    for (const l of original.layers) {
      if (!l.visible || (l.kind === "symbol" ? l.symbol === "none" : !l.text)) continue;
      assert.ok(preview.includes(`data-layer="${l.id}"`), `${key}/${l.id}`);
      for (const axis of ["x", "y", "rotation", "sx", "sy", "size"]) {
        const c = structuredClone(original);
        layer(c, l.id)[axis] += 3;
        assert.notEqual(render(c), initial, `${key}/${l.id}/${axis}`);
        const previewChanged = editable(c);
        assert.notEqual(previewChanged, preview);
        const hide = model => ({
          ...model, layers: model.layers.filter(item => item.id !== l.id),
        });
        assert.equal(render(hide(c)), render(hide(original)));
      }
      const hidden = structuredClone(original);
      layer(hidden, l.id).visible = false;
      assert.ok(!editable(hidden).includes(`data-layer="${l.id}"`));
    }
  }
});

test("each text layout and custom center text respond to all individual controls", () => {
  for (const layout of Object.keys(LAYOUTS)) {
    const c = preset("contract");
    const text = textLayer("custom", "印文", "山川如画", 18, { layout, spacing: 2, margin: 1, sx: 87, sy: 108 });
    const controls = {
      text: "春风十里", font: "calligraphy", size: 20, bold: false, spacing: 4,
      margin: 4, sx: 95, sy: 127, x: 5, y: -8, rotation: -30, color: "#235abc",
    };
    c.layers = [text];
    const first = render(c);
    assert.equal(glyphs(first).length, 4, layout);
    for (const [name, value] of Object.entries(controls)) {
      c.layers = [{ ...text, [name]: value }];
      assert.notEqual(render(c), first, `${layout} ${name}`);
    }
    c.layers = [{ ...text, kind: "symbol", symbol: "text" }];
    assert.equal(render(c), first);
  }
});

test("upper and lower arcs are symmetric, readable left to right, and follow an ellipse", () => {
  const c = preset("invoice");
  for (const layout of ["top", "bottom"]) {
    c.layers = [textLayer("code", "底部文字", "012345678", 11, { layout, margin: 3, spacing: 2 })];
    const points = geometry(render(c));
    assert.equal(points.length, 9);
    const [first, middle, last] = [points[0], points[4], points[8]];
    assert.ok(first[0] < 0 && last[0] > 0);
    assert.equal(first[0], -last[0]);
    assert.equal(first[1], last[1]);
    assert.equal(first[2], -last[2]);
    assert.equal(middle[0], 0);
    assert.equal(middle[2], 0);
    assert.ok(layout === "top" ? middle[1] < 0 && first[2] < 0 : middle[1] > 0 && first[2] > 0);
    const gaps = points.slice(1).map(([x,y], i) => Math.hypot(x-points[i][0], y-points[i][1]));
    assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.025);
  }
});

test("three-character grid places a tall surname to the right of two stacked glyphs", () => {
  const c = preset("legal");
  c.layers = [textLayer("main", "姓名", "林知远", 30, { layout: "grid" })];
  const [a,b,d] = geometry(render(c));
  assert.ok(a[0] > b[0] && b[0] === d[0] && b[1] < d[1] && a[4] > b[4]);
});

test("line margins do not jump when dragged through the center", () => {
  const c = preset();
  c.layers = [textLayer("main", "印文", "示意", 15, { margin: 5 })];
  for (const y of [-1, 0, 1]) {
    c.layers[0].y = y;
    assert.ok(render(c).includes(`translate(${c.width / 2} ${c.height / 2 + y - 5})`));
  }
});

test("double borders respect independent stroke widths and clear space", () => {
  const c = { ...preset("company"), layers: [], width: 200, height: 200, outer: 4, inner: 1.5, gap: 3, showInner: true };
  const rings = () => [...render(c).matchAll(/<circle [^>]*r="([\d.]+)"[^>]*stroke-width="([\d.]+)"/g)]
    .map(([,radius,stroke]) => [Number(radius), Number(stroke)]);
  const [[r1,s1],[r2,s2]] = rings();
  assert.deepEqual([s1,s2], [4,1.5]);
  assert.equal(r1 - s1/2 - (r2 + s2/2), c.gap);
  c.gap += 2;
  assert.deepEqual(rings(), [[r1,s1],[r2-2,s2]]);
  c.showInner = false;
  assert.deepEqual(rings(), [[r1,s1]]);
  c.outer = 0;
  assert.equal(rings().length, 0);
});

test("all graphical symbols render, inverse art uses transparency, and editing aids stay out of exports", () => {
  const c = { ...preset("contract"), texture: 4, inverse: true };
  for (const symbol of Object.keys(SYMBOLS)) {
    layer(c, "symbol").symbol = symbol;
    const { svg } = renderStampSvg(c, { prefix: "preview" });
    assert.match(svg, /mask="url\(#preview-reverse\)"/);
    assert.match(svg, /filter="url\(#preview-texture\)"/);
    assert.doesNotMatch(svg, /pointer-events|data-layer|fill="transparent"/);
    const edit = editable(c);
    assert.equal(edit.includes('data-layer="symbol"'), symbol !== "none");
    assert.match(edit, /pointer-events="all"/);
  }
  const positive = render({ ...c, inverse: false, texture: 0 });
  assert.doesNotMatch(positive, /<mask|<filter|<rect/);
});

test("long arc text automatically fits without dropping characters or changing input", () => {
  const c = preset("company");
  c.layers = [textLayer("main", "名称", "云".repeat(64), 42, { layout: "top", spacing: 4 })];
  const copy = structuredClone(c), { svg, fitted } = renderStampSvg(c);
  assert.deepEqual(fitted, ["main"]);
  assert.equal(glyphs(svg).length, 64);
  assert.deepEqual(c, copy);
});

test("resize scales selected numerical properties only when requested", () => {
  const c = preset("contract");
  const before = structuredClone(c);
  resize(c, c.width*2, c.height*2, true);
  assert.equal(c.outer, before.outer*2);
  c.layers.forEach((item,i) => {
    for (const k of ["x","y","size","spacing","margin"]) assert.equal(item[k], before.layers[i][k] * 2, k);
    for (const k of ["sx","sy","rotation","text","font"]) assert.equal(item[k], before.layers[i][k], k);
  });
  const scaled = structuredClone(c.layers);
  resize(c, c.width+1, c.height+1, false);
  assert.deepEqual(c.layers, scaled);
  assert.equal(numeric(-2000, limits(c).x), -c.width);
  assert.equal(numeric(2.729, limits(c).spacing), 2.7);
});

test("SVG escapes text and rejects injected attributes, colors, element names and invalid numbers", () => {
  assert.equal(escapeXml(`<A & "B">'`), "&lt;A &amp; &quot;B&quot;&gt;&apos;");
  const c = preset("contract"), unsafe = '"><script>alert(1)</script>';
  c.color = unsafe;
  Object.assign(c.layers[0], { text: unsafe, font: unsafe, color: unsafe, id: unsafe, sx: Infinity, size: NaN });
  c.texture = 5;
  const { svg } = renderStampSvg(c, { edit: true, prefix: unsafe });
  assert.match(svg, /&lt;script&gt;/);
  assert.doesNotMatch(svg, /<script|NaN|Infinity|undefined/);
});

test("validation detects bad hidden-state transitions, long codes, invalid dimensions and colliding borders", () => {
  const c = preset("contract"), main = layer(c, "main"), code = layer(c, "code");
  main.text = "  ";
  assert.ok(validateStampConfig(c).errors.main);
  main.visible = false;
  assert.equal(validateStampConfig(c).valid, true);
  main.visible = true;
  main.text = "甲\n乙";
  assert.ok(validateStampConfig(c).errors.main);
  main.text = "山海";
  code.text = "0".repeat(65);
  assert.ok(validateStampConfig(c).errors.code);
  code.text = "";
  assert.equal(validateStampConfig(c).valid, true);
  c.color = "red";
  assert.ok(validateStampConfig(c).errors.color);
  c.width = 0;
  assert.ok(validateStampConfig(c).errors.dimensions);
  c.width = 100;
  Object.assign(c, {showInner:true, outer:20, inner:20, gap:12});
  assert.ok(validateStampConfig(c).errors.frame);
});
