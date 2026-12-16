// CI uses only checked-in fixtures. The page has no network access or storage.
import { chromium } from "playwright-core";
import { mkdir, readFile } from "node:fs/promises";
import { extname } from "node:path";
import assert from "node:assert/strict";
import { PRESETS } from "../stamp.js";

const base = "https://fixtures.invalid";
const files = ["index.html", "app.js", "styles.css", "stamp.js", "renderer.js", "tests/editor.html", "tests/editor.js"];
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
  for (const [key,p] of Object.entries(PRESETS)) {
    await page.locator('[data-type="' + p.type + '"]').click();
    await page.locator('[data-preset="' + key + '"]').click();
    assert.equal(await page.locator("#sheetName").textContent(), p.name);
    assert.equal(await page.locator("#previewSizeLabel").textContent(), p.width + " × " + p.height + " px");
    if (["finance","contract","invoice","legal","personal"].includes(key)) await capture(key);
  }
  console.log("PASS 16 presets and dimensions");
  await page.locator('[data-type="circle"]').click();
  await page.locator('[data-preset="contract"]').click();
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
  const star = page.locator('[data-layer="symbol"] rect').first();
  const box = await star.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 19, box.y + box.height / 2 - 15, {steps:8});
  await page.mouse.up();
  assert.ok(Number(await page.locator("#num-x").inputValue()) > 0);
  assert.ok(Number(await page.locator("#num-y").inputValue()) < -7);
  await page.locator("#undo").click();
  assert.equal(await page.locator("#num-x").inputValue(), "0");
  console.log("PASS drag a symbol and undo the entire gesture");
  for (const id of ["main", "code"]) {
    const glyph = page.locator('[data-layer="' + id + '"] rect').first();
    const hit = await glyph.boundingBox();
    await page.mouse.move(hit.x + hit.width/2, hit.y + hit.height/2);
    await page.mouse.down();
    await page.mouse.move(hit.x + hit.width/2 + 15, hit.y + hit.height/2 + 10, {steps:6});
    await page.mouse.up();
    assert.equal(await page.locator('.layer-select[aria-pressed="true"]').getAttribute("data-id"), id);
    assert.ok(Number(await page.locator("#num-y").inputValue()) > 0);
    await page.locator("#undo").click();
  }
  console.log("PASS drag top and bottom curved text");
  await page.locator('[data-panel="border"]').click();
  await page.locator("#showInner").check();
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
  await page.locator('[data-type="ellipse"]').click();
  await page.locator('[data-preset="invoice"]').click();
  await page.locator('[data-panel="element"]').click();
  await page.locator('.layer-select[data-id="code"]').click();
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
  console.log("PASS mobile preset, element selection and separate scrolling");
  await page.setViewportSize({width:1360,height:850});
  await page.goto(base + "/tests/editor.html");
  await page.locator("#summary[data-result]").waitFor({timeout:60000});
  console.log(await page.locator("#results").innerText());
  console.log(await page.locator("#summary").innerText());
  assert.deepEqual(errors, []);
  assert.equal(await page.locator("#summary").getAttribute("data-result"), "pass");
} finally {
  await browser.close();
}
