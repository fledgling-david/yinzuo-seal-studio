import { renderStampSvg, escapeXml } from "./renderer.js?v=4";
export { renderStampSvg, escapeXml };

export const TYPES = { circle: "圆形章", ellipse: "椭圆章", square: "方形章", personal: "私章篆刻" };
export const FONTS = { serif: "宋体", hei: "黑体", calligraphy: "楷体", fang: "仿宋", sans: "微软雅黑", arial: "Arial", zhongshan: "中山王篆" };
export const LAYOUTS = { top: "上弧排版", bottom: "下弧排版", line: "水平排版", vertical: "竖向排版", grid: "分栏印文" };
export const SYMBOLS = { star: "五角星", flower: "六瓣花", diamond: "菱形", circle: "圆点", text: "自定义文字", none: "不显示" };
export const INKS = { "#cc0000": "朱红", "#aa2426": "胭脂红", "#e65129": "橘红", "#285497": "靛蓝", "#282b30": "墨黑" };
export const companyName = "山海云境科技有限公司";
const code = "0000000000000";

export function textLayer(id, label, text, size, options = {}) {
  return { id, label, text, kind: "text", visible: true, font: "serif", bold: true,
    layout: "line", size, spacing: 0, margin: 0, sx: 100, sy: 100, x: 0, y: 0,
    rotation: 0, color: "", ...options };
}

function symbol(size, y, symbol = "star") {
  return textLayer("symbol", "中心图案", "印", size, { kind: "symbol", symbol, y });
}

function bottom(size, spacing, margin, layout = "bottom", y = 0, text = code) {
  return textLayer("code", "防伪码（底部文字）", text, size,
    { font: "arial", bold: false, layout, y, spacing, margin });
}

function make(type, name, width, height, outer, layers, options = {}) {
  return { type, name, width, height, outer, inner: 1.5, gap: 3, showInner: false,
    corner: 0, color: "#d32822", inverse: false, texture: 0, layers, ...options };
}

export const TYPE_DEFAULTS = { circle: "finance", ellipse: "invoice", square: "legal", personal: "seal010" };
export const BASE_SIZES = [180, 200, 220, 240, 280, 320, 400];

// Reference controls use a nominal size. The exported pixel bounds can differ.
export function baseDimensions(key, base) {
  const original = PRESETS[key];
  return [original.width, original.height].map(d => Math.round(d * base / original.baseSize));
}
export function currentBase(c) {
  return BASE_SIZES.find(n => {
    const [w,h] = baseDimensions(c.preset, n);
    return w === c.width && h === c.height;
  });
}

function office(name, title, star, digits, texture, oval = false) {
  const main = textLayer("main", "单位名称", companyName, 26, {
    layout: "top", spacing: oval ? 18 : 8, margin: 4, bold: false,
  });
  const layers = [main, symbol(star, 0)];
  if (oval) layers.push(textLayer("number", "中部文字", "", 13, { font: "arial", y: -3, spacing: 0.6 }));
  layers.push(textLayer("purpose", "印章名称", title, 20, { y: oval ? 40 : title ? 45 : 0, bold: false }),
    bottom(oval ? 14 : 12, oval ? 2 : 0, 4, "bottom", 0, digits));
  return make(oval ? "ellipse" : "circle", name, oval ? 300 : 200, oval ? 216 : 200, oval ? 8 : 6,
    layers, { color: "#cc0000", inner: 0, gap: 6, texture, baseSize: oval ? 240 : 200 });
}

function legalName() {
  const c = square("法人名章", "林知远印", 180, 180, 6, true);
  Object.assign(c.layers[0], { font: "serif", size: 70, spacing: 0, spacingY: 0, autoSize: true });
  return { ...c, color: "#cc0000", inner: 2, texture: 55, corner: 0 };
}

// The private seal shapes are drawn locally. No background files or font files
// from another service are required for preview or export.
export const CARVINGS = [
  ["随形白文", "stone", true], ["八角单框", "octagon", false],
  ["随形单框", "roughFrame", false], ["窄身随形", "slim", true],
  ["整面白文", "block", true], ["四格白文", "gridWhite", true],
  ["单框朱文", "single", false], ["双框四格", "gridDouble", false],
  ["椭圆白文", "ovalStone", true], ["随形云纹", "cloud", true],
  ["长条叶形", "leaf", true], ["圆环朱文", "ring", false],
].map(([title, outline, inverse], i) => ({
  title, outline, inverse, number: String(i + 1).padStart(3, "0"),
}));

