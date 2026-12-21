"use strict";

const {byId:$,el,button,load,save,shortDate} = SG;
const {bank,topics,shuffle,score,correct,needsReview} = Exam;
const keys = {
  missed:"sg-study:missed:v1", counts:"sg-study:counts:v1", mock:"sg-study:mock:v1",
  notes:"sg-study:shoeisha:v1", date:"sg-study:day:v1", sheet:"sg-study:ipa2026:v1"
};
const arrayOf = key => {
  const data = load(key,[]);
  return Array.isArray(data) ? data : [];
};
const missed = new Set(arrayOf(keys.missed).filter(id => bank.has(id)));
const counts = Object.fromEntries(Object.entries(load(keys.counts,{}) || {})
  .filter(([id,n]) => bank.has(id) && Number.isSafeInteger(n) && n > 0));
let mock = load(keys.mock,null);
if (!Exam.validMock(mock)) mock = null;
let state = null;
let currentScreen = "";
let result = null;
let targetDate = SG.dateKey(load(keys.date,""));
const modal = $("modal");

function dialog(title, ...parts) {
  $("dialog-title").textContent = title;
  $("dialog-body").replaceChildren(...parts);
  if (!modal.open) modal.showModal();
}
$("close-modal").onclick = () => modal.close();

function navigate(name) {
  if (location.hash !== "#" + name) location.hash = name;
  else route();
}
function route() {
  const fragment = location.hash.slice(1);
  if (fragment.startsWith("exam=")) {
    const day = SG.dateKey(fragment.slice(5));
    if (day && !targetDate) {
      targetDate = day;
      save(keys.date,day);
    }
    history.replaceState(null,"","#home");
  }
  if (fragment === "session" && !state && mock && !mock.ended) state = mock;
  currentScreen = ["notes","sheet"].includes(fragment) || (fragment === "session" && state)
    || (fragment === "result" && result) ? fragment : "home";
  if (modal.open) modal.close();
  for (const section of document.querySelectorAll("main > section")) section.hidden = section.id !== currentScreen;
  for (const name of ["home","notes"]) {
    const current = $("nav-" + name);
    if (name === currentScreen) current.setAttribute("aria-current","page");
    else current.removeAttribute("aria-current");
  }
  window.scrollTo(0,0);
  if (currentScreen === "home") dashboard();
  if (currentScreen === "notes") renderNotes();
  if (currentScreen === "sheet") renderSheet();
  if (currentScreen === "session") renderQuestion();
  if (currentScreen === "result") showResult();
  refreshDate();
  tick();
}
window.addEventListener("hashchange",route);

function refreshDate() {
  const days = (Date.parse(targetDate) - Date.parse(SG.today())) / 86400000;
  $("countdown").textContent = days > 0 ? "試験まであと" + days + "日"
    : days === 0 ? "試験当日" : "試験日を設定";
}
$("calendar").onclick = () => {
  const input = el("input");
  input.type = "date";
  input.value = targetDate;
  input.setAttribute("aria-label","試験日");
  const clear = button("link","設定を解除",() => {
    targetDate = "";
    save(keys.date,"");
    refreshDate();
    modal.close();
  });
  const set = button("primary","保存する",() => {
    if (!input.value) return input.reportValidity();
    targetDate = input.value;
    save(keys.date,targetDate);
    refreshDate();
    modal.close();
  });
  input.required = true;
  const actions = el("div","actions");
  actions.append(set,clear);
  dialog("試験日",el("p","sub","試験日までの残り日数を表示します。保存先はこのブラウザだけです。"),input,actions);
};

const filtered = (subject,topic) => Exam.available().filter(q =>
  (!subject || q.subject === subject) && (!topic || q.topic === topic));
