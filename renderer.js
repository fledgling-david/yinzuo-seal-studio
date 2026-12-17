// All geometry uses the same pixel coordinates in the editor, the SVG and the PNG.
const FONTS = {
  serif: "'SimSun','Songti SC','STSong','Noto Serif CJK SC',serif",
  sans: "'Microsoft YaHei','PingFang SC','Noto Sans CJK SC',sans-serif",
  calligraphy: "'KaiTi','STKaiti','Kaiti SC','KaiTi_GB2312',serif",
  zhongshan: "'中山王篆','篆书','方正小篆体','KaiTi','STKaiti','Kaiti SC','SimSun','Songti SC',serif",
  fang: "'FangSong','STFangsong','FangSong_GB2312','Songti SC',serif",
  hei: "'SimHei','STHeiti','Heiti SC','Microsoft YaHei',sans-serif",
  arial: "Arial,'Helvetica Neue','Microsoft YaHei',sans-serif",
};
const SHAPES = { circle: "圆形章", ellipse: "椭圆章", square: "方形章", personal: "姓名私章" };
const RADIANS = Math.PI / 180;
const fmt = n => String(Math.round(n * 1000) / 1000);
const number = (v, fallback, min, max) => Number.isFinite(Number(v)) && v != null && v !== ""
  ? Math.max(min, Math.min(max, Number(v))) : fallback;