function carved({title, outline, inverse, number}) {
  const c = privateSeal(number === "010" ? "姓名私章" : title, "林知远印", inverse, 0, "zhongshan", 55);
  Object.assign(c.layers[0], { spacing: 0, spacingY: 10 });
  c.layers[2].y = 80;
  c.layers[3].y = 101;
  return { ...c, baseSize: 220, width: 244, height: 244, outline, number, title, texture: 50,
    outer: inverse ? 0 : 6, inner: 2, gap: 3, showInner: outline === "gridDouble", color: "#cc0000" };
}

function round(name, purpose, params) {
  const { diameter, outer, size, spacing, margin, sx, sy, star, starY, title, titleY,
    titleGap, codeSize, codeGap, codeMargin, showInner = false, inner = 1.5, gap = 3 } = params;
  return make("circle", name, diameter, diameter, outer, [
    textLayer("main", "单位名称", companyName, size, { layout: "top", spacing, margin, sx, sy }),
    symbol(star, starY),
    textLayer("purpose", "印章名称", purpose, title, { y: titleY, spacing: titleGap }),
    bottom(codeSize, codeGap, codeMargin),
  ], { showInner, inner, gap });
}

function oval(name, title, width, height, size, spacing, initial, showInner, useStar = false) {
  return make("ellipse", name, width, height, 3.5, [
    textLayer("main", "单位名称", companyName, size, { layout: "top", margin: 4, spacing, sy: 115 }),
    symbol(43, -6, useStar ? "star" : "none"),
    textLayer("number", "中部文字", initial, 13, { font: "arial", y: -3, spacing: 0.6 }),
    textLayer("purpose", "印章名称", title, 17, { y: useStar ? 26 : 24, spacing: 2 }),
    bottom(9, 1.7, 4),
  ], { showInner, gap: 2, inner: 1 });
}

function square(name, words, width, height, frame, double, purpose = "") {
  return make("square", name, width, height, frame, [
    textLayer("main", "印面文字", words, purpose ? 22 : 54,
      { layout: purpose ? "line" : "grid", y: purpose ? -19 : 0, spacing: 2, font: "calligraphy" }),
    symbol(40, 0, "none"),
    textLayer("purpose", "印章名称", purpose, 24, { y: purpose ? 20 : 42, spacing: 2 }),
    bottom(9, 1, 0, "line", height / 2 - 15, ""),
  ], { showInner: double, gap: 3, inner: 1.5, corner: 2 });
}

function privateSeal(name, words, inverse, corner, font, size) {
  return make("personal", name, 140, 140, 4, [
    textLayer("main", "姓名印文", words, size, { layout: "grid", spacing: 2, font }),
    symbol(36, 0, "none"),
    textLayer("purpose", "题款文字", "", 14, { y: 46 }),
    bottom(9, 1, 0, "line", 56, ""),
  ], { corner, inverse, color: "#aa2426", showInner: inverse, inner: 1.5, gap: 2 });
}

// Each factory owns all its numerical defaults. Switching presets never reuses objects from the editor.
const factories = {
  company: () => office("企业公章", "", 55, "1234567890", 0),
  contract: () => office("合同专用章", "合同专用章", 50, "1234567890", 45),
  finance: () => office("财务公章", "财务公章", 50, "", 60),
  aged: () => office("做旧公章", "做旧示例", 50, "", 90),
  business: () => round("业务专用章", "业务专用章", { diameter: 200, outer: 3, size: 22, spacing: 2.8,
    margin: 6, sx: 96, sy: 112, star: 56, starY: -8, title: 18, titleY: 40, titleGap: 2,
    codeSize: 11, codeGap: 2.2, codeMargin: 5 }),
  invoice: () => office("发票专用章", "发票专用章", 50, "01234567890", 50, true),
  customs: () => oval("报关专用章", "报关专用章", 220, 150, 18, 2.5, "DEMO-2026", true),
  ovalContract: () => oval("合同专用章", "合同专用章", 210, 160, 19, 2.4, "", false, true),
  ovalBusiness: () => oval("业务专用章", "业务专用章", 220, 160, 19, 2, "", true, true),
  legal: legalName,
  squareFinance: () => square("财务专用章", "山海创意", 200, 120, 3, true, "财务专用章"),
  receipt: () => square("收讫章", "山海工作室", 180, 112, 3.5, false, "款已收讫"),
  review: () => square("审核章", "山海创意", 172, 108, 3, true, "审核通过"),
  ...Object.fromEntries(CARVINGS.map(c => ["seal" + c.number, () => carved(c)])),
  personal: () => privateSeal("白文印", "林知远印", true, 8, "calligraphy", 52),
  redName: () => privateSeal("朱文印", "林知远印", false, 3, "calligraphy", 58),
  doubleName: () => privateSeal("双字印", "林文", false, 10, "serif", 55),
  leisure: () => privateSeal("闲章", "山海之间", true, 20, "serif", 49),
};