function dashboard() {
  const rows = SG.past();
  const days = SG.groups(rows,"date");
  const last = days.at(-1);
  const before = days.at(-2);
  $("rate").textContent = last?.rate || "—";
  $("ring").style.setProperty("--percent", (parseFloat(last?.rate) || 0) + "%");
  $("last-date").textContent = last ? shortDate(last.name) + " の正答率" : "履歴なし";
  $("last-score").textContent = last ? last.correct + " / " + last.answered + " 問正解" : "—";
  if (last?.answered && before?.answered) {
    const diff = 100*(last.correct/last.answered - before.correct/before.answered);
    $("delta").textContent = "前回比 " + (diff > 0 ? "+" : "") + diff.toFixed(1) + " pt";
  }
  $("pending").textContent = SG.pending(rows).length + " 問";
  const domains = Exam.priorities(rows, notes, missed);
  $("focus-topics").textContent = domains.join("・") + "を中心に出題";
  $("focus").onclick = () => practice(Exam.focusSet(domains,missed,counts),"弱点集中ドリル");
  $("book-status").textContent = notes.length
    ? "記録 " + notes.length + "問　要復習 " + notes.filter(n => n.result !== "ok").length + "問"
    : "出るとこだけ！ 予想＋過去問題集";
  $("open-book").href = currentNoteUrl();
  $("record-book").onclick = () => editNote(currentNoteUrl());
  const selection = Exam.freshPast(rows);
  const active = [...questions, ...selection];
  $("bank-total").textContent = "全" + active.length + "問・解説付き";
  $("past-count").textContent = "改題 " + selection.length + "問";
  $("past-info").textContent = "令和5〜7年度の公開問題から、過去問道場の履歴にある出典を除いています。";
  $("past-start").disabled = !selection.length;
  $("past-start").onclick = () => pastPicker(selection);
  $("count-a").textContent = "分野別の四択・" + filtered("A").length + "問";
  $("count-b").textContent = "事例問題・" + filtered("B").length + "問";
  $("review-count").textContent = "誤答・見直し " + missed.size + "問";
  $("resumable").hidden = !mock || !!mock.ended;
  $("mock-status").textContent = mock ? mock.ended ? "前回 " + score(mock.entries).rate + "・再挑戦" : "解答を再開" : "60問・120分";
  const total = active.filter(q => counts[q.id]).length;
  $("trace").hidden = !total;
  $("trace-label").textContent = "解いた問題";
  $("seen").max = active.length;
  $("seen").value = total;
  $("seen").setAttribute("aria-label","解答済みの問題数");
  $("done").textContent = total + " / " + active.length + "問";
}
function pastPicker(items) {
  const select = el("select");
  select.setAttribute("aria-label","出題年度");
  select.add(new Option("すべての年度",""));
  for (const year of [7,6,5]) {
    const n = items.filter(q => q.source.year === year).length;
    if (n) select.add(new Option("令和"+year+"年度（"+n+"問）",year));
  }
  const only = el("input");
  only.type = "checkbox";
  only.checked = items.some(q => !counts[q.id]);
  const toggle = el("label","toggle");
  toggle.append(only," 演習室で未解答の問題だけ");
  const chosen = () => items.filter(q => (!select.value || q.source.year === Number(select.value)) && (!only.checked || !counts[q.id]));
  const start = button("primary wide","",() => practice(shuffle(chosen()),"過去問セレクト"));
  const update = () => {
    const list = chosen();
    const a = list.filter(q => q.subject === "A").length;
    start.disabled = !list.length;
    start.textContent = list.length ? "科目A "+a+"問・科目B "+(list.length-a)+"問を解く" : "未解答の問題はありません";
  };
  select.onchange = only.onchange = update;
  update();
  dialog("過去問セレクト",el("p","sub","過去問道場の出題一覧から選んだIPA公開問題を改題しました。解答後に出典と原問の解説を開けます。"),select,toggle,start);
}
function picker(subject) {
  const list = filtered(subject);
  const select = el("select");
  select.id = "topic";
  const label = el("label","","分野を選択");
  label.htmlFor = select.id;
  select.add(new Option("すべて（" + list.length + "問）",""));
  for (const name of new Set(list.map(q => q.topic))) {
    select.add(new Option(name + "（" + list.filter(q => q.topic === name).length + "問）",name));
  }
  const only = el("input");
  only.type = "checkbox";
  const toggle = el("label","toggle");
  toggle.append(only," 未出題だけに絞る");
  const start = button("primary wide","",() => practice(shuffle(pool()),select.value || "科目" + subject));
  const pool = () => list.filter(q => (!select.value || q.topic === select.value) && (!only.checked || !counts[q.id]));
  const update = () => {
    const n = pool().length;
    start.textContent = n ? n + "問を解く" : "この分野はすべて解答済みです";
    start.disabled = !n;
  };
  only.onchange = select.onchange = update;
  update();
  dialog("科目" + subject + (subject === "A" ? "　基礎知識" : "　ケース問題"),label,select,toggle,start);
}
document.querySelectorAll("[data-mode]").forEach(node => {
  node.onclick = () => {
    const mode = node.dataset.mode;
    if (mode === "mock") return mockDialog();
    if (mode === "review") {
      if (missed.size) return practice(shuffle([...missed].map(id => bank.get(id))),"復習");
      return dialog("復習リストは空です",el("p","","演習で間違えた問題や「見直す」を付けた問題がここに入ります。"),
        button("primary wide","弱点集中ドリルを始める",() => $("focus").click()));
    }
    picker(mode);
  };
});
function topicDrill(topic) {
  practice(shuffle(filtered(null,topic)),topic);
}
$("calc").onclick = () => topicDrill("稼働率・IP計算");
$("audit-drill").onclick = () => topicDrill("システム監査");
$("case-drill").onclick = () => practice(shuffle(filtered("B")).slice(0,3),"科目B 直前演習");
function practice(items, name) {
  if (!items.length) return;
  state = {entries:Exam.entries(items),name,index:0,timed:false};
  navigate("session");
}

