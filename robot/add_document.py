# -*- coding: utf-8 -*-
"""מוסיף מסמך לעמוד "מסמכים" באתר (data/documents.json). יוסטון מריץ; הרובוט לא משתמש בזה.

סוגים:
  weekly – סקירה שבועית (מוצגת מיד).
  entry  – דוח "סיבה לכניסה" לפוזיציה (מוצג רק אחרי שהקנייה בוצעה). בדרך כלל נוסף אוטומטית ע"י add_order.py.

שימוש (מתוך urion-capital/):
  python robot/add_document.py weekly docs/weekly/2026-12-05-weekly.pdf --title "סקירה שבועית – 5.12.2026" --date 2026-12-05 --summary "שורה אחת"
  python robot/add_document.py entry docs/2026-12-01-NVDA.pdf --ticker NVDA --company "NVIDIA" --title "NVIDIA – למה נכנסנו" --date 2026-12-01
  python robot/add_document.py --remove docs/weekly/2026-12-05-weekly.pdf
"""
import argparse, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "data", "documents.json")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("type", nargs="?", choices=["weekly", "entry"])
    p.add_argument("pdf", nargs="?")
    p.add_argument("--title"); p.add_argument("--date"); p.add_argument("--summary")
    p.add_argument("--ticker"); p.add_argument("--company")
    p.add_argument("--remove")
    a = p.parse_args()
    with open(PATH, encoding="utf-8") as f:
        docs = json.load(f)
    if a.remove:
        before = len(docs["documents"])
        docs["documents"] = [d for d in docs["documents"] if d.get("pdf") != a.remove]
        print(f"הוסרו {before - len(docs['documents'])}")
    else:
        if not (a.type and a.pdf and a.title and a.date):
            sys.exit("חסר: type, pdf, --title, --date")
        if not os.path.exists(os.path.join(ROOT, a.pdf)):
            sys.exit(f"הקובץ לא נמצא בריפו: {a.pdf}")
        if a.type == "entry" and not a.ticker:
            sys.exit("entry דורש --ticker")
        docs["documents"] = [d for d in docs["documents"] if d.get("pdf") != a.pdf]
        d = {"type": a.type, "title": a.title, "date": a.date, "pdf": a.pdf}
        for k in ("ticker", "company", "summary"):
            if getattr(a, k):
                d[k] = getattr(a, k)
        docs["documents"].append(d)
        print(f"נוסף: {a.type} · {a.title}")
    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(docs, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
