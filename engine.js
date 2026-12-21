"use strict";

const Exam = (() => {
  const bank = new Map([...questions,...adapted].map(q => [q.id,q]));
  const topics = [...new Set([...bank.values()].map(q => q.topic))];
  function freshPast(rows) {
    const seen = new Set(rows.map(r => SG.canonical(r.url)));
    // Both papers include essentially the same fishbone diagram question.
    if (seen.has(SG.sourceUrl(5,12))) seen.add(SG.sourceUrl(6,12));
    return adapted.filter(({source}) => !seen.has(SG.sourceUrl(source.year,source.number)));
  }
  function available() {
    return [...questions,...freshPast(SG.past())];
  }
  const bookRoot = "https://www.shoeisha.co.jp/book/exam/9784798199436";
  const firstLink = bookRoot + "/exams/1605/questions/37612";
  const duration = 120 * 60 * 1000;
  // IDs in a publisher's URL are opaque. Only use a URL supplied by the reader.
  function bookLink(value) {
    try {
      const u = new URL(value);
      const path = u.origin + u.pathname.replace(/\/$/, "");
      if (u.username || u.password || !path.startsWith(bookRoot)) return "";
      return /^\/exams\/\d+\/questions\/\d+$/.test(path.slice(bookRoot.length)) ? path : "";
    } catch { return ""; }
  }
  function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i+1));
      [copy[i],copy[j]] = [copy[j],copy[i]];
    }
    return copy;
  }
  const aliases = {
    "セキュリティ":["アクセス管理","情報の保護","インシデント対応","脆弱性管理","リスク管理",
      "メール対策","情報資産管理","マネジメント","委託先管理","事業継続","教育・訓練"],
    "システム構成要素":["稼働率・IP計算"], "システム企画":["システム戦略"],
    "プロジェクトマネジメント":["マネジメント"]
  };
  const matches = (item, domain) => item.topic === domain || (aliases[domain] || []).includes(item.topic);
  function priorities(rows, notes, missed) {
    // Count outstanding questions, so a small topic with only one try doesn't dominate.
    const counts = new Map();
    for (const row of SG.pending(rows)) {
      if (!questions.some(q => matches(q,row.topic))) continue;
      counts.set(row.topic, (counts.get(row.topic) || 0) + 1);
    }
    const ranked = [...counts].sort((a,b) => b[1]-a[1]).map(([name]) => name);
    const weakNotes = notes.filter(n => n.result !== "ok" && n.topic).map(n => n.topic);
    const weakLocal = [...missed].reverse().map(id => bank.get(id)?.topic).filter(Boolean);
    return [...new Set([...weakNotes, ...weakLocal, ...ranked,
      "セキュリティ","システム監査","法務"])].slice(0,3);
  }
  function focusSet(domains, missed, counts) {
    const result = [];
    for (const [subject, n] of [["A",8],["B",2]]) {
      const pool = shuffle(available().filter(q => q.subject === subject));
      const priority = q => missed.has(q.id) ? -1 : (counts[q.id] || 0);
      pool.sort((a,b) => priority(a) - priority(b));
      // Alternate topics first, then fill any gaps from other available items.
      for (let i = 0; i < n; i++) {
        const index = pool.findIndex(q => matches(q, domains[i % domains.length]));
        const next = index >= 0 ? index : pool.findIndex(q => domains.some(d => matches(q,d)));
        result.push(pool.splice(Math.max(0,next),1)[0]);
      }
    }
    return result;
  }
  function entries(items) {
    return items.map(q => ({id:q.id,order:shuffle(q.options.keys()),pick:null,flag:false}));
  }
  function newMock(now,previous=[],counts={}) {
    const pool = available();
    const recent = new Set(previous.map(e => e.id));
    function choose(subject,n) {
      const list = shuffle(pool.filter(q => q.subject === subject));
      // Preserve the random order for ties. Avoid the previous paper when the pool allows.
      list.sort((a,b) => Number(recent.has(a.id))-Number(recent.has(b.id)) ||
        (counts[a.id] || 0)-(counts[b.id] || 0));
      return list.slice(0,n);
    }
    return {entries:entries([...choose("A",48), ...choose("B",12)]),index:0,
      deadline:now+duration, ended:null};
  }
  function validMock(s) {
    if (!s || !Array.isArray(s.entries) || s.entries.length !== 60 ||
        !Number.isInteger(s.index) || s.index < 0 || s.index >= 60 ||
        !Number.isFinite(s.deadline) || !(s.ended === null || Number.isFinite(s.ended))) return false;
    const ids = new Set();
    return s.entries.every((e,i) => {
      const q = bank.get(e?.id);
      if (!q || ids.has(q.id)) return false;
      ids.add(q.id);
      return q.subject === (i < 48 ? "A" : "B") && typeof e.flag === "boolean" &&
        Array.isArray(e.order) && e.order.length === q.options.length &&
        q.options.every((_,j) => e.order.includes(j)) && (e.pick === null || e.order.includes(e.pick));
    });
  }
  const correct = e => e.pick === bank.get(e.id).answer;
  const needsReview = e => !correct(e) || e.flag;
  function score(list) {
    const right = list.filter(correct).length;
    return {right, total:list.length, blank:list.filter(e => e.pick === null).length,
      rate:SG.percentage(right,list.length), flagged:list.filter(e => e.flag).length};
  }
  function remaining(ms) {
    const secs = Math.max(0,Math.ceil(ms/1000));
    return [Math.floor(secs/3600),Math.floor(secs/60)%60,secs%60]
      .map(n => String(n).padStart(2,"0")).join(":");
  }
  return {bank,topics,available,freshPast,bookRoot,firstLink,duration,bookLink,shuffle,matches,priorities,focusSet,
    entries,newMock,validMock,correct,needsReview,score,remaining};
})();
