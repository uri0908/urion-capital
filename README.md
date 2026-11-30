# URION Capital
*Young Vision. Timeless Ambition*

אתר ציבורי של תיק השקעות **דמו** (כסף מדומה). אינו ייעוץ השקעות.

- `index.html`, `documents.html`, `team.html`, `about.html` – האתר (GitHub Pages).
- `data/` – מקור האמת של התיק: `portfolio.json`, `pending_orders.json`, `trades.json`, `history.json`, `m2.json`, `documents.json`, `team.json`, `status.json`.
- `robot/robot.py` – רובוט (GitHub Actions, בלי AI): מבצע פקודות ממתינות במחיר הפתיחה של יום המסחר הבא ומעדכן את שווי התיק אחרי הסגירה (שעון ניו יורק, ימי מסחר של NYSE).
- `robot/add_order.py` – הוספת פקודה ממתינה אחרי אישור מנהל התיק.
- `docs/` – מסמכי מחקר (PDF) של פוזיציות שנכנסו לתיק.

מחירים: Yahoo Finance דרך yfinance. M2: FRED.
