(() => {
  "use strict";

  /* ---------- helpers ---------- */
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const byId = (id) => CONCEPTS.find((c) => c.id === id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  const store = {
    get(key, def) {
      try {
        const v = localStorage.getItem("hx_" + key);
        return v === null ? def : JSON.parse(v);
      } catch (e) { return def; }
    },
    set(key, val) {
      try { localStorage.setItem("hx_" + key, JSON.stringify(val)); } catch (e) { /* storage blocked */ }
    }
  };

  /* ---------- sound (Web Audio, no files) ---------- */
  let audioCtx = null;
  function ctx() {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }

  function quack(delay = 0, pitch = 1) {
    const ac = ctx();
    if (!ac) return;
    const t = ac.currentTime + delay;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    out.gain.exponentialRampToValueAtTime(0.25, t + 0.12);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(1300 * pitch, t);
    filter.frequency.exponentialRampToValueAtTime(800 * pitch, t + 0.25);

    [0, 7].forEach((detune) => {
      const o = ac.createOscillator();
      o.type = "sawtooth";
      o.detune.value = detune * 10;
      o.frequency.setValueAtTime(330 * pitch, t);
      o.frequency.exponentialRampToValueAtTime(260 * pitch, t + 0.08);
      o.frequency.exponentialRampToValueAtTime(190 * pitch, t + 0.28);
      o.connect(filter);
      o.start(t);
      o.stop(t + 0.3);
    });
    filter.connect(out);
    out.connect(ac.destination);
  }

  function blip(freq, delay = 0, dur = 0.12, type = "triangle", vol = 0.2) {
    const ac = ctx();
    if (!ac) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    good() { blip(660, 0); blip(990, 0.08); },
    bad() { blip(220, 0, 0.2, "square", 0.08); },
    win() { [523, 659, 784, 1047].forEach((f, i) => blip(f, i * 0.1, 0.18)); },
    flip() { blip(500, 0, 0.05, "sine", 0.08); }
  };

  /* ---------- confetti ---------- */
  const fx = $("#fx");
  function confetti(n = 60) {
    const colors = ["#f472b6", "#facc15", "#22d3ee", "#a855f7", "#22c55e", "#fb923c"];
    for (let i = 0; i < n; i++) {
      const el = document.createElement("div");
      el.className = "confetti";
      el.style.left = Math.random() * 100 + "vw";
      el.style.background = colors[i % colors.length];
      el.style.animationDuration = 1.8 + Math.random() * 2 + "s";
      el.style.animationDelay = Math.random() * 0.6 + "s";
      el.style.setProperty("--rot", (Math.random() * 720 - 360) + "deg");
      fx.appendChild(el);
      setTimeout(() => el.remove(), 4500);
    }
  }

  /* ---------- router ---------- */
  const screens = ["home", "cards", "quiz", "match", "who", "exam", "summary"];
  const inits = {};
  function route() {
    const name = (location.hash || "#home").slice(1);
    const target = screens.includes(name) ? name : "home";
    $$(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + target));
    $("#backBtn").classList.toggle("hidden", target === "home");
    window.scrollTo(0, 0);
    if (inits[target]) inits[target]();
  }
  window.addEventListener("hashchange", route);
  $("#backBtn").addEventListener("click", () => { location.hash = "#home"; });

  /* ---------- home ---------- */
  inits.home = () => {
    const quizBest = store.get("quizBest", 0);
    const whoBest = store.get("whoBest", 0);
    const m5 = store.get("matchBest5", null);
    const examBest = store.get("examBest", null);
    const known = store.get("cardsRounds", 0);
    const parts = [];
    if (quizBest) parts.push(`🧠 שיא בחידון: <b>${quizBest}</b>`);
    if (whoBest) parts.push(`🕵️ שיא "מי אני": <b>${whoBest}</b>`);
    if (m5) parts.push(`⏱️ התאמה הכי מהירה: <b>${m5.toFixed(1)}ש'</b>`);
    if (examBest !== null) parts.push(`📝 מבחן הכי טוב: <b>${examBest}%</b>`);
    if (known) parts.push(`🃏 סבבי כרטיסיות: <b>${known}</b>`);
    $("#homeStats").innerHTML = parts.length
      ? parts.map((p) => `<span class="stat">${p}</span>`).join("")
      : `<span class="stat">בחרו משחק והתחילו לצבור שיאים 🚀</span>`;
  };

  /* ---------- flashcards ---------- */
  const cards = { deck: [], known: 0, misses: 0, busy: false };
  const flipCard = $("#flipCard");

  function cardsStart() {
    cards.deck = shuffle(CONCEPTS.map((c) => c.id));
    cards.known = 0;
    cards.misses = 0;
    $("#cardsDone").classList.add("hidden");
    $("#flipWrap").classList.remove("hidden");
    $("#cardsBtns").classList.remove("hidden");
    cardsRender();
  }
  function resetCardPose() {
    flipCard.style.transition = "none";
    flipCard.classList.remove("flipped", "swipe-good", "swipe-bad");
    void flipCard.offsetWidth;
    flipCard.style.transition = "";
  }
  function cardsRender() {
    resetCardPose();
    const total = CONCEPTS.length;
    $("#cardsBar").style.width = (cards.known / total) * 100 + "%";
    if (!cards.deck.length) {
      $("#flipWrap").classList.add("hidden");
      $("#cardsBtns").classList.add("hidden");
      $("#cardsDone").classList.remove("hidden");
      $("#cardsInfo").textContent = "";
      $("#cardsDoneText").textContent = cards.misses === 0
        ? "ידעת הכול בפעם הראשונה! אלוף/ה 🔥"
        : `היו ${cards.misses} פעמים של "לא ידעתי" — אבל בסוף ידעת הכול 💪`;
      store.set("cardsRounds", store.get("cardsRounds", 0) + 1);
      sfx.win(); confetti();
      return;
    }
    const c = byId(cards.deck[0]);
    $("#cardsInfo").textContent = `ידעת ${cards.known} מתוך ${total} · נשארו ${cards.deck.length} בחפיסה`;
    $("#fcEmoji").textContent = c.emoji;
    $("#fcName").textContent = c.name;
    $("#fcName2").textContent = c.emoji + " " + c.name;
    $("#fcPoints").innerHTML = c.keyPoints.map((p) => `<li>${esc(p)}</li>`).join("");
  }
  function cardsAnswer(knew) {
    if (cards.busy || !cards.deck.length) return;
    cards.busy = true;
    if (!flipCard.classList.contains("flipped")) flipCard.classList.add("flipped");
    flipCard.classList.add(knew ? "swipe-good" : "swipe-bad");
    knew ? sfx.good() : sfx.bad();
    setTimeout(() => {
      const id = cards.deck.shift();
      if (knew) cards.known++;
      else { cards.misses++; cards.deck.push(id); }
      cards.busy = false;
      cardsRender();
    }, 360);
  }
  flipCard.addEventListener("click", () => { if (!cards.busy) { flipCard.classList.toggle("flipped"); sfx.flip(); } });
  flipCard.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flipCard.click(); } });
  $("#know").addEventListener("click", () => cardsAnswer(true));
  $("#dontKnow").addEventListener("click", () => cardsAnswer(false));
  $("#cardsRestart").addEventListener("click", cardsStart);
  inits.cards = cardsStart;

  /* ---------- quiz ---------- */
  const QUIZ_LEN = 15;
  const quiz = { list: [], i: 0, score: 0, streak: 0, bestStreak: 0, correct: 0, locked: false };

  function quizStart() {
    quiz.list = shuffle(QUIZ).slice(0, QUIZ_LEN);
    quiz.i = 0; quiz.score = 0; quiz.streak = 0; quiz.bestStreak = 0; quiz.correct = 0;
    $("#quizDone").classList.add("hidden");
    $("#qCard").classList.remove("hidden");
    $("#qBest").textContent = store.get("quizBest", 0);
    quizRender();
  }
  function quizHud() {
    $("#qScore").textContent = quiz.score;
    $("#qStreak").textContent = quiz.streak;
    const pill = $("#qStreakPill");
    pill.classList.toggle("hot", quiz.streak >= 3);
  }
  function quizRender() {
    quiz.locked = false;
    quizHud();
    const q = quiz.list[quiz.i];
    $("#quizBar").style.width = (quiz.i / quiz.list.length) * 100 + "%";
    $("#qCount").textContent = `שאלה ${quiz.i + 1} מתוך ${quiz.list.length} · ${byId(q.c).emoji} ${byId(q.c).name}`;
    $("#qText").textContent = q.q;
    const opts = shuffle(q.o.map((t, idx) => ({ t, ok: idx === 0 })));
    const box = $("#qOptions");
    box.innerHTML = "";
    opts.forEach((o) => {
      const b = document.createElement("button");
      b.className = "opt";
      b.textContent = o.t;
      b.dataset.ok = o.ok ? "1" : "0";
      b.addEventListener("click", () => quizAnswer(b));
      box.appendChild(b);
    });
    $("#qFeedback").className = "feedback hidden";
    $("#qNext").classList.add("hidden");
  }
  function quizAnswer(btn) {
    if (quiz.locked) return;
    quiz.locked = true;
    const q = quiz.list[quiz.i];
    const ok = btn.dataset.ok === "1";
    $$(".opt", $("#qOptions")).forEach((b) => {
      b.disabled = true;
      if (b.dataset.ok === "1") b.classList.add("correct");
    });
    const fb = $("#qFeedback");
    if (ok) {
      quiz.streak++;
      quiz.correct++;
      quiz.bestStreak = Math.max(quiz.bestStreak, quiz.streak);
      const pts = 10 + Math.min(quiz.streak - 1, 10) * 2;
      quiz.score += pts;
      const cheers = ["מעולה!", "בול!", "יש!", "אש 🔥", "גאון/ית!", "נכון!"];
      fb.className = "feedback good";
      fb.innerHTML = `✅ <b>${cheers[Math.floor(Math.random() * cheers.length)]}</b> +${pts}${quiz.streak >= 3 ? ` (רצף ${quiz.streak}!)` : ""}<br>${esc(q.e)}`;
      sfx.good();
      if (quiz.streak === 10) setTimeout(() => pizzaParty(true), 500);
    } else {
      btn.classList.add("wrong");
      quiz.streak = 0;
      fb.className = "feedback bad";
      fb.innerHTML = `❌ <b>לא הפעם.</b><br>${esc(q.e)}`;
      sfx.bad();
    }
    quizHud();
    if (quiz.streak >= 3) { const p = $("#qStreakPill"); p.classList.remove("hot"); void p.offsetWidth; p.classList.add("hot"); }
    const next = $("#qNext");
    next.textContent = quiz.i + 1 < quiz.list.length ? "השאלה הבאה ←" : "לתוצאות 🏁";
    next.classList.remove("hidden");
  }
  function quizNext() {
    quiz.i++;
    if (quiz.i < quiz.list.length) { quizRender(); return; }
    $("#quizBar").style.width = "100%";
    $("#qCard").classList.add("hidden");
    $("#quizDone").classList.remove("hidden");
    const best = store.get("quizBest", 0);
    const isRecord = quiz.score > best;
    if (isRecord) store.set("quizBest", quiz.score);
    $("#qBest").textContent = Math.max(best, quiz.score);
    const pct = quiz.correct / quiz.list.length;
    $("#quizDoneEmoji").textContent = pct >= 0.9 ? "🏆" : pct >= 0.6 ? "🎉" : "💪";
    $("#quizDoneTitle").textContent = `${quiz.score} נקודות${isRecord ? " — שיא חדש! 🥳" : ""}`;
    $("#quizDoneText").textContent = `ענית נכון על ${quiz.correct} מתוך ${quiz.list.length} · הרצף הכי ארוך: ${quiz.bestStreak}`;
    sfx.win();
    if (pct >= 0.6) confetti();
  }
  $("#qNext").addEventListener("click", quizNext);
  $("#quizRestart").addEventListener("click", quizStart);
  inits.quiz = quizStart;

  /* ---------- match ---------- */
  const match = { pairs: 5, done: 0, start: 0, penalty: 0, timer: null, sel: null };

  function matchBestsText() {
    const b5 = store.get("matchBest5", null);
    const b10 = store.get("matchBest10", null);
    const t = [];
    if (b5) t.push(`🏅 שיא 5 זוגות: ${b5.toFixed(1)} שניות`);
    if (b10) t.push(`🏅 שיא 10 זוגות: ${b10.toFixed(1)} שניות`);
    $("#matchBests").textContent = t.join(" · ");
  }
  function matchIntro() {
    stopMatchTimer();
    $("#matchStart").classList.remove("hidden");
    $("#matchGame").classList.add("hidden");
    $("#matchDone").classList.add("hidden");
    matchBestsText();
  }
  function stopMatchTimer() { if (match.timer) { clearInterval(match.timer); match.timer = null; } }
  function matchElapsed() { return (performance.now() - match.start) / 1000 + match.penalty; }
  function matchStart(n) {
    match.pairs = n; match.done = 0; match.penalty = 0; match.sel = null;
    const chosen = shuffle(CONCEPTS).slice(0, n);
    const left = $("#mLeft"), right = $("#mRight");
    left.innerHTML = ""; right.innerHTML = "";
    shuffle(chosen).forEach((c) => left.appendChild(matchItem(c.name, c.id, "term")));
    shuffle(chosen).forEach((c) => right.appendChild(matchItem(c.short, c.id, "def")));
    $("#mTotal").textContent = n;
    $("#mDone").textContent = 0;
    $("#matchStart").classList.add("hidden");
    $("#matchDone").classList.add("hidden");
    $("#matchGame").classList.remove("hidden");
    match.start = performance.now();
    stopMatchTimer();
    match.timer = setInterval(() => { $("#mTime").textContent = matchElapsed().toFixed(1); }, 100);
  }
  function matchItem(text, id, kind) {
    const b = document.createElement("button");
    b.className = "m-item " + kind;
    b.textContent = text;
    b.dataset.id = id;
    b.dataset.kind = kind;
    b.addEventListener("click", () => matchTap(b));
    return b;
  }
  function matchTap(b) {
    if (b.classList.contains("ok")) return;
    if (!match.sel) { match.sel = b; b.classList.add("sel"); blip(600, 0, 0.05, "sine", 0.08); return; }
    if (match.sel === b) { b.classList.remove("sel"); match.sel = null; return; }
    if (match.sel.dataset.kind === b.dataset.kind) {
      match.sel.classList.remove("sel"); match.sel = b; b.classList.add("sel"); return;
    }
    const a = match.sel;
    a.classList.remove("sel");
    match.sel = null;
    if (a.dataset.id === b.dataset.id) {
      a.classList.add("ok"); b.classList.add("ok");
      match.done++;
      $("#mDone").textContent = match.done;
      sfx.good();
      if (match.done === match.pairs) matchFinish();
    } else {
      match.penalty += 3;
      [a, b].forEach((x) => { x.classList.add("no"); setTimeout(() => x.classList.remove("no"), 400); });
      const t = $(".timer"); t.classList.add("penalty"); setTimeout(() => t.classList.remove("penalty"), 500);
      sfx.bad();
    }
  }
  function matchFinish() {
    stopMatchTimer();
    const time = matchElapsed();
    $("#mTime").textContent = time.toFixed(1);
    const key = "matchBest" + match.pairs;
    const best = store.get(key, null);
    const isRecord = best === null || time < best;
    if (isRecord) store.set(key, time);
    setTimeout(() => {
      $("#matchGame").classList.add("hidden");
      $("#matchDone").classList.remove("hidden");
      $("#matchDoneTitle").textContent = `${time.toFixed(1)} שניות${isRecord ? " — שיא חדש! 🥳" : ""}`;
      $("#matchDoneText").textContent = (match.penalty ? `כולל ${match.penalty} שניות עונש על טעויות. ` : "בלי אף טעות! 🔥 ") +
        (!isRecord ? `השיא שלך: ${best.toFixed(1)} שניות` : "");
      sfx.win(); confetti(40);
    }, 450);
  }
  $$("#matchStart [data-pairs]").forEach((b) => b.addEventListener("click", () => matchStart(+b.dataset.pairs)));
  $("#matchRestart").addEventListener("click", matchIntro);
  inits.match = matchIntro;
  window.addEventListener("hashchange", () => { if (location.hash !== "#match") stopMatchTimer(); });

  /* ---------- who am I ---------- */
  const WORTH = [100, 75, 50, 25];
  const who = { order: [], round: 0, clue: 0, score: 0, locked: false };

  function whoStart() {
    who.order = shuffle(CONCEPTS.map((c) => c.id)).slice(0, 5);
    who.round = 0; who.score = 0;
    $("#whoDone").classList.add("hidden");
    $("#whoCard").classList.remove("hidden");
    $("#wBest").textContent = store.get("whoBest", 0);
    whoRender();
  }
  function whoRender() {
    who.clue = 0; who.locked = false;
    $("#wScore").textContent = who.score;
    $("#wRound").textContent = who.round + 1;
    $("#clues").innerHTML = "";
    $("#wFeedback").className = "feedback hidden";
    $("#wNext").classList.add("hidden");
    $("#moreClue").classList.remove("hidden");
    const grid = $("#guessGrid");
    grid.innerHTML = "";
    CONCEPTS.forEach((c) => {
      const b = document.createElement("button");
      b.className = "opt";
      b.textContent = c.emoji + " " + c.name;
      b.dataset.id = c.id;
      b.addEventListener("click", () => whoGuess(b));
      grid.appendChild(b);
    });
    whoShowClue();
  }
  function whoShowClue() {
    const c = byId(who.order[who.round]);
    const li = document.createElement("li");
    li.innerHTML = `<span class="n">רמז ${who.clue + 1}:</span>${esc(c.clues[who.clue])}`;
    $("#clues").appendChild(li);
    $("#whoWorth").textContent = `🎯 ניחוש נכון עכשיו = ${WORTH[who.clue]} נקודות`;
    $("#moreClue").classList.toggle("hidden", who.clue >= c.clues.length - 1);
  }
  function whoMore() {
    const c = byId(who.order[who.round]);
    if (who.locked || who.clue >= c.clues.length - 1) return;
    who.clue++;
    whoShowClue();
    blip(500, 0, 0.06, "sine", 0.1);
  }
  function whoEndRound(won) {
    who.locked = true;
    const c = byId(who.order[who.round]);
    $$("#guessGrid .opt").forEach((b) => {
      b.disabled = true;
      if (+b.dataset.id === c.id) b.classList.add("correct");
    });
    $("#moreClue").classList.add("hidden");
    const fb = $("#wFeedback");
    if (won) {
      const pts = WORTH[who.clue];
      who.score += pts;
      fb.className = "feedback good";
      fb.innerHTML = `✅ נכון! זה <b>${esc(c.name)}</b> · +${pts} נקודות${who.clue === 0 ? " — ברמז הראשון! 🤯" : ""}`;
      sfx.good();
    } else {
      fb.className = "feedback bad";
      fb.innerHTML = `❌ נגמרו הרמזים. התשובה: <b>${esc(c.name)}</b><br>${esc(c.short)}`;
      sfx.bad();
    }
    $("#wScore").textContent = who.score;
    const next = $("#wNext");
    next.textContent = who.round < 4 ? "המושג הבא ←" : "לתוצאות 🏁";
    next.classList.remove("hidden");
  }
  function whoGuess(b) {
    if (who.locked || b.disabled) return;
    const c = byId(who.order[who.round]);
    if (+b.dataset.id === c.id) { whoEndRound(true); return; }
    b.disabled = true;
    b.classList.add("wrong");
    sfx.bad();
    if (who.clue < c.clues.length - 1) { who.clue++; whoShowClue(); }
    else whoEndRound(false);
  }
  function whoNext() {
    who.round++;
    if (who.round < 5) { whoRender(); return; }
    $("#whoCard").classList.add("hidden");
    $("#whoDone").classList.remove("hidden");
    const best = store.get("whoBest", 0);
    const isRecord = who.score > best;
    if (isRecord) store.set("whoBest", who.score);
    $("#wBest").textContent = Math.max(best, who.score);
    $("#whoDoneTitle").textContent = `${who.score} נקודות מתוך 500${isRecord ? " — שיא חדש! 🥳" : ""}`;
    $("#whoDoneText").textContent = who.score >= 400 ? "בלש/ית היסטוריה מקצועי/ת 🕵️‍♀️" : who.score >= 250 ? "יפה מאוד! עוד קצת תרגול ואת/ה שם" : "כדאי לעבור על הכרטיסיות ולנסות שוב 💪";
    sfx.win();
    if (who.score >= 250) confetti();
  }
  $("#moreClue").addEventListener("click", whoMore);
  $("#wNext").addEventListener("click", whoNext);
  $("#whoRestart").addEventListener("click", whoStart);
  inits.who = whoStart;

  /* ---------- exam simulation ---------- */
  const exam = { drawn: [], picked: [] };
  let examStarted = false;

  function examStart() {
    exam.drawn = shuffle(CONCEPTS.map((c) => c.id)).slice(0, 8);
    exam.picked = [];
    $("#examPick").classList.remove("hidden");
    $("#examWrite").classList.add("hidden");
    $("#examReview").classList.add("hidden");
    const grid = $("#pickGrid");
    grid.innerHTML = "";
    exam.drawn.forEach((id) => {
      const c = byId(id);
      const b = document.createElement("button");
      b.className = "pick";
      b.innerHTML = `<span class="pe">${c.emoji}</span>${esc(c.name)}`;
      b.addEventListener("click", () => {
        const i = exam.picked.indexOf(id);
        if (i >= 0) { exam.picked.splice(i, 1); b.classList.remove("on"); }
        else if (exam.picked.length < 5) { exam.picked.push(id); b.classList.add("on"); blip(700, 0, 0.05, "sine", 0.08); }
        else { b.animate([{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "none" }], { duration: 250 }); }
        examPickCount();
      });
      grid.appendChild(b);
    });
    examPickCount();
    examStarted = true;
  }
  function examPickCount() {
    $("#pickCount").textContent = `נבחרו ${exam.picked.length}/5`;
    $("#startWriting").disabled = exam.picked.length !== 5;
  }
  function examWrite() {
    const box = $("#answersBox");
    box.innerHTML = "";
    exam.picked.forEach((id, n) => {
      const c = byId(id);
      const d = document.createElement("div");
      d.className = "answer-block";
      d.innerHTML = `<h4>${n + 1}. ${c.emoji} ${esc(c.name)}</h4><textarea data-id="${id}" placeholder="כתבו כאן 2-3 שורות עם המידע הכי חשוב..."></textarea>`;
      box.appendChild(d);
    });
    $("#examPick").classList.add("hidden");
    $("#examWrite").classList.remove("hidden");
    window.scrollTo(0, 0);
  }
  function examSubmit() {
    const answers = {};
    $$("#answersBox textarea").forEach((t) => { answers[t.dataset.id] = t.value.trim(); });
    const empty = Object.values(answers).filter((v) => !v).length;
    if (empty && !confirm(`יש ${empty} תשובות ריקות. להגיש בכל זאת?`)) return;
    const box = $("#reviewBox");
    box.innerHTML = "";
    exam.picked.forEach((id, n) => {
      const c = byId(id);
      const d = document.createElement("div");
      d.className = "answer-block";
      d.innerHTML = `
        <h4>${n + 1}. ${c.emoji} ${esc(c.name)}</h4>
        <span class="label">✍️ מה שכתבת:</span>
        <div class="my-ans">${answers[id] ? esc(answers[id]) : "<i>(ריק)</i>"}</div>
        <span class="label">✅ תשובה לדוגמה:</span>
        <div class="model-ans">${esc(c.model)}</div>
        <span class="label">📋 נקודות מפתח — סמנו מה שכתבת:</span>
        ${c.keyPoints.map((p) => `<label class="check-item"><input type="checkbox">${esc(p)}</label>`).join("")}`;
      box.appendChild(d);
    });
    $$("#reviewBox input").forEach((i) => i.addEventListener("change", examScore));
    $("#examWrite").classList.add("hidden");
    $("#examReview").classList.remove("hidden");
    window.scrollTo(0, 0);
    examScore();
  }
  function examScore() {
    const all = $$("#reviewBox input");
    const got = all.filter((i) => i.checked).length;
    const pct = Math.round((got / all.length) * 100);
    const msg = pct >= 85 ? "מוכנים למבחן! 🏆" : pct >= 60 ? "כמעט שם 💪" : "עוד קצת חזרה ותטוסו 🚀";
    $("#examScore").innerHTML = `סימנת ${got}/${all.length} נקודות מפתח · ${pct}%<br><small>${msg}</small>`;
    const best = store.get("examBest", null);
    if (best === null || pct > best) store.set("examBest", pct);
  }
  $("#startWriting").addEventListener("click", examWrite);
  $("#reroll").addEventListener("click", examStart);
  $("#submitExam").addEventListener("click", examSubmit);
  $("#examAgain").addEventListener("click", examStart);
  // לא מאפסים מבחן באמצע כתיבה אם יוצאים וחוזרים
  inits.exam = () => {
    if (!examStarted || !$("#examReview").classList.contains("hidden")) examStart();
  };

  /* ---------- summary ---------- */
  $("#summaryList").innerHTML = CONCEPTS.map((c) => `
    <article class="sum-card">
      <h3>${c.emoji} ${esc(c.name)}</h3>
      <p>${esc(c.text)}</p>
      <ul>${c.keyPoints.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
    </article>`).join("");

  /* ---------- visit counter (shared, via free hit-counter API) ---------- */
  const COUNTER_URL = "https://abacus.jasoncameron.dev/hit/uri0908-history-exam-prep/visits";
  async function loadVisits() {
    try {
      if (!window.fetch) return;
      const ctrl = window.AbortController ? new AbortController() : null;
      const timeout = setTimeout(() => ctrl && ctrl.abort(), 6000);
      const res = await fetch(COUNTER_URL, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
      clearTimeout(timeout);
      if (!res.ok) return;
      const data = await res.json();
      const n = typeof data.value === "number" ? data.value : data.count;
      if (typeof n !== "number" || !isFinite(n)) return;
      $("#visitsNum").textContent = n.toLocaleString("he-IL");
      $("#visits").classList.remove("hidden");
    } catch (e) { /* השירות לא זמין — האתר ממשיך כרגיל */ }
  }
  loadVisits();

  /* ================= 🥚 easter eggs ================= */
  const DUCK_SVG = `<svg viewBox="0 0 64 56" xmlns="http://www.w3.org/2000/svg"><path d="M5 31c2-7 7-8 10-6l-3 9z" fill="#FFD43B"/><ellipse cx="29" cy="38" rx="25" ry="15" fill="#FFD43B"/><circle cx="41" cy="20" r="13" fill="#FFD43B"/><path d="M52 19c9 0 11 4 10 6-4 3-9 2-12 0z" fill="#FF8C1A"/><path d="M51 24c5 1 8 1 10 0-2 3-6 3-9 2z" fill="#E86F00"/><circle cx="45" cy="16" r="2.7" fill="#222"/><circle cx="46" cy="15.2" r=".9" fill="#fff"/><path d="M14 34c9-9 20-2 20 3-8 8-17 3-20-3z" fill="#F5C400"/><ellipse cx="38" cy="25" rx="4" ry="2.4" fill="#FFB3C1" opacity=".6"/></svg>`;
  let lastEgg = { duck: 0, pizza: 0 };
  function cooldown(name) {
    const now = Date.now();
    if (now - lastEgg[name] < 2500) return true;
    lastEgg[name] = now;
    return false;
  }

  function duckRain() {
    if (cooldown("duck")) return;
    for (let i = 0; i < 40; i++) {
      const d = document.createElement("div");
      d.className = "falling-duck";
      d.innerHTML = DUCK_SVG;
      const size = 38 + Math.random() * 44;
      d.style.width = size + "px";
      d.style.left = Math.random() * 100 + "vw";
      d.style.animationDuration = 2.4 + Math.random() * 2.6 + "s";
      d.style.animationDelay = Math.random() * 1.6 + "s";
      d.style.setProperty("--rot", (Math.random() * 720 - 360) + "deg");
      fx.appendChild(d);
      setTimeout(() => d.remove(), 7000);
    }
    quack(0); quack(0.32, 1.1); quack(0.75, 0.95);
    setTimeout(addPondDuck, 1500);
  }

  const DUCK_LINES = ["קוואק!", "קוואק קוואק!", "בהצלחה במבחן! 🦆", "ביסמרק? קוואק.", "חירות, שוויון וקוואק!", "המדינה זה אני 👑🦆", "לכו ללמוד! קוואק"];
  function addPondDuck() {
    if ($("#pondDuck")) return;
    const water = document.createElement("div");
    water.className = "pond-water";
    document.body.appendChild(water);
    const pd = document.createElement("div");
    pd.className = "pond-duck";
    pd.id = "pondDuck";
    pd.setAttribute("role", "button");
    pd.setAttribute("aria-label", "ברווז גומי");
    pd.innerHTML = `<span class="bob">${DUCK_SVG}</span>`;
    pd.addEventListener("animationend", (e) => { if (e.animationName === "jump") pd.classList.remove("jump"); });
    pd.addEventListener("click", () => {
      quack(0, 0.9 + Math.random() * 0.4);
      pd.classList.remove("jump"); void pd.offsetWidth; pd.classList.add("jump");
      const old = pd.querySelector(".bubble");
      if (old) old.remove();
      const b = document.createElement("span");
      b.className = "bubble";
      b.textContent = DUCK_LINES[Math.floor(Math.random() * DUCK_LINES.length)];
      // הבועה לא תתהפך כשהברווז שוחה הפוך
      b.style.transform = getComputedStyle(pd).transform.startsWith("matrix(-1") ? "translateX(-50%) scaleX(-1)" : "translateX(-50%)";
      pd.appendChild(b);
      setTimeout(() => b.remove(), 1600);
    });
    document.body.appendChild(pd);
  }

  function pizzaParty(fromStreak) {
    if (cooldown("pizza")) return;
    const W = window.innerWidth, H = window.innerHeight;
    for (let i = 0; i < 34; i++) {
      const p = document.createElement("div");
      p.className = "pizza";
      p.textContent = "🍕";
      const fromLeft = Math.random() < 0.5;
      const x = fromLeft ? -60 : W + 10;
      const y = Math.random() * H;
      p.style.left = x + "px";
      p.style.top = y + "px";
      p.style.fontSize = 28 + Math.random() * 40 + "px";
      p.style.setProperty("--dx", (fromLeft ? 1 : -1) * (W + 160) + "px");
      p.style.setProperty("--dy", (Math.random() * H - y) + "px");
      p.style.setProperty("--rot", (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 720) + "deg");
      p.style.animationDuration = 2 + Math.random() * 2.2 + "s";
      p.style.animationDelay = Math.random() * 1.2 + "s";
      fx.appendChild(p);
      setTimeout(() => p.remove(), 6000);
    }
    [392, 523, 659, 784, 659, 784].forEach((f, i) => blip(f, i * 0.11, 0.16, "square", 0.07));
    const t = $("#toast");
    const on = document.body.classList.contains("pizza-mode");
    t.innerHTML = `
      <div style="font-size:3rem">🍕</div>
      <h3>הרווחת הפסקת פיצה!</h3>
      <p>${fromStreak ? "10 תשובות נכונות ברצף?! מגיע לך משולש. " : ""}עכשיו חזרה ללמוד 😤📚</p>
      <button class="btn btn-primary" id="pizzaMode">${on ? "ביטול מצב פיצה" : "🍕 הפעלת מצב פיצה"}</button>
      <button class="btn btn-purple" id="toastClose">חזרה ללמוד</button>`;
    t.classList.remove("hidden");
    $("#pizzaMode").addEventListener("click", () => { document.body.classList.toggle("pizza-mode"); t.classList.add("hidden"); });
    $("#toastClose").addEventListener("click", () => t.classList.add("hidden"));
  }

  // הקלדת מילים סודיות — מכל מקום באתר
  const SECRETS = { duck: duckRain, pizza: () => pizzaParty(false) };
  let keyBuf = "";
  function checkSecret(text) {
    const s = text.toLowerCase();
    for (const w in SECRETS) if (s.endsWith(w)) { SECRETS[w](); return true; }
    return false;
  }
  document.addEventListener("keydown", (e) => {
    if (!e.key || e.key.length !== 1 || e.ctrlKey || e.metaKey) return;
    keyBuf = (keyBuf + e.key).slice(-12);
    if (checkSecret(keyBuf)) keyBuf = "";
  });
  // מקלדות בטלפון לא תמיד שולחות keydown — בודקים גם את הטקסט בשדה
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el || typeof el.value !== "string") return;
    const pos = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
    checkSecret(el.value.slice(0, pos));
  });

  // 5 לחיצות מהירות על הלוגו
  let taps = [];
  $("#logo").addEventListener("click", () => {
    const now = Date.now();
    taps = taps.filter((t) => now - t < 2000);
    taps.push(now);
    if (taps.length >= 5) { taps = []; duckRain(); }
  });

  /* ---------- go ---------- */
  route();
})();