function mockDialog() {
  if (mock && !mock.ended) return resume();
  const start = button("primary wide","模擬試験を始める",() => {
    mock = Exam.newMock(Date.now(),mock?.entries,counts);
    save(keys.mock,mock);
    resume();
  });
  const parts = [
    el("p","meta","科目A 48問 ＋ 科目B 12問　／　120分"),
    el("p","","選択した解答は自動保存され、採点まで変更できます。画面を閉じても残り時間は減ります。時間切れになると未解答も含めて採点します。"),
    el("p","sub","本試験の問題数・制限時間に合わせ、オリジナル問題と公開問題の改題から出題します。正答率は合否の判定には使えません。")
  ];
  if (mock) {
    parts.push(button("outline wide","前回の結果・解説を見る",() => displayResult(mock)),
      el("p","sub","新しく始めると前回の模試結果を上書きします。復習リストは残ります。"));
  }
  dialog("模擬試験",...parts,start);
}
function resume() {
  state = mock;
  navigate("session");
}
$("resume").onclick = resume;
const inMock = () => state && state === mock;
function persist() {
  if (inMock() && !mock.ended) save(keys.mock,mock);
}
function tick() {
  if (!mock || mock.ended) return;
  const ms = mock.deadline - Date.now();
  const time = Exam.remaining(ms);
  $("home-timer").textContent = "残り " + time;
  if (currentScreen === "session" && inMock()) {
    $("timer").textContent = time;
    $("timer").classList.toggle("alert",ms <= 10*60*1000);
  }
  if (ms <= 0) endMock(true);
}
function locked() {
  if (!inMock()) return false;
  tick();
  return !!mock.ended;
}
function record(entries) {
  for (const entry of entries) {
    if (needsReview(entry)) missed.add(entry.id);
    else missed.delete(entry.id);
    if (entry.pick !== null) counts[entry.id] = (counts[entry.id] || 0)+1;
  }
  save(keys.missed,[...missed]);
  save(keys.counts,counts);
}
function endMock(expired) {
  if (!mock || mock.ended) return;
  mock.ended = expired ? mock.deadline : Math.min(Date.now(),mock.deadline);
  record(mock.entries);
  save(keys.mock,mock);
  if (currentScreen === "session" && inMock()) displayResult(mock);
  else if (currentScreen === "home") dashboard();
}
function summary(list) {
  const {blank,total,flagged} = score(list);
  return "解答済み " + (total-blank) + " / " + total + "　未解答 " + blank + "　見直し " + flagged;
}
function confirmFinish() {
  if (locked()) return;
  dialog("終了して採点しますか",el("p","meta",summary(state.entries)),
    el("p","","採点後は選択を変更できません。未解答の問題は復習に追加されます。"),
    button("primary wide","採点を確定",() => endMock(false)),
    button("outline wide","解答一覧で見直す",jump));
}
function jump() {
  if (locked()) return;
  const parts = [el("p","sub",summary(state.entries)+"　／　● 解答済み　★ 見直し")];
  for (const subject of ["A","B"]) {
    const grid = el("div","jump-grid");
    state.entries.forEach((entry,i) => {
      if (bank.get(entry.id).subject !== subject) return;
      const box = button("jump",i+1,() => move(i));
      const done = entry.pick !== null;
      box.classList.toggle("filled",done);
      box.classList.toggle("flagged",entry.flag);
      if (state.index === i) box.setAttribute("aria-current","true");
      box.setAttribute("aria-label","問"+(i+1)+(done ? " 解答済み" : " 未解答")+(entry.flag ? " 見直し" : ""));
      grid.append(box);
    });
    parts.push(el("strong","","科目"+subject),grid);
  }
  parts.push(button("primary wide","終了して採点",confirmFinish));
  dialog("解答一覧",...parts);
}
$("jump").onclick = jump;
$("finish").onclick = confirmFinish;
$("back").onclick = () => navigate("home");
function move(i) {
  if (!state || locked() || i < 0 || i >= state.entries.length) return;
  modal.close();
  state.index = i;
  persist();
  renderQuestion();
}
$("prev").onclick = () => move(state.index-1);
$("forward").onclick = () => state.index+1 < state.entries.length ? move(state.index+1) : jump();
const current = () => state.entries[state.index];
$("clear-choice").onclick = () => {
  if (locked()) return;
  current().pick = null;
  persist();
  renderQuestion();
};
$("mark").onclick = () => {
  if (locked()) return;
  const entry = current();
  entry.flag = !entry.flag;
  $("mark").setAttribute("aria-pressed",String(entry.flag));
  if (inMock()) persist();
  else {
    if (entry.flag || (entry.checked && !correct(entry))) missed.add(entry.id);
    else if (entry.checked || !entry.wasMissed) missed.delete(entry.id);
    save(keys.missed,[...missed]);
  }
};

