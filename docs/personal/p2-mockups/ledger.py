# One fictional ledger for every P2 screen (December 1-13, 2026, FCFA). Every figure shown is derived here.
# Rules mirror P1: transfers are neither income nor expense; a same-currency fee = sent - received, counted apart;
# estimated balance = last declaration + operations after it; excluded rows count nowhere.

ACCOUNTS = [
    dict(id="momo", name="Mobile money", sub="T-Money", declared=42000, declared_on="1 déc.", color="#C7A46A"),
    dict(id="bank", name="Banque", sub="Compte courant", declared=3500, declared_on="30 nov.", color="#174B3B"),
    dict(id="cash", name="Espèces", sub="Portefeuille", declared=14000, declared_on="1 déc.", color="#D9CBB5"),
]
ACC = {a["id"]: a for a in ACCOUNTS}
WEEK = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]
def weekday(day):  # December 1, 2026 is a Tuesday
    return WEEK[(day - 1 + 1) % 7]

# (day, account, label, category, amount, origin, excluded)
OPS = [
    (1, "bank", "Salaire novembre", "Salaire et revenus", 285000, "importée", False),
    (1, "cash", "Marché de Bè", "Alimentation", -6000, "déclarée", False),
    (2, "bank", "Loyer décembre", "Logement", -20000, "importée", False),
    (3, "cash", "Boulangerie du quartier", "Alimentation", -3500, "déclarée", False),
    (4, "momo", "Envoi à maman", "Famille et solidarité", -13500, "importée", False),
    (5, "cash", "Zémidjan Adidogomé", "Transport", -2500, "déclarée", False),
    (6, "cash", "Courses de la semaine", "Alimentation", -9000, "déclarée", False),
    (7, "bank", "Aide à Kossi", "Famille et solidarité", -18500, "importée", False),
    (9, "momo", "Pharmacie du Grand Marché", "Santé", -8150, "importée", False),
    (9, "momo", "Taxi-moto Bè", "Transport", -3000, "importée", False),
    (9, "momo", "Taxi aéroport", "Transport", -4000, "importée", True),  # duplicate, excluded
    (10, "cash", "Poisson et légumes", "Alimentation", -6000, "déclarée", False),
    (12, "cash", "Taxi-moto Tokoin", "Transport", -3500, "déclarée", False),
    (13, "momo", "Recharge crédit", "Téléphone et internet", -2000, "déclarée", False),
]
# (day, from, to, sent, received, label)
TRANSFERS = [
    (5, "bank", "cash", 35000, 35000, "Retrait au guichet"),
    (11, "bank", "momo", 50000, 49500, "Banque → Mobile money"),
]

def fmt(n):
    return f"{abs(n):,}".replace(",", " ")

def flows(acc):
    total = 0
    for d, ac, lab, cat, amt, org, exc in OPS:
        if ac == acc and not exc:
            total += amt
    for d, fr, to, sent, rec, lab in TRANSFERS:
        if fr == acc:
            total -= sent
        if to == acc:
            total += rec
    return total

def op_count(acc):
    n = sum(1 for o in OPS if o[1] == acc and not o[6])
    return n + sum(1 for t in TRANSFERS if acc in (t[1], t[2]))

BAL = {a["id"]: a["declared"] + flows(a["id"]) for a in ACCOUNTS}
TOTAL = sum(BAL.values())
INCOME = sum(o[4] for o in OPS if o[4] > 0 and not o[6])
EXPENSES = -sum(o[4] for o in OPS if o[4] < 0 and not o[6])
FEES = sum(t[3] - t[4] for t in TRANSFERS if t[3] > t[4])
OUT = EXPENSES + FEES
NET = INCOME - OUT

CATS = {}
for o in OPS:
    if o[4] < 0 and not o[6]:
        CATS[o[3]] = CATS.get(o[3], 0) - o[4]
CATS_SORTED = sorted(CATS.items(), key=lambda kv: -kv[1])

DAILY = [0] * 13
for o in OPS:
    if o[4] < 0 and not o[6]:
        DAILY[o[0] - 1] -= o[4]
