# -*- coding: utf-8 -*-
"""
הוספת פקודה ממתינה (רק אחרי "מאשר" של אורי על עסקה ספציפית). יוסטון מריץ את זה במחשב, ואז git push.
הרובוט יבצע אותה ביום המסחר הבא לפי מחיר הפתיחה.

דוגמאות:
  python robot/add_order.py BUY NVDA 3 --company "NVIDIA Corporation" --sector "Information Technology" \
      --approval "אורי: מאשר NVDA 3 מנות" --horizon "שנה-שנתיים" --stop 158 --cap-class "מגה" \
      --report docs/2026-12-01-NVDA.pdf --doc-title "NVIDIA – דוח מחקר" --doc-date 2026-12-01
  python robot/add_order.py SELL AMD 2 --approval "אורי: מאשר מכירת 2 מנות AMD"
  python robot/add_order.py --cancel O-20261201-NVDA-BUY --reason "אורי ביטל"
  python robot/add_order.py --list
"""
import argparse
import datetime as dt
import json
import os
from pathlib import Path

DATA = Path(os.environ.get("URION_DATA", Path(__file__).resolve().parent.parent / "data"))


def load(n, d):
    p = DATA / n
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else d


def save(n, o):
    (DATA / n).write_text(json.dumps(o, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("action", nargs="?", choices=["BUY", "SELL"])
    ap.add_argument("ticker", nargs="?")
    ap.add_argument("portions", nargs="?", type=int)
    ap.add_argument("--company", default="")
    ap.add_argument("--sector", default="")
    ap.add_argument("--approval", default="")
    ap.add_argument("--horizon", default="")
    ap.add_argument("--stop", type=float)
    ap.add_argument("--cap-class", default="")
    ap.add_argument("--moves-with", default="", help="טיקרים מופרדים בפסיק (כלל ה-2)")
    ap.add_argument("--report", default="", help="נתיב ה-PDF בתוך הריפו (docs/...)")
    ap.add_argument("--doc-title", default="")
    ap.add_argument("--doc-date", default="")
    ap.add_argument("--cancel")
    ap.add_argument("--reason", default="")
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args()

    book = load("pending_orders.json", {"orders": [], "executed": []})
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if a.list:
        for o in book["orders"]:
            print(o["id"], o["status"], o.get("last_error", ""))
        return
    if a.cancel:
        o = next((o for o in book["orders"] if o["id"] == a.cancel), None)
        if not o:
            raise SystemExit(f"לא נמצאה פקודה ממתינה {a.cancel}")
        o.update({"status": "cancelled", "cancelled_at": now, "cancel_reason": a.reason})
        book["cancelled"] = book.get("cancelled", []) + [o]
        book["orders"] = [x for x in book["orders"] if x["id"] != a.cancel]
        save("pending_orders.json", book)
        print(f"בוטלה: {a.cancel}")
        return

    if not (a.action and a.ticker and a.portions):
        raise SystemExit("צריך: BUY/SELL TICKER PORTIONS")
    max_p = 100 if (a.cap_class or "").upper() == "ETF" else 5   # חוקה: ETF מדדים – בלי תקרה
    if not 1 <= a.portions <= max_p:
        raise SystemExit(f"מנות: 1 עד {max_p}")
    if not a.approval:
        raise SystemExit("חובה --approval עם הנוסח של אורי ('מאשר ...')")
    oid = f"O-{now[:10].replace('-', '')}-{a.ticker}-{a.action}"
    if any(o["id"] == oid for o in book["orders"]):
        oid += "-" + now[11:19].replace(":", "")
    order = {
        "id": oid, "status": "pending", "created_at": now, "approval": a.approval,
        "action": a.action, "ticker": a.ticker.upper(), "portions": a.portions,
        "amount_usd": a.portions * 1000 if a.action == "BUY" else None,
        "company": a.company, "sector": a.sector, "thesis_horizon": a.horizon, "stop": a.stop,
        "market_cap_class": a.cap_class,
        "moves_with": [t.strip() for t in a.moves_with.split(",") if t.strip()],
        "report": a.report,
        "execution": "מחיר הפתיחה של יום המסחר הבא",
    }
    book["orders"].append(order)
    save("pending_orders.json", book)

    if a.report:  # המסמך מוצג באתר רק אחרי שהקנייה בוצעה בפועל
        docs = load("documents.json", {"documents": []})
        if not any(d["pdf"] == a.report for d in docs["documents"]):
            docs["documents"].append({
                "type": "entry",
                "ticker": order["ticker"], "company": a.company,
                "title": a.doc_title or f"{a.company} – דוח מחקר", "date": a.doc_date or now[:10],
                "pdf": a.report,
            })
            save("documents.json", docs)
    print(f"נוספה פקודה: {oid}")


if __name__ == "__main__":
    main()
