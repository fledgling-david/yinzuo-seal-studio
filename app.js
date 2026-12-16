import { DEFAULT_CONFIG, renderStampSvg, validateStampConfig } from "./stamp.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const state = { ...DEFAULT_CONFIG };
const labels = { circle: "圆形章", ellipse: "椭圆章", square: "方形章", personal: "姓名私章" };
const colorLabels = { "#bd342e": "朱砂红", "#9d252a": "枣泥红", "#354e79": "靛蓝", "#343431": "墨黑" };

const presets = {
  custom: {},
  company: { ...DEFAULT_CONFIG, type: "circle", organization: "山海创意工作室", stampName: "", securityCode: "", centerSymbol: "star", color: "#bd342e", texture: false },
  contract: { ...DEFAULT_CONFIG, type: "circle", organization: "山海创意工作室", stampName: "合同专用章", securityCode: "", centerSymbol: "star", color: "#bd342e", texture: false },
  finance: { ...DEFAULT_CONFIG, type: "circle", organization: "木棉设计事务所", stampName: "财务专用章", securityCode: "DEMO-2026", centerSymbol: "star", color: "#9d252a", texture: true, textureAmount: 3 },
  invoice: { ...DEFAULT_CONFIG, type: "ellipse", organization: "澄海创意用品社", stampName: "票据专用章", securityCode: "DEMO-2026", centerSymbol: "none", color: "#bd342e", texture: false },
  legal: { ...DEFAULT_CONFIG, type: "square", organization: "", personalName: "林文", stampName: "", securityCode: "", centerSymbol: "none", color: "#bd342e", texture: false },
  personal: { ...DEFAULT_CONFIG, type: "personal", organization: "", personalName: "林文", stampName: "", securityCode: "", centerSymbol: "none", color: "#bd342e", texture: true, textureAmount: 1 },
};

function countText(value) { return [...String(value)].length; }

function configFromControls() {
  return {
    ...state,
    organization: $("#organization").value.trim(),
    personalName: $("#personalName").value.trim(),
    stampName: $("#stampName").value.trim(),
    securityCode: $("#securityCode").value.trim(),
    centerSymbol: $("#centerSymbol").value,
    centerText: $("#centerText").value.trim() || "印",
    fontFamily: $("#fontFamily").value,
    textSize: Number($("#textSize").value),
    letterSpacing: Number($("#letterSpacing").value),
    size: Number($("#stampSize").value),
    borderWidth: Number($("#borderWidth").value),
    texture: $("#textureToggle").checked,
    textureAmount: Number($("#textureAmount").value),
  };
}

function setInputValue(selector, value) {
  const element = $(selector);
  if (element) element.value = value;
}