for t in TRANSFERS:
    DAILY[t[0] - 1] += t[3] - t[4]

# spending by account x category (for the flow chart); fees as their own destination
FLOWS = {}
for o in OPS:
    if o[4] < 0 and not o[6]:
        FLOWS[(o[1], o[3])] = FLOWS.get((o[1], o[3]), 0) - o[4]
for t in TRANSFERS:
    if t[3] > t[4]:
        FLOWS[(t[1], "Frais de virement")] = FLOWS.get((t[1], "Frais de virement"), 0) + t[3] - t[4]

# previous months: totals only (income, expenses by category, fees). December comes from OPS.
PREV = [
    ("Juil.", "juillet", 260000, 500, {"Famille et solidarité": 52000, "Alimentation": 61200, "Logement": 20000, "Transport": 24000, "Santé": 9500, "Téléphone et internet": 6000, "Tontine": 25000, "Loisirs": 19500}),
    ("Août", "août", 240000, 1000, {"Famille et solidarité": 68000, "Alimentation": 58400, "Logement": 20000, "Transport": 21500, "Santé": 4000, "Téléphone et internet": 6000, "Tontine": 25000, "Loisirs": 48500}),
    ("Sept.", "septembre", 285000, 500, {"Famille et solidarité": 31000, "Alimentation": 55000, "Logement": 20000, "Transport": 26000, "Scolarité": 45000, "Téléphone et internet": 6000, "Tontine": 25000, "Santé": 11500}),
    ("Oct.", "octobre", 270000, 500, {"Famille et solidarité": 45000, "Alimentation": 63600, "Logement": 20000, "Transport": 25000, "Santé": 21000, "Téléphone et internet": 6000, "Tontine": 25000, "Loisirs": 25000}),
    ("Nov.", "novembre", 285000, 500, {"Famille et solidarité": 41300, "Alimentation": 58000, "Logement": 20000, "Transport": 24000, "Santé": 7500, "Téléphone et internet": 6000, "Tontine": 25000, "Loisirs": 31500}),
]
MONTHS = []
for short, long_, inc, fee, cats in PREV:
    exp = sum(cats.values())
    MONTHS.append(dict(short=short, long=long_, income=inc, expenses=exp, fees=fee, out=exp + fee, net=inc - exp - fee,
                       cats=sorted(cats.items(), key=lambda kv: -kv[1]), partial=False))
MONTHS.append(dict(short="Déc.", long="décembre", income=INCOME, expenses=EXPENSES, fees=FEES, out=OUT, net=NET, cats=CATS_SORTED, partial=True))

# ---- the arithmetic the screens rely on
assert BAL == {"momo": 64850, "bank": 165000, "cash": 18500}, BAL
assert TOTAL == 248350
assert (INCOME, EXPENSES, FEES, OUT, NET) == (285000, 95650, 500, 96150, 188850)
assert sum(a["declared"] for a in ACCOUNTS) + NET == TOTAL  # declarations + net flows = estimated total (transfers cancel out, fees are the only leak)
assert sum(DAILY) == OUT and sum(CATS.values()) == EXPENSES and sum(FLOWS.values()) == OUT
assert (op_count("momo"), op_count("bank"), op_count("cash")) == (5, 5, 7)
assert [m["out"] for m in MONTHS[:5]] == [217700, 252400, 220000, 231100, 213800], [m["out"] for m in MONTHS[:5]]

# the "add an expense" demo: 6 500 at Marché d'Adawlato, cash, today
ADD_DEMO = 6500
assert BAL["cash"] - ADD_DEMO == 12000 and TOTAL - ADD_DEMO == 241850 and NET - ADD_DEMO == 182350

if __name__ == "__main__":
    print("balances", BAL, "total", TOTAL)
    print("in", INCOME, "expenses", EXPENSES, "fees", FEES, "out", OUT, "net", NET)
    print("cats", CATS_SORTED)
    print("daily", DAILY)
    print("flows", FLOWS)
    for m in MONTHS:
        print(m["short"], m["income"], m["out"], m["net"])
