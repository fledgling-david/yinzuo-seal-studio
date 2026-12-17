import test from "node:test";
import assert from "node:assert/strict";
import { PRESETS, preset, textLayer, resize, limits, numeric } from "../stamp.js?v=4";
import {
  createProjectStore, normalizeDesign, serializeProjects, parseProjects, MAX_IMPORT_BYTES,
} from "../projects.js";

const project = (name = "合同校样", key = "contract") => ({ name, design: preset(key) });
const invalid = { code: "INVALID" };
const conflict = { code: "CONFLICT" };

test("every editable template and private contour round-trips without referencing the input", () => {
  const items = Object.keys(PRESETS).map(key => project(key, key));
  for (const { design } of items) {
    const copy = normalizeDesign(design);
    assert.deepEqual(copy, design);
    assert.notEqual(copy, design);
    assert.notEqual(copy.layers[0], design.layers[0]);
  }
  const text = serializeProjects(items);
  assert.deepEqual(parseProjects(text), items);
  assert.deepEqual(parseProjects("\uFEFF" + text), items);
});

test("drafts retain empty and hidden fields, alternate symbol sizes, custom colors, layout, and extra layers", () => {
  const c = preset("legal");
  Object.assign(c.layers[0], { text: "", autoSize: false, color: "#Da1010", spacingY: -3.2 });
  Object.assign(c.layers[1], { visible: false, symbol: "text", layout: "grid", alternateSize: 42, text: "藏" });
  c.layers[2].text = "甲 < 乙 & '丙'";
  c.layers.push(textLayer("extra2", "附加文字 2", "新增文字", 26, { rotation: 12.5, x: -9.8, y: 7.1 }));
  c.layers.push(textLayer("extra1", "附加文字 1", "补注", 30, { spacingY: 10, visible: false }));
  c.showInner = true;
  c.outer = c.inner = 36;
  c.gap = 50;
  assert.deepEqual(normalizeDesign(c), c);
  const [copy] = parseProjects(serializeProjects([{ name: "草稿", design: c }]));
  assert.deepEqual(copy.design, c);
  copy.design.layers[0].text = "改动";
  assert.equal(c.layers[0].text, "");
});

test("resized canvases and rounded editor limits remain valid", () => {
  for (const key of Object.keys(PRESETS)) {
    const c = preset(key);
    c.layers.find(l => l.kind === "symbol").alternateSize = c.width;
    for (const width of [50, 167, 600, 1200]) {
      resize(c, width, c.type === "circle" ? width : 97, true);
      const bounds = limits(c);
      c.gap = numeric(1000, bounds.gap);
      c.layers[0].x = numeric(-5000, bounds.x);
      assert.deepEqual(normalizeDesign(c), c);
    }
  }
});

test("rejects spoofed template metadata, missing, duplicate or forged layers and foreign keys", () => {
  const mutations = [
    c => { c.preset = "__proto__"; }, c => { c.type = "circle"; },
    c => { c.title = "<script>alert(1)</script>"; }, c => { c.number = "100"; },
    c => { c.outline = "leaf"; }, c => { c.name = "<img>"; }, c => { c.baseSize = 900; },
    c => { c.svg = "<svg/>"; }, c => { delete c.inner; }, c => { c.layers.pop(); },
    c => { c.layers[0].kind = "symbol"; }, c => { c.layers[0].label = "其他"; },
    c => { c.layers[0].id = "number"; }, c => { c.layers[2].id = c.layers[0].id; },
    c => { c.layers[0].onclick = "1"; }, c => { c.layers[0].id = 'extra1" onload="x'; },
    c => { c.layers[1].symbol = "href"; }, c => { c.layers[1].alternateSize = c.width + 1; },
    c => { c.layers.push(textLayer("extra0", "附加文字 0", "错", 10)); },
    c => { c.layers.push(textLayer("extra13", "附加文字 13", "错", 10)); },
    c => { c.layers[0].font = "constructor"; }, c => { c.layers[0].layout = "toString"; },
    c => { c.layers[2].visible = false; c.layers[2].text = "<svg onload='x'/>"; },
    c => { c.layers[3].text = "甲\n乙"; }, c => { c.layers[3].text = "印".repeat(65); },
    c => { Object.defineProperty(c, "__proto__", { value: {} }); },
  ];
  for (const mutate of mutations) {
    const c = preset("seal010");
    mutate(c);
    assert.throws(() => normalizeDesign(c), invalid, String(mutate));
  }
  const c = preset("company");
  c.height += 1;
  assert.throws(() => normalizeDesign(c), invalid);
});