export const PRESETS = Object.fromEntries(Object.entries(factories).map(([key, factory]) => {
  const { type, name, width, height, baseSize = width, number, title } = factory();
  return [key, { type, name, width, height, baseSize, number, title }];
}));
export function preset(key = TYPE_DEFAULTS.circle) {
  if (!Object.hasOwn(factories, key)) throw new Error("未知模板");
  return { preset: key, baseSize: PRESETS[key].baseSize, ...factories[key]() };
}

export function limits(c, layer) {
  const short = Math.min(c.width, c.height);
  return {
    size: [1, Math.max(120, c.width, c.height), 0.1], spacing: [-50, 100, 0.1], spacingY: [-50, 100, 0.1],
    margin: [-short / 2, short / 2, 0.1], sx: [10, 350, 1], sy: [10, 350, 1],
    x: [-c.width, c.width, 0.1], y: [-c.height, c.height, 0.1], rotation: [-180, 180, 0.1],
    outer: [0, short / 5, 0.1], inner: [0, short / 5, 0.1], gap: [0, short / 3, 0.1],
    corner: [0, short / 2, 0.1], width: [50, 1200, 1], height: [50, 1200, 1], texture: [0, 100, 1],
  };
}

export function numeric(value, [min, max, step]) {
  const precision = step === 1 ? 0 : 1;
  return +Math.min(max, Math.max(min, Number(value))).toFixed(precision);
}

export function resize(c, width, height, scaleContents) {
  const rx = width / c.width, ry = height / c.height, ratio = Math.min(width, height) / Math.min(c.width, c.height);
  c.width = width;
  c.height = height;
  const bounds = limits(c);
  const scaled = (value, key, factor) => numeric(value * (scaleContents ? factor : 1), bounds[key]);
  for (const key of ["outer", "inner", "gap", "corner"]) c[key] = scaled(c[key], key, ratio);
  for (const layer of c.layers) {
    if (layer.alternateSize !== undefined) layer.alternateSize = scaled(layer.alternateSize, "size", ratio);
    for (const key of ["size", "spacing", "spacingY", "margin", "x", "y"]) {
      if (layer[key] === undefined) continue;
      layer[key] = scaled(layer[key], key, key === "x" ? rx : key === "y" ? ry : ratio);
    }
  }
}

const colorRe = /^#[0-9a-f]{6}$/i;
export function validateStampConfig(c) {
  const errors = {};
  if (!Number.isFinite(c.texture) || c.texture < 0 || c.texture > 100) errors.texture = "老化程度请设为 0 至 100。";
  if (!colorRe.test(c.color)) errors.color = "请选择有效的颜色。";
  if (![c.width, c.height].every(d => Number.isInteger(d) && d >= 50 && d <= 1200))
    errors.dimensions = "画布尺寸应为 50 至 1200 像素的整数。";
  if (c.showInner && (c.outer + c.gap + c.inner) * 2 >= Math.min(c.width, c.height) - 4)
    errors.frame = "边线和间距超出印面，请减小设置。";
  for (const l of c.layers) {
    if (l.color && !colorRe.test(l.color)) errors[l.id] = "图层颜色无效。";
    if (l.visible && (l.kind === "text" || l.symbol === "text")) {
      if (l.id === "main" && !l.text.trim()) errors.main = "请填写主文字，或隐藏此元素。";
      if (/[\u0000-\u001f\u007f]/.test(l.text) || [...l.text].length > 64) errors[l.id] = "请使用 64 个字符以内的单行文字。";
    }
    if ((l.spacingY !== undefined && !Number.isFinite(l.spacingY)) || ["size", "spacing", "margin", "sx", "sy", "x", "y", "rotation"].some(k => !Number.isFinite(l[k])))
      errors[l.id] = "请输入有效数值。";
  }
  return { valid: !Object.keys(errors).length, errors };
}
