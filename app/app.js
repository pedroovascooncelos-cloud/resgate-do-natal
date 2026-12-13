(() => {
  const S = window.SCRIPT, C = window.Core;
  const CHURCH = "Igreja Presbiteriana Renovada de Maceió";
  const TARGET = new Date(2026, 11, 18); // sexta: peça decorada
  const app = document.getElementById("app");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- o que fica salvo no aparelho ----------
  const load = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem("rn1:" + key)) ?? fallback; } catch { return fallback; }
  };
  const store = (key, value) => {
    try { localStorage.setItem("rn1:" + key, JSON.stringify(value)); } catch { /* modo anônimo */ }
  };
  const prefs = { hands: false, pause: 1, ...load("prefs", {}) };
  const setPref = (k, v) => { prefs[k] = v; store("prefs", prefs); };

  const cache = {};
  const unitsOf = (id) => (cache[id] ??= C.trainingUnits(S, id));
  const boxOf = (id) => load("box:" + id, {});
  const charOf = (id) => S.characters.find((c) => c.id === id);

  // ---------- voz ----------
  let run = 0, timer = 0, lock = null, keys = {};

  function stop() {
    run++;
    clearTimeout(timer);
    try { speechSynthesis.cancel(); } catch { /* sem voz */ }
    lock?.release().catch(() => {});
    lock = null;
  }

  const wake = () => navigator.wakeLock?.request("screen").then((w) => (lock = w)).catch(() => {});

  // Lê em pedaços curtos; `done` dispara uma vez, mesmo se o áudio falhar
  function speak(text, done = () => {}) {
    const id = run, parts = C.chunk(text.replace(/\(.*?\)/g, ""), 160);
    try { speechSynthesis.cancel(); } catch { /* sem voz */ }
    const next = (i) => {
      if (id !== run) return;
      if (i >= parts.length) return done();
      let ended = false;
      const end = () => { if (!ended && id === run) { ended = true; clearTimeout(timer); next(i + 1); } };
      clearTimeout(timer);
      timer = setTimeout(end, 2500 + parts[i].length * 110);
      try {
        const u = new SpeechSynthesisUtterance(parts[i]);
        u.lang = "pt-BR";
        u.onend = u.onerror = end;
        speechSynthesis.speak(u);
      } catch { end(); }
    };
    next(0);
  }

  // ---------- peças de tela ----------
  const bar = (p) => `<div class="bar" role="img" aria-label="${p}% decorado"><i data-w="${p}"></i></div>`;
  const top = (href, label, right = "") => `<nav class="top"><a href="${href}">‹ ${label}</a><span class="soft">${right}</span></nav>`;
  const cueBlock = (u) => `<div class="block"><div class="who">Deixa · ${esc(u.cueLabel)}</div>
    <p class="line">${u.cue ? esc(u.cue) : "<em>Você abre a cena.</em>"}</p>
    ${u.part > 1 ? `<p class="act">Continuação (parte ${u.part} de ${u.parts})</p>` : ""}</div>`;
  const myHeader = (u) => `<div class="who">Sua fala${u.together ? ` · junto (${esc(u.together)})` : ""}</div>
    ${u.dirs.map((d) => `<p class="act">(${esc(d)})</p>`).join("")}`;

  function paint(html, actions = {}) {
    app.innerHTML = html;
    app.querySelectorAll("[data-w]").forEach((e) => (e.style.width = e.dataset.w + "%"));
    keys = actions;
    scrollTo(0, 0);
  }

  app.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (el) keys[el.dataset.act]?.(el.dataset.v);
  });

  // ---------- escolher o personagem ----------
  function pick() {
    const rows = S.characters.map((c) => {
      const p = C.mastery(unitsOf(c.id), boxOf(c.id));
      return `<a href="#/${c.id}"><b>${esc(c.name)}</b><span>${p ? p + "%" : ""}</span></a>`;
    }).join("");
    paint(`<header class="brand"><img src="logo.png" alt="Família Renovada"><h1>${esc(S.title)}</h1>
      <p class="soft">${CHURCH}</p></header>
      <h2>Quem é o seu personagem?</h2><nav class="list">${rows}</nav>
      <h2>Direção</h2><nav class="list"><a href="#/roteiro/0"><b>Roteiro completo</b><span>todas as cenas</span></a></nav>`);
  }

  // Meta do dia: divide o que falta pelos dias até sexta; fica fixa até virar o dia
  function dailyGoal(id) {
    const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.round((TARGET - today) / 864e5) + 1;
    if (days < 1 || days > 30) return [];
    const day = today.toDateString(), box = boxOf(id);
    let goal = load("goal2:" + id, null);
    if (!goal || goal.day !== day) {
      const weak = C.studyOrder(unitsOf(id)).filter((u) => (box[u.id] || 0) < 2);
      goal = { day, ids: weak.slice(0, Math.ceil(weak.length / days)).map((u) => u.id) };
      store("goal2:" + id, goal);
    }
    const ids = new Set(goal.ids);
    return C.studyOrder(unitsOf(id)).filter((u) => ids.has(u.id) && (box[u.id] || 0) < 2);
  }

  // ---------- tela do personagem ----------
  function home(id) {
    const units = unitsOf(id), box = boxOf(id), pct = C.mastery(units, box), today = dailyGoal(id);
    setPref("char", id);
    const msg = today.length
      ? `Hoje: ${today.length} ${today.length > 1 ? "trechos" : "trecho"}, para ter tudo decorado na sexta, dia 18.`
      : "Treine o que ainda está fraco.";
    const scenes = S.scenes.filter((s) => units.some((u) => u.scene === s.n));
    paint(`${top("#/escolher", "Trocar personagem")}
      <h1>${esc(charOf(id).name)}</h1><p>${msg}</p>
      ${bar(pct)}<p class="soft">${pct}% decorado · ${units.length} trechos</p>
      <div class="row"><a class="btn primary" href="#/${id}/treino/${today.length ? "meta" : "falta"}">${today.length ? "Treinar a meta de hoje" : "Treinar o que falta"}</a></div>
      <div class="row"><a class="btn" href="#/${id}/treino/tudo">Passar a peça inteira</a></div>
      <div class="row"><button class="${prefs.hands ? "suggested" : ""}" data-act="hands">Mãos livres: ${prefs.hands ? "ligado" : "desligado"}</button>
        ${prefs.hands ? `<button data-act="pause">Tempo: ${prefs.pause < 1 ? "curto" : prefs.pause > 1 ? "longo" : "normal"}</button>` : ""}</div>
      <p class="soft">Com mãos livres, o celular lê a deixa, espera você falar, lê a sua fala e segue sozinho.</p>
      <h2>Suas cenas</h2>
      <nav class="list">${scenes.map((s) => `<a href="#/${id}/treino/${s.n}"><b>${s.n}. ${esc(s.title)}</b><span>${C.mastery(units.filter((u) => u.scene === s.n), box)}%</span></a>`).join("")}</nav>
      <p class="soft">Fale em voz alta antes de tocar em “Ver fala”. Marque “Acertei” só se saiu sem olhar. Cada fala precisa de 2 acertos.</p>
      <div class="row"><a class="btn quiet" href="#/${id}/roteiro/${scenes[0]?.n ?? 1}">Ler o roteiro</a></div>`, {
      hands: () => { setPref("hands", !prefs.hands); home(id); },
      pause: () => { setPref("pause", prefs.pause === 1 ? 1.6 : prefs.pause > 1 ? 0.6 : 1); home(id); },
    });
  }

  // ---------- treino: ver a deixa, falar, conferir ----------
  function training(id, which) {
    const units = unitsOf(id);
    let box = boxOf(id);
    const weak = C.studyOrder(units).filter((u) => (box[u.id] || 0) < 2);
    const list = which === "meta" ? dailyGoal(id)
      : which === "falta" ? (weak.length ? weak : units)
      : which === "tudo" ? units
      : units.filter((u) => u.scene === +which);
    if (!list.length) return home(id);
    const title = which === "meta" ? "Meta" : which === "tudo" ? "Peça inteira" : which === "falta" ? "Revisão" : `Cena ${which}`;
    if (prefs.hands) { wake(); return auto(id, title, list, 0); }

    let queue = [...list], shown = false, hint = false;
    const total = queue.length;

    function card() {
      const u = queue[0];
      if (!u) {
        paint(`<h1>Rodada feita.</h1><p class="soft">${C.mastery(units, box)}% das suas falas decoradas.</p>
          <div class="row"><a class="btn primary" href="#/${id}">Voltar</a></div>`);
        return;
      }
      paint(`${top("#/" + id, "Início", `${title} · faltam ${queue.length} de ${total}`)}
        ${cueBlock(u)}
        <div class="block mine">${myHeader(u)}
          ${shown ? `<p class="line">${esc(u.text)}</p>` : hint ? `<p class="hint">${esc(C.initials(u.text))}</p>` : `<p class="soft">Fale em voz alta…</p>`}</div>
        ${shown
          ? `<div class="row"><button class="no" data-act="grade" data-v="0">Errei</button><button class="mid" data-act="grade" data-v="1">Quase</button><button class="ok" data-act="grade" data-v="2">Acertei</button></div>`
          : `<div class="row"><button class="primary" data-act="show">Ver fala</button></div>
             <div class="row"><button data-act="hint">Dica (iniciais)</button><button data-act="cue">Ouvir deixa</button></div>`}`, {
        show: () => { shown = true; card(); },
        hint: () => { hint = true; card(); },
        cue: () => speak(u.cue),
        grade: (v) => {
          stop();
          ({ queue, box } = C.applyResult(queue, box, +v));
          store("box:" + id, box);
          shown = hint = false;
          card();
        },
      });
    }
    card();
  }

  // ---------- mãos livres ----------
  function auto(id, title, list, i) {
    clearTimeout(timer);
    const u = list[i], turn = ++run;
    const jump = (k) => { stop(); wake(); auto(id, title, list, (k + list.length) % list.length); };
    const draw = (status, answer) => paint(`${top("#/" + id, "Parar", `${title} · ${i + 1} de ${list.length}`)}
      ${cueBlock(u)}
      <div class="block mine">${myHeader(u)}<p><b>${status}</b></p>${answer ? `<p class="line">${esc(u.text)}</p>` : ""}</div>
      <div class="row"><button data-act="prev">Voltar</button><button data-act="next">Pular</button></div>`,
      { prev: () => jump(i - 1), next: () => jump(i + 1) });

    draw("Ouça a deixa");
    speak(u.cue, () => {
      draw("Sua vez. Fale agora.");
      timer = setTimeout(() => {
        if (turn !== run) return;
        draw("Confira", true);
        speak(u.text, () => { timer = setTimeout(() => jump(i + 1), 1200); });
      }, (2000 + u.text.length * 75) * prefs.pause);
    });
  }

  // ---------- roteiro ----------
  // sem `id` é a visão da direção: mesmo roteiro, sem personagem destacado
  function reading(id, n) {
    const scene = S.scenes.find((s) => s.n === n) ?? S.scenes[0];
    const base = id ? `#/${id}/roteiro` : "#/roteiro";
    const next = S.scenes[S.scenes.indexOf(scene) + 1];
    const lines = [];
    const body = scene.items.map((it) => {
      if (it.type === "dir") return `<p class="act">(${esc(it.text)})</p>`;
      if (it.type === "music") return `<p class="music">Música: ${esc(it.text.replace(/^(Fundo Musical|Ministério de Louvor|Coral):?\s*/, "") || "fundo")}</p>`;
      if (it.type === "lyrics") return `<div class="lyrics">${it.lines.map(esc).join("\n")}</div>`;
      const text = it.segs.map(([k, t]) => (k === "dir" ? `<span class="act">(${esc(t)})</span>` : esc(t))).join(" ");
      lines.push(it);
      return `<div class="say ${it.who.includes(id) ? "mine" : ""}" data-act="say" data-v="${lines.length - 1}"><div class="who">${esc(it.label)}</div><p>${text}</p></div>`;
    }).join("");
    paint(`${top(id ? "#/" + id : "#/escolher", "Início", "toque numa fala para ouvir")}
      <div class="chips">${S.scenes.map((s) => `<a href="${base}/${s.n}" ${s.n === scene.n ? 'aria-current="page"' : ""}>${s.n}</a>`).join("")}</div>
      <h2>Cena ${scene.n}: ${esc(scene.title)}</h2><div class="script">${body}</div>
      ${next ? `<div class="row"><a class="btn" href="${base}/${next.n}">Próxima cena</a></div>` : ""}`, {
      say: (k) => { stop(); speak(C.spoken(lines[+k])); },
    });
  }

  // ---------- rotas ----------
  function route() {
    stop();
    const [id, view, arg] = location.hash.replace(/^#\/?/, "").split("/");
    if (id === "roteiro") return reading(null, +view);
    const who = charOf(id) ? id : !id && charOf(prefs.char) ? prefs.char : null;
    if (!who) return pick();
    if (view === "treino") return training(who, arg);
    if (view === "roteiro") return reading(who, +arg);
    home(who);
  }

  addEventListener("hashchange", route);
  route();

  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
