// Lógica do ensaio, sem DOM. Funciona no navegador (window.Core) e no Node.
(function (root) {
  const squash = (s) => s.replace(/\s+/g, " ").trim();

  const spoken = (item) =>
    squash(item.segs.filter(([k]) => k === "say").map(([, t]) => t).join(" "));

  const directions = (item) => item.segs.filter(([k]) => k === "dir").map(([, t]) => t);

  // Agrupa palavras/pedaços em blocos de até `max` caracteres
  function pack(parts, max) {
    const out = [];
    for (const p of parts) {
      const last = out[out.length - 1];
      if (last !== undefined && last.length + 1 + p.length <= max) out[out.length - 1] = last + " " + p;
      else out.push(p);
    }
    return out;
  }

  function chunk(text, max = 180) {
    const clean = squash(text);
    if (!clean) return [];
    const sentences = clean.split(/(?<=[.!?…])\s+/);
    const pieces = sentences.flatMap((s) => {
      if (s.length <= max) return [s];
      return pack(s.split(/(?<=[,;])\s+/), max).flatMap((c) =>
        c.length <= max ? [c] : pack(c.split(" "), max));
    });
    return pack(pieces, max);
  }

  const lastWords = (text, n) => {
    const w = text.split(" ");
    return (w.length > n ? "…" : "") + w.slice(-n).join(" ");
  };

  const tail = (text, max = 220) => {
    if (text.length <= max) return text;
    const cut = text.slice(-max);
    return "…" + cut.slice(cut.indexOf(" ") + 1);
  };

  function trainingUnits(script, charId) {
    const units = [];
    let prev = null;
    for (const scene of script.scenes) {
      if (!scene.continues) prev = null; // cena que emenda na anterior mantém a deixa
      for (const item of scene.items) {
        if (item.type !== "line") continue;
        const text = spoken(item);
        if (!text) continue;
        if (item.who.includes(charId)) {
          const chunks = chunk(text);
          chunks.forEach((piece, k) => {
            let cueLabel = "Início da cena", cue = "";
            if (k > 0) { cueLabel = "Você"; cue = "…" + chunks[k - 1].split(" ").slice(-8).join(" "); }
            else if (prev && prev.who.length === 1 && prev.who[0] === charId) { cueLabel = "Você"; cue = lastWords(spoken(prev), 12); }
            else if (prev) { cueLabel = prev.label; cue = tail(spoken(prev)); }
            units.push({
              id: item.id + "." + k, scene: scene.n, cueLabel, cue, text: piece,
              dirs: k === 0 ? directions(item) : [], part: k + 1, parts: chunks.length,
              together: item.who.length > 1 ? item.label : "",
            });
          });
        }
        prev = item;
      }
    }
    return units;
  }

  // Ordem de estudo: a cena 0 (improviso) fica por último
  const studyOrder = (units) => [...units.filter((u) => u.scene > 0), ...units.filter((u) => u.scene === 0)];

  const initials = (text) =>
    text.replace(/(\p{L})(\p{L}*)/gu, (m, a, b) => a + "_".repeat(Math.min(b.length, 6)));

  const mastery = (units, box) =>
    units.length
      ? Math.round((100 * units.reduce((n, u) => n + Math.min(box[u.id] || 0, 2), 0)) / (2 * units.length))
      : 0;

  // result: 0 errei, 1 quase, 2 acertei
  function applyResult(queue, box, result) {
    const next = { ...box };
    if (!queue.length) return { queue: [], box: next };
    const [u, ...rest] = queue;
    if (result === 2) next[u.id] = Math.min((next[u.id] || 0) + 1, 2);
    else {
      next[u.id] = result === 1 ? Math.min(next[u.id] || 0, 1) : 0;
      rest.splice(result === 1 ? 6 : 3, 0, u);
    }
    return { queue: rest, box: next };
  }

  const Core = {
    spoken, directions, chunk, trainingUnits, studyOrder, initials, mastery, applyResult,
  };
  if (typeof module !== "undefined") module.exports = Core;
  else root.Core = Core;
})(typeof window !== "undefined" ? window : globalThis);
