// Serve the project locally and visit /tests/editor.html. No test libraries required.
const frame = document.querySelector("iframe");
const summary = document.querySelector("#summary");
const results = document.querySelector("#results");
const doc = () => frame.contentDocument;
const view = () => frame.contentWindow;
let passed = 0;
let failed = 0;

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

function find(selector) {
  const node = doc().querySelector(selector);
  assert(node, "缺少控件或预览元素 " + selector);
  return node;
}

function click(selector) {
  const node = find(selector);
  assert(!node.disabled, selector + " 已禁用");
  node.click();
}

function setInput(node, value) {
  assert(!node.matches(":disabled"), (node.id || node.dataset.key) + " 已禁用");
  node.focus({ preventScroll: true });
  node.value = String(value);
  for (const event of ["input", "change"]) {
    node.dispatchEvent(new (view().Event)(event, { bubbles: true }));
  }
  node.blur();
}

function report() {
  return "PASS " + passed + " · FAIL " + failed;
}

async function check(title, run) {
  const row = document.createElement("li");
  row.textContent = "检查中　" + title;
  results.append(row);
  try {
    const detail = await run();
    row.dataset.result = "pass";
    row.textContent = "PASS　" + title + (detail ? " · " + detail : "");
    passed++;
  } catch (error) {
    row.dataset.result = "fail";
    row.textContent = "FAIL　" + title + " · " + error.message;
    failed++;
  }
  summary.textContent = "运行中　" + report();
}

const layer = id => click('.layer-select[data-id="' + id + '"]');
const group = id => find('svg#stampPreview g[data-layer="' + id + '"]');
const panel = id => click('[data-panel="' + id + '"]');
const shape = id => click('.type-option[data-type="' + id + '"]');
const preset = id => click('.preset[data-preset="' + id + '"]');
const control = (key, kind = "number") => find('input[type="' + kind + '"][data-key="' + key + '"]');
const value = key => control(key).valueAsNumber;
const same = (a, b) => Math.abs(a - b) < 0.001;
const svg = () => find("svg#stampPreview");
const dimensions = () => [svg().width.baseVal.value, svg().height.baseVal.value];
const frameTick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const activePreset = () => find('.preset[aria-pressed="true"]').dataset.preset;
const selectedLayer = () => find('.layer-select[aria-pressed="true"]').dataset.id;

function expectValues(values) {
  for (const [key, expected] of Object.entries(values)) {
    const actual = value(key);
    const range = control(key, "range").valueAsNumber;
    assert(same(actual, expected) && same(range, expected),
      activePreset() + " 的 " + key + " 应为 " + expected + "，数值框为 " + actual + "，滑块为 " + range);
  }
}

// Strip edit-only hit targets and selection state. Comparing the raw SVG could
// make selection highlights look like successful changes to the actual design.
function artwork() {
  const clone = svg().cloneNode(true);
  clone.querySelectorAll('rect[pointer-events="all"]').forEach(rect => {
    const parent = rect.parentElement;
    rect.remove();
    if (parent.localName === "g" && !parent.childElementCount) parent.remove();
  });
  clone.querySelectorAll("[data-layer]").forEach(g => {
    if (!g.childElementCount) g.remove();
    g.removeAttribute("class");
    g.removeAttribute("data-layer");
  });
  return clone.innerHTML;
}

function contract() {
  shape("circle");
  if (activePreset() === "contract") click("#resetButton");
  else preset("contract");
  panel("element");
}