function sourceText(q) {
  return "出典　令和" + q.source.year + "年度 情報セキュリティマネジメント試験 科目" + q.subject + " 問" + q.source.number + "（改題）";
}
function addLinks(box,q) {
  if (!q.source) return;
  const {year,number} = q.source;
  const source = el("p","source",sourceText(q));
  for (const [name,url] of [
    q.id === "r6-4"
      ? ["過去問道場の年度別一覧 ↗","https://www.sg-siken.com/kakomon/06_haru/"]
      : ["過去問道場の解説 ↗",SG.sourceUrl(year,number)],
    ["IPAの原問 ↗","https://www.ipa.go.jp/shiken/mondai-kaiotu/sg_fe/koukai/"+(2018+year)+"r0"+year+".html"]
  ]) {
    const link = el("a","",name);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.href = url;
    source.append(link);
  }
  box.append(source);
}
function renderQuestion() {
  if (!state) return;
  if (state.ended) return displayResult(state);
  const timed = inMock();
  const entry = current(), q = bank.get(entry.id);
  const atEnd = state.index === state.entries.length-1;
  if (!timed && entry.wasMissed === undefined) entry.wasMissed = missed.has(q.id);
  $("mode-title").textContent = timed ? "模擬試験" : state.name;
  $("timer").hidden = !timed;
  $("position").textContent = "問 " + (state.index+1) + " / " + state.entries.length + "　科目" + q.subject + (timed ? "" : " ・ " + q.topic);
  $("progress").max = state.entries.length;
  $("progress").value = state.index + 1;
  $("mark").setAttribute("aria-pressed",String(entry.flag));
  $("context").hidden = !q.scenario;
  $("context").textContent = q.scenario || "";
  $("question").textContent = q.prompt;
  $("question-source").hidden = !q.source;
  $("question-source").textContent = q.source ? sourceText(q) : "";
  $("practice-actions").hidden = timed;
  $("exam-actions").hidden = $("exam-bottom").hidden = !timed;
  $("prev").disabled = !state.index;
  $("forward").textContent = atEnd ? "見直しへ" : "次へ";
  $("next").textContent = atEnd ? "結果を見る" : "次の問題";
  $("next").hidden = !entry.checked;
  $("check").hidden = !!entry.checked;
  $("check").disabled = entry.pick === null;
  $("feedback").hidden = true;
  $("choices").replaceChildren(el("legend","sr-only","選択肢"));
  entry.order.forEach((no,i) => {
    const label = el("label","choice");
    const input = el("input","sr-only");
    input.type = "radio";
    input.name = "answer";
    input.value = no;
    input.checked = entry.pick === no;
    input.onchange = () => {
      if (entry.checked || locked()) return;
      entry.pick = no;
      $("check").disabled = false;
      persist();
    };
    label.append(input,el("span","kana","アイウエオカキクケコ"[i]),el("span","",q.options[no]));
    $("choices").append(label);
  });
  if (entry.checked) feedback(entry);
  window.scrollTo(0,0);
  $("question").focus({preventScroll:true});
}
function feedback(entry) {
  const q = bank.get(entry.id);
  const ok = correct(entry);
  for (const input of $("choices").querySelectorAll("input")) {
    input.disabled = true;
    if (Number(input.value) === q.answer) input.parentNode.classList.add("right");
    else if (input.checked) input.parentNode.classList.add("wrong");
  }
  const box = $("feedback");
  box.hidden = false;
  box.className = ok ? "right" : "wrong";
  box.replaceChildren(el("strong","",ok ? "正解" : "不正解　正解は「" + q.options[q.answer] + "」"),
    el("p","",q.explanation));
  addLinks(box,q);
  $("next").hidden = false;
  $("check").hidden = true;
}
$("quiz").onsubmit = event => {
  event.preventDefault();
  const e = current();
  if (inMock() || e.checked || e.pick === null) return;
  e.checked = true;
  record([e]);
  feedback(e);
  $("next").focus({preventScroll:true});
  $("next").scrollIntoView({block:"nearest"});
};
$("next").onclick = () => {
  if (!current().checked) return;
  if (state.index+1 === state.entries.length) displayResult(state);
  else move(state.index+1);
};
function displayResult(session) {
  result = session;
  state = null;
  navigate("result");
}
function showResult() {
  const list = result.entries;
  const stats = score(list);
  const isMock = !!result.ended;
  const retry = list.filter(needsReview).map(e => bank.get(e.id));
  $("result-type").textContent = isMock ? "模擬試験" + (result.ended === result.deadline ? "　時間終了" : "　採点結果") : result.name;
  $("score").textContent = stats.right + " / " + stats.total + " 問正解　" + stats.rate;
  const details = [];
  for (const subject of ["A","B"]) {
    const s = score(list.filter(e => bank.get(e.id).subject === subject));
    if (s.total) details.push("科目"+subject+" "+s.right+"/"+s.total);
  }
  if (isMock) {
    details.push("未解答 "+stats.blank+"問");
    details.push("所要時間 " + Exam.remaining(result.ended - result.deadline + Exam.duration));
  }
  $("breakdown").textContent = details.join("　");
  $("grading").hidden = !isMock;
  $("retry").hidden = !retry.length;
  $("retry").textContent = "要復習 " + retry.length + "問を解き直す";
  $("retry").onclick = () => practice(retry,"解き直し");
  $("restart").onclick = () => isMock ? mockDialog() : practice(shuffle(list.map(e => bank.get(e.id))),result.name);
  $("review-only").checked = retry.length > 0;
  $("review-only").onchange = renderAnswers;
  renderAnswers();
  $("score").focus({preventScroll:true});
}
function renderAnswers() {
  const target = $("answers");
  target.replaceChildren();
  result.entries.forEach((entry,i) => {
    if ($("review-only").checked && !needsReview(entry)) return;
    const q = bank.get(entry.id);
    const item = el("details","panel");
    const verdict = entry.pick === null ? "未解答" : correct(entry) ? "正解" : "不正解";
    const title = el("summary");
    title.append(el("span",correct(entry) ? "good" : "alert",verdict),
      "問"+(i+1)+"　科目"+q.subject+"・"+q.topic+(entry.flag ? "　★" : ""));
    item.append(title);
    if (q.scenario) item.append(el("p","scenario",q.scenario));
    item.append(el("h3","",q.prompt),el("p","","自分の解答　"+(q.options[entry.pick] ?? "未解答")),
      el("p","good","正解　"+q.options[q.answer]),el("p","",q.explanation));
    addLinks(item,q);
    target.append(item);
  });
  if (!target.children.length) target.append(el("p","","要復習の問題はありません。"));
}

