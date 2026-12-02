"use strict";

const byId = (id) => document.getElementById(id);
const tabs = [...document.querySelectorAll("[data-mode]")];
const topic = byId("topic");
const heading = byId("question");
const quiz = byId("quiz");
const choices = byId("choices");
const feedback = byId("feedback");
const check = byId("check");
const next = byId("next");
const restart = byId("restart");
const storageKey = "sg-study:missed:v1";
let missed = new Set();
let mode = "A";
let queue = [];
let index = 0;
let correct = 0;
let answered = false;

try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
  if (Array.isArray(saved)) {
    missed = new Set(questions.filter((item) => saved.includes(item.id)).map((item) => item.id));
  }
} catch {
  // A damaged history can be replaced on the next answer.
}

function updateCount() {
  byId("review-count").textContent = missed.size + " 問";
}

function render(focus = false) {
  const item = queue[index];
  quiz.hidden = !item;
  restart.hidden = Boolean(item) || queue.length === 0;
  feedback.hidden = true;
  next.hidden = true;
  check.disabled = true;
  answered = false;
  const context = byId("context");
  context.hidden = !item?.scenario;
  context.textContent = item?.scenario || "";
  byId("position").textContent = item
    ? "科目" + item.subject + " · " + item.topic + " · " + (index + 1) + " / " + queue.length
    : "";
  heading.textContent = item?.prompt ?? (queue.length
    ? queue.length + " 問中 " + correct + " 問正解"
    : "復習する問題はありません");
  if (item) {
    choices.querySelectorAll(".choice").forEach((label) => label.remove());
    item.options.forEach((option, number) => {
      const label = document.createElement("label");
      label.className = "choice";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "answer";
      input.value = number;
      label.append(input, document.createTextNode(option));
      choices.append(label);
    });
  }
  if (focus) heading.focus();
}

function start(focus = false) {
  queue = questions.filter((item) => mode === "review"
    ? missed.has(item.id)
    : item.subject === mode && (!topic.value || item.topic === topic.value));
  index = 0;
  correct = 0;
  render(focus);
}

function selectMode(value, focus = false) {
  mode = value;
  tabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.mode === mode)));
  byId("filter-row").hidden = mode !== "A";
  topic.replaceChildren(new Option("すべて", ""));
  if (mode === "A") {
    const topics = new Set(questions.filter((item) => item.subject === "A").map((item) => item.topic));
    topics.forEach((name) => topic.add(new Option(name, name)));
  }
  start(focus);
}

tabs.forEach((tab) => tab.addEventListener("click", () => selectMode(tab.dataset.mode, tab.dataset.mode !== "A")));
topic.addEventListener("change", () => start());
restart.addEventListener("click", () => start(true));
choices.addEventListener("change", () => { check.disabled = answered; });
next.addEventListener("click", () => {
  index += 1;
  render(true);
});

quiz.addEventListener("submit", (event) => {
  event.preventDefault();
  if (answered) return;
  const selected = choices.querySelector("input:checked");
  if (!selected) return;

  const item = queue[index];
  const isCorrect = Number(selected.value) === item.answer;
  answered = true;
  if (isCorrect) {
    correct += 1;
    missed.delete(item.id);
  } else {
    missed.add(item.id);
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify([...missed]));
  } catch {
    byId("storage-note").hidden = false;
  }
  updateCount();
  choices.querySelectorAll("input").forEach((input) => { input.disabled = true; });
  check.disabled = true;
  feedback.dataset.result = isCorrect ? "correct" : "wrong";
  feedback.hidden = false;
  feedback.textContent = (isCorrect ? "正解" : "不正解 · 正解は「" + item.options[item.answer] + "」") + "\n" + item.explanation;
  next.hidden = false;
  next.textContent = index + 1 === queue.length ? "結果を見る" : "次の問題";
  next.focus();
});

updateCount();
selectMode("A");
