"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function read(file) {
  return readFileSync(join(__dirname,"..",file),"utf8");
}
function init() {
  const storage = new Map();
  const localStorage = {getItem:k => storage.get(k) ?? null, setItem:(k,v) => storage.set(k,v)};
  const ctx = vm.createContext({localStorage, URL});
  for (const file of ["questions.js","past-questions.js","history-data.js","common.js","engine.js"]) {
    vm.runInContext(read(file),ctx,{filename:file});
  }
  return vm.runInContext("({SG,Exam,questions,adapted,initial,localStorage})",ctx);
}

test("all exercises have unique IDs, prompts, choices and valid keys",() => {
  const {Exam,questions,adapted} = init();
  const items = [...questions,...adapted];
  assert.equal(Exam.bank.size, items.length);
  const prompts = new Set();
  for (const q of items) {
    const prompt = ((q.scenario || "")+q.prompt).normalize("NFKC").replace(/[\p{P}\s]/gu,"");
    assert.ok(prompt && !prompts.has(prompt),q.id);
    prompts.add(prompt);
    assert.equal(q.options.length,4,q.id);
    assert.equal(new Set(q.options.map(s => s.trim())).size,4,q.id);
    assert.ok(Number.isInteger(q.answer) && q.options[q.answer] && q.explanation,q.id);
    assert.ok(["A","B"].includes(q.subject) && q.topic,q.id);
    assert.equal(q.subject === "B",Boolean(q.scenario),q.id);
  }
  for (const [subject,n] of [["a",22],["b",10]]) {
    for (let i = 1; i <= n; i++) assert.ok(Exam.bank.has(subject+i));
  }
});
test("all curated sources are unique, outside bundled history, and match the subject",() => {
  const {SG,Exam,adapted} = init();
  const sources = new Set();
  assert.equal(Exam.freshPast(SG.past()).length,adapted.length);
  for (const q of adapted) {
    const {year,number} = q.source;
    assert.ok(year >= 5 && year <= 7 && number >= 1 && number <= 15);
    assert.equal(q.subject,number <= 12 ? "A" : "B");
    sources.add(SG.sourceUrl(year,number));
  }
  assert.equal(sources.size,adapted.length);
  const oldURL = "https://www.sg-siken.com/kakomon/05_haru/q2.html";
  const row = {url:oldURL,result:"×",date:"2026/1/1",topic:"セキュリティ"};
  SG.save(SG.historyKey,[row,{...row,url:SG.sourceUrl(5,2)}]);
  assert.equal(Exam.freshPast(SG.past()).length,adapted.length-1);
  assert.ok(!Exam.available().some(q => q.id === "r5-2"));
  assert.ok(Exam.bank.has("r5-2")); // still available to a saved attempt
  assert.equal(SG.canonical(oldURL.replace("05_haru","05_yosou")),oldURL.replace("05_haru","05_yosou"));
});
test("bundled practice records preserve counts and only latest outstanding attempts",() => {
  const {SG,Exam,initial} = init();
  const rows = SG.past();
  assert.equal(initial.length,157);
  assert.equal(rows.length,157);
  assert.equal(SG.summarize(rows).answered,154);
  assert.equal(SG.summarize(rows).correct,118);
  assert.equal(SG.groups(rows,"date").at(-1).rate,"80.6%");
  assert.equal(SG.pending(rows).length,37);
  assert.equal(Exam.priorities(rows,[],new Set()).join(","),"セキュリティ,法務,システム監査");
});
test("quoted CSV fields, dates, alias deduplication, and later correction",() => {
  const {SG} = init();
  const link = SG.sourceUrl(7,13);
  const line = '\uFEFF正誤,中分類,出典,学習日\r\n×,"分野, ""例""",出典 '+link+',2026/1/8\r\n';
  const [row] = SG.parseCSV(line);
  assert.equal(row.topic,'分野, "例"');
  assert.ok(SG.validRow(row));
  assert.equal(SG.dateKey("2026/2/30"),"");
  const later = {...row,result:"○",date:"2026-02-02"};
  const records = SG.combine([later,row,{...row,url:link.replace("b13","q13"), date:"2026-01-08"}]);
  assert.equal(records.length,2);
  assert.equal(SG.pending(records).length,0);
  assert.ok(!SG.validRow({...row,url:"https://example.com/kakomon/01_aki/q1.html"}));
  assert.throws(() => SG.parseCSV("invalid,data"));
  assert.throws(() => SG.parseCSV(line+'"unfinished'));
});
test("only clean publisher question URLs can be stored",() => {
  const {Exam} = init();
  const url = Exam.firstLink;
  assert.equal(Exam.bookLink(url+"/?preview=1#ignore"),url);
  for (const value of [url.replace("https","http"),url.replace("jp/","jp.example.org/"),"javascript:alert(0)",Exam.bookRoot,url+"/more",url.replace("1605","abc"),url.replace("//","//user@")]) {
    assert.equal(Exam.bookLink(value),"");
  }
});
test("weak notes, mistakes and fresh questions affect focus selection",() => {
  const {SG,Exam} = init();
  const missed = new Set(["a23"]);
  const notes = [{result:"ok",topic:"事業継続"},{result:"unsure",topic:"メール対策"}];
  const domains = Exam.priorities(SG.past(),notes,missed);
  assert.equal(domains[0],"メール対策");
  const list = Exam.focusSet(domains,missed,{a23:8});
  assert.equal(list.filter(q => q.subject === "A").length,8);
  assert.equal(list.filter(q => q.subject === "B").length,2);
  assert.equal(new Set(list.map(q => q.id)).size,10);
  assert.ok(list.some(q => q.id === "a23"));
  assert.equal(list[0].topic,notes[1].topic);
});
test("mock is 48 + 12, has no repeats, resumes unmodified, rejects corrupt attempts",() => {
  const {Exam} = init();
  for (let i = 0; i < 100; i++) {
    const s = Exam.newMock(1000);
    assert.equal(s.deadline,7201000);
    assert.equal(s.entries.length,60);
    assert.equal(new Set(s.entries.map(e => e.id)).size,60);
    assert.equal(s.entries.filter(e => Exam.bank.get(e.id).subject === "B").length,12);
    assert.ok(Exam.validMock(JSON.parse(JSON.stringify(s))));
    s.entries[0] = s.entries[1];
    assert.ok(!Exam.validMock(s));
  }
  const s = Exam.newMock(1);
  s.entries[3].order = [0,1,2,2];
  assert.ok(!Exam.validMock(s));
  assert.equal(Exam.remaining(-2),"00:00:00");
  assert.equal(Exam.remaining(7199999),"02:00:00");
  assert.equal(Exam.remaining(1),"00:00:01");
});
test("shuffled picks grade by original option, unanswered and flags need review",() => {
  const {Exam} = init();
  const {entries} = Exam.newMock(5000);
  entries.forEach(e => {
    const q = Exam.bank.get(e.id);
    e.pick = e.order.find(n => q.options[n] === q.options[q.answer]);
  });
  assert.equal(Exam.score(entries).right,60);
  entries[0].flag = true;
  entries[1].pick = null;
  entries[2].pick = (entries[2].pick+1)%4;
  assert.equal(Exam.score(entries).right,58);
  assert.equal(Exam.score(entries).blank,1);
  assert.equal(entries.filter(Exam.needsReview).length,3);
});
test("page elements targeted by the scripts exist and have unique IDs",() => {
  for (const [page,script] of [["index.html","app.js"],["history.html","history.js"]]) {
    const html = read(page);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size,ids.length);
    for (const [,id] of read(script).matchAll(/\$\("([^"]+)"\)/g)) assert.ok(ids.includes(id),id);
    for (const [,file] of html.matchAll(/ src="([^"]+)"/g)) assert.ok(read(file).length > 0);
  }
});
test("two consecutive mock tests use disjoint sets if enough exercises exist",() => {
  const {Exam,SG,adapted} = init();
  const one = Exam.newMock(0);
  const old = new Set(one.entries.map(e => e.id));
  const two = Exam.newMock(500000,one.entries);
  assert.equal(two.entries.filter(e => old.has(e.id)).length,0);
  SG.save(SG.historyKey,adapted.map(q => ({date:"2026/1/1",result:"○",topic:q.topic,
    url:SG.sourceUrl(q.source.year,q.source.number)})));
  assert.equal(Exam.freshPast(SG.past()).length,0);
  const a = Exam.newMock(1);
  const b = Exam.newMock(2,a.entries);
  assert.ok(Exam.validMock(b));
  assert.equal(b.entries.filter(e => a.entries.some(first => first.id === e.id)).length,20);
});
test("exclude similar cross-year material when the other version was imported",() => {
  const {Exam,SG} = init();
  assert.ok(!Exam.freshPast([{url:SG.sourceUrl(5,12)}]).some(q => q.id === "r6-12"));
});
