import { renderStampSvg, escapeXml } from "./renderer.js?v=2";
export { renderStampSvg, escapeXml };

export const TYPES = { circle: "圆形章", ellipse: "椭圆章", square: "方形章", personal: "姓名私章" };
export const FONTS = { serif: "宋体", hei: "黑体", calligraphy: "楷体", fang: "仿宋", sans: "微软雅黑", arial: "Arial" };
export const LAYOUTS = { top: "上弧排版", bottom: "下弧排版", line: "水平排版", vertical: "竖向排版", grid: "分栏印文" };
export const SYMBOLS = { star: "五角星", flower: "六瓣花", diamond: "菱形", circle: "圆点", text: "自定义文字", none: "不显示" };
export const INKS = { "#d32822": "朱红", "#aa2426": "胭脂红", "#e65129": "橘红", "#285497": "靛蓝", "#282b30": "墨黑" };
export const companyName = "山海云境文化创意有限公司";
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
  company: () => round("企业公章", "", { diameter: 200, outer: 4, size: 24, spacing: 3.5,
    margin: 6, sx: 95, sy: 120, star: 76, starY: 0, title: 17, titleY: 48, titleGap: 2,
    codeSize: 12, codeGap: 2.6, codeMargin: 5 }),
  contract: () => round("合同专用章", "合同专用章", { diameter: 200, outer: 4, size: 23, spacing: 2.6,
    margin: 6, sx: 94, sy: 116, star: 62, starY: -7, title: 18, titleY: 46, titleGap: 1.5,
    codeSize: 11, codeGap: 2, codeMargin: 5 }),
  finance: () => round("财务专用章", "财务专用章", { diameter: 200, outer: 3.5, size: 21, spacing: 3,
    margin: 5, sx: 96, sy: 114, star: 58, starY: -9, title: 17, titleY: 41, titleGap: 1,
    codeSize: 10, codeGap: 1.8, codeMargin: 4, showInner: true, inner: 1.5, gap: 2 }),
  business: () => round("业务专用章", "业务专用章", { diameter: 200, outer: 3, size: 22, spacing: 2.8,
    margin: 6, sx: 96, sy: 112, star: 56, starY: -8, title: 18, titleY: 40, titleGap: 2,
    codeSize: 11, codeGap: 2.2, codeMargin: 5 }),
  invoice: () => oval("发票专用章", "发票专用章", 200, 150, 19, 2.6, "DEMO000000000001", false),
  customs: () => oval("报关专用章", "报关专用章", 220, 150, 18, 2.5, "DEMO-2026", true),
  ovalContract: () => oval("合同专用章", "合同专用章", 210, 160, 19, 2.4, "", false, true),
  ovalBusiness: () => oval("业务专用章", "业务专用章", 220, 160, 19, 2, "", true, true),
  legal: () => square("法人章", "林知远印", 140, 140, 5, false),
  squareFinance: () => square("财务专用章", "山海创意", 200, 120, 3, true, "财务专用章"),
  receipt: () => square("收讫章", "山海工作室", 180, 112, 3.5, false, "款已收讫"),
  review: () => square("审核章", "山海创意", 172, 108, 3, true, "审核通过"),
  personal: () => privateSeal("白文印", "林知远印", true, 8, "calligraphy", 52),
  redName: () => privateSeal("朱文印", "林知远印", false, 3, "calligraphy", 58),
  doubleName: () => privateSeal("双字印", "林文", false, 10, "serif", 55),
  leisure: () => privateSeal("闲章", "山海之间", true, 20, "serif", 49),
};

export const PRESETS = Object.fromEntries(Object.entries(factories).map(([key, factory]) => {
  const { type, name, width, height } = factory();
  return [key, { type, name, width, height }];
}));
export function preset(key = "company") {
  if (!Object.hasOwn(factories, key)) throw new Error("未知模板");
  return { preset: key, ...factories[key]() };
}

export function limits(c, layer) {
  const short = Math.min(c.width, c.height);
  return {
    size: [1, Math.max(120, c.width, c.height), 0.1], spacing: [-50, 100, 0.1],
    margin: [-short / 2, short / 2, 0.1], sx: [10, 350, 1], sy: [10, 350, 1],
    x: [-c.width, c.width, 0.1], y: [-c.height, c.height, 0.1], rotation: [-180, 180, 0.1],
    outer: [0, short / 5, 0.1], inner: [0, short / 5, 0.1], gap: [0, short / 3, 0.1],
    corner: [0, short / 2, 0.1], width: [50, 1200, 1], height: [50, 1200, 1], texture: [0, 10, 0.1],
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
    for (const key of ["size", "spacing", "margin", "x", "y"]) {
      layer[key] = scaled(layer[key], key, key === "x" ? rx : key === "y" ? ry : ratio);
    }
  }
}

const colorRe = /^#[0-9a-f]{6}$/i;
export function validateStampConfig(c) {
  const errors = {};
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
    if (["size", "spacing", "margin", "sx", "sy", "x", "y", "rotation"].some(k => !Number.isFinite(l[k])))
      errors[l.id] = "请输入有效数值。";
  }
  return { valid: !Object.keys(errors).length, errors };
}
