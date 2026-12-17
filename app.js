import { TYPES, TYPE_DEFAULTS, BASE_SIZES, currentBase, baseDimensions, FONTS, SYMBOLS, LAYOUTS, PRESETS, INKS, escapeXml, renderStampSvg,
  preset, textLayer, validateStampConfig, limits, numeric, resize } from "./stamp.js?v=4";
import { createWorkspace } from "./workspace.js?v=4.1";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const paths = {
  folder: "M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18",
  save: "M4 3h12l5 5v12H3V3zM8 3v6h8V3M7 20v-7h10v7",
  edit: "M14 5l5 5M4 20l1-5L17 3l4 4-12 12z",
  search: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  undo: "M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2",
  redo: "m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2",
  reset: "M3 11a9 9 0 1 1 2 7M3 4v7h7",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.5 9a2.6 2.6 0 1 1 4 2.2c-1.1.6-1.5 1.3-1.5 2.4M12 17h.01",
  vector: "M4 4h4v4H4zM16 4h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4zM8 6h8M8 18h8M6 8v8M18 8v8",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  down: "m6 9 6 6 6-6", plus: "M5 12h14m-7-7v14", minus: "M5 12h14", close: "M6 6l12 12M6 18 18 6",
  guides: "M12 2v20M2 12h20M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  check: "M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18",
  fit: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  copy: "M9 9h11v12H9zM15 6V3H4v12h2",
  move: "M12 2v20m-3-17 3-3 3 3m-6 14 3 3 3-3M2 12h20m-17-3-3 3 3 3m14-6 3 3-3 3",
  shield: "m12 2 8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5zM8 12l3 3 5-6",
  eye: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hidden: "M3 3l18 18M10 5q7-1 12 7l-3 4M6 6l-4 6q6 9 14 6",
  text: "M5 8V5h14v3M12 5v14m-4 0h8", star: "m12 2 3.1 6.5 7 1-5.1 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5.1-5 7-1z",
  arc: "M2 16Q12 -2 22 16M9 20h6M12 12v8",
  code: "M5 8h15M4 16h15M10 3 7 21M17 3l-3 18",
  tick: "M5 12l5 5L20 7", trash: "M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7",
  circle: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0", ellipse: "M22 12a10 7 0 1 1-20 0 10 7 0 1 1 20 0",
  square: "M4 4h16v16H4z", personal: "M3 6q0-3 3-3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3zM10 7 7 8v8l3-1M7 12h3M13 17V7h4v8h-2",
};
function icon(type) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" class="ico"><path d="${paths[type]}"/></svg>`;
}
$$("[data-icon]").forEach(el => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
const els = {
  board: $("#stampArtboard"), paper: $("#paper"), viewport: $("#viewport"), fields: $("#fields"),
  layers: $("#layers"), props: $("#properties"), library: $("#library"), types: $(".types"), presets: $(".templates"),
};
const narrow = matchMedia("(max-width: 920px)");
let design = preset(), selected = "main", panel = "element", multiplier = 1, zoom = null;
let scaleContents = true, lastTexture = 60, drag = null, toastTimeout;
const undoStack = [], redoStack = [];
const active = () => design.layers.find(l => l.id === selected) ?? design.layers[0];
const projects = createWorkspace({
  getDesign: () => design, notify, download, icon,
  openDesign(value) {
    design = structuredClone(value);
    selected = "main";
    panel = "element";
    lastTexture = design.texture || 60;
    previousInput = sizeStart = zoom = drag = null;
    undoStack.length = redoStack.length = 0;
    els.library.scrollTop = 0;
    refreshAll();
  },
});
// History remembers which project owned each canvas, including across template changes.
const snapshot = () => ({state:JSON.stringify({design, selected, panel}), session:projects.session});
let previousInput = null;
function remember(before, input = null) {
  if (before.session === projects.session && before.state === snapshot().state) return;
  if (!input || previousInput !== input) {
    undoStack.push(before);
    if (undoStack.length > 100) undoStack.shift();
  }
  previousInput = input;
  redoStack.length = 0;
  updateHistory();
}
function updateHistory() {
  $("#undo").disabled = !undoStack.length;
  $("#redo").disabled = !redoStack.length;
}
function restore(from, to) {
  if (!from.length) return;
  previousInput = null;
  to.push(snapshot());
  const old = design;
  const step = from.at(-1);
  if (step.session !== projects.session && !projects.canSwitch()) { to.pop(); return; }
  projects.resume(step.session);
  ({design, selected, panel} = JSON.parse(from.pop().state));
  if (old.width !== design.width || old.height !== design.height) zoom = null;
  refreshAll();
}
function notify(message, ms = 2400) {
  clearTimeout(toastTimeout);
  $("#message").hidden = false;
  $("#message").textContent = message;
  toastTimeout = setTimeout(() => { $("#message").hidden = true; }, ms);
}
function options(values, current) {
  return Object.entries(values).map(([k,v]) => `<option value="${k}" ${k === current ? "selected" : ""}>${v}</option>`).join("");
}
function loadPreset(key, reset = false) {
  if (!reset && !projects.canSwitch()) return;
  const before = snapshot();
  design = preset(key);
  if (!reset) projects.newTemplate();
  lastTexture = design.texture || 60;
  selected = "main";
  zoom = null;
  if (panel !== "template" || !narrow.matches) panel = "element";
  remember(before);
  refreshAll();
}
function drawLibrary() {
  $("#types").innerHTML = Object.entries(TYPES).map(([type, label]) =>
    `<button class="type-option" data-type="${type}" aria-pressed="${design.type === type}">${icon(type)}${label}</button>`).join("");
  $("#presets").classList.toggle("carving-list", design.type === "personal");
  $("#presets").innerHTML = Object.entries(PRESETS).filter(([,p]) => p.type === design.type).map(([k,p]) => {
    const miniature = renderStampSvg({...preset(k), texture:0}, {prefix:"mini-" + k}).svg;
    const caption = p.number ? '<small>' + p.number + '</small>' + p.title : p.name;
    return `<button class="preset" data-preset="${k}" aria-label="${p.name}" aria-pressed="${design.preset === k}" title="${p.number ? p.number + " " + p.title + " · " : ""}${p.name} · ${p.width} × ${p.height} px">
      <span class="miniature" aria-hidden="true">${miniature}</span><span>${caption}</span><i>${icon("tick")}</i></button>`;
  }).join("");
}
function layerIcon(l) {
  return l.kind === "symbol" ? "star" : l.id === "code" ? "code" : l.layout === "top" ? "arc" : "text";
}
function drawLayers() {
  els.layers.innerHTML = design.layers.map(l => {
    const name = escapeXml(l.label);
    return `<div class="layer" data-selected="${l.id === selected && panel === "element"}">
      <button class="layer-select" aria-pressed="${l.id === selected && panel === "element"}" data-id="${l.id}">${icon(layerIcon(l))}<span>${name}</span></button>
      <button data-id="${l.id}" class="layer-eye icon-btn" aria-label="${l.visible ? "隐藏" : "显示"}${name}" title="${l.visible ? "隐藏" : "显示"}${name}" aria-pressed="${l.visible}">${icon(l.visible ? "eye" : "hidden")}</button>
    </div>`;
  }).join("");
  $("#addLayer").disabled = design.layers.length >= 16;
}
function selectLayer(id, scroll = true) {
  if (!design.layers.some(l => l.id === id)) return;
  previousInput = null;
  panel = "element";
  selected = id;
  drawProperties(scroll);
  markSelection();
}
function markSelection() {
  $$("#stampPreview [data-layer]").forEach(g => {
    if (panel === "element" && g.dataset.layer === selected) g.setAttribute("class","current");
    else g.removeAttribute("class");
  });
}
function changePanel(next) {
  panel = next;
  previousInput = null;
  drawProperties();
  markSelection();
}
function pair(key, label, v, unit = "px") {
  const [min,max,step] = limits(design, active())[key];
  const data = `data-key="${key}" min="${min}" max="${max}" step="${step}" value="${v}"`;
  return `<div class="pair"><label for="num-${key}">${label}</label>
    <input type="range" ${data} aria-label="${label}滑块">
    <div class="numeric"><input type="number" id="num-${key}" ${data} aria-label="${label}" inputmode="decimal"><span>${unit}</span></div></div>`;
}
const toggle = (id, label, enabled) => `<label class="toggle"><input type="checkbox" id="${id}" ${enabled ? "checked" : ""}>${label}</label>`;
function elementEditor(l) {
  const shape = l.kind === "symbol";
  const isText = !shape || l.symbol === "text";
  const custom = l.id.startsWith("extra");
  const grid = isText && l.layout === "grid";
  return `<section>
    <div class="heading"><h2>${icon(layerIcon(l))}${escapeXml(l.label)}</h2>
      ${custom ? '<button id="removeLayer" class="link">' + icon("trash") + '删除</button>' :
      '<button class="subtle" id="resetLayer">' + icon("reset") + '还原此项</button>'}</div>
    ${l.id === "main" && design.number ? '<div class="seal-title">背景 ' + design.number + ' · ' + design.title + '</div>' : ""}
    ${!l.visible ? '<button class="notice" id="reveal">此元素已隐藏，点击显示</button>' : ""}
    ${shape ? '<label class="stack">图案类型<select id="centerSymbol">' + options(SYMBOLS,l.symbol) + '</select></label>' : ""}
    ${isText ? `<div class="text-field"><input id="layerText" value="${escapeXml(l.text)}" maxlength="64" autocomplete="off" aria-label="${escapeXml(l.label)}内容" placeholder="输入${escapeXml(l.label)}"><small id="count"></small></div>
      <div class="two-fields">
        <label>字体<select id="fontFamily">${options(FONTS,l.font)}</select></label>
        <label>排列方式<select id="layout">${options(LAYOUTS,l.layout)}</select></label>
      </div>` : ""}
    ${isText && l.font === "zhongshan" ? '<p class="tip">优先使用本机的中山王篆，未安装时使用替代字体。</p>' : ""}
    <div class="style-row">${isText ? toggle("bold","加粗",l.bold) : ""}
      <label class="layer-color"><input id="layerColor" type="color" value="${l.color || design.color}" aria-label="当前元素颜色">独立颜色</label>
      <button class="subtle" id="followInk" ${l.color ? "" : "disabled"}>${l.color ? "恢复跟随" : "跟随印色"}</button>
    </div>
  </section>
  <section>
    <h3>${isText ? "文字排版" : "图案大小"}</h3>
    ${grid ? toggle("autoSize","自动字号（0）",!!l.autoSize) : ""}
    ${grid && l.autoSize ? '<p class="tip">字号为 0 时，按印文和边框自动计算。取消勾选可输入具体字号。</p>' : pair("size", isText ? "字号" : "图案尺寸", l.size)}
    ${isText ? pair("spacing",grid ? "左右间距" : "字间距",l.spacing) +
      (grid ? pair("spacingY", "上下间距", l.spacingY ?? l.spacing) : "") + pair("margin","边距",l.margin) : ""}
    ${pair("sy","垂直缩放",l.sy,"%")}${pair("sx","水平缩放",l.sx,"%")}
    <p id="fitNote" class="tip" hidden>当前文字较长，已等比缩排以适应印面。</p>
  </section>
  <section>
    <div class="heading"><h3>位置定位</h3><button id="origin" class="subtle">${icon("guides")}偏移归零</button></div>
    ${pair("x","水平 X",l.x)}${pair("y","垂直 Y",l.y)}${pair("rotation","旋转角度",l.rotation,"°")}
    <p class="tip">点选印面元素后，按方向键移动 1 px，按住 Shift 移动 10 px。</p>
  </section>`;
}
function borderEditor() {
  return `<section>
    <div class="heading"><h2>边线设置</h2><button class="subtle" id="resetBorder">${icon("reset")}还原边线</button></div>
    ${pair("outer","外边线",design.outer)}
    ${["personal","square"].includes(design.type) && !design.outline ? pair("corner","圆角半径",design.corner) : ""}
    <p class="tip">外边线设为 0 可隐藏外框。</p>
    </section><section>
    ${toggle("showInner","显示内边线",design.showInner)}
    <fieldset ${design.showInner ? "" : "disabled"}>
      ${pair("inner","内边线",design.inner)}${pair("gap","边线间距",design.gap)}
    </fieldset>
    <p class="tip">间距是两条边线之间的留白。关闭内边线会保留它的参数。</p>
    </section>`;
}
function canvasEditor() {
  const base = currentBase(design);
  const choice = BASE_SIZES.map(n => {
    const [w,h] = baseDimensions(design.preset, n);
    return '<option value="' + n + '" ' + (base === n ? "selected" : "") + '>' + n + ' px　·　' + w + ' × ' + h + ' px</option>';
  }).join("");
  return `<section><h2>画布尺寸</h2>
    <label class="stack">基准尺寸<select id="baseSize">${!base ? '<option value="" selected disabled>自定义宽高</option>' : ""}${choice}</select></label>
    <p class="tip">下方是实际像素尺寸，1 倍导出与预览标注一致。</p>
    ${pair("width",design.type === "circle" ? "直径" : "宽度",design.width)}
    ${design.type !== "circle" ? pair("height","高度",design.height) : ""}
    ${toggle("scaleContents","等比缩放印面内容", scaleContents)}
    <p class="tip">导出尺寸与画布一致，也可在 PNG 旁选择放大倍率。</p>
    </section><section><h3>印色与印迹</h3>
    <div class="color-input"><label for="hex">全局印色</label><input type="color" id="inkPick" aria-label="全局印色" value="${design.color}"><input type="text" id="hex" maxlength="7" aria-label="印色色值" value="${design.color}"></div>
    ${toggle("inverse","白文（镂空文字）", design.inverse)}
    ${pair("texture","老化程度",design.texture,"")}
    <p class="tip">设置了独立颜色的元素不跟随全局印色，白文状态下仍保留自身颜色。</p></section>`;
}
function drawProperties(scroll = true) {
  if (!narrow.matches && panel === "template") panel = "element";
  if (narrow.matches) {
    $("#mobileTemplates").append(els.types, els.presets);
    $("#mobileLayers").append($(".layers"));
  } else {
    $(".library-content").append(els.types, els.presets, $(".layers"));
  }
  $("#mobileTemplates").hidden = panel !== "template";
  $("#mobileLayers").hidden = panel !== "element";
  $$("[data-panel]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.panel === panel)));
  els.fields.innerHTML = panel === "element" ? elementEditor(active()) :
    panel === "border" ? borderEditor() : panel === "canvas" ? canvasEditor() : "";
  drawLayers();
  syncControls();
  if (scroll) els.props.scrollTop = 0;
}
function syncControls(skip) {
  const target = panel === "element" ? active() : design;
  const bounds = limits(design, active());
  $$("[data-key]", els.fields).forEach(input => {
    const key = input.dataset.key;
    if (input !== skip) {
      [input.min,input.max,input.step] = bounds[key];
      input.value = key === "spacingY" ? target.spacingY ?? target.spacing : target[key];
    }
    if (input.type === "range") input.style.setProperty("--progress", 100 * (input.valueAsNumber - Number(input.min)) / (input.max - input.min) + "%");
  });
  if ($("#baseSize")) {
    const base = currentBase(design);
    const pick = $("#baseSize");
    if (!base && !pick.querySelector('option[value=""]')) {
      const custom = new Option("自定义宽高", "");
      custom.disabled = true;
      pick.prepend(custom);
    }
    pick.value = base ? String(base) : "";
  }
  if ($("#count")) $("#count").textContent = [...active().text].length + "/64";
}
function inkControls() {
  $("#customColor").value = design.color;
  $("#inkValue").textContent = design.color.toUpperCase();
  $("#textureToggle").checked = design.texture > 0;
  $$(".swatch").forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.color === design.color)));
  if ($("#inkPick")) $("#inkPick").value = design.color;
  if ($("#hex") && document.activeElement !== $("#hex")) $("#hex").value = design.color;
  if ($("#layerColor")) $("#layerColor").value = active().color || design.color;
}
function sizeArtboard() {
  const {clientWidth:w,clientHeight:h} = els.viewport;
  if (!w || !h) return;
  const fit = Math.max(0.01, Math.min((w - 56) / design.width, (h - 52) / design.height,
    (narrow.matches ? 360 : 480) / Math.max(design.width,design.height)));
  const actual = zoom || Math.floor(fit * 100) / 100;
  els.paper.style.width = design.width * actual + "px";
  els.paper.style.height = design.height * actual + "px";
  $("#zoom").textContent = Math.round(actual * 100) + "%";
  $("#zoomOut").disabled = actual <= 0.05;
  $("#zoomIn").disabled = actual >= 6;
}
function setZoom(delta) {
  const current = els.paper.clientWidth / design.width;
  zoom = delta ? Math.max(0.05,Math.min(6, current * (delta > 0 ? 1.2 : 1 / 1.2))) : null;
  sizeArtboard();
  els.viewport.scrollLeft = (els.viewport.scrollWidth - els.viewport.clientWidth) / 2;
  els.viewport.scrollTop = (els.viewport.scrollHeight - els.viewport.clientHeight) / 2;
}
function drawPreview() {
  projects.sync();
  const result = renderStampSvg(design, { edit:true, prefix:"preview" });
  els.board.innerHTML = result.svg.replace("<svg ", '<svg id="stampPreview" ');
  markSelection();
  if ($("#fitNote")) $("#fitNote").hidden = !result.fitted.includes(selected);
  $("#sheetName").textContent = design.name;
  $("#previewSizeLabel").textContent = design.width + " × " + design.height + " px";
  $("#templateSize").textContent = TYPES[design.type];
  sizeArtboard();
  inkControls();
  const validation = validateStampConfig(design);
  const error = Object.values(validation.errors)[0];
  $("#validation").textContent = error || "";
  $("#validation").hidden = !error;
  $("#layerText")?.setAttribute("aria-invalid", String(Boolean(validation.errors[selected])));
  for (const button of [$("#downloadPng"), $("#downloadSvg"), $("#copyUri")]) {
    button.disabled = !validation.valid;
    button.title = error || button.getAttribute("aria-label") || "";
  }
  $("#outputSize").textContent = design.width * multiplier + " × " + design.height * multiplier + " px · 透明背景";
}
function refreshAll() {
  drawLibrary();
  drawProperties();
  drawPreview();
  updateHistory();
}
function mutate(action, scroll = false) {
  const before = snapshot();
  action();
  remember(before);
  drawProperties(scroll);
  drawPreview();
}

