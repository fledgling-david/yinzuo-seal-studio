import { FONTS, LAYOUTS, PRESETS, SYMBOLS, limits, numeric, preset, textLayer } from "./stamp.js?v=4";

export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
const DB_NAME = "yinzuo-seal-studio";
const STORE = "projects";
const FILE_FORMAT = "yinzuo-projects";
const FILE_VERSION = 1;
const MAX_LAYERS = 16;
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh", { granularity: "grapheme" }) : null;

class ProjectError extends Error {
  constructor(message, code = "INVALID") {
    super(message);
    this.code = code;
  }
}

function check(ok, message = "作品数据格式不正确。") {
  if (!ok) throw new ProjectError(message);
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function fields(value, required, optional = []) {
  check(object(value) && required.every(k => Object.hasOwn(value, k)));
  for (const key of Reflect.ownKeys(value)) {
    check((required.includes(key) || optional.includes(key))
      && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), "value"), "作品中包含不支持的字段。");
  }
}

function member(value, table) {
  check(typeof value === "string" && Object.hasOwn(table, value), "作品中包含不支持的选项。");
  return value;
}

function boolean(value) {
  check(typeof value === "boolean", "作品中的开关值无效。");
  return value;
}

function number(value, range) {
  // Compare against the editor's rounded limits, including fractional border gaps.
  check(Number.isFinite(value) && numeric(value, range) === value, "作品中的数值超出可编辑范围。");
  return value;
}

function color(value) {
  check(typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value), "作品中的印色无效。");
  return value;
}

function plainText(value) {
  check(typeof value === "string" && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff]/u.test(value)
    && !/<(?:[a-z][\w:.-]*\b|[!?/])[^<>]*>/i.test(value), "请使用单行纯文字，不要包含网页或图形标签。");
  return value;
}

function projectName(value) {
  const message = "作品名称须为 1 至 48 个可见字符。";
  check(typeof value === "string" && value.length <= 1024, message);
  const name = plainText(value).trim();
  check(/[^\s\p{Default_Ignorable_Code_Point}\p{M}]/u.test(name), message);
  check([...(segmenter ? segmenter.segment(name) : name)].length <= 48, message);
  return name;
}

const layerKeys = Object.keys(textLayer("main", "", "", 1));
const layerNumbers = ["size", "spacing", "margin", "sx", "sy", "x", "y", "rotation"];

function normalizeLayer(input, source, bounds) {
  const symbol = source.kind === "symbol";
  fields(input, symbol ? [...layerKeys, "symbol"] : layerKeys,
    symbol ? ["spacingY", "autoSize", "alternateSize"] : ["spacingY", "autoSize"]);
  check(input.kind === source.kind && input.label === source.label, "图层类型或名称与模板不匹配。");
  check(typeof input.text === "string" && input.text.length <= 128 && [...input.text].length <= 64,
    "每个图层最多可输入 64 个字符。");
  const text = plainText(input.text);
  const result = textLayer(source.id, source.label, text, input.size, {
    kind: source.kind, visible: boolean(input.visible), font: member(input.font, FONTS),
    bold: boolean(input.bold), layout: member(input.layout, LAYOUTS),
    color: input.color === "" ? "" : color(input.color),
  });
  for (const k of layerNumbers) result[k] = number(input[k], bounds[k]);
  if (Object.hasOwn(input, "spacingY")) result.spacingY = number(input.spacingY, bounds.spacingY);
  if (Object.hasOwn(input, "autoSize")) result.autoSize = boolean(input.autoSize);
  if (symbol) {
    result.symbol = member(input.symbol, SYMBOLS);
    if (Object.hasOwn(input, "alternateSize")) result.alternateSize = number(input.alternateSize, bounds.size);
  }
  return result;
}

// Rebuild from trusted template metadata. A draft may have an empty main layer,
// hidden text or overlapping borders, so export validation is deliberately separate.
export function normalizeDesign(input) {
  check(object(input) && Object.hasOwn(input, "preset"), "作品缺少印章模板。");
  const result = preset(member(input.preset, PRESETS));
  fields(input, Object.keys(result));
  for (const k of ["type", "name", "baseSize", "number", "title", "outline"]) {
    check(input[k] === result[k], "作品与所选印章模板不匹配。");
  }
  const canvas = limits(result);
  result.width = number(input.width, canvas.width);
  result.height = number(input.height, canvas.height);
  check(result.type !== "circle" || result.width === result.height, "圆形印章的宽高必须相同。");
  const bounds = limits(result);
  for (const k of ["outer", "inner", "gap", "corner", "texture"]) result[k] = number(input[k], bounds[k]);
  result.color = color(input.color);
  result.showInner = boolean(input.showInner);
  result.inverse = boolean(input.inverse);

  const builtins = new Map(result.layers.map(l => [l.id, l]));
  const layers = input.layers;
  check(Array.isArray(layers) && layers.length >= builtins.size && layers.length <= MAX_LAYERS, "作品的图层数量无效。");
  const seen = new Set();
  result.layers = [];
  for (const l of layers) {
    check(object(l) && typeof l.id === "string" && !seen.has(l.id), "图层编号缺失或重复。");
    seen.add(l.id);
    let expected = builtins.get(l.id);
    if (!expected) {
      const extra = /^extra([1-9]\d?)$/.exec(l.id);
      check(extra && +extra[1] <= MAX_LAYERS - builtins.size, "作品中包含未知图层。");
      expected = textLayer(l.id, "附加文字 " + extra[1], "", 1);
    }
    result.layers.push(normalizeLayer(l, expected, bounds));
  }
  check([...builtins.keys()].every(id => seen.has(id)), "作品缺少模板自带的图层。");
  return result;
}