test("numeric, switch and color values must conform to the controls even for hidden layers", () => {
  for (const [field,value] of Object.entries({
    texture: 101, inverse: 1, showInner: "true", width: 1201, height: 15, corner: -1,
    outer: NaN, inner: Infinity, gap: -10, color: "url(#outside)",
  })) {
    assert.throws(() => normalizeDesign({ ...preset("invoice"), [field]: value }), invalid, field);
  }
  for (const [field,value] of Object.entries({
    x: 301, y: -217, rotation: 190, spacing: 100.1, spacingY: -51, margin: 109, sx: null, sy: 400,
    visible: 0, bold: "false", size: "12", color: "#xyz", autoSize: "yes",
  })) {
    const c = preset("invoice");
    Object.assign(c.layers[0], { visible: false, [field]: value });
    assert.throws(() => normalizeDesign(c), invalid, field);
  }
});

test("backup accepts a single object or list and omits all local identity and revision fields", () => {
  const item = project();
  const local = { ...item, id: "local", revision: 12, createdAt: 15, updatedAt: 24 };
  const value = JSON.parse(serializeProjects([local]));
  assert.deepEqual(value.projects, [item]);
  for (const input of [item, [item], value]) assert.deepEqual(parseProjects(JSON.stringify(input)), [item]);
  assert.deepEqual(parseProjects(serializeProjects(item)), [item]);
  for (const input of [{ ...value, version: 99 }, { ...value, format: "svg" }, { ...value, untrusted: 1 },
    { ...value, projects: [] }, [], null, {}, local, [item, { ...item, design: null }]]) {
    assert.throws(() => parseProjects(JSON.stringify(input)), invalid);
  }
  assert.throws(() => parseProjects('{"name":'), invalid);
  assert.throws(() => parseProjects('{"__proto__":{"polluted":true}}'), invalid);
  assert.equal({}.polluted, undefined);
});

test("checks visible name length and UTF-8 byte size before import", () => {
  const name = "🌿".repeat(48);
  assert.equal(parseProjects(serializeProjects(project("  " + name + "  ")))[0].name, name);
  for (const bad of ["", "  ", "\u200b\u200d", "甲\n乙", "木".repeat(49), "<svg/>", null]) {
    assert.throws(() => serializeProjects(project(bad)), invalid);
  }
  assert.equal(MAX_IMPORT_BYTES, 8388608);
  assert.throws(() => parseProjects("印".repeat(Math.ceil(MAX_IMPORT_BYTES / 3))), /8 MB/);
});

