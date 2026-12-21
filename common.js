"use strict";

// Both pages share the previous local-storage keys. Never send records off-device.
const SG = (() => {
  const byId = id => document.getElementById(id);
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(cls, label, action) {
    const node = el("button", cls, label);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  const memory = new Map();
  const warn = () => { byId("storage-note").hidden = false; };
  function load(key, fallback) {
    if (memory.has(key)) return memory.get(key);
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      warn();
      return fallback;
    }
  }
  function save(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      memory.delete(key);
    } catch {
      memory.set(key, data);
      warn();
    }
  }
  function dateKey(value) {
    const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T].*)?$/.exec(value);
    if (!m) return "";
    const key = [m[1], m[2].padStart(2,"0"), m[3].padStart(2,"0")].join("-");
    const time = Date.parse(key);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === key ? key : "";
  }
  function today() {
    const d = new Date();
    return dateKey([d.getFullYear(), d.getMonth()+1, d.getDate()].join("/"));
  }
  const shortDate = day => day.split("-").slice(1).map(Number).join("/");
  const percentage = (n, d) => d ? (100 * n / d).toFixed(1) + "%" : "—";
  const historyKey = "sg-history-v1";
  const sourcePattern = /^https:\/\/www\.sg-siken\.com\/kakomon\/[\w/-]+\.html$/;
  // The CSV export can use qN for the question that the site calls aN or bN.
  function sourceUrl(year,number) {
    const prefix = number <= 12 ? "a" : "b";
    return "https://www.sg-siken.com/kakomon/" + String(year).padStart(2,"0") + "_haru/" + prefix + number + ".html";
  }
  function canonical(url) {
    const m = /\/0([5-8])_haru\/[abq](\d+)\.html$/.exec(url);
    if (!m || +m[2] < 1 || +m[2] > 15) return url;
    return sourceUrl(+m[1],+m[2]);
  }
  const keyOf = r => [dateKey(r.date),canonical(r.url),r.result].join("|");
  function validRow(r) {
    return r && typeof r.topic === "string" && r.topic.trim() && dateKey(r.date)
      && sourcePattern.test(r.url) && ["○","×","-"].includes(r.result);
  }
  function extras() {
    const imported = load(historyKey, []);
    return Array.isArray(imported) ? imported.filter(validRow) : [];
  }
  function combine(rows) {
    const unique = new Map();
    for (const row of rows.filter(validRow)) {
      unique.set(keyOf(row), {...row, url:canonical(row.url), date:dateKey(row.date)});
    }
    return [...unique.values()].sort((a,b) => a.date.localeCompare(b.date));
  }
  const past = () => combine([...initial, ...extras()]);
  function summarize(rows) {
    const correct = rows.filter(r => r.result === "○").length;
    const wrong = rows.filter(r => r.result === "×").length;
    const answered = correct + wrong;
    return {correct, wrong, answered, skipped:rows.length-answered, rate:percentage(correct, answered)};
  }
  function groups(rows, field) {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row[field])) map.set(row[field], []);
      map.get(row[field]).push(row);
    }
    return [...map].map(([name, set]) => ({name,...summarize(set)}));
  }
  // Records are ordered by day, then by original row order on that day.
  function pending(rows) {
    const last = new Map(rows.map(r => [r.url, r]));
    return rows.filter(r => last.get(r.url) === r && r.result !== "○").reverse();
  }
  function parseCSV(input) {
    const out = [];
    let row = [], field = "", quoted = false;
    const s = input.replace(/^\uFEFF/, "");
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '"') {
        if (quoted && s[i+1] === '"') { field += c; i++; }
        else quoted = !quoted;
      } else if (c === "," && !quoted) {
        row.push(field); field = "";
      } else if ((c === "\r" || c === "\n") && !quoted) {
        if (c === "\r" && s[i+1] === "\n") i++;
        if (field || row.length) out.push([...row,field]);
        row = []; field = "";
      } else field += c;
    }
    if (quoted) throw Error("CSVの引用符が閉じていません。");
    if (field || row.length) out.push([...row,field]);
    const [head, ...records] = out;
    const indices = ["正誤","中分類","出典","学習日"].map(name => head?.findIndex(h => h.trim() === name) ?? -1);
    if (indices.includes(-1)) throw Error("「正誤」「中分類」「出典」「学習日」の列を確認してください。");
    return records.map(line => {
      const [result,topic,source,date] = indices.map(i => (line[i] || "").trim());
      const url = source.match(/https:\/\/www\.sg-siken\.com\/kakomon\/[\w/-]+\.html/)?.[0];
      return {result:result === "〇" ? "○" : result,topic,url,date:dateKey(date)};
    });
  }
  return {byId,el,button,load,save,dateKey,today,shortDate,percentage,historyKey,
    sourceUrl,canonical,keyOf,validRow,extras,combine,past,summarize,groups,pending,parseCSV};
})();
