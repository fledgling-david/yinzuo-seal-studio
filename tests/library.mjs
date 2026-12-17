import assert from "node:assert/strict";

// Run last in the existing offline browser context. Named works live in
// IndexedDB. Only discard autosaved drafts left by the earlier fixture pages.
export async function testLibrary(context, base) {
  assert.equal(base, "https://fixtures.invalid");
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const get = selector => page.locator(selector);
  const click = selector => get(selector).click();
  const dialog = get("#projectsDialog");
  const cards = get("#projectGrid .project-card:visible");
  const drafts = get("#draftGrid .project-card:visible");
  const names = () => cards.locator("h3").allTextContents();
  const card = name => cards.filter({has: get("h3").and(page.getByText(name, {exact:true}))});
  const action = (name, key) => card(name).locator('[data-action="' + key + '"]');
  const select = id => click('.layer-select[data-id="' + id + '"]');
  const first = "清溪设计 · 合同章";
  const second = "栖木工作室 · 蓝印";
  const renamed = "清溪设计 · 校样";
  const original = {text:"清溪文化设计工作室", code:"0012345678", offset:-2.5, ink:"#cc0000"};
  const revised = {text:"栖木设计工作室", code:"0099887766", offset:3.5, ink:"#285497"};

  async function count(expected) {
    if (expected) await cards.nth(expected - 1).waitFor();
    await cards.nth(expected).waitFor({state:"hidden"});
    assert.equal(await cards.count(), expected, "作品数量不符");
  }
  async function showLibrary() {
    await click("#openProjects");
    await dialog.waitFor();
    // All openings in this scenario have at least one committed work. The
    // dialog opens before the database read finishes, so wait for fresh data.
    await get("#backupAll:enabled").waitFor({state:"attached"});
    assert.equal(await get("#projectSearch").inputValue(), "");
  }
  async function openWork(name) {
    await action(name, "open").click();
    await dialog.waitFor({state:"hidden"});
    await get("#projectTitle").filter({hasText:name}).waitFor({state:"attached"});
  }
  async function nameWork(name) {
    await get("#projectName").fill(name);
    await click("#confirmName");
    await get("#projectName").waitFor({state:"hidden"});
  }
  async function setWork(values) {
    await select("main");
    await get("#layerText").fill(values.text);
    await select("code");
    await get("#layerText").fill(values.code);
    await get("#num-y").fill(String(values.offset));
    await get("#num-y").press("Enter");
    await click('.swatch[data-color="' + values.ink + '"]');
  }
  async function checkWork(values) {
    assert.equal(await get('.preset[aria-pressed="true"]').getAttribute("data-preset"), "contract");
    await select("main");
    assert.equal(await get("#layerText").inputValue(), values.text);
    assert.equal(await get('#stampPreview [data-layer="main"]').getAttribute("fill"), values.ink);
    await select("code");
    assert.equal(await get("#layerText").inputValue(), values.code);
    assert.equal(await get('#stampPreview [data-layer="code"]').textContent(), values.code);
    assert.equal(Number(await get("#num-y").inputValue()), values.offset);
  }
  async function backup(button) {
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    const name = download.suggestedFilename();
    assert.match(name, /\.json$/i);
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    const data = JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""));
    assert.equal(data.format, "yinzuo-projects");
    assert.ok(Array.isArray(data.projects) && data.projects.length > 0);
    await download.delete();
    return {projects:data.projects, file:{name, mimeType:"application/json", buffer}};
  }
  async function capture(name, width) {
    await page.evaluate(async () => { await document.fonts.ready; });
    const box = await dialog.boundingBox();
    assert.ok(box && box.x >= -1 && box.x + box.width <= width + 1, "作品库超出屏幕");
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "作品库横向溢出");
    await page.screenshot({path:"test-results/" + name + ".png"});
  }
  try {
    // The marker belongs to this tab only. A reload must keep newly saved drafts.
    await page.addInitScript(origin => {
      if (window === window.top && location.origin === origin && !sessionStorage.getItem("library-started")) {
        localStorage.clear();
        sessionStorage.setItem("library-started", "1");
      }
    }, base);
    await page.setViewportSize({width:1360, height:850});
    await page.goto(base + "/index.html");
    await click('.preset[data-preset="contract"]');
    await setWork(original);
    await click("#saveProject");
    await get("#projectName").fill("  ");
    await click("#confirmName");
    await get("#nameError").waitFor();
    await nameWork(first);
    await get("#projectTitle").filter({hasText:first}).waitFor({state:"attached"});
    await page.reload();
    await showLibrary();
    await count(1);
    await openWork(first);
    await checkWork(original);

    await setWork({...revised, code:"0000001111"});
    await click("#saveAsProject");
    await nameWork(second);
    await get("#projectTitle").filter({hasText:second}).waitFor({state:"attached"});
    await select("code");
    await get("#layerText").fill(revised.code);
    await get('#projectStatus[data-state="draft"]').waitFor({state:"attached"});
    await click("#saveProject");
    await get('#projectStatus[data-state="saved"]').waitFor({state:"attached"});
    await showLibrary();
    await count(2);
    await openWork(first);
    await checkWork(original);
    await showLibrary();
    await openWork(second);
    await checkWork(revised);
    console.log("PASS save, reload, save as, update in place and reopen independent projects");

    await showLibrary();
    await action(first, "copy").click();
    await count(3);
    const copy = (await names()).find(name => name.includes("副本"));
    assert.ok(copy, "复制作品后未生成副本");
    await action(copy, "rename").click();
    await nameWork(renamed);
    await card(renamed).waitFor();
    await get("#projectSearch").fill("校样");
    await count(1);
    assert.deepEqual(await names(), [renamed]);
    await get("#projectSearch").fill("");
    await count(3);
    await openWork(renamed);
    await checkWork(original);
    await showLibrary();
    await openWork(second);

    const unsaved = {...revised, code:"0000567001"};
    await select("code");
    await get("#layerText").fill(unsaved.code);
    await get('#projectStatus[data-state="draft"]').waitFor({state:"attached"});
    await page.reload();
    await showLibrary();
    await count(3);
    await drafts.first().waitFor();
    await capture("library", 1360);
    await click("#closeProjects");
    await dialog.waitFor({state:"hidden"});
    await page.setViewportSize({width:390, height:844});
    await showLibrary();
    await count(3);
    await drafts.first().waitFor();
    await capture("library-phone", 390);
    await get("#projectSearch").fill("校样");
    await count(1);
    await action(renamed, "delete").click();
    await click("#confirmDelete");
    await get("#confirmDelete").waitFor({state:"hidden"});
    await card(renamed).waitFor({state:"hidden"});
    await get("#projectSearch").fill("");
    await count(2);
    assert.deepEqual((await names()).sort(), [first, second].sort());
    await page.setViewportSize({width:1360, height:850});
    const all = await backup(get("#backupAll"));
    for (const name of [first, second]) {
      assert.ok(all.projects.some(p => p.name === name), "全部备份遗漏了已保存作品 " + name);
    }
    assert.ok(all.projects.some(p => p.design.layers.some(l => l.id === "code" && l.text === unsaved.code)),
      "全部备份遗漏了未保存的草稿");
    await drafts.first().locator('[data-action="open"]').click();
    await dialog.waitFor({state:"hidden"});
    await checkWork(unsaved);
    await showLibrary();
    await openWork(second);
    await checkWork(revised);
    console.log("PASS copy, rename, search, mobile deletion and draft recovery without overwriting the saved work");

    await showLibrary();
    await count(2);
    const single = await backup(action(first, "backup"));
    assert.deepEqual(single.projects.map(p => p.name), [first]);
    assert.equal(single.projects[0].design.layers.find(l => l.id === "code").text, original.code);
    // A malformed second record must not leave behind a partial import.
    const invalid = [single.projects[0], {name:"损坏的备份", design:{}}];
    await get("#importProjects").setInputFiles({
      name:"无效备份.json", mimeType:"application/json", buffer:Buffer.from(JSON.stringify(invalid)),
    });
    await get("#projectMessage.project-error").waitFor();
    await count(2);
    await get("#importProjects").setInputFiles(single.file);
    await count(3);
    const imported = (await names()).find(name => name !== first && name !== second);
    assert.ok(imported, "同名导入未新增作品");
    await openWork(imported);
    await checkWork(original);
    await showLibrary();
    await get("#importProjects").setInputFiles(all.file);
    await count(3 + all.projects.length);
    await page.reload();
    await showLibrary();
    await count(3 + all.projects.length);
    await openWork(first);
    await checkWork(original);
    assert.deepEqual(errors, []);
    console.log("PASS single and full JSON backups, non-destructive imports and persistence across reloads");

    // Undo must restore the saved work's identity as well as its SVG.
    await click('.preset[data-preset="finance"]');
    assert.equal(await get('.preset[aria-pressed="true"]').getAttribute("data-preset"), "finance");
    assert.equal(await get("#projectStatus").getAttribute("data-state"), "new");
    await get("#stampArtboard").focus();
    await page.keyboard.press("Control+z");
    assert.equal(await get("#projectTitle").textContent(), first);
    assert.equal(await get("#projectStatus").getAttribute("data-state"), "saved");
    await checkWork(original);
    console.log("PASS Ctrl+Z across templates restores the saved project and its editing session");

    const other = await context.newPage();
    other.on("pageerror", error => errors.push(error.message));
    const latest = {...original, code:"0000314159"};
    const alternative = {...original, code:"0000271828"};
    const fork = "清溪设计 · 独立修订";
    try {
      await other.goto(base + "/index.html");
      await other.locator("#openProjects").click();
      const twin = other.locator("#projectGrid .project-card").filter({
        has:other.getByRole("heading", {level:3, name:first, exact:true}),
      });
      await twin.locator('[data-action="open"]').click();
      await other.locator("#projectsDialog").waitFor({state:"hidden"});
      await other.locator('.layer-select[data-id="code"]').click();
      assert.equal(await other.locator("#layerText").inputValue(), original.code);

      // Both tabs opened the same revision. Commit only in the original tab.
      await get("#layerText").fill(latest.code);
      await get('#projectStatus[data-state="draft"]').waitFor({state:"attached"});
      await page.keyboard.press("Control+s");
      await get('#projectStatus[data-state="saved"]').waitFor({state:"attached"});
      assert.equal(await get("#projectTitle").textContent(), first);

      await other.locator("#layerText").fill(alternative.code);
      await other.keyboard.press("Control+s");
      await other.locator("#message").filter({hasText:"另存为"}).waitFor();
      assert.equal(await other.locator("#projectStatus").getAttribute("data-state"), "draft");
      assert.equal(await other.locator("#layerText").inputValue(), alternative.code);
      await other.keyboard.press("Control+Shift+s");
      await other.locator("#projectName").fill(fork);
      await other.locator("#confirmName").click();
      await other.locator('#projectStatus[data-state="saved"]').waitFor({state:"attached"});
      assert.equal(await other.locator("#projectTitle").textContent(), fork);
    } finally {
      await other.close();
    }
    await showLibrary();
    await count(4 + all.projects.length);
    await openWork(fork);
    await checkWork(alternative);
    await showLibrary();
    await openWork(first);
    await checkWork(latest);
    assert.deepEqual(errors, []);
    console.log("PASS Ctrl+S detects a stale tab, Ctrl+Shift+S saves a separate work and both revisions reopen");
  } catch (error) {
    if (!page.isClosed()) {
      const messages = await get("#projectMessage:visible, #nameError:visible, #deleteError:visible, #projectStatus:visible").allTextContents();
      console.error("Library status", messages, errors);
      await page.screenshot({path:"test-results/library-failure.png"}).catch(() => {});
    }
    throw error;
  } finally {
    await page.close();
  }
}
