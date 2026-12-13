const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../app/core.js");
const SCRIPT = require("../app/data.js");

const line = (id, who, text) => ({ type: "line", id, who: [who], label: who, segs: [["say", text]] });
const mini = (items) => ({ scenes: [{ n: 1, items }] });

test("chunk não perde palavras e respeita o limite", () => {
  const text = "Uma frase curta. " + "palavra, ".repeat(60) + "fim! Outra? " + "x ".repeat(200);
  const parts = C.chunk(text, 80);
  assert.equal(parts.join(" "), text.replace(/\s+/g, " ").trim());
  assert.ok(parts.every((p) => p.length <= 80));
  assert.deepEqual(C.chunk("   "), []);
});

test("deixas: início, outra pessoa, a própria pessoa e fala dividida", () => {
  const long = Array.from({ length: 30 }, (_, i) => `frase número ${i}.`).join(" ");
  const u = C.trainingUnits(mini([
    line("c1-1", "a", "Abro a cena."),
    line("c1-2", "b", "Resposta do outro."),
    line("c1-3", "a", "Minha vez."),
    line("c1-4", "a", long),
  ]), "a");
  assert.equal(u[0].cueLabel, "Início da cena");
  assert.equal(u[1].cue, "Resposta do outro.");
  assert.equal(u[2].cueLabel, "Você");
  assert.equal(u[2].cue, "Minha vez.");
  assert.ok(u.length > 3);
  assert.equal(u[3].cueLabel, "Você");
  assert.equal(u[3].part, 2);
});

test("iniciais", () => {
  assert.equal(C.initials("O relógio!"), "O r______!");
});

test("applyResult não altera a entrada e reposiciona o erro", () => {
  const q = Array.from({ length: 10 }, (_, i) => ({ id: "u" + i }));
  const box = { u0: 1 };
  const wrong = C.applyResult(q, box, 0);
  assert.equal(wrong.queue[3].id, "u0");
  assert.equal(wrong.box.u0, 0);
  assert.equal(C.applyResult(q, box, 1).queue[6].id, "u0");
  const right = C.applyResult(q, box, 2);
  assert.equal(right.queue.length, 9);
  assert.equal(right.box.u0, 2);
  assert.deepEqual(box, { u0: 1 });
  assert.equal(q.length, 10);
  assert.equal(C.mastery(q.slice(0, 1), right.box), 100);
  assert.equal(C.mastery([], {}), 0);
});

test("roteiro real: cenas 0 a 10, sem nomes de participantes, ids únicos", () => {
  assert.deepEqual(SCRIPT.scenes.map((s) => s.n), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const povo = SCRIPT.scenes.flatMap((s) => s.items).filter((i) => i.type === "line" && i.who.join() === "povo");
  for (const i of povo) assert.match(i.label, /^Povo( \d)?$/, "povo sem nome próprio");
  const ids = SCRIPT.scenes.flatMap((s) => s.items).filter((i) => i.type === "line").map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of SCRIPT.characters) assert.ok(C.trainingUnits(SCRIPT, c.id).length, c.name + " sem falas");
});

test("falas coletivas: povo na abertura, irmãos junto depois", () => {
  const lines = SCRIPT.scenes.flatMap((s) => s.items).filter((i) => i.type === "line");
  const opening = lines.find((i) => C.spoken(i).startsWith("Um milhão"));
  assert.deepEqual(opening.who, ["povo"]);
  const mine = C.trainingUnits(SCRIPT, "axel");
  for (const text of ["Hã? Como assim?", "É Natal!", "Feliz Natal!"])
    assert.ok(mine.some((u) => u.text === text && u.together), text);
  assert.ok(!mine.some((u) => u.text.startsWith("Um milhão")));
});

test("cena 1 começa no Nossa, Zara, com a deixa do povo; cena 0 é estudada por último", () => {
  const mine = C.trainingUnits(SCRIPT, "axel");
  const first = mine.find((u) => u.scene === 1);
  assert.match(first.text, /^Nossa, Zara/);
  assert.equal(first.cue, "A gente nunca consegue água.");
  assert.equal(first.id, "c1-17.0");
  const order = C.studyOrder(mine);
  assert.equal(order[0].id, first.id);
  assert.equal(order.at(-1).scene, 0);
  assert.equal(order.length, mine.length);
});
