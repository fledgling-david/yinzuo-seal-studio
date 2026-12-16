// All geometry uses the same pixel coordinates in the editor, the SVG and the PNG.
const FONTS = {
  serif: "'SimSun','Songti SC','STSong','Noto Serif CJK SC',serif",
  sans: "'Microsoft YaHei','PingFang SC','Noto Sans CJK SC',sans-serif",
  calligraphy: "'KaiTi','STKaiti','Kaiti SC','KaiTi_GB2312',serif",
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

function textGeometry(chars, layout, w, h, spacing, margin, roomX, roomY) {
  const n = chars.length;
  const stepX = Math.max(w * 0.1, w + spacing), stepY = Math.max(h * 0.1, h + spacing);
  if (layout === "grid" || layout === "vertical") {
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

function textureFilter(id, amount) {
  return `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".62" numOctaves="3" seed="14" result="grain"/>
    <feColorMatrix in="grain" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  6.5 0 0 0 ${fmt(-0.75 - amount * 0.2)}" result="coverage"/>
    <feDisplacementMap in="SourceGraphic" in2="grain" scale="${fmt(amount * 0.12)}" xChannelSelector="R" yChannelSelector="G"/>
    <feComposite in2="coverage" operator="in"/>
  </filter>`;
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
  const texture = number(c.texture, 0, 0, 10);
  const inverse = Boolean(c.inverse);
  const inside = edge + outer + gap + inner + (inverse && outer + inner > 0 ? 1 : 0);
  const fitted = [], painted = [], holes = [], handles = [];
  const layers = Array.isArray(c.layers) ? c.layers.filter(Boolean).slice(0, 100) : [];
  const sample = layers.find(l => (l.kind === "text" || l.symbol === "text") && l.visible !== false && l.text)?.text;
  const label = `${SHAPES[type]} ${validText(sample || "未填写文字")}`;

  function frame(inset, stroke = 0, extra = "") {
    const attr = stroke ? `fill="none" stroke="${color}" stroke-width="${fmt(stroke)}"` : `fill="${color}"`;
    const dx = cx - inset, dy = cy - inset;
    if (type === "circle" && width === height) {
      return `<circle cx="${cx}" cy="${cy}" r="${fmt(dx)}" ${attr}${extra}/>`;
    }
    if (type === "circle" || type === "ellipse") {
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
    const size = number(layer.size, symbol ? 64 : 24, 0.1, 4096);
    const sx = number(layer.sx, 100, 1, 1000) / 100, sy = number(layer.sy, 100, 1, 1000) / 100;
    const spacing = number(layer.spacing, 0, -1024, 1024);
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
      const layout = textGeometry(text, layer.layout, size * sx, size * sy, spacing, margin, cx - inside, cy - inside);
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
      holes.push(`<g ${group}>${drawing}</g>`);
      if (edit) handles.push(`<g${attr} transform="${matrix}">${hits}</g>`);
    } else {
      painted.push(`<g${attr} ${group}>${drawing}${hits}</g>`);
    }
  }

  let defs = "", art = "";
  if (outer) art += frame(edge + outer / 2, outer);
  if (inner) art += frame(edge + outer + gap + inner / 2, inner);
  if (inverse) {
    defs += `<mask id="${id}-reverse" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/>${holes.join("")}</mask>`;
    art += frame(inside, 0, ` mask="url(#${id}-reverse)"`);
  }
  art += painted.join("");
  if (texture) {
    defs += textureFilter(`${id}-texture`, texture);
    art = `<g filter="url(#${id}-texture)">${art}</g>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(label)}">${defs ? `<defs>${defs}</defs>` : ""}${art}${handles.join("")}</svg>`;
  return { svg, label, width, height, fitted };
}
