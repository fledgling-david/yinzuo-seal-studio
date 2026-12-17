import test from "node:test";
import assert from "node:assert/strict";
import {
  PRESETS, TYPES, LAYOUTS, SYMBOLS, preset, textLayer, renderStampSvg,
  escapeXml, validateStampConfig, limits, numeric, resize,
  TYPE_DEFAULTS, CARVINGS, BASE_SIZES, baseDimensions, currentBase,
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
    const art = svg.replace(/<defs>.*?<\/defs>/s, "");
    assert.match(art, ({circle: /<circle /, ellipse: /<ellipse /, square: /<rect /,
      personal: /<(path|rect|ellipse|circle) /})[c.type]);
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
    const { layers, outer, inner, gap, showInner, texture } = preset(id);
    const numbers = layers.map(({ size, spacing, margin, sx, sy, x, y, visible }) => [size, spacing, margin, sx, sy, x, y, visible]);
    return JSON.stringify({ outer, inner, gap, showInner, texture, numbers });
  });
  assert.equal(new Set(profiles).size, profiles.length);
});

test("shape defaults, nominal sizes and actual exported dimensions agree", () => {
  for (const [type,key] of Object.entries(TYPE_DEFAULTS)) {
    const original = preset(key);
    assert.equal(original.type, type);
    assert.equal(currentBase(original), original.baseSize);
    for (const base of BASE_SIZES) {
      const c = preset(key);
      const [width,height] = baseDimensions(key, base);
      resize(c, width, height, true);
      assert.equal(currentBase(c), base);
      assert.equal(validateStampConfig(c).valid, true);
      assert.ok(render(c).includes(`viewBox="0 0 ${width} ${height}"`));
    }
  }
  for (const key of ["company", "contract", "finance", "aged", "invoice", "legal"]) {
    assert.deepEqual(renderStampSvg(preset(key)).fitted, [], key);
  }
});