const ink = (value, fallback) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const key = (value, fallback) => typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,80}$/.test(value) ? value : fallback;
const validText = str => String(str ?? "").replace(/[^\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "");
const entities = { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;" };
export function escapeXml(value) {
  return validText(value).replace(/[&<>"']/g, ch => entities[ch]);
}

function unitWidth(char) {
  if (/[0-9]/.test(char)) return 0.56;
  if (/[ilI.,:;!'| ]/.test(char)) return 0.32;
  if (/[MWmw@]/.test(char)) return 0.85;
  if (/[A-Z]/.test(char)) return 0.67;
  return /[\x20-\xff]/.test(char) ? 0.55 : 1;
}

// Distance is measured along the ellipse, rather than in equal angle steps.
// The two halves are symmetric, so one table serves both directions.
function arcTable(rx, ry, halfAngle) {
  if (rx === ry) {
    return {
      length: 2 * rx * halfAngle,
      point(offset, bottom) {
        const t = offset / rx;
        return { x: rx * Math.sin(t), y: (bottom ? ry : -ry) * Math.cos(t), angle: (bottom ? -t : t) / RADIANS };
      },
    };
  }
  const count = 256, step = halfAngle / count;
  const distances = new Float64Array(count + 1);
  for (let i = 1; i <= count; i++) {
    const angle = (i - 0.5) * step;
    distances[i] = distances[i - 1] + step * Math.hypot(rx * Math.cos(angle), ry * Math.sin(angle));
  }
  return {
    length: distances[count] * 2,
    point(offset, bottom) {
      const distance = Math.min(distances[count], Math.abs(offset));
      let a = 0, b = count;
      while (b - a > 1) {
        const mid = (a + b) >> 1;
        if (distances[mid] > distance) b = mid;
        else a = mid;
      }
      const t = Math.sign(offset) * (a + (distance - distances[a]) / (distances[b] - distances[a])) * step;
      const c = Math.cos(t), s = Math.sin(t);
      const angle = Math.atan2(ry * s, rx * c) / RADIANS;
      return { x: rx * s, y: (bottom ? ry : -ry) * c, angle: bottom ? -angle : angle };
    },
  };
}

function gridSize(count, roomX, roomY, spacing, spacingY) {
  const cols = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / cols);
  const x = (roomX * 1.8 - spacing * (cols - 1)) / cols;
  const y = (roomY * 1.8 - spacingY * (rows - 1)) / rows;
  return Math.max(1, Math.min(x, y));
}

function textGeometry(chars, layout, w, h, spacing, spacingY, margin, roomX, roomY, quadrants) {
  const n = chars.length;
  if (quadrants && layout === "grid" && n <= 4) {
    // Each quadrant has its own center. Keep the cross clear even for large names.
    const factor = Math.min(1, roomX * 0.86 / w, roomY * 0.86 / h);
    const scale = factor * Math.max(0.05, 1 - margin / Math.min(roomX, roomY));
    const cells = chars.map((char, i) => ({
      char, x: (i < 2 ? 1 : -1) * (roomX + spacing) / 2,
      y: (i % 2 ? 1 : -1) * (roomY + spacingY) / 2, angle: 0, stretch: 1, width: w,
    }));
    return { cells, scale, fitted: factor < 0.9999 };
  }
  if (layout === "grid" || layout === "vertical") {
    const stepX = Math.max(w * 0.1, w + spacing), stepY = Math.max(h * 0.1, h + spacingY);
    const cols = layout === "vertical" ? 1 : Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    const width = (cols - 1) * stepX + w, height = (rows - 1) * stepY + h;
    const factor = Math.min(1, 2 * roomX / width, 2 * roomY / height);
    const inset = layout === "grid" ? Math.max(0.05, 1 - margin / Math.min(roomX, roomY)) : 1;
    const scale = factor * inset;
    const cells = chars.map((char, i) => {
      // Traditional three-character names place a tall surname on the right.
      const trio = n === 3 && cols === 2;
      const col = trio ? (i === 0 ? 0 : 1) : Math.floor(i / rows);
      const row = trio ? Math.max(0, i - 1) : i % rows;
      const length = trio ? (i === 0 ? 1 : 2) : Math.min(rows, n - col * rows);
      return {
        char, x: ((cols - 1) / 2 - col) * stepX * scale, y: (row - (length - 1) / 2) * stepY * scale,
        angle: 0, stretch: trio && i === 0 ? height / h : 1, width: w,
      };
    });
    return { cells, scale, fitted: factor < 0.9999 };
  }

  let end = 0;
  const run = chars.map(char => {
    const width = w * unitWidth(char), center = end + width / 2;
    end += Math.max(width * 0.1, width + spacing);
    return { char, width, center };
  });
  const length = run.at(-1).center + run.at(-1).width / 2;
  const curved = layout === "top" || layout === "bottom";
  let track, scale;
  if (curved) {
    const rx = Math.max(1, roomX - margin), ry = Math.max(1, roomY - margin);
    const span = (layout === "bottom" ? 49 : 128) * RADIANS;
    const makeTrack = k => arcTable(rx - h * k / 2, ry - h * k / 2, span);
    scale = Math.min(1, Math.min(rx, ry) * 0.9 / h);
    track = makeTrack(scale);
    // Shrinking the glyphs also increases the radius. Solve for both together.
    if (length * scale > track.length) {
      let low = 0, high = scale;
      for (let i = 0; i < 16; i++) {
        const k = (low + high) / 2;
        if (length * k <= makeTrack(k).length) low = k;
        else high = k;
      }
      scale = low;
      track = makeTrack(scale);
    }
  } else {
    scale = Math.min(1, 2 * roomX / length, 2 * roomY / h);
  }
  const cells = run.map(({char, width, center}) => {
    const offset = (center - length / 2) * scale;
    const point = curved ? track.point(offset, layout === "bottom") : { x: offset, y: 0, angle: 0 };
    return { char, width, stretch: 1, ...point };
  });
  return { cells, scale, fitted: scale < 0.9999 };
}

function icon(symbol, size) {
  const r = size / 2;
  if (symbol === "circle") return `<circle r="${fmt(r)}"/>`;
  if (symbol === "diamond") return `<path d="M0 ${-r} L${r} 0 0 ${r} ${-r} 0 Z"/>`;
  if (symbol === "flower") {
    return Array.from({length: 6}, (_, i) =>
      `<ellipse cy="${fmt(-r * 0.52)}" rx="${fmt(r * 0.22)}" ry="${fmt(r * 0.48)}" transform="rotate(${i * 60})"/>`
    ).join("") + `<circle r="${fmt(r * 0.21)}"/>`;
  }
  if (symbol !== "star") return "";
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = i * 36 * RADIANS;
    const radius = i % 2 === 0 ? r : r * 0.381966;
    return `${fmt(radius * Math.sin(a))},${fmt(-radius * Math.cos(a))}`;
  });
  return `<polygon points="${points.join(" ")}"/>`;
}

function touchRect(w, h) {
  return `<rect x="${fmt(-w / 2)}" y="${fmt(-h / 2)}" width="${fmt(w)}" height="${fmt(h)}" fill="transparent" pointer-events="all"/>`;
}

// Hand-drawn stone profiles in a 100 × 100 design square. The lettering region
// is the centered rectangle that fits between each profile's shoulders.
const contours = {
  stone: [
    [12,18],[25,8],[43,7],[58,4],[72,7],[88,18],[92,29],[90,42],[95,58],
    [92,76],[82,89],[69,91],[55,96],[39,92],[24,93],[11,83],[6,71],[8,58],[5,39],
  ],
  roughFrame: [
    [7,8],[21,6],[32,8],[46,4],[58,7],[72,6],[90,9],[94,21],[92,30],[96,48],
    [92,64],[95,75],[89,92],[75,91],[63,95],[50,92],[38,94],[18,91],[7,87],
    [9,69],[4,56],[7,43],[5,29],[9,20],
  ],
  slim: [
    [27,9],[41,7],[56,3],[72,7],[78,17],[75,31],[79,46],[76,63],[77,77],
    [70,91],[56,95],[39,94],[26,89],[21,75],[24,62],[21,45],[25,27],[23,18],
  ],
  cloud: [
    [14,24],[13,15],[24,13],[31,6],[47,9],[58,4],[69,8],[73,13],[84,13],[91,23],
    [89,32],[96,41],[92,54],[95,62],[89,70],[87,83],[76,85],[67,94],[54,91],
    [46,96],[36,91],[25,92],[21,84],[10,79],[12,66],[5,57],[8,47],[5,37],
  ],
  leaf: [
    [54,2],[54,2],[70,11],[78,27],[81,49],[77,72],[66,88],[46,98],
    [46,98],[30,89],[22,73],[19,51],[23,28],[34,12],
  ],
};
const letteringArea = {
  stone: [0.66,0.66], octagon: [0.76,0.76], roughFrame: [0.75,0.75],
  slim: [0.46,0.72], ovalStone: [0.54,0.65], cloud: [0.62,0.62],
  leaf: [0.46,0.50], ring: [0.68,0.68],
};

function contourPath(contour, x, y, width, height) {
  const points = contour.map(([u,v]) => [x + width * u / 100, y + height * v / 100]);
  const xy = (a,b) => `${fmt(a)} ${fmt(b)}`;
  const mid = ([a,b],[c,d]) => xy((a+c)/2, (b+d)/2);
  let path = "M" + mid(points.at(-1), points[0]);
  points.forEach((p, i) => { path += `Q${xy(...p)} ${mid(p, points[(i + 1) % points.length])}`; });
  return path + "Z";
}

// Keep the same pores and scuffs as a user drags layers, changes the wear level
// or exports at a higher resolution. All marks live in the stamp's coordinates.
const tileSize = 83;
function makeGrain() {
  let seed = 1867;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const position = () => random() * tileSize;
  const round = n => Math.round(n * 100) / 100;
  function mark(x, y, length) {
    const angle = random() * 2 * Math.PI;
    return `M${round(x)} ${round(y)}l${round(length * Math.cos(angle))} ${round(length * Math.sin(angle))}`;
  }
  const scatter = (count, min, max) => Array.from({ length: count },
    () => mark(position(), position(), min + random() * (max - min))).join("");
  let chips = "", satellites = "";
  for (let i = 0; i < 30; i++) {
    const x = position(), y = position();
    chips += mark(x, y, 0.25 + random() * 1.25);
    for (let j = 0; j < 3; j++) {
      satellites += mark(x + random() * 5 - 2.5, y + random() * 5 - 2.5, 0.1 + random() * 0.3);
    }
  }
  return { fine: scatter(275, 0.16, 0.44), coarse: scatter(110, 0.18, 0.95),
    scuffs: scatter(25, 1, 4), chips, satellites };
}
const grain = makeGrain();

function textureMask(id, amount, width, height) {
  const k = amount / 100;
  const tile = fmt(tileSize * Math.min(width, height) / 200);
  const bounds = `width="${width}" height="${height}"`;
  const stroke = (path, size, opacity) =>
    `<path d="${path}" stroke-width="${fmt(size)}" stroke-opacity="${fmt(Math.min(1, opacity))}"/>`;
  const pattern = `<pattern id="${id}-grain" patternUnits="userSpaceOnUse" width="${tile}" height="${tile}" viewBox="0 0 ${tileSize} ${tileSize}" patternTransform="rotate(-13)">
    <g stroke="#000" fill="none" stroke-linecap="round">
      ${stroke(grain.fine, 0.35 + 0.6 * k, 1.65 * k)}
      ${stroke(grain.coarse, 0.25 + 1.15 * k, 1.65 * k)}
      ${stroke(grain.scuffs, 0.25 + 0.45 * k, 0.9 * k)}
      ${stroke(grain.chips, 0.4 + 1.6 * k, 0.85 * k * k)}
      ${stroke(grain.satellites, 0.28 + 0.75 * k, 0.95 * k * k)}
    </g>
  </pattern>`;
  return pattern + `<mask id="${id}-texture" maskUnits="userSpaceOnUse" x="0" y="0" ${bounds}><rect ${bounds} fill="#fff"/><rect ${bounds} fill="url(#${id}-grain)"/></mask>`;
}

export function renderStampSvg(c, { edit = false, prefix = "seal" } = {}) {
  const type = Object.hasOwn(SHAPES, c.type) ? c.type : "circle";
  const width = Math.round(number(c.width, 200, 16, 8192)), height = Math.round(number(c.height, width, 16, 8192));
  const cx = width / 2, cy = height / 2, radius = Math.min(cx, cy);
  const color = ink(c.color, "#bd342e"), id = key(prefix, "seal");
  const edge = 0.5;
  const outer = number(c.outer, 4, 0, radius - 2);
  const gap = c.showInner ? number(c.gap, 2, 0, radius - outer - 2) : 0;
  const inner = c.showInner ? number(c.inner, 1, 0, radius - outer - gap - 2) : 0;
  const corner = number(c.corner, 0, 0, radius);
  const texture = number(c.texture, 0, 0, 100);
  const inverse = Boolean(c.inverse);
  const inside = edge + outer + gap + inner + (inverse && outer + inner > 0 ? 1 : 0);
  const outline = type === "personal" ? c.outline : undefined;
  const [areaX, areaY] = Object.hasOwn(letteringArea, outline) ? letteringArea[outline] : [1, 1];
  const roomX = (cx - inside) * areaX, roomY = (cy - inside) * areaY;
  const quadrants = outline === "gridWhite" || outline === "gridDouble";
  const fitted = [], painted = [], holes = [], handles = [];
  const layers = Array.isArray(c.layers) ? c.layers.filter(Boolean).slice(0, 100) : [];
  const sample = layers.find(l => (l.kind === "text" || l.symbol === "text") && l.visible !== false && l.text)?.text;
  const label = `${SHAPES[type]} ${validText(sample || "未填写文字")}`;

  function frame(inset, stroke = 0, extra = "") {
    const attr = stroke ? `fill="none" stroke="${color}" stroke-width="${fmt(stroke)}"` : `fill="${color}"`;
    const dx = cx - inset, dy = cy - inset;
    if (Object.hasOwn(contours, outline)) {
      return `<path d="${contourPath(contours[outline], inset, inset, dx * 2, dy * 2)}" ${attr}${extra}/>`;
    }
    if (outline === "octagon") {
      const cut = Math.min(dx, dy) * 0.38;
      const left = fmt(inset), right = fmt(width - inset), bottom = fmt(height - inset);
      const near = fmt(inset + cut), farX = fmt(width - inset - cut), farY = fmt(height - inset - cut);
      return `<path d="M${near} ${left}H${farX}L${right} ${near}V${farY}L${farX} ${bottom}H${near}L${left} ${farY}V${near}Z" ${attr}${extra}/>`;
    }
    if (outline === "ovalStone") {
      return `<ellipse cx="${cx}" cy="${cy}" rx="${fmt(dx * 0.79)}" ry="${fmt(dy * 0.97)}" ${attr}${extra}/>`;
    }
    if ((type === "circle" || outline === "ring") && width === height) {
      return `<circle cx="${cx}" cy="${cy}" r="${fmt(dx)}" ${attr}${extra}/>`;
    }
    if (type === "circle" || type === "ellipse" || outline === "ring") {
      return `<ellipse cx="${cx}" cy="${cy}" rx="${fmt(dx)}" ry="${fmt(dy)}" ${attr}${extra}/>`;
    }
    return `<rect x="${fmt(inset)}" y="${fmt(inset)}" width="${fmt(2 * dx)}" height="${fmt(2 * dy)}" rx="${fmt(Math.max(0, corner - inset))}" ${attr}${extra}/>`;
  }

  for (const [index, layer] of layers.entries()) {
    if (layer.visible === false) continue;
    const layerId = key(layer.id, "layer-" + index);
    const symbol = layer.kind === "symbol" && layer.symbol !== "text";
    const text = [...validText(layer.text)].slice(0, 256);
    if (!symbol && !text.length) continue;
    const sx = number(layer.sx, 100, 1, 1000) / 100, sy = number(layer.sy, 100, 1, 1000) / 100;
    const spacing = number(layer.spacing, 0, -1024, 1024);
    const spacingY = layer.layout === "grid" ? number(layer.spacingY, spacing, -1024, 1024) : spacing;
    const size = !symbol && layer.autoSize === true && layer.layout === "grid"
      ? gridSize(text.length, roomX, roomY, spacing, spacingY)
      : number(layer.size, symbol ? 64 : 24, 0.1, 4096);
    const margin = number(layer.margin, 0, -8192, 8192);
    const x = number(layer.x, 0, -16384, 16384), y = number(layer.y, 0, -16384, 16384);
    const angle = number(layer.rotation, 0, -3600, 3600);
    const isLine = !symbol && (layer.layout === "line" || layer.layout === "vertical");
    // Anchor straight text to a fixed baseline so dragging through y=0 is continuous.
    const dy = y - (isLine ? margin : 0);
    const matrix = `translate(${fmt(cx + x)} ${fmt(cy + dy)}) rotate(${fmt(angle)})`;
    const layerInk = ink(layer.color, "");
    const knockOut = inverse && !layerInk;
    const attr = edit ? ` data-layer="${layerId}"` : "";
    const fill = knockOut ? "#000000" : layerInk || color;
    let drawing = "", hits = "", font = "";
    if (symbol) {
      const shape = icon(layer.symbol, size);
      if (!shape) continue;
      const transform = `scale(${fmt(sx)} ${fmt(sy)})`;
      drawing = `<g transform="${transform}">${shape}</g>`;
      if (edit) hits = touchRect(Math.max(7, size * sx), Math.max(7, size * sy));
    } else {
      const family = Object.hasOwn(FONTS, layer.font) ? FONTS[layer.font] : FONTS.serif;
      font = ` font-family="${family}" font-weight="${layer.bold ? 700 : 400}" font-size="${fmt(size)}" text-anchor="middle" aria-label="${escapeXml(text.join(""))}" style="font-synthesis:weight;font-style:normal;text-rendering:geometricPrecision;writing-mode:horizontal-tb"`;
      const layout = textGeometry(text, layer.layout, size * sx, size * sy, spacing, spacingY, margin, roomX, roomY,
        quadrants && layerId === "main");
      if (layout.fitted) fitted.push(layerId);
      for (const cell of layout.cells) {
        const pose = `translate(${fmt(cell.x)} ${fmt(cell.y)}) rotate(${fmt(cell.angle)})`;
        const scaleY = sy * cell.stretch * layout.scale;
        const tr = `${pose} scale(${fmt(sx * layout.scale)} ${fmt(scaleY)})`;
        drawing += `<text y="${fmt(size * 0.345)}" transform="${tr}" style="font:inherit;letter-spacing:normal;word-spacing:normal;text-anchor:middle;fill:inherit" xml:space="preserve">${escapeXml(cell.char)}</text>`;
        if (edit) {
          const hit = touchRect(Math.max(7, cell.width * layout.scale + 1), Math.max(7, size * scaleY));
          hits += `<g transform="${pose}">${hit}</g>`;
        }
      }
    }
    const group = `transform="${matrix}" fill="${fill}"${font}`;
    if (knockOut) {
      const cutout = edit ? ` data-cutout="${layerId}"` : "";
      holes.push(`<g${cutout} ${group}>${drawing}</g>`);
      if (edit) handles.push(`<g${attr} transform="${matrix}">${hits}</g>`);
    } else {
      painted.push(`<g${attr} ${group}>${drawing}${hits}</g>`);
    }
  }

  let defs = "", art = "";
  if (outer) art += frame(edge + outer / 2, outer);
  if (inner) art += frame(edge + outer + gap + inner / 2, inner);
  if (quadrants) {
    const line = inverse ? radius * 0.035 : inner || outer * 0.55 || radius * 0.02;
    const start = fmt(inside);
    const dividers = `<path d="M${cx} ${start}V${fmt(height - inside)}M${start} ${cy}H${fmt(width - inside)}" fill="none" stroke="${inverse ? "#000" : color}" stroke-width="${fmt(line)}"/>`;
    if (inverse) holes.push(dividers);
    else art += dividers;
  }
  if (inverse) {
    defs += `<mask id="${id}-reverse" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/>${holes.join("")}</mask>`;
    art += frame(inside, 0, ` mask="url(#${id}-reverse)"`);
  }
  art += painted.join("");
  if (texture) {
    defs += textureMask(id, texture, width, height);
    art = `<g mask="url(#${id}-texture)">${art}</g>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(label)}">${defs ? `<defs>${defs}</defs>` : ""}${art}${handles.join("")}</svg>`;
  return { svg, label, width, height, fitted };
}
