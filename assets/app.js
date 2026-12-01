/* URION Capital – public site logic. Reads the JSON files the robot and Houston maintain. */
(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const bust = () => "?v=" + Math.floor(Date.now() / 60000);
  const getJSON = (p, d) => fetch(p + bust()).then((r) => (r.ok ? r.json() : d)).catch(() => d);

  const usd = (v, dig = 0) => v == null || isNaN(v) ? "—" :
    (v < 0 ? "-" : "") + "$" + Math.abs(Number(v)).toLocaleString("en-US", { minimumFractionDigits: dig, maximumFractionDigits: dig });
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
    el.classList.toggle("err", !last.ok);
    el.innerHTML = `ריצת רובוט אחרונה: ${esc(dtHe(last.at))} · ${last.ok ? "תקין" : "נרשמה שגיאה – ינסה שוב בריצה הבאה"}`;
  }

  /* ---------- home ---------- */
  const SERIES = [
    { key: "FUND", name: "URION Capital", color: "--s1", width: 2.75 },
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

  let chart, allRows = [], m2rows = [], range = "all", unit = "pct";
  const BASE_USD = 100000;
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
    const perfWrap = box.closest(".perf");
    if (rows.length < 2) {
      $("#perf-empty").hidden = false;
      perfWrap.hidden = true;
      return;
    }
    $("#perf-empty").hidden = true;
    perfWrap.hidden = false;
    const s = buildSeries(rows, m2rows);
    const grid = css("--rule"), text2 = css("--text-2"), ink = css("--text"), surface = css("--bg");
    const font = { family: "Heebo, Arial, sans-serif", size: 12 };
    const datasets = SERIES.filter((x) => s.data[x.key] && s.data[x.key].some((v) => v != null)).map((x) => ({
      label: x.name, key: x.key, data: s.data[x.key], borderColor: css(x.color), backgroundColor: css(x.color),
      borderWidth: x.width || 1.75, borderDash: x.dash || [], pointRadius: 0, pointHoverRadius: 4,
      pointHoverBorderWidth: 2, pointHoverBorderColor: surface, tension: 0.15,
      spanGaps: true, hidden: hidden.has(x.key), stepped: x.key === "M2", order: x.key === "FUND" ? 0 : 1,
    }));
    const lastVal = (arr) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return arr[i]; return null; };
    // pct: change in % · usd: what $100,000 put in that series at the start of the range is worth now
    const fmtPct = (v) => (v == null ? "—" : (v - 100 >= 0 ? "+" : "") + (v - 100).toFixed(2) + "%");
    const fmtUsd = (v) => (v == null ? "—" : "$" + Math.round(v * BASE_USD / 100).toLocaleString("en-US"));
    const fmt = unit === "usd" ? fmtUsd : fmtPct;

    // Direct labels: "+1.23%" at the end of every visible line, nudged apart so they never overlap.
    const endLabels = {
      id: "endLabels",
      afterDatasetsDraw(c) {
        const { ctx, chartArea } = c;
        const items = [];
        c.data.datasets.forEach((d, i) => {
          const meta = c.getDatasetMeta(i);
          if (!c.isDatasetVisible(i) || !meta.data.length) return;
          let idx = d.data.length - 1; while (idx > 0 && d.data[idx] == null) idx--;
          const pt = meta.data[idx]; if (!pt) return;
          items.push({ y: pt.y, x: pt.x, color: d.borderColor, text: fmt(d.data[idx]), fund: d.key === "FUND" });
        });
        items.sort((a, b) => a.y - b.y);
        const gap = 16;
        for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < gap) items[i].y = items[i - 1].y + gap;
        const over = items.length ? items[items.length - 1].y - (chartArea.bottom - 6) : 0;
        if (over > 0) items.forEach((it) => (it.y -= over));
        ctx.save();
        ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.direction = "ltr";
        items.forEach((it) => {
          const x = chartArea.right + 10;
          ctx.fillStyle = it.color; ctx.beginPath(); ctx.arc(x, it.y, 3.5, 0, Math.PI * 2); ctx.fill();
          ctx.font = `${it.fund ? 700 : 500} 12px Heebo, Arial, sans-serif`;
          ctx.fillStyle = it.fund ? ink : text2;
          ctx.fillText(it.text, x + 8, it.y);
        });
        ctx.restore();
      },
    };
    const cfg = {
      type: "line",
      data: { labels: s.labels.map(dateHe), datasets },
      plugins: [endLabels],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { right: 72, top: 8 } },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            rtl: true, textDirection: "rtl", padding: 12, boxPadding: 6, usePointStyle: true,
            backgroundColor: "#0b1f3a", titleFont: { ...font, weight: 600 }, bodyFont: font,
            itemSort: (a, b) => (b.parsed.y ?? -1e9) - (a.parsed.y ?? -1e9),
            callbacks: { label: (c) => ` ${c.dataset.label}  ${fmt(c.parsed.y)}` },
          },
        },
        scales: {
          x: { grid: { display: false }, border: { color: grid }, ticks: { color: text2, font, maxRotation: 0, autoSkipPadding: 24 } },
          y: { position: "left", grid: { color: grid, drawTicks: false }, border: { display: false },
               ticks: { color: text2, font, padding: 8, maxTicksLimit: 6, callback: (v) => "‎" + (unit === "usd" ? "$" + (v * BASE_USD / 100 / 1000).toFixed(Math.abs(v - 100) < 2 ? 1 : 0) + "K" : (v - 100 > 0 ? "+" : "") + (v - 100).toFixed(Math.abs(v - 100) < 2 ? 1 : 0) + "%") } },
        },
      },
    };
    if (chart) chart.destroy();
    chart = new Chart(box, cfg);

    // Return board beside the chart: every series with its % for the selected range, best first.
    const rangeName = { "1m": "חודש", "3m": "3 חודשים", "1y": "שנה", all: "מתחילת הדרך" }[range];
    const ranked = datasets.map((d) => ({ d, v: lastVal(d.data) })).sort((a, b) => (b.v ?? -1e9) - (a.v ?? -1e9));
    $("#board").innerHTML = `<div class="head"><span>סדרה</span><span>${unit === "usd" ? "שווי 100,000$" : "תשואה"} · ${esc(rangeName)}</span></div>` +
      ranked.map(({ d, v }) =>
        `<button class="${d.key === "FUND" ? "fund" : ""} ${hidden.has(d.key) ? "off" : ""}" data-k="${d.key}" aria-pressed="${!hidden.has(d.key)}">
           <span class="sw" style="background:${d.borderColor}"></span><span class="nm">${esc(d.label)}</span>
           <span class="vl num ${cls(v == null ? 0 : v - 100)}">${fmt(v)}${unit === "usd" ? `<small>${fmtPct(v)}</small>` : ""}</span></button>`).join("") +
      `<div class="foot">${N(esc(dateHe(rows[0].date)))} – ${N(esc(dateHe(rows[rows.length - 1].date)))}</div>`;
    $("#board").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.k; hidden.has(k) ? hidden.delete(k) : hidden.add(k); renderChart();
    }));
  }

  async function home() {
    const [pf, hist, m2, orders, trades] = await Promise.all([
      getJSON("data/portfolio.json", {}), getJSON("data/history.json", { rows: [] }), getJSON("data/m2.json", { rows: [] }),
      getJSON("data/pending_orders.json", { orders: [] }), getJSON("data/trades.json", { trades: [] }),
    ]);
    allRows = hist.rows || []; m2rows = m2.rows || [];
    getJSON("data/newsletter.json", { issues: [] }).then((nl) => {
      const last = sortIssues(nl.issues || [])[0];
      if (!last) return;
      $("#market-note").hidden = false;
      $("#latest-note").innerHTML = `<div class="latest-note">${issueHTML(last, 3)}</div>`;
    });

    // KPIs
    const value = pf.value ?? pf.starting_capital;
    $("#k-value").innerHTML = N(usd(value));
    $("#k-total").innerHTML = `<span class="${cls(pf.total_return_pct)}">${N(pct(pf.total_return_pct))}</span>`;
    $("#k-total-sub").innerHTML = `מתחילת הדרך (${esc(dateHe(pf.inception_date))}) · ${N(usd(value - pf.starting_capital))}`;
    $("#k-day").innerHTML = `<span class="${cls(pf.daily_change_pct)}">${N(pct(pf.daily_change_pct))}</span>`;
    $("#k-day-sub").innerHTML = pf.valuation_date ? `סגירה ${esc(dateHe(pf.valuation_date))} · ${N(usd(pf.daily_change_usd))}` : "עוד לא נרשם יום מסחר";
    $("#k-cash").innerHTML = N(usd(pf.cash));
    $("#k-cash-sub").innerHTML = `${N(((pf.cash / value) * 100).toFixed(1) + "%")} מהתיק`;
    const up = pf.last_updated ? dtHe(pf.last_updated).split(/,\s*/) : null;
    $("#k-updated").innerHTML = up ? N(esc(up[0])) : "—";
    $("#k-updated-sub").innerHTML = up ? `${N(esc(up[1] || ""))} שעון ישראל · ניו יורק ${N(esc((pf.last_updated_ny || "").slice(11, 16)))}` : "";

    // chart
    document.querySelectorAll("#range button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#range button").forEach((x) => x.classList.toggle("on", x === b));
      range = b.dataset.r; renderChart();
    }));
    document.querySelectorAll("#unit button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#unit button").forEach((x) => x.classList.toggle("on", x === b));
      unit = b.dataset.u; renderChart();
    }));
    if (window.Chart) renderChart(); else $("#perf-empty").hidden = false;

    // holdings – with stop, distance to stop and $ at risk (stop_risk from the robot)
    const pos = pf.positions || [];
    const stopCell = (p) => p.stop == null ? "—" : N(num(p.stop) + " " + esc(p.currency));
    const distCell = (p) => p.stop_dist_pct == null ? "—" : N((p.stop_dist_pct).toFixed(1) + "%");
    $("#holdings").innerHTML = pos.length ? `
      <div class="table-wrap"><table>
        <thead><tr><th>טיקר</th><th>סקטור</th><th>מנות</th><th>סכום</th><th>מחיר כניסה</th><th>מחיר נוכחי</th><th>שווי נוכחי</th><th>רווח/הפסד $</th><th>רווח/הפסד %</th><th>סטופ</th><th>מרחק לסטופ</th><th>סיכון $ בסטופ</th><th>תאריך כניסה</th></tr></thead>
        <tbody>${pos.map((p) => `<tr>
          <td class="tk">${esc(p.ticker)}<span class="co">${esc(p.company)}</span></td>
          <td>${esc(p.sector)}</td><td>${N(p.portions)}</td><td>${N(usd(p.amount_usd))}</td>
          <td>${N(num(p.entry_price) + " " + esc(p.currency))}</td>
          <td>${N(num(p.last_price) + " " + esc(p.currency))}</td>
          <td>${N(usd(p.value_usd ?? p.amount_usd, 0))}</td>
          <td class="${cls(p.pnl_usd)}">${N(usd(p.pnl_usd, 2))}</td>
          <td class="${cls(p.pnl_pct)}">${N(pct(p.pnl_pct))}</td>
          <td>${stopCell(p)}</td>
          <td class="${p.stop_breached || (p.stop_dist_pct != null && p.stop_dist_pct < 5) ? "stop-near" : ""}">${p.stop_breached ? "🔴 " : ""}${distCell(p)}</td>
          <td>${p.stop_risk_usd == null ? "—" : N(usd(-p.stop_risk_usd, 0))}</td>
          <td>${N(dateHe(p.entry_date))}</td></tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty">התיק כרגע <b>100% מזומן</b>. הפוזיציות יופיעו כאן אחרי הביצוע הראשון.</div>`;

    // stop risk – big number + history
    const sr = pf.stop_risk;
    if (sr) {
      $("#r-pct").textContent = "-" + Number(sr.pct).toFixed(2) + "%";
      $("#r-sub").innerHTML = `הפסד של ${N(usd(sr.usd, 0))} מתוך ${N(usd(value, 0))}, אם כל ${N(pos.length)} הפוזיציות יורדות לסטופ בבת אחת`;
      $("#r-alert").innerHTML = (sr.breached || []).length ? `🔴 מחיר הסגירה חצה את הסטופ: ${esc(sr.breached.join(", "))}` :
        ((sr.positions_without_stop || []).length ? `בלי סטופ: ${esc(sr.positions_without_stop.join(", "))}` : "");
    } else {
      $("#r-sub").textContent = "יחושב בריצת הרובוט הבאה.";
    }
    const rrows = allRows.filter((r) => r.stop_risk_pct != null);
    if (window.Chart && rrows.length) {
      const grid = css("--rule"), text2 = css("--text-2"), bad = css("--bad");
      const font = { family: "Heebo, Arial, sans-serif", size: 12 };
      new Chart($("#risk-chart"), {
        type: "line",
        data: { labels: rrows.map((r) => dateHe(r.date)), datasets: [{ label: "סיכון לסטופ", data: rrows.map((r) => r.stop_risk_pct),
          borderColor: bad, backgroundColor: bad + "22", fill: true, borderWidth: 2, pointRadius: rrows.length < 20 ? 4 : 0, tension: 0.15 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          plugins: { legend: { display: false }, tooltip: { rtl: true, textDirection: "rtl", backgroundColor: "#0b1f3a", bodyFont: font, titleFont: font,
            callbacks: { label: (c) => ` ${c.parsed.y.toFixed(2)}% מהתיק · ${usd(-(rrows[c.dataIndex].stop_risk_usd || 0))}` } } },
          scales: { x: { grid: { display: false }, border: { color: grid }, ticks: { color: text2, font, maxRotation: 0, autoSkipPadding: 24 } },
            y: { position: "left", beginAtZero: true, grid: { color: grid }, border: { display: false },
              ticks: { color: text2, font, maxTicksLimit: 5, callback: (v) => "‎" + v + "%" } } } },
      });
    }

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
          <td class="tk">${esc(t.ticker)}<span class="co">${esc(t.company)}</span>${t.backdated ? `<span class="tag wait" style="margin-top:3px">${esc(t.backdated)}</span>` : ""}</td>
          <td>${N(t.portions)}</td><td>${N(num(t.price) + " " + esc(t.currency))}</td><td>${N(num(t.shares, 4))}</td>
          <td>${N(usd(t.amount_usd ?? t.proceeds_usd, 2))}</td>
          <td class="${cls(t.realized_pnl_usd)}">${t.realized_pnl_usd != null ? N(usd(t.realized_pnl_usd, 2)) : "—"}</td>
          <td style="white-space:normal;min-width:180px;color:var(--muted)">${esc(t.price_source)}</td></tr>`).join("")}</tbody>
      </table></div>` : `<div class="empty">עוד לא בוצעו עסקאות.</div>`;
  }


  /* ---------- market notes (Desmond's newsletter) ---------- */
  // newsletter.json: {"issues":[{id, published_at (ISO), slot: "morning"|"afternoon", title, lede, points:[...], portfolio:[...], ps?}]}
  const sortIssues = (a) => a.slice().sort((x, y) => String(y.published_at).localeCompare(String(x.published_at)));
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/🔴/g, '<span class="red">🔴</span>');
  function issueHTML(i, maxPoints) {
    const pts = maxPoints ? (i.points || []).slice(0, maxPoints) : (i.points || []);
    const slot = i.slot === "afternoon" ? "עדכון צהריים" : "עדכון בוקר";
    return `<article class="issue">
      <div class="when"><span class="num">${esc(dtHe(i.published_at))}</span> · ${slot}</div>
      <h3>${esc(i.title)}</h3>
      ${i.lede ? `<p class="lede">${md(i.lede)}</p>` : ""}
      <ul>${pts.map((x) => `<li>${md(x)}</li>`).join("")}</ul>
      ${!maxPoints && (i.portfolio || []).length ? `<div class="pf"><b>מה זה אומר לתיק:</b><ul>${i.portfolio.map((x) => `<li>${md(x)}</li>`).join("")}</ul></div>` : ""}
      ${!maxPoints && i.ps ? `<div class="ps">${md(i.ps)}</div>` : ""}
      ${maxPoints ? `<a class="more-link" href="news.html">לעדכון המלא ←</a>` : ""}
    </article>`;
  }
  async function news() {
    const nl = await getJSON("data/newsletter.json", { issues: [] });
    const list = sortIssues(nl.issues || []);
    $("#news").innerHTML = list.length ? list.map((i) => issueHTML(i)).join("") :
      `<div class="empty" style="margin-top:28px">העדכון הראשון יתפרסם ב-08:00 (שעון ישראל).</div>`;
  }

  /* ---------- documents ---------- */
  // documents.json: {"documents":[{type:"weekly"|"entry", ticker?, company?, title, date, pdf, summary?}]}
  // entry = "why we bought" report – shown only after the buy was executed (trades.json).
  const DOC_TABS = [
    { key: "weekly", name: "סקירות שבועיות", desc: "סקירה שבועית של התיק: ביצועים מול המדדים, מה עבד ומה לא, אירועים שהשפיעו והלקחים." },
    { key: "entry", name: "סיבות לכניסה", desc: "דוח המחקר המלא שמאחורי כל פוזיציה: התזה, המספרים, הצוות האדום, הגרף וכמה מנות ולמה. מתפרסם רק אחרי שהקנייה בוצעה." },
  ];
  async function documents() {
    const [docs, trades] = await Promise.all([getJSON("data/documents.json", { documents: [] }), getJSON("data/trades.json", { trades: [] })]);
    const bought = new Set((trades.trades || []).filter((t) => t.action === "BUY").map((t) => t.ticker));
    const all = (docs.documents || []).map((d) => ({ ...d, type: d.type || (d.ticker ? "entry" : "weekly") }))
      .filter((d) => d.type !== "entry" || bought.has(d.ticker))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const el = $("#docs");
    let tab = (location.hash || "").slice(1);
    if (!DOC_TABS.some((t) => t.key === tab)) tab = "weekly";
    const draw = () => {
      const t = DOC_TABS.find((x) => x.key === tab);
      const list = all.filter((d) => d.type === tab);
      el.innerHTML = `<div class="tabs" role="tablist">${DOC_TABS.map((x) =>
          `<button role="tab" aria-selected="${x.key === tab}" class="${x.key === tab ? "on" : ""}" data-t="${x.key}">${esc(x.name)}<span class="count num">${all.filter((d) => d.type === x.key).length}</span></button>`).join("")}</div>
        <p class="tab-desc">${esc(t.desc)}</p>
        ${list.length ? `<ul class="doc-list">${list.map((d, i) => `
          <li class="doc-row">
            <time class="num">${esc(dateHe(d.date))}</time>
            <div>
              <div class="kind">${tab === "entry" ? esc(d.ticker) + " · דוח כניסה" : "סקירה שבועית"}</div>
              <h3>${esc(d.title)}</h3>
              ${d.company || d.summary ? `<div class="meta">${esc(d.summary || d.company)}</div>` : ""}
            </div>
            <div class="actions"><a class="btn" href="${esc(d.pdf)}" target="_blank" rel="noopener">PDF</a><button class="btn ghost" data-i="${i}">תצוגה כאן</button></div>
          </li>`).join("")}</ul>`
        : `<div class="empty">${tab === "entry" ? "עוד אין דוחות כניסה – הם יופיעו כאן אחרי הקניות הראשונות." : "עוד אין סקירות שבועיות – הראשונה תתפרסם בסוף שבוע המסחר הראשון."}</div>`}
        <div id="viewer"></div>`;
      el.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.t; history.replaceState(null, "", "#" + tab); draw(); }));
      el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => {
        const d = list[+b.dataset.i];
        $("#viewer").innerHTML = `<div class="viewer"><iframe src="${esc(d.pdf)}" title="${esc(d.title)}"></iframe></div>`;
        $("#viewer").scrollIntoView({ behavior: "smooth" });
      }));
    };
    draw();
  }

  /* ---------- team ---------- */
  async function team() {
    const t = await getJSON("data/team.json", { agents: [] });
    $("#team").innerHTML = (t.agents || []).map((a, i) => `
      <article class="card agent" style="--c1:${esc(a.c1)};--c2:${esc(a.c2)}">
        <div class="top">
          <div class="mono" aria-hidden="true">${esc((a.name || "?").trim().charAt(0))}</div>
          <div><div class="num-tag num">0${i + 1}</div><h3>${esc(a.name)}</h3><div class="role">${esc(a.role)}</div></div>
        </div>
        <div class="body">
          <p class="quote">״${esc(a.quote)}״</p>
          <h4>התפקיד</h4><p>${esc(a.job)}</p>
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
    if (p === "news") news();
  });
})();
