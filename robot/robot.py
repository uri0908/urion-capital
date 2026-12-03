# -*- coding: utf-8 -*-
"""
URION Capital – הרובוט האוטומטי (GitHub Actions). בלי AI, בלי קרדיטים.

מה הוא עושה (לפי שעון ניו יורק, רק בימי מסחר של NYSE):
  open  – מ-09:35: מבצע פקודות ממתינות לפי מחיר הפתיחה הרשמי של יום המסחר, ומעדכן מחירים.
  close – מ-16:05: נתוני סגירה, שווי התיק, שינוי יומי, שורה בהיסטוריית השווי, ו-M2.

שימוש:
  python robot/robot.py                 # auto: מריץ מה שמגיע לפי השעה בניו יורק (וכל שלב רק פעם ביום)
  python robot/robot.py --mode open     # רק שלב הפתיחה (אם הזמן מתאים)
  python robot/robot.py --mode close --force   # הרצה ידנית: מתעלם מהשעה ומהבדיקה "כבר בוצע היום"

עקרונות:
  * לא מוחקים נתונים. כל כתיבה היא עדכון/הוספה. שגיאה נרשמת ב-data/status.json וננסה שוב בריצה הבאה.
  * כל מחיר נשמר עם תאריך, שעה ומקור.
  * הרובוט לא בודק חוקה – הוא רק מבצע פקודות שאורי אישר. בדיקות שפיות בלבד (מזומן, מנות).
"""
import argparse
import datetime as dt
import json
import math
import os
import sys
import traceback
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("URION_DATA", ROOT / "data"))
NY = ZoneInfo("America/New_York")
UTC = dt.timezone.utc

PORTION_USD = 1000.0
BENCHMARKS = {"SPX": "^GSPC", "NDX": "^NDX", "DJI": "^DJI", "RSP": "RSP", "BTC": "BTC-USD"}
OPEN_AFTER = dt.time(9, 35)
CLOSE_AFTER = dt.time(16, 5)
# שעת פתיחה מקומית לפי אזור זמן של הבורסה (לקביעת "יום המסחר הבא" אחרי האישור)
EXCHANGE_OPEN = {"America/New_York": dt.time(9, 30), "Europe/London": dt.time(8, 0)}
DEFAULT_OPEN = dt.time(9, 0)
SOURCE = "Yahoo Finance (yfinance)"


# ------------------------------------------------------------------ io