function initialAtCurrentSize() {
  const initial = preset(design.preset);
  resize(initial, design.width, design.height, true);
  return initial;
}

function addText() {
  if (design.layers.length >= 16) return;
  let i = 1;
  while (design.layers.some(l => l.id === "extra" + i)) i++;
  mutate(() => {
    selected = "extra" + i;
    const size = Math.max(6, Math.round(Math.min(design.width, design.height) * 0.085));
    design.layers.push(textLayer(selected, "附加文字 " + i, "新增文字", size, {y: size * 2}));
    panel = "element";
  }, true);
  $("#layerText").focus({preventScroll:true});
  $("#layerText").select();
  if (!narrow.matches) els.library.scrollTop = els.library.scrollHeight;
  else $("#layerText").scrollIntoView({block:"nearest"});
}
function setInk(color) {
  if (!/^#[a-f0-9]{6}$/i.test(color)) return false;
  design.color = color.toLowerCase();
  return true;
}
function chooseScale(scale) {
  multiplier = scale;
  $$("[data-scale]").forEach(btn => btn.setAttribute("aria-pressed", String(+btn.dataset.scale === scale)));
  $("#outputSize").textContent = design.width * multiplier + " × " + design.height * multiplier + " px · 透明背景";
}
$("#swatches").innerHTML = Object.entries(INKS).map(([color, label]) =>
  '<button class="swatch" data-color="' + color + '" style="--ink:' + color + '" title="' + label + '" aria-label="' + label + '"></button>').join("");
$("#scales").innerHTML = [1,2,4].map(n => '<button data-scale="' + n + '">' + n + '×</button>').join("");
chooseScale(1);
const menu = $("#exportMenu");
function toggleMenu(show) {
  if (menu.togglePopover) menu.togglePopover(show);
  else menu.hidden = !show;
  $("#exportOptions").setAttribute("aria-expanded", String(show));
}
if (!menu.togglePopover) menu.hidden = true;
menu.addEventListener("toggle", e => $("#exportOptions").setAttribute("aria-expanded", String(e.newState === "open")));

document.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!menu.togglePopover && !e.target.closest(".export")) toggleMenu(false);
  if (!b || b.disabled) return;
  const { type, preset: key, id, panel: next, color, scale } = b.dataset;
  if (type) {
    if (design.type !== type) {
      loadPreset(TYPE_DEFAULTS[type]);
      els.library.scrollTop = 0;
    }
  } else if (key) loadPreset(key);
  else if (id && b.classList.contains("layer-select")) selectLayer(id);
  else if (id && b.classList.contains("layer-eye")) mutate(() => {
    const l = design.layers.find(l => l.id === id);
    l.visible = !l.visible;
  });
  else if (next) changePanel(next);
  else if (color) mutate(() => setInk(color));
  else if (scale) chooseScale(+scale);
  else switch (b.id) {
    case "previewSizeLabel": changePanel("canvas"); break;
    case "undo": restore(undoStack, redoStack); break;
    case "redo": restore(redoStack, undoStack); break;
    case "resetButton": loadPreset(design.preset, true); break;
    case "addLayer": addText(); break;
    case "removeLayer":
      mutate(() => {
        design.layers = design.layers.filter(l => l.id !== selected);
        selected = "main";
      }, true);
      break;
    case "resetLayer":
      mutate(() => {
        const index = design.layers.findIndex(l => l.id === selected);
        design.layers[index] = initialAtCurrentSize().layers.find(l => l.id === selected);
      });
      break;
    case "resetBorder":
      mutate(() => {
        const initial = initialAtCurrentSize();
        for (const k of ["outer","inner","gap","showInner","corner"]) design[k] = initial[k];
      });
      break;
    case "reveal": mutate(() => { active().visible = true; }); break;
    case "followInk": mutate(() => { active().color = ""; }); break;
    case "origin": mutate(() => { active().x = active().y = 0; }); break;
    case "guides":
    case "checkers": {
      const on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", String(on));
      if (b.id === "guides") $(".center-guides").hidden = !on;
      else els.paper.classList.toggle("checker", on);
      break;
    }
    case "zoomIn": setZoom(1); break;
    case "zoomOut": setZoom(-1); break;
    case "zoom":
    case "fit": setZoom(0); break;
    case "help": $("#guide").showModal(); break;
    case "closeGuide": $("#guide").close(); break;
    case "exportOptions": toggleMenu(b.getAttribute("aria-expanded") !== "true"); break;
    case "downloadPng": case "downloadSvg": case "copyUri":
      toggleMenu(false);
      exportFile(b.id);
      break;
  }
});