// Links and short notes only. Authentication and the actual questions stay on the publisher's site.
const verdicts = {ok:"○ 正解", unsure:"△ 迷った", wrong:"× 不正解"};
let notes = arrayOf(keys.notes).filter(n => n && Exam.bookLink(n.url) === n.url && Object.hasOwn(verdicts,n.result)
  && (!n.topic || topics.includes(n.topic)) && typeof n.memo === "string" && SG.dateKey(n.date));
const currentNoteUrl = () => notes.find(n => n.result !== "ok")?.url || Exam.firstLink;
$("note-topic").add(new Option("未分類",""));
for (const name of topics) $("note-topic").add(new Option(name,name));
function visitLink() {
  const url = Exam.bookLink($("book-url").value);
  $("visit").hidden = !url;
  if (url) $("visit").href = url;
  else $("visit").removeAttribute("href");
  $("book-url").setCustomValidity(url ? "" : "この問題集の個別問題ページのURLを入力してください。");
  return url;
}
function editNote(url,focus=false) {
  const existing = notes.find(n => n.url === url);
  $("note-heading").textContent = existing ? "記録を更新" : "結果を記録";
  $("book-url").value = url;
  $("note-topic").value = existing?.topic || "";
  $("memo").value = existing?.memo || "";
  for (const radio of $("note-form").elements.verdict) radio.checked = radio.value === existing?.result;
  $("saved").replaceChildren();
  visitLink();
  if (focus) $("book-url").focus();
}
$("book-url").oninput = () => {
  const url = visitLink();
  $("saved").replaceChildren();
  if (url) editNote(url);
};
$("reset-link").onclick = () => editNote(Exam.firstLink,true);
$("new-note").onclick = () => editNote("",true);
$("weak-only").onchange = renderNotes;
$("note-form").onsubmit = event => {
  event.preventDefault();
  const url = visitLink();
  if (!url) return;
  const topic = $("note-topic").value;
  const note = {url,topic,memo:$("memo").value.trim(),date:SG.today(),result:$("note-form").elements.verdict.value};
  notes = [note, ...notes.filter(n => n.url !== url)];
  save(keys.notes,notes);
  editNote(url);
  $("saved").append("記録しました。");
  if (topic) $("saved").append(button("link","同じ分野を解く →",() => topicDrill(topic)));
  else $("saved").append(button("link","次の問題を記録 →",() => editNote("",true)));
  renderNotes();
};
function renderNotes() {
  const list = $("notebook");
  const weak = notes.filter(n => n.result !== "ok");
  const done = notes.filter(n => n.result === "ok");
  $("notes-total").textContent = "要復習 " + weak.length + "問　正解 " + done.length + "問";
  list.replaceChildren();
  for (const note of $("weak-only").checked ? weak : [...weak,...done]) {
    const row = el("article","note");
    const head = el("div","line");
    head.append(el("b",note.result === "ok" ? "good" : "alert",verdicts[note.result]),
      el("span","sub",shortDate(note.date)+"　"+(note.topic || "未分類")));
    const link = el("a","link","問題を開く ↗");
    link.href = note.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const actions = el("div","actions");
    actions.append(link,button("link","記録を更新",() => editNote(note.url,true)));
    if (note.topic) actions.append(button("link","類題を解く",() => topicDrill(note.topic)));
    actions.append(button("link remove","削除",() => {
      dialog("この記録を削除しますか",el("p","",note.memo || "この端末のメモと正誤を削除します。"),
        button("outline wide","削除する",() => {
          notes = notes.filter(n => n.url !== note.url);
          save(keys.notes,notes);
          modal.close();
          if (visitLink() === note.url) editNote(currentNoteUrl());
          renderNotes();
        }));
    }));
    row.append(head,el("p","",note.memo || "問題ID " + note.url.split("/").at(-1)),actions);
    list.append(row);
  }
  if (!list.children.length) list.append(el("p","empty",notes.length ? "復習の必要な問題はありません。" : "「迷った」「不正解」を先に表示します。分野を選んで記録すると、同じ分野の問題を練習できます。"));
}