function checkPair(key) {
  const input = control(key);
  const slider = control(key, "range");
  assert(!input.matches(":disabled") && !slider.matches(":disabled"), key + " 未启用");
  const before = value(key);
  const step = Number(slider.step) || 1;
  const upper = Number(slider.max || 100), lower = Number(slider.min || 0);
  const direction = upper - before >= before - lower ? 1 : -1;
  const availableSteps = Math.floor(Math.max(upper - before, before - lower) / (2 * step));
  assert(availableSteps >= 1, key + " 范围不足，无法选择两个不同的合法数值");
  const delta = direction * step * Math.min(availableSteps, Math.ceil(1 / step));
  const next = Number((before + 2 * delta).toFixed(5));
  const last = Number((before + delta).toFixed(5));
  const original = artwork();
  setInput(input, next);
  assert(same(value(key), next) && same(control(key, "range").valueAsNumber, next), key + " 手输后未同步至滑块");
  const typed = artwork();
  assert(typed !== original, key + " 手输后未更新印面");
  setInput(control(key, "range"), last);
  assert(same(value(key), last) && same(control(key, "range").valueAsNumber, last), key + " 滑动后未同步至数值框");
  assert(artwork() !== typed && artwork() !== original, key + " 滑动后未更新印面");
  setInput(control(key), before);
  assert(artwork() === original, key + " 复原后印面未还原");
}

async function drag(id) {
  contract();
  layer(id);
  const x = value("x");
  const y = value("y");
  const other = id === "symbol" ? "purpose" : "symbol";
  layer(other);
  const otherX = value("x");
  const otherY = value("y");
  const board = find("#stampArtboard");
  board.scrollIntoView({ block: "center", behavior: "instant" });
  await frameTick();
  // For even-length text the group's centre may fall between two characters.
  const hit = group(id).querySelector('rect[pointer-events="all"]') || group(id);
  const box = hit.getBoundingClientRect();
  const transform = svg().getScreenCTM();
  assert(box.width > 0 && box.height > 0 && transform, "图层没有可拖动的区域");
  const start = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  function pointer(target, type, dx, dy) {
    target.dispatchEvent(new (view().PointerEvent)(type, {
      pointerId: 7, pointerType: "mouse", isPrimary: true,
      button: 0, buttons: type === "pointerup" ? 0 : 1, bubbles: true, cancelable: true,
      clientX: start.x + dx * transform.a, clientY: start.y + dy * transform.d
    }));
  }
  const target = doc().elementFromPoint(start.x, start.y);
  assert(target?.closest("[data-layer]") === group(id), "预览中的图层热区无法点选");
  pointer(target, "pointerdown", 0, 0);
  pointer(board, "pointermove", 6, -4);
  pointer(board, "pointerup", 6, -4);
  await frameTick();
  assert(selectedLayer() === id, "拖动时未自动选择 " + id);
  assert(Math.abs(value("x") - x - 6) <= 0.5 && Math.abs(value("y") - y + 4) <= 0.5, "拖动未选中目标，或页面坐标未正确换算为印面坐标");
  layer(other);
  assert(value("x") === otherX && value("y") === otherY, "拖动时影响了其他图层");
  layer(id);
  assert(value("x") !== x && value("y") !== y, "切换图层后丢失了拖动结果");
}

// Intercept the iframe's temporary download links, including async canvas.toBlob.
// The iframe sandbox also excludes allow-downloads as a second safeguard.
async function capture(extension) {
  const proto = view().HTMLAnchorElement.prototype;
  const originalClick = Object.getOwnPropertyDescriptor(proto, "click");
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("未捕获到导出文件")), 5000);
      Object.defineProperty(proto, "click", { configurable: true, value() {
        if (!this.download.toLowerCase().endsWith("." + extension) || this.protocol !== "blob:") {
          reject(new Error("文件名或导出方式异常"));
          return;
        }
        fetch(this.href).then(response => response.blob()).then(resolve, reject);
      } });
      click(extension === "svg" ? "#downloadSvg" : "#downloadPng");
    });
  } finally {
    clearTimeout(timer);
    if (originalClick) Object.defineProperty(proto, "click", originalClick);
    else delete proto.click;
  }
}