function entry(value, withMetadata = false) {
  fields(value, ["name", "design"], withMetadata ? ["id", "revision", "createdAt", "updatedAt"] : []);
  return { name: projectName(value.name), design: normalizeDesign(value.design) };
}

function entries(values, withMetadata = false) {
  const items = Array.isArray(values) ? values : [values];
  check(items.length > 0, "备份中没有作品。");
  return Array.from(items, (item, i) => {
    try { return entry(item, withMetadata); }
    catch (e) {
      if (e instanceof ProjectError) throw new ProjectError("第 " + (i + 1) + " 件作品：" + e.message);
      throw e;
    }
  });
}

function checkBytes(text) {
  check(typeof text === "string", "请选择 JSON 格式的作品备份。");
  check(text.length <= MAX_IMPORT_BYTES && new TextEncoder().encode(text).length <= MAX_IMPORT_BYTES,
    "单个备份文件不得超过 8 MB，请分批处理。");
}

export function serializeProjects(records) {
  const projects = entries(records, true);
  const text = JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, projects });
  checkBytes(text);
  return text;
}

export function parseProjects(text) {
  checkBytes(text);
  let value;
  try { value = JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { throw new ProjectError("无法读取 JSON，请检查备份文件是否完整。"); }
  if (object(value) && Object.hasOwn(value, "format")) {
    fields(value, ["format", "version", "projects"]);
    check(value.format === FILE_FORMAT && value.version === FILE_VERSION && Array.isArray(value.projects),
      "不支持此备份的格式或版本。");
    return entries(value.projects);
  }
  return entries(value);
}

function storageError(error) {
  if (error instanceof ProjectError) return error;
  if (error?.name === "QuotaExceededError") return new ProjectError("本机存储空间不足，请先备份作品并释放空间。", "QUOTA");
  return new ProjectError("无法访问本机作品库，请检查浏览器的站点存储权限后重试。", "STORAGE");
}

function idOf(id) {
  check(typeof id === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(id), "作品编号无效。");
  return id;
}

function readRecord(value) {
  if (value === undefined) return null;
  const { name, design } = entry(value, true);
  const { id, revision, createdAt, updatedAt } = value;
  check(Number.isSafeInteger(revision) && revision > 0 && Number.isSafeInteger(createdAt)
    && createdAt >= 0 && Number.isSafeInteger(updatedAt) && updatedAt >= createdAt, "本机作品的版本或时间无效。");
  return { id: idOf(id), name, design, revision, createdAt, updatedAt };
}

function assertCurrent(value, revision) {
  if (!value || !Number.isSafeInteger(revision) || revision <= 0 || value.revision !== revision) {
    throw new ProjectError("该作品已被修改或删除，请重新打开最新版本，或另存为新作品。", "CONFLICT");
  }
}

function freshRecord(item, time) {
  const id = globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),
    b => b.toString(16).padStart(2, "0")).join("");
  return { id, ...item, revision: 1, createdAt: time, updatedAt: time };
}

export function createProjectStore() {
  let connection;

  function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const req = globalThis.indexedDB.open(DB_NAME, 1);
      let blocked = false;
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => {
        blocked = true;
        reject(new ProjectError("请关闭其他印作标签页，再重新打开作品库。", "BLOCKED"));
      };
      req.onsuccess = () => {
        const db = req.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); connection = undefined; };
        db.onclose = () => { connection = undefined; };
        resolve(db);
      };
    }).catch(error => {
      connection = undefined;
      throw storageError(error);
    });
    return connection;
  }

  // All revision checks and writes happen in the same locked readwrite transaction.
  // Only resolve on commit. Synchronous errors in a callback roll the whole batch back.
  async function run(mode, task) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result, failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error);
      function perform(fn) {
        try { result = fn(); }
        catch (error) {
          failure = error;
          try { tx.abort(); } catch { reject(error); }
        }
      }
      function read(request, map) {
        request.onsuccess = () => perform(() => map(request.result));
      }
      perform(() => task(tx.objectStore(STORE), read));
    }).catch(error => { throw storageError(error); });
  }

  return {
    list() {
      return run("readonly", (store, read) => read(store.getAll(), rows =>
        rows.map(readRecord).sort((a,b) => b.updatedAt - a.updatedAt)));
    },
    async get(id) {
      idOf(id);
      return run("readonly", (store, read) => read(store.get(id), readRecord));
    },
    async save(value) {
      const item = entry(value, true);
      const { id, revision } = value;
      if (id === undefined) {
        check(revision === undefined, "新作品不能指定已有版本。");
        return run("readwrite", store => {
          const next = freshRecord(item, Date.now());
          store.add(next);
          return next;
        });
      }
      idOf(id);
      return run("readwrite", (store, read) => read(store.get(id), old => {
        assertCurrent(old, revision);
        const next = { ...readRecord(old), ...item, revision: revision + 1, updatedAt: Math.max(Date.now(), old.updatedAt + 1) };
        store.put(next);
        return next;
      }));
    },
    async remove(id, revision) {
      idOf(id);
      return run("readwrite", (store, read) => read(store.get(id), old => {
        assertCurrent(old, revision);
        store.delete(id);
      }));
    },
    async importMany(values) {
      const items = entries(values);
      checkBytes(JSON.stringify(items));
      return run("readwrite", store => {
        const now = Date.now();
        return items.map(item => {
          const next = freshRecord(item, now);
          store.add(next);
          return next;
        });
      });
    },
  };
}