// Node does not provide IndexedDB. This transaction double queues requests as
// events, serializes transactions, and publishes changed rows only on commit.
function installDatabase(t) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "indexedDB", descriptor);
    else delete globalThis.indexedDB;
  });
  const state = { rows: new Map(), initialized: false, writes: 0, failAt: Infinity, transactions: 0 };
  let chain = Promise.resolve();
  const db = {
    objectStoreNames: { contains: () => state.initialized },
    createObjectStore(name, options) {
      assert.equal(name, "projects");
      assert.deepEqual(options, { keyPath: "id" });
      state.initialized = true;
    },
    transaction(name, mode) {
      state.transactions++;
      const tasks = [];
      let aborted = false;
      let rows;
      function request(fn) {
        const req = {};
        tasks.push(() => {
          req.result = structuredClone(fn());
          req.onsuccess?.();
        });
        return req;
      }
      const store = {
        get: id => request(() => rows.get(id)),
        getAll: () => request(() => [...rows.values()]),
        delete: id => request(() => rows.delete(id)),
        add: row => request(() => {
          if (++state.writes === state.failAt) throw new DOMException("full", "QuotaExceededError");
          if (rows.has(row.id)) throw new DOMException("duplicate", "ConstraintError");
          rows.set(row.id, row);
        }),
        put: row => request(() => rows.set(row.id, row).size),
      };
      const tx = { abort() { aborted = true; }, objectStore: () => store };
      chain = chain.then(() => {
        rows = structuredClone(state.rows);
        try {
          while (tasks.length && !aborted) tasks.shift()();
        } catch (error) {
          aborted = true;
          tx.error = error;
        }
        if (aborted) tx.onabort();
        else {
          if (mode === "readwrite") state.rows = structuredClone(rows);
          tx.oncomplete();
        }
      });
      return tx;
    },
  };
  const indexedDB = {
    open(name, version) {
      assert.equal(name, "yinzuo-seal-studio");
      assert.equal(version, 1);
      const request = { result: db };
      queueMicrotask(() => {
        if (!state.initialized) request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
  };
  Object.defineProperty(globalThis, "indexedDB", { value: indexedDB, configurable: true });
  return state;
}

test("store snapshots inputs, persists independent copies, sorts by update time and checks revisions", async t => {
  installDatabase(t);
  const store = createProjectStore();
  assert.deepEqual(await store.list(), []);
  assert.equal(await store.get("missing"), null);
  const item = project();
  const saving = store.save(item);
  item.design.layers[0].text = "未提交";
  const first = await saving;
  assert.notEqual(first.design.layers[0].text, "未提交");
  assert.equal(first.revision, 1);
  assert.ok(first.createdAt > 0 && first.createdAt === first.updatedAt);
  const duplicate = await store.save(project());
  assert.notEqual(first.id, duplicate.id);
  const changed = await store.save({ ...first, name: "重命名" });
  assert.equal(changed.revision, 2);
  assert.equal(changed.createdAt, first.createdAt);
  assert.ok(changed.updatedAt > first.updatedAt);
  const listed = await store.list();
  assert.deepEqual(listed, [...listed].sort((a,b) => b.updatedAt - a.updatedAt));
  assert.deepEqual(await store.get(first.id), changed);
  listed[0].name = "临时";
  assert.notEqual((await store.get(listed[0].id)).name, "临时");
  await assert.rejects(store.remove(first.id, 1), conflict);
  await assert.rejects(store.save({ ...changed, revision: "2" }), conflict);
  await assert.rejects(store.save({ id: changed.id, ...project() }), conflict);
  await store.remove(first.id, 2);
  assert.equal(await store.get(first.id), null);
  await assert.rejects(store.save(changed), conflict);
  await assert.rejects(store.remove(first.id, 2), conflict);
  assert.deepEqual(await store.list(), [duplicate]);
});

test("two tabs editing the same revision cannot silently overwrite each other", async t => {
  installDatabase(t);
  const a = createProjectStore(), b = createProjectStore();
  const initial = await a.save(project());
  const other = await b.get(initial.id);
  const writes = await Promise.allSettled([
    a.save({ ...initial, name: "版本甲" }), b.save({ ...other, name: "版本乙" }),
  ]);
  const winner = writes.find(r => r.status === "fulfilled");
  const loser = writes.find(r => r.status === "rejected");
  assert.equal(loser.reason.code, "CONFLICT");
  assert.equal(winner.value.revision, 2);
  assert.deepEqual(await a.get(initial.id), winner.value);
});

test("batch validation precedes a single atomic import, and a failed add rolls back the entire batch", async t => {
  const db = installDatabase(t);
  const store = createProjectStore();
  const old = await store.save(project());
  const before = db.transactions;
  await assert.rejects(store.importMany([project(), project("")]), invalid);
  assert.equal(db.transactions, before);
  db.failAt = db.writes + 2;
  await assert.rejects(store.importMany([project(), project(), project()]), { code: "QUOTA" });
  assert.equal(db.transactions, before + 1);
  assert.deepEqual(await store.list(), [old]);
  const rows = await store.importMany([project(), project(), project("私章", "seal010")]);
  assert.equal(rows.length, 3);
  assert.equal(new Set([old.id, ...rows.map(r => r.id)]).size, 4);
  assert.ok(rows.every(r => r.revision === 1));
  assert.equal((await store.list()).length, 4);
  assert.deepEqual(await store.get(old.id), old);
});

test("unavailable site storage returns a helpful error and remains retryable", async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "indexedDB", descriptor);
    else delete globalThis.indexedDB;
  });
  Object.defineProperty(globalThis, "indexedDB", { value: undefined, configurable: true });
  const store = createProjectStore();
  await assert.rejects(store.list(), { code: "STORAGE", message: /权限/ });
  await assert.rejects(store.save(project()), { code: "STORAGE" });
});