let sizeStart = null;
function editNumber(input, commit = false) {
  const k = input.dataset.key, bounds = limits(design, active())[k];
  const n = input.valueAsNumber;
  if (!Number.isFinite(n)) {
    if (commit) syncControls();
    return;
  }
  if (!commit && (n < bounds[0] || n > bounds[1])) return;
  const before = snapshot(), value = numeric(n, bounds);
  if (k === "width" || k === "height") {
    if (sizeStart?.input !== input) sizeStart = {input, original: structuredClone(design)};
    design = structuredClone(sizeStart.original);
    resize(design, k === "width" ? value : design.width,
      k === "height" || design.type === "circle" ? value : design.height, scaleContents);
    zoom = null;
  } else {
    const target = panel === "element" ? active() : design;
    if (k === "spacing" && target.layout === "grid" && target.spacingY == null) target.spacingY = target.spacing;
    target[k] = value;
    if (k === "texture" && value > 0) lastTexture = value;
  }
  remember(before, input);
  syncControls(!commit && input.type === "number" ? input : null);
  drawPreview();
}
document.addEventListener("input", e => {
  const input = e.target;
  if (input.dataset.key) return editNumber(input);
  const before = snapshot();
  switch (input.id) {
    case "layerText": active().text = input.value; break;
    case "layerColor":
      active().color = input.value;
      $("#followInk").disabled = false;
      $("#followInk").textContent = "恢复跟随";
      break;
    case "customColor": case "inkPick": case "hex":
      if (!setInk(input.value)) return;
      break;
    default: return;
  }
  remember(before, input);
  syncControls();
  drawPreview();
});
document.addEventListener("change", e => {
  const input = e.target;
  if (input.dataset.key) editNumber(input, true);
  switch (input.id) {
    case "centerSymbol":
      mutate(() => {
        const layer = active();
        if ((layer.symbol === "text") !== (input.value === "text")) {
          const old = layer.size;
          layer.size = layer.alternateSize ?? Math.round(Math.min(design.width, design.height) * 0.18);
          layer.alternateSize = old;
        }
        layer.symbol = input.value;
        layer.visible = true;
      });
      break;
    case "fontFamily": mutate(() => { active().font = input.value; }); break;
    case "layout": mutate(() => { active().layout = input.value; }); break;
    case "bold": mutate(() => { active().bold = input.checked; }); break;
    case "autoSize": mutate(() => { active().autoSize = input.checked; }); break;
    case "baseSize": {
      const base = Number(input.value);
      if (BASE_SIZES.includes(base)) mutate(() => {
        const [w,h] = baseDimensions(design.preset, base);
        resize(design, w, h, scaleContents);
        zoom = null;
      });
      break;
    }
    case "showInner": mutate(() => {
      design.showInner = input.checked;
      if (input.checked && design.inner === 0) design.inner = 1;
    }); break;
    case "inverse": mutate(() => { design.inverse = input.checked; }); break;
    case "scaleContents": scaleContents = input.checked; break;
    case "textureToggle": mutate(() => {
      if (design.texture > 0) lastTexture = design.texture;
      design.texture = input.checked ? lastTexture : 0;
    }); break;
    case "hex":
      if (!/^#[a-f0-9]{6}$/i.test(input.value)) notify("请输入 # 加六位十六进制色值");
      input.value = design.color;
      break;
  }
  previousInput = sizeStart = null;
});
document.addEventListener("focusout", e => {
  if (e.target.type === "number" && e.target.isConnected) syncControls();
  previousInput = sizeStart = null;
});
document.addEventListener("keydown", e => {
  if ($("dialog[open]") || drag) return;
  if (e.target.type === "number" && e.key === "Enter") e.target.blur();
  if (e.target.matches("input, textarea, select")) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
    e.preventDefault();
    if (e.shiftKey || key === "y") restore(redoStack, undoStack);
    else restore(undoStack, redoStack);
  }
});

