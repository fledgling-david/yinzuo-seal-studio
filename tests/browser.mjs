// CI uses only checked-in fixtures. The page uses isolated storage and has no network access.
import { testLibrary } from "./library.mjs";
import { chromium } from "playwright-core";
import { mkdir, readFile } from "node:fs/promises";
import { extname } from "node:path";
import assert from "node:assert/strict";
import { PRESETS, preset } from "../stamp.js";

const sealIds = Array.from({ length: 12 }, (_, i) => "seal" + String(i + 1).padStart(3, "0"));
const templates = {
  circle: ["company", "contract", "finance", "aged", "business"],
  ellipse: ["invoice", "customs", "ovalContract", "ovalBusiness"],
  square: ["legal", "squareFinance", "receipt", "review"],
  personal: [...sealIds, "personal", "redName", "doubleName", "leisure"],
};

// Separate SVG images keep each preview's mask and pattern URLs local to that
// seal. This contact sheet is an artifact for visual review, not a UI fixture.
async function saveSealSheet(context, samples) {
  assert.equal(samples.length, sealIds.length);
  const sheet = await context.newPage();
  try {
    await sheet.setViewportSize({width: 1240, height: 1020});
    await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { display: grid; grid-template-columns: repeat(4, 1fr); margin: 20px;
        background: white; font: 15px/1.6 system-ui,sans-serif; color: #484747 }
      figure { margin: 0; text-align: center; height: 328px }
      img { width: 252px; height: 252px; object-fit: contain; display: block; margin: 6px auto }
      figcaption { white-space: pre-line }
    </style><body></body>`);
    await sheet.evaluate(async samples => {
      for (const {svg, label} of samples) {
        const figure = document.createElement("figure");
        const image = new Image();
        image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        const caption = document.createElement("figcaption");
        caption.textContent = label;
        figure.append(image, caption);
        document.body.append(figure);
        await image.decode();
      }
      await document.fonts.ready;
    }, samples);
    await sheet.screenshot({path:"test-results/private-seals.png"});
  } finally {
    await sheet.close();
  }
}

const base = "https://fixtures.invalid";
const files = ["index.html", "app.js", "styles.css", "stamp.js", "renderer.js", "projects.js", "workspace.js", "workspace.css", "tests/editor.html", "tests/editor.js"];
const types = {".js":"text/javascript", ".css":"text/css", ".html":"text/html"};
const fixtures = new Map(await Promise.all(files.map(async file =>
  ["/" + file, await readFile(new URL("../" + file, import.meta.url))])));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ viewport: {width:1360, height:850}, offline:true, serviceWorkers:"block" });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || !fixtures.has(url.pathname)) return route.abort();
    return route.fulfill({ body: fixtures.get(url.pathname), contentType: types[extname(url.pathname)] + "; charset=utf-8" });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", err => { errors.push(err.message); console.error(err); });
  await mkdir("test-results", { recursive:true });
  const capture = name => page.screenshot({path: "test-results/" + name + ".png"});
  await page.goto(base + "/index.html");
  await page.locator("#stampPreview").waitFor();
  await capture("desktop");
  const selectType = type => page.locator('.type-option[data-type="' + type + '"]').click();
  const choose = id => page.locator('.preset[data-preset="' + id + '"]').click();
  const isCurrent = async id => assert.equal(await page.locator('.preset[aria-pressed="true"]').getAttribute("data-preset"), id);
  const selectLayer = id => page.locator('.layer-select[data-id="' + id + '"]').click();
  const property = async key => Number(await page.locator("#num-" + key).inputValue());
  await isCurrent("finance");
  const samples = [];
  assert.deepEqual(Object.keys(PRESETS).sort(), Object.values(templates).flat().sort());
  for (const [type, keys] of Object.entries(templates)) {
    await selectType(type);
    const visible = await page.locator(".preset").evaluateAll(items => items.map(b => b.dataset.preset));
    assert.deepEqual(visible.sort(), [...keys].sort(), type + " template list");
    for (const key of keys) {
      await choose(key);
      await isCurrent(key);
      const p = PRESETS[key], design = preset(key);
      assert.equal(p.type, type);
      assert.equal(await page.locator("#sheetName").textContent(), p.name);
      assert.equal(await page.locator("#previewSizeLabel").textContent(), p.width + " × " + p.height + " px");
      const actual = await page.locator("#stampPreview").evaluate(svg => ({
        width: +svg.getAttribute("width"), height: +svg.getAttribute("height"),
        layers: [...svg.querySelectorAll("[data-layer]")].map(g => g.dataset.layer),
        label: svg.getAttribute("aria-label"), valid: !/NaN|Infinity|undefined/.test(svg.outerHTML)
      }));
      assert.deepEqual([actual.width, actual.height], [p.width, p.height], key);
      assert.ok(actual.valid && actual.label && actual.layers.includes("main"), key + " render");
      const expectedLayers = design.layers.filter(l => l.visible && (l.kind === "symbol" ? l.symbol !== "none" : l.text));
      assert.deepEqual(actual.layers.sort(), expectedLayers.map(l => l.id).sort(), key + " draggable layers");
      assert.ok(await page.locator("#downloadPng").isEnabled() && await page.locator("#downloadSvg").isEnabled(), key);
      if (["company","finance","contract","aged","invoice","legal","seal010","personal"].includes(key)) await capture(key);
      if (!sealIds.includes(key)) continue;
      assert.equal(await page.locator('.preset[aria-pressed="true"] small').textContent(), key.slice(-3));
      await selectLayer("main");
      const main = design.layers.find(l => l.id === "main");
      assert.deepEqual([p.width, p.height, p.baseSize, main.size, main.spacing, main.spacingY, main.font, design.texture],
        [244, 244, 220, 55, 0, 10, "zhongshan", 50], key + " private seal initial settings");
      const settings = await page.locator("#fields").evaluate(el =>
        Object.fromEntries([...el.querySelectorAll("input[type=number]")].map(i => [i.dataset.key, i.valueAsNumber])));
      for (const k of ["size","spacing","spacingY"]) assert.equal(settings[k], main[k], key + " " + k);
      const preview = await page.locator("#stampPreview").evaluate(svg => svg.outerHTML);
      samples.push({ svg: preview, label: key.slice(-3) + " " + p.title + " · " + p.width + " × " + p.height + " px\n字号 " + settings.size +
        "　左右 " + settings.spacing + "　上下 " + settings.spacingY });
    }
  }
  await saveSealSheet(context, samples);
  console.log("PASS " + Object.keys(PRESETS).length + " presets, dimensions, draggable layers and 12 private seal previews");
  await selectType("circle");
  await isCurrent("finance");
  await choose("contract");
  await page.setViewportSize({width:1200,height:620});
  for (const selector of ["#properties","#library"]) {
    const pane = page.locator(selector);
    const box = await pane.boundingBox();
    await pane.evaluate(el => { el.scrollTop = 0; });
    const before = await page.locator("#stampPreview").boundingBox();
    await page.mouse.move(box.x + 5, box.y + box.height - 45);
    await page.mouse.down();
    await page.mouse.move(box.x + 5, box.y + 40, {steps:6});
    await page.mouse.up();
    assert.ok(await pane.evaluate(el => el.scrollTop > 0), selector + " did not scroll");
    assert.deepEqual(await page.locator("#stampPreview").boundingBox(), before);
    await pane.evaluate(el => { el.scrollTop = 0; });
  }
  console.log("PASS drag both sidebars without moving the preview");
  await page.setViewportSize({width:1360,height:850});
  await page.locator("#fit").click();
  async function dragLayer(id, dx, dy) {
    await selectLayer(id);
    const initialX = await property("x"), initialY = await property("y");
    const other = id === "main" ? "purpose" : "main";
    await selectLayer(other);
    const otherPosition = [await property("x"), await property("y")];
    await page.locator('[data-panel="border"]').click();
    const at = await page.locator('#stampPreview [data-layer="' + id + '"]').evaluate(g => {
      const matrix = g.ownerSVGElement.getScreenCTM();
      for (const rect of g.querySelectorAll('rect[pointer-events="all"]')) {
        const box = rect.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        if (document.elementFromPoint(x, y)?.closest("[data-layer]") === g) return {x, y, rx:matrix.a, ry:matrix.d};
      }
    });
    assert.ok(at, id + " is not clickable");
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + dx, at.y + dy, {steps:8});
    await page.mouse.up();
    assert.equal(await page.locator('.layer-select[aria-pressed="true"]').getAttribute("data-id"), id);
    assert.ok(Math.abs(await property("x") - initialX - dx / at.rx) < 0.6, id + " X");
    assert.ok(Math.abs(await property("y") - initialY - dy / at.ry) < 0.6, id + " Y");
    await selectLayer(other);
    assert.deepEqual([await property("x"), await property("y")], otherPosition, id + " drag moved " + other);
    await page.locator("#undo").click();
    await page.locator('[data-panel="element"]').click();
    await selectLayer(id);
    assert.deepEqual([await property("x"), await property("y")], [initialX, initialY], id + " undo");
  }
  await dragLayer("symbol", 19, -15);
  for (const id of ["main", "purpose", "code"]) await dragLayer(id, 15, 10);
  console.log("PASS drag each contract layer directly from border settings and undo the entire gesture");
  await page.locator('[data-panel="border"]').click();
  await page.locator("#showInner").click();
  assert.ok(await page.locator("#showInner").isChecked());
  assert.equal(await property("inner"), 1);
  await capture("borders");
  await page.locator('[data-panel="element"]').click();
  await page.locator('.layer-select[data-id="code"]').click();
  await page.locator("#num-y").fill("-2.5");
  await page.locator("#num-y").press("Enter");
  assert.equal(await page.locator('input[type="range"][data-key="y"]').inputValue(), "-2.5");
  console.log("PASS bottom text signed decimal offset");
  await page.locator("#exportOptions").click();
  await page.locator('[data-scale="4"]').click();
  assert.match(await page.locator("#outputSize").textContent(), /800 × 800/);
  await page.keyboard.press("Escape");
  await page.locator("#resetButton").click();
  await page.setViewportSize({width:390,height:844});
  await capture("phone");
  await page.locator('[data-panel="template"]').click();
  await capture("phone-templates");
  await selectType("personal");
  await isCurrent("seal010");
  const phoneTemplates = page.locator('[data-panel="template"]');
  if (await phoneTemplates.getAttribute("aria-pressed") !== "true") await phoneTemplates.click();
  const mobileList = page.locator("#properties");
  assert.ok(await mobileList.evaluate(el => el.scrollHeight > el.clientHeight), "long private seal list is not scrollable");
  await choose("seal012");
  await isCurrent("seal012");
  await page.locator('[data-panel="element"]').click();
  await selectLayer("main");
  await page.locator("#num-spacingY").scrollIntoViewIfNeeded();
  await capture("phone-seal-spacing");
  await dragLayer("main", 8, 6);
  await isCurrent("seal012");
  await phoneTemplates.click();
  await selectType("ellipse");
  await isCurrent("invoice");
  await page.locator('[data-panel="element"]').click();
  await selectLayer("code");
  await page.locator("#num-rotation").scrollIntoViewIfNeeded();
  const preview = await page.locator("#stampPreview").boundingBox();
  assert.ok(preview.y > 0 && preview.y + preview.height < 844);
  await capture("phone-code");
  await page.setViewportSize({width:320,height:568});
  await page.locator('[data-panel="element"]').click();
  await capture("phone-small");
  await page.setViewportSize({width:844,height:390});
  await capture("phone-landscape");
  await page.setViewportSize({width:1024,height:768});
  await capture("tablet");
  console.log("PASS mobile first selections, long seal list, direct drag, and separate scrolling");
  await page.setViewportSize({width:1360,height:850});
  await page.goto(base + "/tests/editor.html");
  await page.locator("#summary[data-result]").waitFor({timeout:60000});
  console.log(await page.locator("#results").innerText());
  console.log(await page.locator("#summary").innerText());
  assert.deepEqual(errors, []);
  assert.equal(await page.locator("#summary").getAttribute("data-result"), "pass");
  await page.close();
  await testLibrary(context, base);
} finally {
  await browser.close();
}