async function checkSvg() {
  contract();
  layer("purpose");
  setInput(find("#layerText"), "甲<&乙");
  const [w, h] = dimensions();
  const blob = await capture("svg");
  assert(blob.type.startsWith("image/svg+xml"), "SVG 文件类型错误");
  const xml = new DOMParser().parseFromString(await blob.text(), "image/svg+xml");
  const root = xml.documentElement;
  assert(root.localName === "svg" && !xml.querySelector("parsererror"), "SVG 解析失败");
  assert(root.textContent.includes("甲<&乙"), "特殊字符未正确导出");
  assert(!xml.querySelector("[data-layer], #stampPreview, [tabindex], [contenteditable], script, foreignObject"), "含有编辑控件或脚本");
  assert(parseFloat(root.getAttribute("width")) === w && parseFloat(root.getAttribute("height")) === h, "SVG 与预览尺寸不同");
  return w + " × " + h + " px";
}

async function checkPng(oval = false) {
  if (oval) shape("ellipse");
  else contract();
  const [w, h] = dimensions();
  if (oval) assert(w > h, "椭圆模板未加载独立的宽高");
  const blob = await capture("png");
  assert(blob.type === "image/png", "PNG 文件类型错误");
  const bitmap = await createImageBitmap(blob);
  try {
    assert(bitmap.width === w && bitmap.height === h, "PNG 实际尺寸为 " + bitmap.width + " × " + bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const corners = [0, w - 1, (h - 1) * w, w * h - 1];
    assert(corners.every(i => rgba[i * 4 + 3] === 0), "PNG 的印面四角不透明");
    assert(rgba.some((v, i) => i % 4 === 3 && v > 128), "PNG 为空白");
  } finally {
    bitmap.close();
  }
  return w + " × " + h + " px";
}

async function run() {
  await check("加载编辑器与默认圆章", async () => {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("加载超时，请从本机预览服务打开测试页")), 10000);
      frame.addEventListener("load", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      frame.src = "../index.html";
    });
    await frameTick();
    find(".type-option");
    assert(activePreset() === "finance", "首次进入应为财务公章");
    assert(dimensions().join("x") === "200x200", "默认圆章尺寸应为 200 × 200 px");
    assert(svg().getBoundingClientRect().width > 0, "未显示预览");
  });
  if (!doc()?.querySelector(".type-option")) return;

  const defaults = {
    circle: ["finance", 200, 200, 200],
    ellipse: ["invoice", 300, 216, 240],
    square: ["legal", 180, 180, 180],
    personal: ["seal010", 244, 244, 220]
  };
  for (const [type, [id, w, h, base]] of Object.entries(defaults)) {
    await check("切换印章类型 " + type, () => {
      shape(type);
      assert(activePreset() === id, "默认应选中 " + id + "，实际选中 " + activePreset());
      const [width, height] = dimensions();
      assert(width === w && height === h && !/NaN|Infinity/.test(svg().outerHTML), "画布尺寸或图形无效");
      // A reversed seal cuts the letters out with an SVG mask. Its draggable
      // group only holds hit rectangles, and the letters live in <defs>.
      assert(group("main").getBBox().width > 0 && svg().textContent.trim(), "主文字为空");
      assert(!find("#downloadSvg").disabled && !find("#downloadPng").disabled, "默认模板不能导出");
      panel("canvas");
      const picker = find("#baseSize");
      const sizes = [...picker.options].map(o => Number(o.value)).filter(n => n > 0);
      assert(sizes.join(",") === "180,200,220,240,280,320,400", "基准尺寸选项不完整");
      assert(Number(picker.value) === base, id + " 的初始基准尺寸应为 " + base);
      panel("element");
      layer("main");
      setInput(control("x"), 4);
      const modified = artwork();
      shape(type);
      assert(activePreset() === id && artwork() === modified && value("x") === 4, "重复点击当前类型丢失了修改");
      click("#resetButton");
      assert(activePreset() === id && artwork() !== modified, "未恢复当前模板");
      return width + " × " + height + " px";
    });
  }

  for (const [id, wear] of Object.entries({ company: 0, contract: 45, finance: 60, aged: 90 })) {
    await check("圆形模板参数与初始文字 · " + id, () => {
      shape("circle");
      preset(id);
      panel("element");
      layer("main");
      assert(dimensions().join("x") === "200x200", id + " 的直径不正确");
      expectValues({ size: 26, spacing: 8, margin: 4 });
      layer("symbol");
      expectValues({ size: id === "company" ? 55 : 50, x: 0, y: 0 });
      assert(find("#centerSymbol").value === "star", "未载入五角星");
      layer("purpose");
      expectValues({ size: 20, x: 0, y: id === "company" ? 0 : 45 });
      const purpose = { company: "", contract: "合同专用章", finance: "财务公章", aged: "做旧示例" };
      assert(find("#layerText").value === purpose[id], "章名初始内容错误");
      layer("code");
      expectValues({ size: 12, spacing: 0, margin: 4 });
      const expected = id === "company" || id === "contract" ? "1234567890" : "";
      assert(find("#layerText").value === expected, "底码初始内容错误");
      if (!expected) {
        assert(!svg().querySelector('[data-layer="code"]'), "空底码仍占用印面热区");
        setInput(find("#layerText"), "009988");
        assert(group("code").textContent === "009988", "空底码不能直接填写");
      }
      panel("border");
      expectValues({ outer: 6, inner: 0, gap: 6 });
      assert(!find("#showInner").checked, "初始应隐藏内边线");
      click("#showInner");
      expectValues({ inner: 1, gap: 6 });
      panel("canvas");
      expectValues({ texture: wear });
      assert(find("#inkPick").value === "#cc0000", "初始印色错误");
      assert(find("#textureToggle").checked === (wear > 0), "做旧开关与数值不一致");
      if (wear) {
        click("#textureToggle");
        expectValues({ texture: 0 });
        click("#textureToggle");
        expectValues({ texture: wear });
      }
      return find("#sheetName").textContent;
    });
  }

  await check("发票专用章的星形、上弧、底部文字与外边线", () => {
    shape("ellipse");
    preset("invoice");
    layer("main");
    expectValues({ size: 26, spacing: 18, margin: 4 });
    layer("symbol");
    assert(find("#centerSymbol").value === "star", "发票章缺少五角星");
    expectValues({ size: 50, x: 0, y: 0 });
    layer("purpose");
    expectValues({ size: 20, x: 0, y: 40 });
    layer("code");
    expectValues({ size: 14, spacing: 2, margin: 4 });
    assert(find("#layerText").value === "01234567890" && group("code").textContent === "01234567890", "底部文字丢失前导零");
    panel("border");
    expectValues({ outer: 8, inner: 0, gap: 6 });
    assert(!find("#showInner").checked, "默认应关闭发票章内边线");
    panel("canvas");
    expectValues({ texture: 50 });
    assert(find("#inkPick").value === "#cc0000", "发票章初始印色错误");
    setInput(find("#baseSize"), 400);
    assert(dimensions().join("x") === "500x360", "调整椭圆基准尺寸后未保留宽高比");
    click("#resetButton");
    assert(dimensions().join("x") === "300x216", "未恢复发票章初始尺寸");
  });

  await check("法人名章自动字号可切换和还原", () => {
    shape("square");
    preset("legal");
    panel("border");
    expectValues({ outer: 6, inner: 2, gap: 3 });
    assert(find("#showInner").checked, "法人名章应默认启用内边线");
    panel("canvas");
    expectValues({ texture: 55 });
    assert(find("#inkPick").value === "#cc0000", "法人名章初始印色错误");
    layer("main");
    assert(find("#fontFamily").value === "serif" && [...find("#layerText").value].length === 4, "法人名章初始印文或字体错误");
    assert(find("#autoSize").checked, "法人名章应默认自动字号");
    click("#autoSize");
    assert(!find("#autoSize").checked, "无法关闭自动字号");
    checkPair("size");
    click("#resetLayer");
    assert(find("#autoSize").checked, "未还原自动字号");
  });

  await check("姓名私章独立设置上下间距和左右间距", () => {
    shape("personal");
    preset("seal010");
    layer("main");
    expectValues({ size: 55, spacing: 0, spacingY: 10 });
    assert(find("#fontFamily").value === "zhongshan", "姓名私章字体不正确");
    checkPair("spacingY");
    checkPair("spacing");
    setInput(control("spacingY"), 6);
    expectValues({ spacing: 0, spacingY: 6 });
    setInput(control("spacing", "range"), 4);
    expectValues({ spacing: 4, spacingY: 6 });
    panel("canvas");
    expectValues({ texture: 50 });
    assert(find("#inkPick").value === "#cc0000", "私章初始印色错误");
    checkPair("texture");
    click("#resetButton");
    layer("main");
    expectValues({ size: 55, spacing: 0, spacingY: 10 });
  });

  await check("主文字、用途文字、防伪码和图案可分别选择", () => {
    contract();
    for (const id of ["main", "purpose", "code", "symbol"]) {
      layer(id);
      assert(group(id).getBBox().width > 0, id + " 没有显示在预览中");
      if (id !== "symbol") assert(find("#layerText").value.trim(), id + " 没有示例文字");
    }
  });

  await check("防伪码位于下方，隐藏后再显示会保留内容", () => {
    contract();
    layer("code");
    const text = "0000123456789";
    setInput(find("#layerText"), text);
    const box = svg().getBoundingClientRect();
    const codeBox = group("code").getBoundingClientRect();
    assert(codeBox.top > box.top + box.height / 2, "防伪码未位于下半部");
    const eye = '.layer-eye[data-id="code"]';
    click(eye);
    assert(!svg().querySelector('g[data-layer="code"]'), "关闭后仍有防伪码热区");
    assert(!svg().textContent.includes(text), "关闭后仍有防伪码文字");
    click(eye);
    assert(group("code").textContent.includes(text), "再次显示后内容丢失");
  });

  await check("新增文字可编辑且不改变原图层", () => {
    contract();
    const ids = () => Array.from(doc().querySelectorAll(".layer-select[data-id]"), entry => entry.dataset.id);
    const before = ids();
    const main = group("main").textContent;
    click("#addLayer");
    const added = ids().filter(id => !before.includes(id));
    assert(added.length === 1, "没有添加独立文字图层");
    layer(added[0]);
    setInput(find("#layerText"), "练习样稿");
    setInput(control("size"), 14);
    layer("main");
    assert(find("#layerText").value === main && group("main").textContent === main, "新增文字覆盖了主文字");
    layer(added[0]);
    assert(group(added[0]).textContent === "练习样稿" && value("size") === 14, "切换后新增文字或字号丢失");
  });

  await check("各段文字切换字体后属性与印面分别保留", () => {
    contract();
    const fonts = { main: "hei", purpose: "calligraphy", code: "arial" };
    for (const [id, font] of Object.entries(fonts)) {
      layer(id);
      setInput(find("#fontFamily"), font);
    }
    const families = new Set();
    for (const [id, font] of Object.entries(fonts)) {
      layer(id);
      assert(find("#fontFamily").value === font, id + " 字体被其他图层覆盖");
      families.add(view().getComputedStyle(group(id).querySelector("text")).fontFamily);
    }
    assert(families.size === 3, "印面中不同字体未实际生效");
  });

  for (const key of ["size", "spacing", "margin", "sx", "sy", "x", "y", "rotation"]) {
    await check("手输和滑动双向同步且更新预览 · " + key, () => {
      contract();
      layer("main");
      checkPair(key);
    });
  }

  await check("清空数字不损坏印面，越界值提交后受限，负小数可输入", () => {
    contract();
    layer("code");
    const x = control("x");
    const initial = value("x"), max = Number(x.max);
    const before = artwork();
    setInput(x, "");
    expectValues({ x: initial });
    assert(artwork() === before, "空值改变了原来的印面");
    x.focus({ preventScroll: true });
    x.value = String(max + 10);
    x.dispatchEvent(new (view().Event)("input", { bubbles: true }));
    assert(artwork() === before, "未提交的越界值直接写入了印面");
    x.dispatchEvent(new (view().Event)("change", { bubbles: true }));
    x.blur();
    expectValues({ x: max });
    setInput(control("x"), -2.5);
    expectValues({ x: -2.5 });
    assert(artwork() !== before && !/NaN|Infinity/.test(artwork()), "负小数偏移未生效");
  });

  await check("三段文字各自保留内容、字号、缩放、字距、边距和坐标", () => {
    contract();
    const rows = [
      ["main", "春风设计工作室", 22, 1, 5, 95, 105, 3, -1, 1],
      ["purpose", "样稿演示", 15, 2, 3, 100, 100, -2, 1, -2],
      ["code", "0123456789", 11, 3, 2, 102, 98, 0, 2, 3]
    ];
    const keys = ["size", "spacing", "margin", "sx", "sy", "x", "y", "rotation"];
    for (const [id, text, ...values] of rows) {
      layer(id);
      setInput(find("#layerText"), text);
      keys.forEach((key, i) => setInput(control(key), values[i]));
    }
    for (const [id, text, ...values] of rows) {
      layer(id);
      assert(find("#layerText").value === text && group(id).textContent.includes(text), id + " 印面文字不匹配");
      keys.forEach((key, i) => assert(same(value(key), values[i]), id + " 的 " + key + " 未独立保留"));
    }
  });

  await check("鼠标拖动用途文字并自动选中", () => drag("purpose"));
  await check("鼠标拖动图案并自动选中", () => drag("symbol"));
  await check("方向键微调与 Shift 加速移动", () => {
    contract();
    layer("main");
    const x = value("x");
    const y = value("y");
    const board = find("#stampArtboard");
    board.focus({ preventScroll: true });
    for (const key of ["ArrowRight", "ArrowUp"]) {
      board.dispatchEvent(new (view().KeyboardEvent)("keydown", {
        key, shiftKey: key === "ArrowUp", bubbles: true, cancelable: true
      }));
    }
    assert(value("x") === x + 1 && value("y") === y - 10, "坐标变动与 1 px / 10 px 不符");
  });

  await check("显示或隐藏内边线，分别调节两条边线和净间距", () => {
    contract();
    panel("border");
    if (find("#showInner").checked) click("#showInner");
    const single = artwork();
    click("#showInner");
    assert(find("#showInner").checked && artwork() !== single, "开启内边线后预览未改变");
    for (const key of ["outer", "inner", "gap"]) checkPair(key);
    click("#showInner");
    assert(!find("#showInner").checked && artwork() === single, "关闭内边线后印面未复原");
  });

  await check("撤销、重做与重置当前模板", () => {
    contract();
    layer("main");
    const size = value("size");
    setInput(control("size"), size + 2);
    click("#undo");
    layer("main");
    assert(value("size") === size, "撤销未恢复初始字号");
    click("#redo");
    layer("main");
    assert(value("size") === size + 2, "重做未恢复修改后的字号");
    click("#resetButton");
    layer("main");
    assert(value("size") === size, "重置未还原当前模板字号");
  });

  await check("主文字为空时阻止导出，修正后恢复", () => {
    contract();
    layer("main");
    const previous = find("#layerText").value;
    setInput(find("#layerText"), "");
    assert(find("#downloadPng").disabled && find("#downloadSvg").disabled, "未阻止空白主文字导出");
    setInput(find("#layerText"), previous);
    assert(!find("#downloadPng").disabled && !find("#downloadSvg").disabled, "恢复主文字后仍不能导出");
  });

  await check("SVG 可解析、保留文字和尺寸、无编辑标记", checkSvg);
  await check("独立印色不被全局颜色覆盖，恢复跟随后同步", () => {
    contract();
    layer("code");
    setInput(find("#layerColor"), "#123456");
    click('.swatch[data-color="#285497"]');
    assert(group("code").getAttribute("fill") === "#123456", "独立色丢失");
    assert(group("main").getAttribute("fill") === "#285497", "全局印色未应用");
    click("#followInk");
    assert(group("code").getAttribute("fill") === "#285497", "没有恢复全局印色");
  });
  await check("调整直径时可选等比缩放内容或保持原字号", () => {
    contract();
    layer("main");
    const size = value("size");
    panel("canvas");
    setInput(control("width"), 400);
    assert(dimensions().join("x") === "400x400", "直径未同步到宽高");
    layer("main");
    assert(value("size") === size * 2, "字号未等比缩放");
    panel("canvas");
    click("#scaleContents");
    setInput(control("width"), 350);
    layer("main");
    assert(value("size") === size * 2, "关闭等比缩放后字号仍改变");
    panel("canvas");
    click("#scaleContents");
  });
  await check("中心自定义文字与图案各自保留大小，图案可以移除", () => {
    contract();
    layer("symbol");
    const original = value("size");
    setInput(find("#centerSymbol"), "text");
    setInput(find("#layerText"), "示例");
    setInput(control("size"), 15);
    setInput(find("#centerSymbol"), "flower");
    assert(value("size") === original && group("symbol").querySelector("ellipse"), "图案大小丢失");
    setInput(find("#centerSymbol"), "none");
    assert(!svg().querySelector('[data-layer="symbol"]'), "未移除图案");
    setInput(find("#centerSymbol"), "text");
    assert(value("size") === 15 && group("symbol").textContent === "示例", "自定义内容丢失");
  });
  await check("关闭内边线后保留粗细与间距，可单独恢复", () => {
    contract();
    panel("border");
    click("#showInner");
    setInput(control("inner"), 2.4);
    setInput(control("gap"), 4.8);
    click("#showInner");
    assert(control("gap").matches(":disabled"), "隐藏后间距仍可编辑");
    click("#showInner");
    assert(value("inner") === 2.4 && value("gap") === 4.8, "丢失了已有的内边线参数");
    click("#resetBorder");
    assert(!find("#showInner").checked, "未恢复默认边线状态");
  });
  await check("4 倍 PNG 实际文件宽高与倍率一致", async () => {
    contract();
    click('[data-scale="4"]');
    const bmp = await createImageBitmap(await capture("png"));
    try {
      assert(bmp.width === 800 && bmp.height === 800, "导出倍率未生效");
    } finally {
      bmp.close();
      click('[data-scale="1"]');
    }
  });
  await check("PNG 尺寸正确，四角透明且图案非空", checkPng);
  await check("椭圆模板导出 PNG 保留非正方形宽高和透明底", () => checkPng(true));

  for (const width of [390, 320]) {
    await check("窄屏 " + width + " px 各面板无页面横向溢出", async () => {
      frame.width = String(width);
      await frameTick();
      for (const id of ["template", "element", "border", "canvas"]) {
        panel(id);
        await frameTick();
        const root = doc().documentElement;
        assert(root.scrollWidth <= root.clientWidth + 1, id + " 超出 " + (root.scrollWidth - root.clientWidth) + " px");
        const box = svg().getBoundingClientRect();
        assert(box.width > 0 && box.left >= -1 && box.right <= width + 1, id + " 面板预览超出屏幕");
      }
    });
  }
  frame.width = "1220";
  await frameTick();
  frame.scrollIntoView({ block: "nearest", behavior: "instant" });
  window.scrollTo(0, 0);
}

await run();
summary.dataset.result = failed ? "fail" : "pass";
summary.textContent = report() + " · 已完成";
document.title = report() + " · 印作回归测试";