function position(x, y) {
  const layer = active(), bounds = limits(design, layer);
  layer.x = numeric(x, bounds.x);
  layer.y = numeric(y, bounds.y);
  syncControls();
  if (drag) {
    const shift = "translate(" + (layer.x - drag.x) + " " + (layer.y - drag.y) + ") ";
    for (const [node, original] of drag.nodes) node.setAttribute("transform", shift + original);
  } else drawPreview();
}
els.board.addEventListener("keydown", e => {
  if (panel !== "element" || drag) return;
  const d = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if (!d) return;
  e.preventDefault();
  const before = snapshot(), step = e.shiftKey ? 10 : 1;
  position(active().x + d[0] * step, active().y + d[1] * step);
  remember(before);
});
els.board.addEventListener("pointerdown", e => {
  const item = e.target.closest("[data-layer]");
  if (drag || !item || e.button !== 0) return;
  e.preventDefault();
  els.board.focus({preventScroll:true});
  selectLayer(item.dataset.layer, panel !== "element" || item.dataset.layer !== selected);
  const box = els.board.getBoundingClientRect();
  drag = {pointer: e.pointerId, id: selected, before: snapshot(), x: active().x, y: active().y,
    left: e.clientX, top: e.clientY, rx: design.width / box.width, ry: design.height / box.height};
  drag.nodes = $$("[data-layer],[data-cutout]", els.board)
    .filter(g => (g.dataset.layer || g.dataset.cutout) === selected)
    .map(g => [g, g.getAttribute("transform")]);
  els.board.classList.add("moving");
  if (els.board.hasPointerCapture && e.isTrusted) els.board.setPointerCapture(e.pointerId);
});
els.board.addEventListener("pointermove", e => {
  if (!drag || drag.pointer !== e.pointerId || drag.id !== selected) return;
  position(drag.x + (e.clientX - drag.left) * drag.rx, drag.y + (e.clientY - drag.top) * drag.ry);
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const finished = drag;
  drag = null;
  els.board.classList.remove("moving");
  if (finished.id !== selected) return;
  if (e.type === "pointercancel") position(finished.x, finished.y);
  else { remember(finished.before); drawPreview(); }
}
for (const type of ["pointerup","pointercancel","lostpointercapture"]) els.board.addEventListener(type, endDrag);

// Touchscreens scroll natively. A mouse can also pull a blank part of a panel.
for (const pane of [els.library,els.props]) {
  let start;
  pane.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button !== 0 || e.target.closest("input,button,label,select,p,a,.numeric")) return;
    if (e.clientX >= pane.getBoundingClientRect().left + pane.clientWidth || pane.scrollHeight <= pane.clientHeight) return;
    e.preventDefault();
    start = {y:e.clientY, top:pane.scrollTop, id:e.pointerId};
    pane.setPointerCapture(e.pointerId);
    pane.classList.add("pull");
  });
  pane.addEventListener("pointermove", e => {
    if (start?.id === e.pointerId) pane.scrollTop = start.top + start.y - e.clientY;
  });
  pane.addEventListener("lostpointercapture", () => { start = null; pane.classList.remove("pull"); });
}

function download(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
async function exportFile(action) {
  if (!validateStampConfig(design).valid) return;
  const {svg,width,height} = renderStampSvg(design);
  const name = "印作-" + projects.filename();
  const source = new Blob([svg], {type:"image/svg+xml;charset=utf-8"});
  if (action === "downloadSvg") return download(source, name + ".svg");
  const url = URL.createObjectURL(source);
  const factor = multiplier;
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width * factor;
    canvas.height = height * factor;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (action === "copyUri") {
      await navigator.clipboard.writeText(canvas.toDataURL("image/png"));
      notify("已复制 PNG Data URI");
      return;
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG");
    download(blob, name + ".png");
  } catch {
    notify(action === "copyUri" ? "无法复制，请检查剪贴板权限或下载 PNG" : "导出失败，请尝试降低导出倍率或使用 SVG", 4000);
  } finally { URL.revokeObjectURL(url); }
}

narrow.addEventListener("change", () => { zoom = null; refreshAll(); });
new ResizeObserver(sizeArtboard).observe(els.viewport);
refreshAll();