def load(name, default):
    p = DATA / name
    if not p.exists():
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _no_nan(o):
    """NaN/Infinity אינם JSON חוקי – הדפדפן לא יקרא את הקובץ והאתר יתרוקן. הופכים ל-null."""
    if isinstance(o, float) and (math.isnan(o) or math.isinf(o)):
        return None
    if isinstance(o, dict):
        return {k: _no_nan(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_no_nan(v) for v in o]
    return o


def save(name, obj):
    obj = _no_nan(obj)
    p = DATA / name
    tmp = p.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write("\n")
    os.replace(tmp, p)


def now_utc():
    return dt.datetime.now(UTC)


def iso(t):
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def ny_str(t):
    return t.astimezone(NY).strftime("%Y-%m-%d %H:%M ET")


# ------------------------------------------------------------------ market data

def _ca_bundle_for_local_runs():
    """במחשב של אורי האנטי-וירוס סורק TLS. ב-GitHub Actions אין צורך."""
    if os.name == "nt" and not os.environ.get("CURL_CA_BUNDLE"):
        b = ROOT.parent / "tools" / ".ca-bundle.pem"
        if b.exists():
            for k in ("CURL_CA_BUNDLE", "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE"):
                os.environ[k] = str(b)


_ca_bundle_for_local_runs()
import pandas as pd  # noqa: E402
import yfinance as yf  # noqa: E402

_cache = {}


def daily(symbol, period="1mo"):
    key = (symbol, period)
    if key not in _cache:
        h = yf.Ticker(symbol).history(period=period, interval="1d", auto_adjust=False)
        if h is None or h.empty:
            raise RuntimeError(f"אין נתונים מ-Yahoo עבור {symbol}")
        _cache[key] = h
    return _cache[key]


def currency_of(symbol):
    try:
        cur = yf.Ticker(symbol).fast_info.get("currency") or "USD"
    except Exception:
        cur = "USD"
    return cur


def normalize_currency(cur, price):
    """GBp (פני) ו-ILA (אגורות) → ליש"ט/שקל."""
    if cur == "GBp":
        return "GBP", price / 100.0
    if cur == "ILA":
        return "ILS", price / 100.0
    return cur, price


def fx_to_usd(cur, date, field="Open"):
    if cur == "USD":
        return 1.0
    h = daily(f"{cur}USD=X", "3mo")
    h = h[h.index.date <= date]
    if h.empty:
        raise RuntimeError(f"אין שער {cur}USD עד {date}")
    v = float(h[field].iloc[-1])
    if math.isnan(v):
        v = float(h["Close"].iloc[-1])
    return v


def is_trading_day(d):
    try:
        import pandas_market_calendars as mcal
        sched = mcal.get_calendar("NYSE").schedule(start_date=d, end_date=d)
        return not sched.empty
    except Exception:
        return d.weekday() < 5


# ------------------------------------------------------------------ orders

def eligible_bar(h, created_utc):
    """יום המסחר הראשון שנפתח אחרי שהפקודה אושרה."""
    tz = h.index.tz or NY
    created_local = created_utc.astimezone(tz)
    open_t = EXCHANGE_OPEN.get(str(tz), DEFAULT_OPEN)
    for ts, row in h.iterrows():
        d = ts.date()
        if d > created_local.date() or (d == created_local.date() and created_local.time() < open_t):
            if not math.isnan(float(row["Open"])):
                return ts, row
    return None, None


def execute_orders(state, run_t, log):
    orders = state["orders"]["orders"]
    pf = state["portfolio"]
    trades = state["trades"]["trades"]
    done_any = False
    for o in orders:
        if o.get("status") != "pending":
            continue
        try:
            created = dt.datetime.fromisoformat(o["created_at"].replace("Z", "+00:00"))
            h = daily(o["ticker"], "1mo")
            ts, row = eligible_bar(h, created)
            if ts is None:
                o["last_check"] = iso(run_t)
                log(f"{o['id']}: עוד אין מחיר פתיחה ליום המסחר הבא – ממתין")
                continue
            cur, price = normalize_currency(currency_of(o["ticker"]), float(row["Open"]))
            fx = fx_to_usd(cur, ts.date())
            price_usd = price * fx
            trade_date = ts.date().isoformat()
            portions = int(o["portions"])
            if portions < 1:
                raise ValueError("מספר מנות חייב להיות 1 ומעלה")
            pos = next((p for p in pf["positions"] if p["ticker"] == o["ticker"]), None)
            trade = {
                "id": f"T-{trade_date.replace('-', '')}-{o['ticker']}-{o['action']}",
                "order_id": o["id"], "date": trade_date, "ticker": o["ticker"],
                "company": o.get("company", ""), "sector": o.get("sector", ""),
                "action": o["action"], "portions": portions,
                "price": round(price, 4), "currency": cur, "fx_to_usd": round(fx, 6),
                "price_usd": round(price_usd, 4),
                "price_source": f"{SOURCE} – מחיר פתיחה {ts.strftime('%d.%m.%Y')}",
                "approved_at": o["created_at"], "approval": o.get("approval", ""),
                "executed_at": iso(run_t),
            }
            if o["action"] == "BUY":
                amount = PORTION_USD * portions
                if pf["cash"] + 1e-6 < amount:
                    raise ValueError(f"אין מספיק מזומן ({pf['cash']:.2f}$) לקנייה של {amount:.0f}$")
                is_etf = str(o.get("market_cap_class", "")).upper() == "ETF"   # חוקה: ETF מדדים – בלי תקרה
                if not is_etf and (pos["portions"] if pos else 0) + portions > 5:
                    raise ValueError("יותר מ-5 מנות במניה אחת – לא מבוצע (בדיקת שפיות)")
                shares = amount / price_usd
                pf["cash"] = round(pf["cash"] - amount, 2)
                if pos:
                    tot_sh = pos["shares"] + shares
                    pos["entry_price"] = round((pos["entry_price"] * pos["shares"] + price * shares) / tot_sh, 4)
                    pos["entry_price_usd"] = round((pos["amount_usd"] + amount) / tot_sh, 4)
                    pos["shares"] = round(tot_sh, 6)
                    pos["portions"] += portions
                    pos["amount_usd"] = round(pos["amount_usd"] + amount, 2)
                else:
                    pf["positions"].append({
                        "ticker": o["ticker"], "company": o.get("company", ""), "sector": o.get("sector", ""),
                        "portions": portions, "amount_usd": amount,
                        "entry_price": round(price, 4), "entry_price_usd": round(price_usd, 4),
                        "currency": cur, "entry_fx": round(fx, 6), "shares": round(shares, 6),
                        "entry_date": trade_date, "market_cap_class": o.get("market_cap_class", ""),
                        "thesis_horizon": o.get("thesis_horizon", ""), "stop": o.get("stop"),
                        "moves_with": o.get("moves_with", []), "report": o.get("report", ""),
                        "last_price": round(price, 4), "last_price_usd": round(price_usd, 4),
                        "last_price_at": f"{trade_date} פתיחה", "last_price_source": trade["price_source"],
                    })
                trade.update({"amount_usd": amount, "shares": round(shares, 6)})
            elif o["action"] == "SELL":
                if not pos:
                    raise ValueError(f"אין פוזיציה ב-{o['ticker']} למכירה")
                if portions > pos["portions"]:
                    raise ValueError(f"מבקשים למכור {portions} מנות, יש רק {pos['portions']}")
                frac = portions / pos["portions"]
                sold = pos["shares"] * frac
                proceeds = sold * price_usd
                cost = pos["amount_usd"] * frac
                pf["cash"] = round(pf["cash"] + proceeds, 2)
                trade.update({"shares": round(sold, 6), "proceeds_usd": round(proceeds, 2),
                              "cost_usd": round(cost, 2), "realized_pnl_usd": round(proceeds - cost, 2)})
                if portions == pos["portions"]:
                    pf["positions"].remove(pos)
                else:
                    pos["shares"] = round(pos["shares"] - sold, 6)
                    pos["amount_usd"] = round(pos["amount_usd"] - cost, 2)
                    pos["portions"] -= portions
            else:
                raise ValueError(f"פעולה לא מוכרת: {o['action']}")
            trades.append(trade)
            o["status"] = "executed"
            o["executed_trade"] = trade["id"]
            o["executed_at"] = iso(run_t)
            o.pop("last_error", None)
            done_any = True
            log(f"בוצע: {o['action']} {portions} מנות {o['ticker']} ב-{price:.4f} {cur}")
        except Exception as e:  # לא מוחקים – רושמים ומנסים בריצה הבאה
            o["last_error"] = f"{iso(run_t)}: {e}"
            o["attempts"] = o.get("attempts", 0) + 1
            log(f"שגיאה בפקודה {o.get('id')}: {e}", error=True)
    # פקודות שבוצעו עוברות לארכיון (לא נמחקות)
    executed = [o for o in orders if o.get("status") == "executed"]
    if executed:
        state["orders"]["executed"] = state["orders"].get("executed", []) + executed
        state["orders"]["orders"] = [o for o in orders if o.get("status") != "executed"]
    return done_any


# ------------------------------------------------------------------ prices & value

def update_prices(state, run_t, log, field="Close", only_date=None):
    for p in state["portfolio"]["positions"]:
        try:
            h = daily(p["ticker"], "1mo")
            if only_date:
                h = h[h.index.date <= only_date]
            h = h.dropna(subset=[field])   # נר בלי מחיר (בורסה זרה/לפני פתיחה) – לא נכנס; NaN שובר את ה-JSON של האתר
            if h.empty:
                raise RuntimeError("אין מחיר תקין")
            ts = h.index[-1]
            cur, price = normalize_currency(currency_of(p["ticker"]), float(h[field].iloc[-1]))
            fx = fx_to_usd(cur, ts.date(), "Close")
            p["last_price"] = round(price, 4)
            p["last_fx"] = round(fx, 6)
            p["last_price_usd"] = round(price * fx, 4)
            p["last_price_at"] = f"{ts.date().isoformat()} · נמשך {ny_str(run_t)}"
            p["last_price_source"] = SOURCE
            p["value_usd"] = round(p["shares"] * price * fx, 2)
            p["pnl_usd"] = round(p["value_usd"] - p["amount_usd"], 2)
            p["pnl_pct"] = round(p["pnl_usd"] / p["amount_usd"] * 100, 2) if p["amount_usd"] else 0
            # שינוי יומי
            if len(h) >= 2 and not math.isnan(float(h["Close"].iloc[-2])):
                prev = float(h["Close"].iloc[-2])
                p["day_change_pct"] = round((float(h[field].iloc[-1]) / prev - 1) * 100, 2)
        except Exception as e:
            log(f"מחיר {p['ticker']}: {e}", error=True)


def portfolio_value(pf):
    invested = sum(p.get("value_usd", p["amount_usd"]) for p in pf["positions"])
    return round(pf["cash"] + invested, 2), round(invested, 2)


def stop_risk(pf):
    """סיכון לסטופ (החוקה, אורי 1.12.2026): לכל פוזיציה – מרחק לסטופ וההפסד בדולרים אם המחיר יורד לסטופ.
    הסטופ לא מוכר אוטומטית; חציה בסגירה = התראה לדזמונד/יוסטון."""
    total, missing, alerts = 0.0, [], []
    for p in pf["positions"]:
        stop, last = p.get("stop"), p.get("last_price")
        fx = p.get("last_fx") or p.get("entry_fx") or 1.0
        if not stop or not last:
            p["stop_dist_pct"] = None
            p["stop_risk_usd"] = None
            missing.append(p["ticker"])
            continue
        p["stop_usd"] = round(stop * fx, 4)
        p["stop_dist_pct"] = round((last - stop) / last * 100, 2)
        p["stop_risk_usd"] = round(max(0.0, p["shares"] * (last - stop) * fx), 2)
        p["stop_breached"] = last <= stop
        if p["stop_breached"]:
            alerts.append(p["ticker"])
        total += p["stop_risk_usd"]
    value, _ = portfolio_value(pf)
    pf["stop_risk"] = {"usd": round(total, 2), "pct": round(total / value * 100, 3) if value else 0,
                       "positions_without_stop": missing, "breached": alerts}
    return pf["stop_risk"]


def close_job(state, run_t, log, force=False, target=None):
    ny_today = run_t.astimezone(NY).date()
    # תאריך הסגירה = נר הסגירה האחרון של S&P 500 (בהרצה רגילה – היום); target = השלמת סגירה שהוחמצה
    spx = daily("^GSPC", "1mo").dropna(subset=["Close"])
    if target:
        spx = spx[spx.index.date <= target]
    bar_date = spx.index[-1].date()
    if target and bar_date != target:
        raise RuntimeError(f"אין נר סגירה של S&P 500 ל-{target}")
    if not force and not target and bar_date != ny_today:
        raise RuntimeError(f"נר הסגירה של היום ({ny_today}) עוד לא זמין – ננסה בריצה הבאה")
    update_prices(state, run_t, log, "Close", only_date=bar_date)
    pf = state["portfolio"]
    value, invested = portfolio_value(pf)
    sr = stop_risk(pf)
    bench = {}
    for k, sym in BENCHMARKS.items():
        try:
            h = daily(sym, "1mo")
            h = h[h.index.date <= bar_date].dropna(subset=["Close"])
            bench[k] = round(float(h["Close"].iloc[-1]), 4)
        except Exception as e:
            log(f"מדד {k}: {e}", error=True)
    hist = state["history"]["rows"]
    hist = [r for r in hist if r["date"] != bar_date.isoformat()]  # עדכון אותו יום, לא כפילות
    prev = next((r for r in reversed(hist) if r["date"] < bar_date.isoformat()), None)
    prev_value = prev["value"] if prev else state["portfolio"]["starting_capital"]
    start = state["portfolio"]["starting_capital"]
    row = {
        "date": bar_date.isoformat(), "value": value, "cash": round(pf["cash"], 2), "invested": invested,
        "daily_change_usd": round(value - prev_value, 2),
        "daily_change_pct": round((value / prev_value - 1) * 100, 3),
        "total_return_pct": round((value / start - 1) * 100, 3),
        "stop_risk_usd": sr["usd"], "stop_risk_pct": sr["pct"], "stop_breached": sr["breached"],
        "bench": bench, "recorded_at": iso(run_t), "source": f"{SOURCE} – מחירי סגירה {bar_date.strftime('%d.%m.%Y')}",
    }
    hist.append(row)
    hist.sort(key=lambda r: r["date"])
    state["history"]["rows"] = hist
    pf["value"] = value
    pf["invested_value"] = invested
    pf["daily_change_pct"] = row["daily_change_pct"]
    pf["daily_change_usd"] = row["daily_change_usd"]
    pf["total_return_pct"] = row["total_return_pct"]
    pf["valuation_date"] = bar_date.isoformat()
    log(f"סגירה {bar_date}: שווי {value:,.2f}$ ({row['daily_change_pct']:+.2f}%)")
    update_m2(state, log)


def update_m2(state, log):
    """M2 מ-FRED (חינם, בלי מפתח). חודשי, מתפרסם באיחור של כחודש."""
    try:
        import io
        import requests
        r = requests.get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=M2SL", timeout=30)
        r.raise_for_status()
        df = pd.read_csv(io.StringIO(r.text))
        df.columns = ["date", "value"]
        df = df[df["date"] >= "2025-01-01"]
        state["m2"] = {"source": "FRED, St. Louis Fed – M2SL (מיליארדי $, חודשי, מנוכה עונתיות)",
                       "fetched_at": iso(now_utc()),
                       "rows": [{"date": d, "value": float(v)} for d, v in zip(df["date"], df["value"])]}
    except Exception as e:
        log(f"M2: {e}", error=True)


# ------------------------------------------------------------------ main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="auto", choices=["auto", "open", "close"])
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()

    run_t = now_utc()
    ny = run_t.astimezone(NY)
    state = {
        "portfolio": load("portfolio.json", None),
        "orders": load("pending_orders.json", {"orders": [], "executed": []}),
        "trades": load("trades.json", {"trades": []}),
        "history": load("history.json", {"rows": []}),
        "m2": load("m2.json", {"rows": []}),
    }
    status = load("status.json", {"runs": [], "errors": []})
    msgs, had_error = [], False

    def log(m, error=False):
        nonlocal had_error
        print(("ERROR: " if error else "") + m)
        msgs.append(m)
        if error:
            had_error = True
            status["errors"] = (status.get("errors", []) + [{"at": iso(run_t), "msg": m}])[-30:]

    trading = is_trading_day(ny.date())
    want_open = a.mode in ("auto", "open")
    want_close = a.mode in ("auto", "close")
    did = []
    # השלמת סגירות שהוחמצו (GitHub לפעמים מעכב/מדלג על ריצות מתוזמנות) – כל יום מסחר שעבר בלי שורה ב-history
    if a.mode in ("auto", "close"):
        last = status.get("last_close_date")
        if last:
            d = dt.date.fromisoformat(last) + dt.timedelta(days=1)
            while d < ny.date():
                if is_trading_day(d):
                    try:
                        close_job(state, run_t, log, target=d)
                        status["last_close_date"] = d.isoformat()
                        status["last_close_run"] = iso(run_t)
                        did.append(f"close {d.isoformat()} (השלמה)")
                    except Exception as e:
                        log(f"השלמת סגירה {d} נכשלה: {e}", error=True)
                        break
                d += dt.timedelta(days=1)
    if not trading and not a.force:
        log(f"{ny.date()} אינו יום מסחר ב-NYSE – אין מה לעשות")
    else:
        today = ny.date().isoformat()
        # שלב הפתיחה
        if want_open and (a.force or (ny.time() >= OPEN_AFTER and status.get("last_open_date") != today)):
            try:
                execute_orders(state, run_t, log)
                update_prices(state, run_t, log, "Close")  # בזמן המסחר: המחיר האחרון
                stop_risk(state["portfolio"])
                status["last_open_date"] = today
                status["last_open_run"] = iso(run_t)
                did.append("open")
            except Exception as e:
                log(f"שלב הפתיחה נכשל: {e}\n{traceback.format_exc()}", error=True)
        # שלב הסגירה
        if want_close and (a.force or (ny.time() >= CLOSE_AFTER and status.get("last_close_date") != today)):
            try:
                if state["orders"]["orders"]:
                    execute_orders(state, run_t, log)  # ניסיון חוזר לפקודות שעוד לא בוצעו
                close_job(state, run_t, log, force=a.force)
                status["last_close_date"] = state["portfolio"].get("valuation_date", today) if a.force else today
                status["last_close_run"] = iso(run_t)
                did.append("close")
            except Exception as e:
                log(f"שלב הסגירה נכשל: {e}\n{traceback.format_exc()}", error=True)

    if did:
        state["portfolio"]["last_updated"] = iso(run_t)
        state["portfolio"]["last_updated_ny"] = ny_str(run_t)
        save("portfolio.json", state["portfolio"])
        save("pending_orders.json", state["orders"])
        save("trades.json", state["trades"])
        save("history.json", state["history"])
        save("m2.json", state["m2"])
    if not did and not had_error and not a.force:
        return 0  # שום דבר לא קרה – לא כותבים (כדי לא ליצור קומיט בכל ריצה)
    status["runs"] = (status.get("runs", []) + [{
        "at": iso(run_t), "ny": ny_str(run_t), "mode": a.mode, "force": a.force,
        "did": did, "ok": not had_error, "notes": msgs[-8:],
    }])[-40:]
    status["last_run"] = iso(run_t)
    save("status.json", status)
    return 1 if had_error else 0


if __name__ == "__main__":
    sys.exit(main())