test("ten-character round and oval headers retain the requested size and spacing", () => {
  for (const [type, width, height, outer, spacing, star, codeSize, codeGap] of [
    ["circle", 200, 200, 6, 8, 50, 12, 0],
    ["circle", 200, 200, 6, 8, 55, 12, 0],
    ["ellipse", 300, 216, 8, 18, 50, 14, 2],
  ]) {
    const c = { type, width, height, outer, layers: [
      textLayer("main", "单位名称", "山海文化创意有限公司", 26, { layout: "top", spacing, margin: 4 }),
      { id: "symbol", kind: "symbol", symbol: "star", size: star },
      textLayer("purpose", "印章名称", "发票专用章", 20, { y: 40 }),
      textLayer("code", "防伪码", "0000000000000", codeSize, { layout: "bottom", spacing: codeGap, margin: 4 }),
    ] };
    const { svg, fitted } = renderStampSvg(c);
    assert.deepEqual(fitted, []);
    const points = geometry(svg);
    assert.equal(points.length, 28);
    assert.ok(points.every(p => p[3] === 1 && p[4] === 1));
    assert.ok(svg.includes(`<polygon points="0,${-star/2} `));
    const [x0,y0] = points[4], [x1,y1] = points[5];
    const chord = Math.hypot(x0-x1, y0-y1);
    assert.ok(chord > 26 + spacing - 0.4 && chord <= 26 + spacing);
    assert.equal(points[21][1], height/2 - 0.5 - outer - 4 - codeSize/2);
  }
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
        if (axis === "size" && l.autoSize && l.layout === "grid") {
          assert.equal(render(c), initial);
          layer(c, l.id).autoSize = false;
        }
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

test("automatic grid sizing fills 90% of the inner frame without overwriting manual size", () => {
  const main = textLayer("main", "姓名", "林知远印", 35, { layout: "grid", autoSize: true });
  const c = { type: "square", width: 180, height: 180, outer: 6, inner: 2, gap: 3, showInner: true, layers: [main] };
  const { svg, fitted } = renderStampSvg(c);
  assert.deepEqual(fitted, []);
  const inside = 180 - 2 * (0.5 + c.outer + c.gap + c.inner);
  assert.ok(svg.includes(`font-size="${0.9 * inside / 2}"`));
  assert.equal(main.size, 35);
  main.size = 40;
  assert.equal(render(c), svg);
  c.width = c.height = 200;
  assert.ok(render(c).includes('font-size="79.65"'));
  main.autoSize = false;
  assert.ok(render(c).includes('font-size="40"'));
});

test("private seals have a stone-shaped cutout and independent horizontal and vertical spacing", () => {
  const main = textLayer("main", "姓名", "林知远印", 55, { layout: "grid", font: "zhongshan", spacing: 0, spacingY: 10 });
  const c = { type: "personal", width: 244, height: 244, outline: "cloud", outer: 0, inverse: true, layers: [main] };
  const svg = render(c);
  assert.match(svg, /<path d="M[^"]+Q[^"]+Z" fill="#[\da-f]+" mask="url\(#seal-reverse\)"/);
  assert.match(svg, /中山王篆.*篆书.*KaiTi.*SimSun/);
  assert.doesNotMatch(svg, /stroke-width/);
  const steps = () => {
    const [a,b,d] = geometry(render(c));
    return [a[0]-d[0], b[1]-a[1]];
  };
  assert.deepEqual(steps(), [55, 65]);
  main.spacing = 3;
  assert.deepEqual(steps(), [58, 65]);
  main.spacingY = 5;
  assert.deepEqual(steps(), [58, 60]);
  delete main.spacingY;
  assert.deepEqual(steps(), [58, 58]);
});

const profiles = {
  stone: true, octagon: false, roughFrame: false, slim: true, block: true, gridWhite: true,
  single: false, gridDouble: false, ovalStone: true, cloud: true, leaf: true, ring: false,
};
function personalModel(outline) {
  const inverse = profiles[outline];
  return {
    type: "personal", width: 244, height: 244, outline, inverse, outer: inverse ? 0 : 6,
    showInner: outline === "gridDouble", inner: 2, gap: 3, color: "#d32822",
    layers: [textLayer("main", "姓名", "林知远印", 55, { layout: "grid", spacing: 0, spacingY: 10 })],
  };
}

test("all twelve private profiles render different frames or knockouts and keep glyphs draggable", () => {
  const outlines = new Set();
  assert.deepEqual(Object.fromEntries(CARVINGS.map(c => [c.outline, c.inverse])), profiles);
  for (const item of CARVINGS) {
    const c = preset("seal" + item.number);
    assert.equal(c.outline, item.outline);
    assert.equal(c.inverse, item.inverse);
    assert.deepEqual(renderStampSvg(c).fitted, [], c.outline);
  }
  for (const [outline, inverse] of Object.entries(profiles)) {
    const c = personalModel(outline);
    const svg = render(c);
    assert.equal(svg.includes('mask="url(#seal-reverse)"'), inverse, outline);
    assert.ok(editable(c).includes('data-layer="main"'), outline);
    assert.equal(glyphs(svg).length, 4);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined|<image|data-layer|pointer-events/);
    outlines.add(svg.replace(/<g [^>]*aria-label="林知远印".*?<\/g>/s, ""));
  }
  assert.equal(outlines.size, 12);
  const ordinary = { ...personalModel("single"), outline: undefined };
  assert.equal(render(ordinary), render({ ...ordinary, outline: "__proto__" }));
  assert.equal(render(ordinary), render({ ...ordinary, outline: '"><image />' }));
});

test("white quadrants use transparent gutters, double-frame quadrants use ink", () => {
  for (const outline of ["gridWhite", "gridDouble"]) {
    const c = personalModel(outline);
    const svg = render(c);
    const white = outline === "gridWhite";
    const defs = svg.match(/<defs>.*?<\/defs>/s)?.[0] || "";
    const body = svg.replace(defs, "");
    if (white) {
      assert.match(defs, /<path d="M122 [^"]+M[^"]+ 122H[^"]+" fill="none" stroke="#000"/);
      assert.doesNotMatch(body, /#000|#fff|stroke-width/);
    } else {
      assert.equal((body.match(/<rect /g) || []).length, 2);
      assert.match(body, /<path d="M122 [^"]+M[^"]+ 122H[^"]+" fill="none" stroke="#d32822" stroke-width="2"/);
    }
    for (const [i,[x,y]] of geometry(svg).entries()) {
      assert.ok(Math.abs(x) > 45 && Math.abs(y) > 45);
      assert.equal(Math.sign(x), i < 2 ? 1 : -1);
      assert.equal(Math.sign(y), i % 2 ? 1 : -1);
    }
  }
});

test("inverse drag handles and cutouts share a pose, and exports never include editor tags", () => {
  const c = personalModel("stone");
  Object.assign(c.layers[0], { x: 17, y: -12, rotation: -15 });
  c.layers.push(textLayer("extra1", "题款", "山", 21, { color: "#44aacc" }));
  const svg = editable(c);
  const handle = svg.match(/<g data-layer="main" transform="([^"]+)"/);
  const cutout = svg.match(/<g data-cutout="main" transform="([^"]+)"/);
  assert.equal(handle[1], "translate(139 110) rotate(-15)");
  assert.equal(cutout[1], handle[1]);
  assert.match(svg, /data-layer="extra1"/);
  assert.doesNotMatch(svg, /data-cutout="extra1"/);
  assert.doesNotMatch(render(c), /data-cutout|data-layer|pointer-events/);
});