// Question numbers and correct option identifiers, IPA SG 2026 (see the source links on the sheet).
const ipaKey = "ウアアエウアエイイイアウエクエ";
const letters = i => "アイウエオカキクケコ".slice(0,i < 12 ? 4 : i === 14 ? 8 : 10);
let sheet = load(keys.sheet,null);
function resetSheet() {
  sheet = {answers:Array(ipaKey.length).fill(""),graded:false};
}
if (!Array.isArray(sheet?.answers) || sheet.answers.length !== ipaKey.length ||
    !sheet.answers.every((v,i) => typeof v === "string" && v.length <= 1 && letters(i).includes(v))) resetSheet();
function sheetScore() {
  const total = sheet.answers.filter(Boolean).length;
  const right = sheet.answers.filter((v,i) => v === ipaKey[i]).length;
  $("ipa-score").textContent = sheet.graded ? right + " / 15 問正解" : "解答済み " + total + " / 15";
}
function renderSheet() {
  const container = $("ipa-options");
  container.replaceChildren();
  sheet.answers.forEach((value,i) => {
    if (i === 0 || i === 12) container.append(el("h2","",i ? "科目B" : "科目A"));
    const row = el("div","sheet-row");
    const select = el("select");
    select.id = "ipa-"+i;
    const label = el("label","","問"+(i+1));
    label.htmlFor = select.id;
    select.add(new Option("未解答",""));
    for (const letter of letters(i)) select.add(new Option(letter,letter));
    select.value = value;
    select.disabled = sheet.graded;
    select.onchange = () => {
      sheet.answers[i] = select.value;
      save(keys.sheet,sheet);
      sheetScore();
    };
    row.append(label,select);
    if (sheet.graded) {
      const ok = value === ipaKey[i];
      row.append(el("strong",ok ? "good" : "alert",ok ? "○" : "× 正解 "+ipaKey[i]));
    }
    container.append(row);
  });
  sheetScore();
  $("ipa-grade").hidden = !!sheet.graded;
}
$("ipa-grade").onclick = () => {
  const grade = () => {
    modal.close();
    sheet.graded = true;
    save(keys.sheet,sheet);
    renderSheet();
    window.scrollTo(0,0);
  };
  const blanks = sheet.answers.filter(v => !v).length;
  if (blanks) dialog("未解答が"+blanks+"問あります",button("primary wide","このまま採点する",grade));
  else grade();
};
$("ipa-reset").onclick = () => dialog("解答用紙をリセットしますか",button("outline wide","解答を消して最初から解く",() => {
  resetSheet();
  save(keys.sheet,sheet);
  modal.close();
  renderSheet();
  window.scrollTo(0,0);
}));

editNote(currentNoteUrl());
route();
document.addEventListener("visibilitychange",() => {
  if (!document.hidden) { tick(); refreshDate(); }
});
window.addEventListener("pageshow",() => {
  if (currentScreen === "home") dashboard();
  tick();
});
setInterval(tick,1000);