function setType(type) {
  state.type = type;
  $$(".type-option").forEach((button) => {
    const active = button.dataset.type === type;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#organizationField").classList.toggle("hidden", type === "square" || type === "personal");
  $("#personalField").classList.toggle("hidden", type === "circle" || type === "ellipse");
  $("#centerField").classList.toggle("hidden", type === "square" || type === "personal");
  $("#centerTextField").classList.toggle("hidden", type === "square" || type === "personal" || $("#centerSymbol").value !== "text");
  $("#codeField").classList.toggle("hidden", type === "personal");
  $("#letterSpacingField").classList.toggle("hidden", type === "square" || type === "personal");
  $("#organizationHint").textContent = type === "ellipse" ? "沿椭圆上弧排列，建议 4–16 个汉字" : "弧形排列，建议 4–16 个汉字";
  $("#personalName").maxLength = type === "square" ? 6 : 8;
}

function showValidation(config) {
  const { errors } = validateStampConfig(config);
  const primaryError = errors.primary || "";
  const usePersonal = config.type === "square" || config.type === "personal";
  $("#organizationError").textContent = usePersonal ? "" : primaryError;
  $("#personalError").textContent = usePersonal ? primaryError : "";
  $("#codeError").textContent = errors.code || "";
  $("#organization").setAttribute("aria-invalid", String(!usePersonal && Boolean(primaryError)));
  $("#personalName").setAttribute("aria-invalid", String(usePersonal && Boolean(primaryError)));
  const isValid = Object.keys(errors).length === 0;
  $("#downloadPng").disabled = !isValid;
  $("#downloadSvg").disabled = !isValid;
  $("#downloadPng").setAttribute("aria-disabled", String(!isValid));
  $("#downloadSvg").setAttribute("aria-disabled", String(!isValid));
}

function updateRangeFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const percent = ((Number(input.value) - min) / (max - min)) * 100;
  input.style.background = `linear-gradient(90deg, #bd746b ${percent}%, #e7e3dc ${percent}%)`;
}

function syncOutputs(config) {
  $("#organizationCount").textContent = `${countText($("#organization").value)} / 24`;
  $("#personalCount").textContent = `${countText($("#personalName").value)} / ${$("#personalName").maxLength}`;
  $("#codeCount").textContent = `${countText($("#securityCode").value)} / 18`;
  $("#textSizeValue").textContent = config.textSize;
  $("#letterSpacingValue").textContent = config.letterSpacing;
  $("#stampSizeValue").textContent = config.size;
  $("#borderWidthValue").textContent = config.borderWidth;
  $("#textureValue").textContent = config.textureAmount;
  $("#previewSizeLabel").textContent = `${config.size} × ${config.size} px`;
  ["#textSize", "#letterSpacing", "#stampSize", "#borderWidth", "#textureAmount"].forEach((selector) => updateRangeFill($(selector)));
}

function refresh() {
  const config = configFromControls();
  Object.assign(state, config);
  setType(config.type);
  const { svg, label } = renderStampSvg(config);
  $("#stampPreview").outerHTML = svg.replace("<svg ", '<svg id="stampPreview" ');
  const title = config.type === "circle" || config.type === "ellipse" ? config.organization : config.personalName;
  $("#summaryTitle").textContent = title || "尚未填写文字";
  $("#summaryType").textContent = labels[config.type];
  $("#stampPreview").setAttribute("aria-label", label);
  syncOutputs(config);
  showValidation(config);
  $("#exportStatus").textContent = "";
}

function applyConfig(config) {
  Object.assign(state, config);
  setInputValue("#organization", config.organization ?? "");
  setInputValue("#personalName", config.personalName ?? "");
  setInputValue("#stampName", config.stampName ?? "");
  setInputValue("#securityCode", config.securityCode ?? "");
  setInputValue("#centerSymbol", config.centerSymbol ?? "star");
  setInputValue("#centerText", config.centerText ?? "印");
  setInputValue("#fontFamily", config.fontFamily ?? "serif");
  setInputValue("#textSize", config.textSize ?? 34);
  setInputValue("#letterSpacing", config.letterSpacing ?? 1);
  setInputValue("#stampSize", config.size ?? 512);
  setInputValue("#borderWidth", config.borderWidth ?? 7);
  setInputValue("#textureToggle", Boolean(config.texture));
  setInputValue("#textureAmount", config.textureAmount ?? 2);
  $("#textureToggle").checked = Boolean(config.texture);
  $("#customColor").value = config.color ?? "#bd342e";
  $(".swatch.is-active")?.classList.remove("is-active");
  $$(".swatch").forEach((button) => {
    const active = button.dataset.color.toLowerCase() === String(config.color ?? "#bd342e").toLowerCase();
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#colorName").textContent = colorLabels[String(config.color ?? "#bd342e").toLowerCase()] || "自定义";
  $("#presetSelect").value = config._preset ?? "custom";
  setType(config.type ?? "circle");
  refresh();
}

function safeFilename(config) {
  const name = (config.type === "circle" || config.type === "ellipse" ? config.organization : config.personalName)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "")
    .slice(0, 24) || "seal-design";
  return `${name}-${labels[config.type] || "印章"}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportPng() {
  const config = configFromControls();
  if (!validateStampConfig(config).valid) return;
  const { svg, size } = renderStampSvg(config);
  const imageUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = imageUrl;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d", { alpha: true });
    context.clearRect(0, 0, size, size);
    context.drawImage(image, 0, 0, size, size);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("PNG 编码失败")), "image/png"));
    downloadBlob(blob, `${safeFilename(config)}.png`);
    $("#exportStatus").textContent = `PNG 图稿已导出，尺寸 ${size} × ${size} px。`;
  } catch {
    $("#exportStatus").textContent = "导出失败，请重试或改用 SVG 格式。";
    $("#exportStatus").style.color = "#ad352d";
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

function exportSvg() {
  const config = configFromControls();
  if (!validateStampConfig(config).valid) return;
  const { svg } = renderStampSvg(config);
  downloadBlob(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), `${safeFilename(config)}.svg`);
  $("#exportStatus").style.color = "";
  $("#exportStatus").textContent = "SVG 矢量图稿已导出。";
}

function bindEvents() {
  $$(".type-option").forEach((button) => button.addEventListener("click", () => {
    $("#presetSelect").value = "custom";
    setType(button.dataset.type);
    refresh();
  }));
  $("#presetSelect").addEventListener("change", (event) => {
    const preset = presets[event.target.value];
    if (preset && event.target.value !== "custom") applyConfig({ ...preset, _preset: event.target.value });
  });
  ["#organization", "#personalName", "#stampName", "#securityCode", "#centerText"].forEach((selector) => {
    $(selector).addEventListener("input", (event) => {
      const cursor = event.target.selectionStart;
      const cleaned = event.target.value.replace(/[\u0000-\u001f\u007f]/g, "");
      if (cleaned !== event.target.value) {
        event.target.value = cleaned;
        event.target.setSelectionRange(Math.max(0, cursor - 1), Math.max(0, cursor - 1));
      }
      $("#presetSelect").value = "custom";
      refresh();
    });
  });
  ["#centerSymbol", "#fontFamily", "#textSize", "#letterSpacing", "#stampSize", "#borderWidth", "#textureToggle", "#textureAmount"].forEach((selector) => {
    $(selector).addEventListener("input", () => {
      $("#presetSelect").value = "custom";
      refresh();
    });
    $(selector).addEventListener("change", () => {
      $("#presetSelect").value = "custom";
      refresh();
    });
  });
  $("#centerSymbol").addEventListener("change", () => $("#centerTextField").classList.toggle("hidden", $("#centerSymbol").value !== "text"));
  $$(".swatch").forEach((button) => button.addEventListener("click", () => {
    state.color = button.dataset.color;
    $$(".swatch").forEach((item) => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    $("#customColor").value = button.dataset.color;
    $("#colorName").textContent = colorLabels[button.dataset.color.toLowerCase()];
    $("#presetSelect").value = "custom";
    refresh();
  }));
  $("#customColor").addEventListener("input", (event) => {
    state.color = event.target.value;
    $$(".swatch").forEach((button) => {
      const active = button.dataset.color.toLowerCase() === state.color.toLowerCase();
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    $("#colorName").textContent = colorLabels[state.color.toLowerCase()] || "自定义";
    $("#presetSelect").value = "custom";
    refresh();
  });
  $("#downloadPng").addEventListener("click", exportPng);
  $("#downloadSvg").addEventListener("click", exportSvg);
  $("#resetButton").addEventListener("click", () => applyConfig({ ...DEFAULT_CONFIG, _preset: "custom" }));
}

bindEvents();
applyConfig({ ...DEFAULT_CONFIG });