test("narrow profiles constrain oversized lettering while leaving manual values intact", () => {
  for (const [outline, width] of [["slim", 0.46], ["leaf", 0.46], ["ovalStone", 0.54]]) {
    const c = personalModel(outline);
    c.layers[0].size = 96;
    const { svg, fitted } = renderStampSvg(c);
    assert.deepEqual(fitted, ["main"]);
    assert.equal(c.layers[0].size, 96);
    for (const [x,, ,sx] of geometry(svg)) {
      assert.ok(Math.abs(x) + 96 * sx / 2 <= c.width * width / 2);
    }
  }
});

test("twenty-fold vector enlargement keeps a single wear pattern and constant node count", () => {
  const c = { ...personalModel("stone"), texture: 90 };
  const original = render(c);
  c.width *= 20;
  c.height *= 20;
  c.layers[0].size *= 20;
  c.layers[0].spacingY *= 20;
  const large = render(c);
  assert.match(large, /viewBox="0 0 4880 4880"/);
  assert.equal((large.match(/<pattern /g) || []).length, 1);
  assert.equal(large.match(/<[a-z]/g).length, original.match(/<[a-z]/g).length);
  assert.equal(large.match(/<path d=/g).length, original.match(/<path d=/g).length);
  assert.ok(large.length < original.length * 1.1);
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
  const c = { ...preset("contract"), texture: 45, inverse: true };
  Object.assign(layer(c, "symbol"), { visible: true, text: "印" });
  for (const symbol of Object.keys(SYMBOLS)) {
    layer(c, "symbol").symbol = symbol;
    const { svg } = renderStampSvg(c, { prefix: "preview" });
    assert.match(svg, /mask="url\(#preview-reverse\)"/);
    assert.match(svg, /mask="url\(#preview-texture\)"/);
    assert.doesNotMatch(svg, /pointer-events|data-layer|fill="transparent"/);
    const edit = editable(c);
    assert.equal(edit.includes('data-layer="symbol"'), symbol !== "none");
    assert.match(edit, /pointer-events="all"/);
  }
  const positive = render({ ...c, inverse: false, texture: 0 });
  assert.doesNotMatch(positive, /<mask|<filter|<rect/);
});

test("wear is stable from 0 to 100, gets progressively stronger and preserves the original ink", () => {
  const c = { ...preset(), inverse: false, texture: 0 };
  const clean = render(c);
  assert.doesNotMatch(clean, /<pattern|<mask|<filter/);
  assert.equal(render({ ...c, texture: -10 }), clean);
  const grain = svg => svg.match(/<defs>.*?<\/defs>/s)?.[0];
  let previous = 0;
  for (const texture of [1, 45, 60, 90, 100]) {
    c.texture = texture;
    const svg = render(c);
    assert.equal(svg, render(c));
    assert.equal(grain(svg), grain(editable(c)));
    assert.deepEqual(glyphs(svg), glyphs(clean));
    assert.ok(svg.includes(`stroke="${c.color}"`));
    assert.match(svg, /<g mask="url\(#seal-texture\)">/);
    assert.doesNotMatch(svg, /<image|<filter|<script/);
    const paths = [...grain(svg).matchAll(/<path d="([^"]+)" stroke-width="([.\d]+)" stroke-opacity="([.\d]+)"/g)];
    // Upper bound on missing ink, since neighbouring round-ended marks can overlap.
    const tile = +grain(svg).match(/viewBox="0 0 ([.\d]+)/)[1];
    let loss = 0;
    for (const [,path,stroke,opacity] of paths) {
      for (const [,dx,dy] of path.matchAll(/l([-.\d]+) ([-.\d]+)/g)) {
        loss += (Math.hypot(dx,dy) * stroke + Math.PI * (stroke / 2) ** 2) * opacity / (tile * tile);
      }
    }
    assert.ok(loss > previous && loss < 0.16, `wear at ${texture} was ${loss}`);
    if (texture === 45) assert.ok(loss > 0.01 && loss < 0.05);
    if (texture === 60) assert.ok(loss > 0.03 && loss < 0.08);
    if (texture === 90) assert.ok(loss > 0.08);
    previous = loss;
  }
  assert.equal(render({ ...c, texture: 200 }), render(c));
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
  const personal = preset(TYPE_DEFAULTS.personal);
  const prevY = layer(personal, "main").spacingY;
  resize(personal, personal.width * 2, personal.height * 2, true);
  assert.equal(layer(personal, "main").spacingY, prevY * 2);
  assert.equal(layer(personal, "code").spacingY, undefined);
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
  for (const texture of [-1, 101, NaN]) assert.ok(validateStampConfig({ ...c, texture }).errors.texture);
  main.spacingY = NaN;
  assert.ok(validateStampConfig(c).errors.main);
  delete main.spacingY;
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
