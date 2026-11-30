/* URION Capital – public site logic. Reads the JSON files the robot and Houston maintain. */
(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const bust = () => "?v=" + Math.floor(Date.now() / 60000);
  const getJSON = (p, d) => fetch(p + bust()).then((r) => (r.ok ? r.json() : d)).catch(() => d);

  const usd = (v, dig = 0) => v == null || isNaN(v) ? "—" :
    "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: dig, maximumFractionDigits: dig });
  const num = (v, dig = 2) => v == null || isNaN(v) ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: dig, maximumFractionDigits: dig });
  const pct = (v, dig = 2) => v == null || isNaN(v) ? "—" : (v > 0 ? "+" : "") + Number(v).toFixed(dig) + "%";
  const cls = (v) => (v > 0 ? "up" : v < 0 ? "down" : "");
  const dateHe = (s) => { if (!s) return "—"; const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]}` : s; };
  const dtHe = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };
  const N = (s) => `<span class="num">${s}</span>`;

  /* ---------- shared: nav + footer status ---------- */
  function markNav() {
    const page = document.body.dataset.page;
    document.querySelectorAll(".nav a").forEach((a) => { if (a.dataset.page === page) a.classList.add("active"); });
  }

  async function footerStatus() {
    const el = $("#robot-status");
    if (!el) return;
    const st = await getJSON("data/status.json", {});
    const last = (st.runs || []).slice(-1)[0];
    if (!last) { el.textContent = "הרובוט עוד לא רץ."; return; }
    el.innerHTML = `ריצת רובוט אחרונה: ${esc(dtHe(last.at))} · ${last.ok ? "תקין" : "נרשמה שגיאה – ינסה שוב בריצה הבאה"}`;
  }

  /* ---------- home ---------- */
  const SERIES = [
    { key: "FUND", name: "URION Capital", color: "--s1", width: 3 },
    { key: "SPX", name: "S&P 500", color: "--s2" },
    { key: "NDX", name: 'נאסד"ק 100', color: "--s3" },
    { key: "DJI", name: "דאו ג'ונס", color: "--s4" },
    { key: "RSP", name: "RSP (שווה משקל)", color: "--s5" },
    { key: "BTC", name: "ביטקוין", color: "--s6" },
    { key: "M2", name: "כמות הכסף M2", color: "--s7", dash: [5, 4] },
  ];
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  function buildSeries(rows, m2rows) {
    if (!rows.length) return { labels: [], data: {} };
    const base = rows[0];
    const data = {};
    data.FUND = rows.map((r) => (r.value / base.value) * 100);
    for (const k of ["SPX", "NDX", "DJI", "RSP", "BTC"]) {
      const b0 = base.bench && base.bench[k];
      data[k] = rows.map((r) => (b0 && r.bench && r.bench[k] ? (r.bench[k] / b0) * 100 : null));
    }
    // M2: חודשי – הערך האחרון הידוע בכל תאריך, מנורמל לערך הידוע ביום הבסיס
    const m2 = (m2rows || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    const known = (d) => { let v = null; for (const r of m2) { if (r.date <= d) v = r.value; else break; } return v; };
    const m0 = known(base.date);
    data.M2 = rows.map((r) => { const v = known(r.date); return m0 && v ? (v / m0) * 100 : null; });
    return { labels: rows.map((r) => r.date), data };
  }

  let chart, allRows = [], m2rows = [], range = "all";
  const hidden = new Set();

  function renderChart() {
    const box = $("#perf");
    if (!box) return;
    let rows = allRows;
    if (range !== "all" && rows.length) {
      const days = { "1m": 31, "3m": 92, "1y": 366 }[range];
      const last = new Date(rows[rows.length - 1].date);
      const from = new Date(last - days * 864e5).toISOString().slice(0, 10);
      rows = rows.filter((r) => r.date >= from);
    }
    if (rows.length < 2) {
      $("#perf-empty").hidden = false;
      box.parentElement.hidden = true;
      return;
    }
    $("#perf-empty").hidden = true;
    box.parentElement.hidden = false;
    const s = buildSeries(rows, m2rows);
    const grid = css("--border"), text2 = css("--text-2");
    const datasets = SERIES.filter((x) => s.data[x.key] && s.data[x.key].some((v) => v != null)).map((x) => ({
      label: x.name, key: x.key, data: s.data[x.key], borderColor: css(x.color), backgroundColor: css(x.color),
      borderWidth: x.width || 2, borderDash: x.dash || [], pointRadius: 0, pointHoverRadius: 5, tension: 0.15,
      spanGaps: true, hidden: hidden.has(x.key), stepped: x.key === "M2",
    }));
    const cfg = {
      type: "line",
      data: { labels: s.labels.map(dateHe), datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            rtl: true, textDirection: "rtl", padding: 10,
            callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.y == null ? "—" : (c.parsed.y - 100 >= 0 ? "+" : "") + (c.parsed.y - 100).toFixed(2) + "%"}` },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: text2, maxRotation: 0, autoSkipPadding: 18 } },
          y: { position: "right", grid: { color: grid }, ticks: { color: text2, callback: (v) => (v - 100 >= 0 ? "+" : "") + (v - 100).toFixed(0) + "%" } },
        },
      },
    };
    if (chart) chart.destroy();
    chart = new Chart(box, cfg);
    // legend chips
    $("#legend").innerHTML = datasets.map((d) =>
      `<button class="chip ${hidden.has(d.key) ? "off" : ""}" data-k="${d.key}" aria-pressed="${!hidden.has(d.key)}"><i style="background:${d.borderColor}"></i>${esc(d.label)}</button>`).join("");
    $("#legend").querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.k; hidden.has(k) ? hidden.delete(k) : hidden.add(k); renderChart();
    }));
  }

  async function home() {
    const [pf, hist, m2, orders, trades] = await Promise.all([
      getJSON("data/portfolio.json", {}), getJSON("data/history.json", { rows: [] }), getJSON("data/m2.json", { rows: [] }),
      getJSON("data/pending_orders.json", { orders: [] }), getJSON("data/trades.json", { trades: [] }),
    ]);
    allRows = hist.rows || []; m2rows = m2.rows || [];

    // KPIs
    const value = pf.value ?? pf.starting_capital;
    $("#k-value").innerHTML = N(usd(value));
    $("#k-total").innerHTML = `<span class="${cls(pf.total_return_pct)}">${N(pct(pf.total_return_pct))}</span>`;
    $("#k-total-sub").innerHTML = `מתחילת הדרך (${esc(dateHe(pf.inception_date))}) · ${N(usd(value - pf.starting_capital))}`;
    $("#k-day").innerHTML = `<span class="${cls(pf.daily_change_pct)}">${N(pct(pf.daily_change_pct))}</span>`;
    $("#k-day-sub").innerHTML = pf.valuation_date ? `סגירה ${esc(dateHe(pf.valuation_date))} · ${N(usd(pf.daily_change_usd))}` : "עוד לא נרשם יום מסחר";
    $("#k-cash").innerHTML = N(usd(pf.cash));
    $("#k-cash-sub").innerHTML = `${N(((pf.cash / value) * 100).toFixed(1) + "%")} מהתיק`;
    $("#k-updated").textContent = pf.last_updated ? dtHe(pf.last_updated) : "—";
    $("#k-updated-sub").innerHTML = pf.last_updated ? "שעון ישראל · ניו יורק " + N(esc((pf.last_updated_ny || "").slice(11))) : "";

    // chart
    document.querySelectorAll("#range button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#range button").forEach((x) => x.classList.toggle("on", x === b));
      range = b.dataset.r; renderChart();
    }));
    if (window.Chart) renderChart(); else $("#perf-empty").hidden = false;

    // holdings
    const pos = pf.positions || [];
    $("#holdings").innerHTML = pos.length ? `
      <div class="table-wrap"><table>
        <thead><tr><th>טיקר</th><th>סקטור</th><th>מנות</th><th>סכום</th><th>מחיר כניסה</th><th>מחיר נוכחי</th><th>רווח/הפסד $</th><th>רווח/הפסד %</th><th>תאריך כניסה</th></tr></thead>
        <tbody>${pos.map((p) => `<tr>
          <td class="tk">${esc(p.ticker)}<span class="co">${esc(p.company)}</span></td>
          <td>${esc(p.sector)}</td><td>${N(p.portions)}</td><td>${N(usd(p.amount_usd))}</td>
          <td>${N(num(p.entry_price) + " " + esc(p.currency))}</td>
          <td>${N(num(p.last_price) + " " + esc(p.currency))}</td>
          <td class="${cls(p.pnl_usd)}">${N(usd(p.pnl_usd, 2))}</td>
          <td class="${cls(p.pnl_pct)}">${N(pct(p.pnl_pct))}</td>
          <td>${N(dateHe(p.entry_date))}</td></tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty">התיק כרגע <b>100% מזומן</b>. הפוזיציות יופיעו כאן אחרי הביצוע הראשון.</div>`;

    // sectors (by current value, cash shown separately)
    const bySector = {};
    pos.forEach((p) => { const v = p.value_usd ?? p.amount_usd; bySector[p.sector || "אחר"] = (bySector[p.sector || "אחר"] || 0) + v; });
    const rowsS = Object.entries(bySector).sort((a, b) => b[1] - a[1]);
    rowsS.push(["מזומן", pf.cash]);
    $("#sectors").innerHTML = `<div class="bars">${rowsS.map(([k, v]) => {
      const share = (v / value) * 100;
      return `<div class="bar-row" title="${esc(k)}: ${usd(v)}"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${share.toFixed(2)}%;${k === "מזומן" ? "background:var(--muted)" : ""}"></div></div><span class="pct num">${share.toFixed(1)}%</span></div>`;
    }).join("")}</div>`;

    // pending
    const pend = (orders.orders || []);
    $("#pending").innerHTML = pend.length ? `
      <div class="table-wrap"><table>
        <thead><tr><th>פעולה</th><th>טיקר</th><th>מנות</th><th>סכום</th><th>אושר</th><th>ביצוע</th><th>הערה</th></tr></thead>
        <tbody>${pend.map((o) => `<tr>
          <td><span class="tag ${o.action === "BUY" ? "buy" : "sell"}">${o.action === "BUY" ? "קנייה" : "מכירה"}</span></td>
          <td class="tk">${esc(o.ticker)}<span class="co">${esc(o.company)}</span></td>
          <td>${N(o.portions)}</td><td>${o.action === "BUY" ? N(usd(o.portions * 1000)) : "החלק היחסי"}</td>
          <td>${esc(dtHe(o.created_at))}</td><td><span class="tag wait">בפתיחת המסחר הבאה</span></td>
          <td>${o.last_error ? `<span class="down">${esc(o.last_error.replace(/^[^ ]+: /, ""))}</span>` : ""}</td></tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty">אין פקודות ממתינות.</div>`;

    // trades
    const tr = (trades.trades || []).slice().reverse();
    $("#trades-list").innerHTML = tr.length ? `
      <div class="table-wrap"><table>
        <thead><tr><th>תאריך</th><th>פעולה</th><th>טיקר</th><th>מנות</th><th>מחיר</th><th>כמות</th><th>סכום</th><th>רווח ממומש</th><th>מקור המחיר</th></tr></thead>
        <tbody>${tr.map((t) => `<tr>
          <td>${N(dateHe(t.date))}</td>
          <td><span class="tag ${t.action === "BUY" ? "buy" : "sell"}">${t.action === "BUY" ? "קנייה" : "מכירה"}</span></td>
          <td class="tk">${esc(t.ticker)}<span class="co">${esc(t.company)}</span></td>
          <td>${N(t.portions)}</td><td>${N(num(t.price) + " " + esc(t.currency))}</td><td>${N(num(t.shares, 4))}</td>
          <td>${N(usd(t.amount_usd ?? t.proceeds_usd, 2))}</td>
          <td class="${cls(t.realized_pnl_usd)}">${t.realized_pnl_usd != null ? N(usd(t.realized_pnl_usd, 2)) : "—"}</td>
          <td style="white-space:normal;min-width:180px;color:var(--muted)">${esc(t.price_source)}</td></tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty">עוד לא בוצעו עסקאות.</div>`;
  }

  /* ---------- documents ---------- */
  async function documents() {
    const [docs, trades] = await Promise.all([getJSON("data/documents.json", { documents: [] }), getJSON("data/trades.json", { trades: [] })]);
    const bought = new Set((trades.trades || []).filter((t) => t.action === "BUY").map((t) => t.ticker));
    const list = (docs.documents || []).filter((d) => bought.has(d.ticker)).sort((a, b) => b.date.localeCompare(a.date));
    const el = $("#docs");
    if (!list.length) { el.innerHTML = `<div class="empty">עוד אין מסמכים. מוצגים כאן רק מסמכים של פוזיציות שנכנסו לתיק בפועל.</div>`; return; }
    el.innerHTML = `<div class="docs">${list.map((d, i) => `
      <article class="card doc">
        <span class="tag buy">${esc(d.ticker)}</span>
        <h3>${esc(d.title)}</h3>
        <div class="meta">${esc(d.company)} · ${N(dateHe(d.date))}</div>
        <div class="actions"><a class="btn" href="${esc(d.pdf)}" target="_blank" rel="noopener">פתיחת ה-PDF</a>
        <button class="btn ghost" data-i="${i}">תצוגה כאן</button></div>
      </article>`).join("")}</div><div id="viewer"></div>`;
    el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => {
      const d = list[+b.dataset.i];
      $("#viewer").innerHTML = `<div class="viewer"><iframe src="${esc(d.pdf)}" title="${esc(d.title)}"></iframe></div>`;
      $("#viewer").scrollIntoView({ behavior: "smooth" });
    }));
  }

  /* ---------- team ---------- */
  async function team() {
    const t = await getJSON("data/team.json", { agents: [] });
    $("#team").innerHTML = (t.agents || []).map((a, i) => `
      <article class="card agent" style="--c1:${esc(a.c1)};--c2:${esc(a.c2)}">
        <div class="top" data-num="0${i + 1}">
          <div class="avatar" aria-hidden="true">${esc(a.emoji)}</div>
          <h3>${esc(a.name)}</h3><div class="role">${esc(a.role)}</div>
        </div>
        <div class="body">
          <p class="quote">"${esc(a.quote)}"</p>
          <h4>התפקיד</h4><p style="margin:0;font-size:14px">${esc(a.job)}</p>
          <h4>איך הוא חושב</h4><ul>${(a.thinking || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          <h4>מה עשה לאחרונה</h4><ul class="recent">${(a.recent || []).slice(0, 4).map((r) => `<li><time class="num">${esc(dateHe(r.date))}</time><span>${esc(r.text)}</span></li>`).join("") || "<li>עוד אין פעילות.</li>"}</ul>
        </div>
      </article>`).join("");
  }

  document.addEventListener("DOMContentLoaded", () => {
    markNav(); footerStatus();
    const p = document.body.dataset.page;
    if (p === "home") home();
    if (p === "docs") documents();
    if (p === "team") team();
  });
})();
