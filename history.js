"use strict";

const {byId:$,el,groups,summarize,pending} = SG;
let rows = SG.past();

function drawTable(id,data) {
  const table = $(id);
  table.replaceChildren();
  const head = table.createTHead().insertRow();
  for (const title of [id === "days" ? "学習日" : "分野","正解/解答","正答率"]) head.append(el("th","",title));
  const body = table.createTBody();
  for (const row of data) {
    const tr = body.insertRow();
    tr.insertCell().textContent = id === "days" ? row.name.replaceAll("-","/") : row.name;
    tr.insertCell().textContent = row.correct+"/"+row.answered;
    const cell = tr.insertCell();
    cell.textContent = row.rate;
    if (row.answered) {
      const bar = el("progress");
      bar.max = row.answered;
      bar.value = row.correct;
      bar.setAttribute("aria-label",row.name+"の正答率");
      cell.append(bar);
    }
  }
}
function drawList() {
  const list = $("review");
  const source = $("all").checked ? rows.filter(r => r.result !== "○").reverse() : pending(rows);
  const filtered = source.filter(r => !$("filter").value || r.topic === $("filter").value);
  $("shown").textContent = filtered.length+"件";
  list.replaceChildren();
  for (const row of filtered) {
    const li = el("li");
    const link = el("a","",row.topic+"　"+row.url.split("/kakomon/")[1]+" ↗");
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.href = row.url;
    li.append(el("span",row.result === "×" ? "alert" : "sub",row.result === "×" ? "不正解" : "未解答"),
      el("span","sub",row.date.replaceAll("-","/")),link);
    list.append(li);
  }
}
function render() {
  const stats = summarize(rows);
  $("summary").textContent = stats.answered+"問中 "+stats.correct+"問正解　"+stats.rate;
  $("answered").textContent = "全"+rows.length+"件。未解答の"+stats.skipped+"件を正答率から除外しています。";
  $("outstanding").textContent = "要復習 "+pending(rows).length+"問を見る";
  const topics = groups(rows,"topic").sort((a,b) => b.wrong-a.wrong);
  drawTable("topics",topics);
  drawTable("days",groups(rows,"date").reverse());
  $("filter").replaceChildren(new Option("すべての分野",""));
  for (const topic of topics) $("filter").add(new Option(topic.name,topic.name));
  drawList();
}
$("filter").onchange = $("all").onchange = drawList;
$("file").onchange = async event => {
  const files = [...event.target.files];
  if (!files.length) return;
  event.target.disabled = true;
  try {
    const saved = SG.extras();
    const seen = new Set([...initial,...saved].filter(SG.validRow).map(SG.keyOf));
    const additions = [];
    let invalid = 0, duplicate = 0;
    for (const file of files) {
      const bytes = await file.arrayBuffer();
      let data;
      try { data = new TextDecoder("utf-8",{fatal:true}).decode(bytes); }
      catch { data = new TextDecoder("shift_jis").decode(bytes); }
      for (const r of SG.parseCSV(data)) {
        if (!SG.validRow(r)) { invalid++; continue; }
        const key = SG.keyOf(r);
        if (seen.has(key)) { duplicate++; continue; }
        seen.add(key);
        additions.push(r);
      }
    }
    if (additions.length) {
      SG.save(SG.historyKey,[...saved,...additions]);
      rows = SG.past();
      render();
    }
    $("status").textContent = additions.length+"件追加　重複 "+duplicate+"件　形式不一致 "+invalid+"件";
  } catch (err) {
    $("status").textContent = "追加できませんでした。"+err.message;
  } finally {
    event.target.value = "";
    event.target.disabled = false;
  }
};
render();
