import { preset, renderStampSvg, escapeXml } from "./stamp.js?v=4";
import { createProjectStore, normalizeDesign, serializeProjects, parseProjects, MAX_IMPORT_BYTES } from "./projects.js?v=4";

const $ = selector => document.querySelector(selector);
const draftPrefix = "yinzuo:studio:draft:1:";
const safeFile = name => name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
const raw = design => JSON.stringify(design);
const fresh = design => ({base:raw(design), record:null, draft:null});
const date = new Intl.DateTimeFormat("zh-CN", {month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit", hour12:false});

function suffixed(name, suffix) {
  return [...name].slice(0, 48 - suffix.length).join("").trimEnd() + suffix;
}
function uniqueName(name, taken) {
  let candidate = name, i = 2;
  while (taken.has(candidate)) candidate = suffixed(name, " (" + i++ + ")");
  taken.add(candidate);
  return candidate;
}

// Drafts are written synchronously, including the last keystroke before reload.
// Each canvas owns a key. If another tab resumed it, fork instead of overwriting.
function draftKeys() {
  return Object.keys(localStorage).filter(key => key.startsWith(draftPrefix));
}
function stash(session, design) {
  const {record, draft} = session;
  const name = record?.name || session.suggestion || design.name;
  const key = draft && localStorage.getItem(draft.key) === draft.value
    ? draft.key : draftPrefix + crypto.getRandomValues(new Uint32Array(4)).join("-");
  const value = JSON.stringify({
    name, design:normalizeDesign(design), updatedAt:Date.now(),
    source:record && {id:record.id, revision:record.revision},
  });
  localStorage.setItem(key, value);
  session.draft = {key, value};
}
function clearOwnDraft(session) {
  const draft = session.draft;
  if (!draft) return;
  if (localStorage.getItem(draft.key) === draft.value) localStorage.removeItem(draft.key);
  session.draft = null;
}

function readDrafts() {
  const drafts = [];
  let invalid = 0;
  for (const key of draftKeys()) {
    try {
      const value = localStorage.getItem(key);
      const {name, design, source, updatedAt} = JSON.parse(value);
      const [entry] = parseProjects(JSON.stringify({name, design}));
      if (!Number.isSafeInteger(updatedAt) || updatedAt < 0 || updatedAt > 8.64e15) throw new Error();
      drafts.push({...entry, source, updatedAt, key, value});
    } catch { invalid++; }
  }
  return {drafts:drafts.sort((a,b) => b.updatedAt - a.updatedAt), invalid};
}

export function createWorkspace({getDesign, openDesign, notify, download, icon}) {
  const db = createProjectStore();
  const library = $("#projectsDialog"), naming = $("#nameDialog"), remove = $("#deleteDialog");
  let session = fresh(getDesign()), records = [], drafts = [], hasDrafts = false;
  let busy = false, namingTarget, deleting, shownDrafts, shownSaved;
  try { hasDrafts = draftKeys().length > 0; } catch { /* Drawing remains available without storage. */ }

  function updateHeader() {
    const name = session.record?.name || session.suggestion || "未命名印章";
    $("#projectTitle").textContent = name;
    $("#projectTitle").title = name;
    const state = $("#projectStatus");
    const status = session.failed ? "暂存失败" : session.draft ? "草稿已暂存" :
      session.record ? "已保存" : hasDrafts ? "有草稿可恢复" : "尚未保存";
    state.textContent = status;
    state.dataset.state = session.failed ? "error" : session.draft ? "draft" : session.record ? "saved" : "new";
    state.title = session.failed || status;
    $("#openProjects").classList.toggle("has-draft", hasDrafts && !session.draft);
  }

  function sync() {
    const design = getDesign(), current = raw(design);
    if (current === session.last) return;
    session.last = current;
    session.failed = "";
    try {
      if (current !== session.base) {
        stash(session, design);
        hasDrafts = true;
      } else if (session.draft) {
        clearOwnDraft(session);
        hasDrafts = draftKeys().length > 0;
      }
    } catch (error) {
      session.failed = error.code === "INVALID" ? error.message : "浏览器无法暂存，请点「保存」或备份当前画布。";
      notify(session.failed, 4000);
    }
    updateHeader();
  }

  function canSwitch() {
    return !session.failed || window.confirm("最新修改未能暂存，切换将丢失修改。确定继续吗？");
  }
  window.addEventListener("beforeunload", event => {
    if (session.failed) { event.preventDefault(); event.returnValue = true; }
  });

  function message(text = "", isError = false) {
    const box = $("#projectMessage");
    box.textContent = text;
    box.hidden = !text;
    box.classList.toggle("project-error", isError);
  }

  // Serialize actions from the toolbar, keyboard and dialogs. Persisted records
  // are only reflected in the header once their transaction has committed.
  async function perform(task) {
    if (busy) return;
    busy = true;
    try { await task(); }
    catch (error) {
      const text = error.message || "操作未完成，请重试。";
      const box = naming.open ? $("#nameError") : remove.open ? $("#deleteError") : null;
      if (box) {
        box.hidden = false;
        box.textContent = text;
      } else if (library.open) message(text, true);
      else notify(text, 5500);
    } finally { busy = false; }
  }

  function nameDialog(target = null, saveAs = false) {
    namingTarget = target;
    const editing = Boolean(target);
    const name = target?.name || session.record?.name || session.suggestion || getDesign().name;
    $("#nameHeading").textContent = editing ? "重命名" : saveAs ? "另存为" : "保存印章";
    $("#nameHint").textContent = editing ? "只更改作品名称，保留全部图层。" :
      saveAs ? "保存为独立作品，原件保持不变。" : "存到本浏览器的「我的印章」，下次可继续编辑。";
    $("#nameError").hidden = true;
    $("#projectName").value = saveAs && session.record ? suffixed(name, " 副本") : name;
    $("#confirmName").textContent = editing ? "确认" : "保存";
    naming.showModal();
    $("#projectName").select();
  }

  async function save(name, create) {
    const owner = session, design = structuredClone(getDesign());
    const ref = create ? {} : {id:owner.record.id, revision:owner.record.revision};
    if (create) {
      name = name.trim();
      // Validate the full name before adding a collision suffix.
      serializeProjects([{name, design}]);
      name = uniqueName(name, new Set((await db.list()).map(r => r.name)));
    }
    const saved = await db.save({...ref, name, design});
    owner.record = saved;
    owner.base = raw(design);
    owner.last = null;
    if (naming.open) naming.close();
    if (owner === session) {
      sync();
      notify("已保存到「我的印章」");
    } else clearOwnDraft(owner);
  }
  function requestSave(asNew = false) {
    if (busy || $("dialog[open]")) return;
    if (asNew || !session.record) nameDialog(null, asNew);
    else perform(() => save(session.record.name, false));
  }

  $("#saveProject").onclick = () => requestSave();
  $("#saveAsProject").onclick = () => requestSave(true);
  document.addEventListener("keydown", event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "s") return;
    event.preventDefault();
    if (!event.repeat && !event.isComposing && !$("#stampArtboard").classList.contains("moving")) {
      if (event.target.type === "number") event.target.blur();
      requestSave(event.shiftKey);
    }
  });
  $("#cancelName").onclick = () => { if (!busy) naming.close(); };
  $("#nameForm").onsubmit = event => {
    event.preventDefault();
    perform(async () => {
      const name = $("#projectName").value.trim();
      if (!name) throw new Error("请输入作品名称。");
      if (!namingTarget) return save(name, true);
      const changed = await db.save({...namingTarget, name});
      if (session.record?.id === changed.id && session.record.revision === namingTarget.revision) {
        session.record = changed;
        session.last = null;
        sync();
      }
      naming.close();
      await refreshLibrary("已重命名", true);
    });
  };

  function card(item, index, draft) {
    const {name, design, updatedAt} = item;
    const key = (draft ? "draft" : "saved") + index;
    const preview = renderStampSvg(design, {prefix:"archive-" + key}).svg;
    const current = !session.draft && session.record?.id === item.id;
    const button = (action, symbol, label) =>
      `<button data-action="${action}" class="icon-btn" aria-label="${label}" title="${label}">${icon(symbol)}</button>`;
    const title = escapeXml(name);
    const time = new Date(updatedAt);
    if (draft) {
      return `<article class="project-card draft-row" data-index="${index}">
        <button data-action="open" aria-label="继续编辑 · ${title}" title="继续编辑 · ${title}">
          <span aria-hidden="true" class="project-image">${preview}</span>
          <span class="draft-description">
            <strong>${title}</strong>
            <time datetime="${time.toISOString()}">${date.format(time)} · ${escapeXml(design.name)} · ${design.width} × ${design.height}</time>
          </span>
          <span class="continue-edit">${icon("edit")}继续编辑</span>
        </button>
        <div class="card-actions">
          <button data-action="copy" title="复制为独立作品">${icon("copy")}复制</button>
          ${button("backup", "download", "备份草稿")}
          ${button("delete", "trash", "删除草稿")}
        </div>
      </article>`;
    }
    return `<article class="project-card" data-index="${index}">
      <button data-action="open" title="继续编辑 · ${title}" aria-label="继续编辑 · ${title}">
        <span aria-hidden="true" class="project-image">${preview}</span>
        ${current ? '<span class="current-tag">编辑中</span>' : ""}
        <span class="project-dimensions">${design.width} × ${design.height}</span>
        <span class="open-label">${icon("edit")}编辑</span>
      </button>
      <div class="card-body">
        <h3 title="${title}">${title}</h3>
        <time datetime="${time.toISOString()}" title="${time.toLocaleString("zh-CN")}">${date.format(time)} · ${escapeXml(design.name)}</time>
        <div class="card-actions">
          <button data-action="copy" title="复制为独立作品">${icon("copy")}复制</button>
          ${button("rename", "edit", "重命名")}
          ${button("backup", "download", "备份作品")}
          ${button("delete", "trash", "删除作品")}
        </div>
      </div>
    </article>`;
  }

  function drawLibrary() {
    const q = $("#projectSearch").value.trim().toLowerCase();
    function show(items, draft, limit) {
      const matches = [];
      items.forEach((item, index) => {
        if (!q || (item.name + " " + item.design.name).toLowerCase().includes(q)) matches.push(index);
      });
      $(draft ? "#draftSection" : "#savedSection").hidden = !matches.length;
      $(draft ? "#draftCount" : "#savedCount").textContent = matches.length;
      $(draft ? "#draftGrid" : "#projectGrid").innerHTML =
        matches.slice(0, limit).map(i => card(items[i], i, draft)).join("");
      $(draft ? "#moreDrafts" : "#moreProjects").hidden = matches.length <= limit;
      return matches.length;
    }
    const total = show(drafts, true, shownDrafts) + show(records, false, shownSaved);
    $("#backupAll").disabled = !(records.length + drafts.length);
    $("#emptyProjects").hidden = total > 0;
    $("#emptyTitle").textContent = q ? "没有匹配的作品" : "还没有作品";
    $("#emptyHint").textContent = q ? "换个名称或模板试试。" : "保存印章后，随时可以回来编辑或复制。";
    $("#saveFromLibrary").hidden = Boolean(q);
  }

  async function refreshLibrary(note = "", reset = false) {
    const warnings = [];
    try { records = await db.list(); }
    catch (error) { records = []; warnings.push(error.message); }
    try {
      const result = readDrafts();
      drafts = result.drafts;
      if (result.invalid) warnings.push("有 " + result.invalid + " 份草稿无法读取，已跳过。");
      hasDrafts = drafts.length > 0;
    } catch { drafts = []; warnings.push("浏览器不允许读取草稿。"); }
    if (reset) {
      $("#projectSearch").value = "";
      $("#projectList").scrollTop = 0;
      shownDrafts = 2;
      shownSaved = 12;
    }
    message(warnings.length ? warnings.join(" ") : note, warnings.length > 0);
    drawLibrary();
    updateHeader();
  }

  $("#openProjects").onclick = () => perform(async () => {
    // Do not show stale thumbnails while reading changes from another tab.
    $("#savedSection").hidden = $("#draftSection").hidden = $("#emptyProjects").hidden = true;
    $("#backupAll").disabled = true;
    library.showModal();
    await refreshLibrary("", true);
  });
  $("#closeProjects").onclick = () => { if (!busy) library.close(); };
  $("#saveFromLibrary").onclick = () => {
    library.close();
    requestSave(Boolean(session.record));
  };
  $("#projectSearch").oninput = () => {
    shownDrafts = 2;
    shownSaved = 12;
    $("#projectList").scrollTop = 0;
    drawLibrary();
  };
  $("#moreDrafts").onclick = () => { shownDrafts += 8; drawLibrary(); };
  $("#moreProjects").onclick = () => { shownSaved += 12; drawLibrary(); };

  async function openProject(item) {
    if (!canSwitch()) return;
    let design;
    if (item.key) {
      if (localStorage.getItem(item.key) !== item.value) return refreshLibrary("这份草稿已更改，请重新选择。");
      const source = item.source;
      const ref = records.find(record => record.id === source?.id && record.revision === source.revision);
      // A stale draft stays recoverable, but must be saved as an independent work.
      session = {record:ref || null, base:ref ? raw(ref.design) : null, suggestion:item.name,
        draft:{key:item.key, value:item.value}, last:raw(item.design)};
      design = item.design;
    } else {
      const saved = await db.get(item.id);
      if (!saved) return refreshLibrary("该作品已删除。");
      session = {...fresh(saved.design), record:saved};
      design = saved.design;
    }
    library.close();
    openDesign(design);
    updateHeader();
    if (item.source && !session.record) notify("原件已更改或删除，请将这份草稿另存为新作品。", 4000);
  }

  function backup(items, label) {
    const text = serializeProjects(items.map(({name, design}) => ({name, design})));
    download(new Blob([text], {type:"application/json;charset=utf-8"}), "印作-" + safeFile(label) + ".json");
    message("备份文件已生成。可在另一台设备上导入并继续编辑。");
  }

  $("#projectList").addEventListener("click", event => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const draft = Boolean(target.closest("#draftGrid"));
    const item = (draft ? drafts : records)[Number(target.closest("article").dataset.index)];
    perform(async () => {
      switch (target.dataset.action) {
        case "open": return openProject(item);
        case "copy": {
          const name = uniqueName(suffixed(item.name, " 副本"), new Set(records.map(r => r.name)));
          await db.save({name, design:item.design});
          return refreshLibrary("已复制。点副本缩略图即可编辑。", true);
        }
        case "rename": return nameDialog(item);
        case "backup": return backup([item], item.name);
        case "delete": {
          deleting = item;
          $("#deleteHeading").textContent = draft ? "删除草稿" : "删除作品";
          $("#deleteText").textContent = "确定删除「" + item.name + "」" + (draft ? "的草稿" : "") +
            "吗？删除后无法撤销。" + (draft && session.draft?.key === item.key ? "当前画布的未保存修改也会丢弃。" : "");
          $("#deleteError").hidden = true;
          remove.showModal();
        }
      }
    });
  });
  $("#cancelDelete").onclick = () => { if (!busy) remove.close(); };
  $("#confirmDelete").onclick = () => perform(async () => {
    const item = deleting;
    if (item.key) {
      if (localStorage.getItem(item.key) !== item.value) throw new Error("草稿已更改，请重新打开作品库。");
      localStorage.removeItem(item.key);
      if (session.draft?.key === item.key && session.draft.value === item.value) {
        const record = session.record;
        const original = record?.design || preset(item.design.preset);
        session = {...fresh(original), record};
        openDesign(original);
      }
    } else {
      await db.remove(item.id, item.revision);
      if (session.record?.id === item.id) {
        session.suggestion = item.name;
        session.record = null;
        session.last = null;
        sync();
      }
    }
    remove.close();
    await refreshLibrary(item.key ? "草稿已删除" : "作品已删除");
  });
  for (const modal of [remove, naming, library]) {
    modal.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  }

  $("#backupCurrent").onclick = () => perform(() => {
    const name = session.record?.name || session.suggestion || getDesign().name;
    backup([{name, design:getDesign()}], name);
  });
  $("#backupAll").onclick = () => perform(() => {
    const unsaved = drafts.map(d => ({name:suffixed(d.name, "（草稿）"), design:d.design}));
    backup([...records, ...unsaved], "全部作品-" + new Date().toISOString().slice(0, 10));
  });
  $("#importButton").onclick = () => $("#importProjects").click();
  $("#importProjects").onchange = event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    perform(async () => {
      if (file.size > MAX_IMPORT_BYTES) throw new Error("单个备份不能超过 8 MB。");
      const items = parseProjects(await file.text());
      const taken = new Set((await db.list()).map(r => r.name));
      for (const item of items) item.name = uniqueName(item.name, taken);
      await db.importMany(items);
      await refreshLibrary("已导入 " + items.length + " 件作品，原有作品保持不变。", true);
    });
  };

  return {
    sync, canSwitch,
    get session() { return session; },
    resume(value) {
      if (session !== value) {
        session = value;
        // A draft may have been deleted or edited in a different tab since undo.
        session.last = null;
      }
      updateHeader();
    },
    newTemplate() { session = fresh(getDesign()); },
    filename() { return safeFile(session.record?.name || session.suggestion || getDesign().name); },
  };
}
