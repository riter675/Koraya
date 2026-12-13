# Generates the KORAYA Personnel phone artboards (shared shell, one file per screen).
import io, os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "project")

FONT = '<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&amp;family=Newsreader:ital,opsz,wght@1,6..72,400..500&amp;display=swap" rel="stylesheet">'
CSS = """body{margin:0}
a{color:#C7A46A;text-decoration:none}a:hover{color:#E2C690}
@keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes sheet{from{transform:translateY(100%)}to{transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes shimmer{0%{background-position:-200px 0}100%{background-position:200px 0}}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
.r1{animation:rise 420ms cubic-bezier(.2,.8,.2,1) both}.r2{animation:rise 420ms 60ms cubic-bezier(.2,.8,.2,1) both}.r3{animation:rise 420ms 120ms cubic-bezier(.2,.8,.2,1) both}.r4{animation:rise 420ms 180ms cubic-bezier(.2,.8,.2,1) both}
.sheet{animation:sheet 320ms cubic-bezier(.2,.8,.2,1) both}.scrim{animation:fade 200ms ease-out both}
.press{transition:transform 120ms ease-out}.press:active{transform:scale(.97)}
.sk{background:linear-gradient(90deg,#142B37 0,#1D3A48 50%,#142B37 100%) #142B37;background-size:400px 100%;animation:shimmer 1.2s linear infinite;border-radius:12px}
.scroll::-webkit-scrollbar{display:none}
@media (prefers-reduced-motion:reduce){*{animation-duration:1ms!important;animation-delay:0ms!important}}"""

def page(title, body, w=390, h=844):
    return f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONT}
<style>
{CSS}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
"""

PHONE = 'width:390px;height:844px;position:relative;overflow:hidden;background:#0B1720;color:#F1EBDD;font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums;box-sizing:border-box'
MUTED = '#A9B4B8'
TINT = {"cash": "#D9CBB5", "momo": "#C7A46A", "bank": "#5E9C84", "eur": "#8E9A93"}

def mod(kind, s=28):
    t = TINT[kind]
    return (f'<svg width="{s}" height="{round(s*28/24)}" viewBox="0 0 24 28" aria-hidden="true">'
            f'<polygon points="12,0 24,7 12,14 0,7" fill="{t}"/>'
            f'<polygon points="0,7 12,14 12,28 0,21" fill="{t}" fill-opacity=".55"/>'
            f'<polygon points="12,14 24,7 24,21 12,28" fill="{t}" fill-opacity=".8"/></svg>')

ICON = {
    "plus": '<path d="M12 5v14M5 12h14"/>',
    "swap": '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
    "check": '<path d="M5 12l4 4 10-10"/>',
    "import": '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    "back": '<path d="M15 5l-7 7 7 7"/>',
    "home": '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    "cards": '<path d="M4 7h16v12H4zM4 11h16"/>',
    "chart": '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    "pen": '<path d="M4 20l4-1 11-11-3-3L5 16z"/>',
    "lock": '<path d="M6 11h12v9H6zM9 11V8a3 3 0 016 0v3"/>',
    "info": '<path d="M12 8h.01M11 12h1v5h1"/><circle cx="12" cy="12" r="9"/>',
    "chev": '<path d="M9 5l7 7-7 7"/>',
    "down": '<path d="M6 9l6 6 6-6"/>',
    "x": '<path d="M6 6l12 12M18 6L6 18"/>',
    "wifi": '<path d="M3 3l18 18M8.5 16.5a5 5 0 017 0M5 13a10 10 0 015-2.7M19 13a10 10 0 00-2.3-1.6M12 20h.01"/>',
    "alert": '<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>',
}
def ic(name, color="#F1EBDD", s=22, sw=2):
    return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICON[name]}</svg>'

def tabbar(active):
    def tab(key, label, icon, href):
        on = key == active
        col = "#F1EBDD" if on else MUTED
        dot = '<span style="width:4px;height:4px;border-radius:2px;background:#C7A46A"></span>' if on else '<span style="width:4px;height:4px"></span>'
        cur = ' aria-current="page"' if on else ''
        return (f'<a href="{href}"{cur} style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;color:{col};font-size:12px;font-weight:{600 if on else 500};padding-top:10px">'
                f'{ic(icon, col, 22)}<span>{label}</span>{dot}</a>')
    plus = ('<a href="AddOperation.dc.html" aria-label="Déclarer une opération" class="press" style="width:56px;height:56px;margin-top:-18px;border-radius:20px;background:#C7A46A;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(199,164,106,.28)">'
            + ic("plus", "#0B1720", 26, 2.4) + '</a>')
    return ('<nav aria-label="Navigation principale" style="position:absolute;left:0;right:0;bottom:0;height:86px;background:rgba(11,23,32,.94);border-top:1px solid #1D3A48;display:flex;align-items:flex-start;padding:0 8px 18px;box-sizing:border-box">'
            + tab("home", "Accueil", "home", "Home.dc.html") + tab("accounts", "Comptes", "cards", "Account.dc.html")
            + '<span style="flex:1;display:flex;justify-content:center">' + plus + '</span>'
            + tab("month", "Bilan", "chart", "Month.dc.html") + tab("import", "Importer", "import", "Home.dc.html") + '</nav>')

def topbar(title, back="Home.dc.html", right=""):
    return (f'<div style="display:flex;align-items:center;gap:12px;padding:0 20px;height:48px">'
            f'<a href="{back}" aria-label="Retour" class="press" style="width:44px;height:44px;margin-left:-10px;border-radius:14px;display:flex;align-items:center;justify-content:center">{ic("back")}</a>'
            f'<span style="flex:1;font-size:17px;font-weight:600;text-align:center;margin-right:34px">{title}</span>{right}</div>')

def screen(inner, tab=None, pad_bottom=110):
    bar = tabbar(tab) if tab else ""
    return (f'<div style="{PHONE}"><div class="scroll" style="position:absolute;inset:0;overflow-y:auto;padding:52px 0 {pad_bottom}px;box-sizing:border-box">'
            + inner + '</div>' + bar + '</div>')

def badge(text, icon=None, color="#F1EBDD", dashed=False):
    st = "border:1px dashed #A9B4B8;color:#A9B4B8" if dashed else "background:#1D3A48"
    i = ic(icon, color, 12, 2.6) if icon else ""
    return f'<span style="display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:5px 11px;{st};font-size:12px;font-weight:600">{i}{text}</span>'

def oprow(href, letter, lcolor, title, sub, amount, acolor="#F1EBDD", dim=False, transfer=False):
    av = (f'<span style="width:44px;height:44px;border-radius:14px;background:#1D3A48;display:flex;align-items:center;justify-content:center">{ic("swap", "#F1EBDD", 20)}</span>'
          if transfer else f'<span style="width:44px;height:44px;border-radius:14px;background:#1D3A48;display:flex;align-items:center;justify-content:center;font-weight:700;color:{lcolor}">{letter}</span>')
    op = "opacity:.6;" if dim else ""
    return (f'<a href="{href}" class="press" style="{op}display:flex;align-items:center;gap:14px;padding:10px 20px;color:#F1EBDD">{av}'
            f'<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{title}</span>'
            f'<span style="font-size:13px;color:{MUTED}">{sub}</span></span><span style="font-size:16px;font-weight:600;color:{acolor};white-space:nowrap">{amount}</span></a>')

def btn(label, href, primary=True):
    st = "background:#C7A46A;color:#0B1720" if primary else "border:1px solid #3A5562;color:#F1EBDD"
    return f'<a href="{href}" class="press" style="height:56px;border-radius:18px;{st};display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:600">{label}</a>'

def section_label(t):
    return f'<h2 style="margin:0;padding:0 20px;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{MUTED}">{t}</h2>'

CUBE = ('<polygon points="50,0 73.3,13.4 23.3,42.3 0,28.9" fill="#F1EBDD"/><polygon points="73.3,71.2 23.3,100 23.3,42.3 73.3,13.4" fill="#8E9A93"/><polygon points="0,86.6 23.3,100 23.3,42.3 0,28.9" fill="#D9CBB5"/>',
        '<polygon points="76.8,46.3 100,59.8 50,88.6 26.8,75.2" fill="#F1EBDD"/><polygon points="100,86.6 50,115.5 50,88.6 100,59.8" fill="#8E9A93"/><polygon points="26.8,102 50,115.5 50,88.6 26.8,75.2" fill="#D9CBB5"/>',
        '<polygon points="76.8,15.4 100,28.9 76.8,42.3 53.5,28.9" fill="#C7A46A"/><polygon points="100,55.7 76.8,69.1 76.8,42.3 100,28.9" fill="#8E9A93"/><polygon points="53.5,55.7 76.8,69.1 76.8,42.3 53.5,28.9" fill="#D9CBB5"/>')
def cube(w, animate=True, missing=()):
    gs = ""
    for i, g in enumerate(CUBE):
        if i in missing:
            continue
        cls = f' class="r{i+1}"' if animate else ""
        gs += f'<g{cls}>{g}</g>'
    return f'<svg viewBox="0 0 100 115.5" width="{w}" height="{round(w*1.155)}" aria-hidden="true">{gs}</svg>'

FILES = {}

# 01 Welcome
FILES["Welcome"] = page("Ouverture de l'espace personnel", screen(f"""
<div style="display:flex;flex-direction:column;gap:22px;padding:28px 24px 0">
<div style="display:flex;justify-content:center;padding:12px 0">{cube(112)}</div>
<div class="r2" style="display:flex;flex-direction:column;gap:12px">
<span style="font-family:Newsreader,serif;font-style:italic;font-size:22px;color:#C7A46A">Bienvenue, Ama.</span>
<h1 style="margin:0;font-size:34px;line-height:1.08;font-weight:650;font-stretch:110%;letter-spacing:-.01em">Un espace à vous, et à personne d'autre.</h1>
</div>
<ul class="r3" style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:16px;font-size:15px;line-height:1.45;color:{MUTED}">
<li style="display:flex;gap:12px">{ic("lock", "#C7A46A", 20)}<span>Aucun collègue ni administrateur d'entreprise n'y a accès, par aucun chemin.</span></li>
<li style="display:flex;gap:12px">{ic("cards", "#C7A46A", 20)}<span>Espèces, mobile money, banque : suivez tous vos comptes au même endroit.</span></li>
<li style="display:flex;gap:12px">{ic("x", "#C7A46A", 20)}<span>Fermer votre compte KORAYA efface définitivement cet espace.</span></li>
</ul>
<div class="r4" style="display:flex;flex-direction:column;gap:12px">
<button type="button" class="press" style="height:56px;border-radius:18px;border:1px solid #3A5562;background:transparent;color:#F1EBDD;font:500 16px Archivo,sans-serif;display:flex;align-items:center;justify-content:space-between;padding:0 18px"><span style="color:{MUTED}">Devise principale</span><span style="display:flex;align-items:center;gap:6px;font-weight:600">FCFA (XOF) {ic("down", "#F1EBDD", 18)}</span></button>
{btn("Ouvrir mon espace", "Home.dc.html")}
<p style="margin:0;text-align:center;font-size:13px;color:{MUTED}">Phase de test : données fictives uniquement.</p>
</div>
</div>""", pad_bottom=24))

# 02 Home
acc_cards = ""
for href, kind, name, sub, amount, basis in [
    ("Account.dc.html", "momo", "Mobile money", "T-Money", "64 850", "Estimé"),
    ("Account.dc.html", "bank", "Banque", "Compte courant", "165 000", "Estimé"),
    ("Account.dc.html", "cash", "Espèces", "Portefeuille", "18 500", "Estimé"),
    ("Declare.dc.html", "eur", "Banque EUR", "Compte épargne", "—", "Non déclaré"),
]:
    amt = f'<span style="font-size:20px;font-weight:650">{amount}</span>' if amount != "—" else f'<span style="font-size:15px;font-weight:600;color:#C7A46A">Déclarer un solde</span>'
    acc_cards += (f'<a href="{href}" class="press" style="flex:0 0 148px;height:150px;box-sizing:border-box;border-radius:22px;background:#142B37;padding:16px;display:flex;flex-direction:column;justify-content:space-between;color:#F1EBDD">'
                  f'{mod(kind, 26)}<span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:14px;font-weight:600">{name}</span><span style="font-size:12px;color:{MUTED}">{sub} · {basis}</span>{amt}</span></a>')
FILES["Home"] = page("Accueil de l'espace personnel", screen(f"""
<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 20px 0">
<span style="display:flex;align-items:center;gap:12px"><span style="width:40px;height:40px;border-radius:14px;background:#1D3A48;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px">AK</span><span style="font-family:Newsreader,serif;font-style:italic;font-size:19px;color:#C7A46A">Bonsoir Ama</span></span>
<button type="button" class="press" aria-label="Changer d'espace : Personnel" style="height:36px;border-radius:999px;border:1px solid #3A5562;background:transparent;color:#F1EBDD;font:600 13px Archivo,sans-serif;display:flex;align-items:center;gap:6px;padding:0 12px">Personnel {ic("down", "#F1EBDD", 16)}</button>
</div>
<div class="r1" style="padding:28px 20px 0;display:flex;flex-direction:column;gap:6px">
<span style="font-size:14px;color:{MUTED}">Solde estimé · FCFA</span>
<span style="font-size:52px;line-height:1;font-weight:650;font-stretch:112%;letter-spacing:-.02em">248 350</span>
<a href="Account.dc.html" style="font-size:13px;color:{MUTED};display:flex;align-items:center;gap:4px;margin-top:6px">3 comptes estimés depuis vos déclarations · 1 compte EUR sans solde {ic("chev", MUTED, 14)}</a>
</div>
<div class="r2" style="display:flex;justify-content:space-between;padding:24px 28px 0">
<a href="AddOperation.dc.html" class="press" style="display:flex;flex-direction:column;align-items:center;gap:8px;font-size:13px;color:#F1EBDD"><span style="width:56px;height:56px;border-radius:20px;background:#1D3A48;display:flex;align-items:center;justify-content:center">{ic("plus")}</span>Ajouter</a>
<a href="Transfer.dc.html" class="press" style="display:flex;flex-direction:column;align-items:center;gap:8px;font-size:13px;color:#F1EBDD"><span style="width:56px;height:56px;border-radius:20px;background:#1D3A48;display:flex;align-items:center;justify-content:center">{ic("swap")}</span>Virement</a>
<a href="Declare.dc.html" class="press" style="display:flex;flex-direction:column;align-items:center;gap:8px;font-size:13px;color:#F1EBDD"><span style="width:56px;height:56px;border-radius:20px;background:#1D3A48;display:flex;align-items:center;justify-content:center">{ic("check")}</span>Solde</a>
<a href="Home.dc.html" class="press" style="display:flex;flex-direction:column;align-items:center;gap:8px;font-size:13px;color:#F1EBDD"><span style="width:56px;height:56px;border-radius:20px;background:#1D3A48;display:flex;align-items:center;justify-content:center">{ic("import")}</span>Importer</a>
</div>
<div class="r3 scroll" style="display:flex;gap:12px;overflow-x:auto;padding:24px 20px 0">{acc_cards}</div>
<a href="Month.dc.html" class="r4 press" style="margin:20px 20px 0;border-radius:22px;background:#142B37;padding:18px;display:flex;flex-direction:column;gap:12px;color:#F1EBDD">
<span style="display:flex;justify-content:space-between;font-size:14px"><span style="font-weight:600">Décembre, jusqu'au 13</span><span style="color:{MUTED};display:flex;align-items:center;gap:4px">Bilan {ic("chev", MUTED, 14)}</span></span>
<span style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:12px;color:{MUTED}">Entrées</span><span style="font-size:16px;font-weight:650;color:#8FD1AE">+ 285 000</span></span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:12px;color:{MUTED}">Sorties et frais</span><span style="font-size:16px;font-weight:650">− 96 150</span></span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:12px;color:{MUTED}">Net</span><span style="font-size:16px;font-weight:650">+ 188 850</span></span>
</span></a>
<div style="display:flex;flex-direction:column;gap:6px;padding-top:24px">
{section_label("Récemment")}
{oprow("OpDeclared.dc.html", "R", "#C7A46A", "Recharge crédit", "Téléphone · Mobile money · déclarée", "− 2 000")}
{oprow("Account.dc.html", "", "", "Banque → Mobile money", "Virement · ni entrée ni sortie", "50 000", transfer=True)}
{oprow("OpImported.dc.html", "P", "#F1EBDD", "Pharmacie du Grand Marché", "Santé · Mobile money · importée", "− 8 150")}
{oprow("Month.dc.html", "S", "#8FD1AE", "Salaire novembre", "Revenus · Banque · importée", "+ 285 000", acolor="#8FD1AE")}
</div>""", tab="home"))

# 03 Account
FILES["Account"] = page("Compte mobile money", screen(f"""
{topbar("Mobile money")}
<div class="r1" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:16px 20px 0;text-align:center">
{mod("momo", 40)}
<span style="font-size:14px;color:{MUTED}">T-Money · FCFA</span>
<span style="font-size:48px;line-height:1;font-weight:650;font-stretch:112%;letter-spacing:-.02em">64 850</span>
{badge("Solde estimé, pas un relevé vérifié", "info", "#C7A46A")}
</div>
<div class="r2" style="margin:22px 20px 0;border-radius:22px;background:#142B37;padding:6px 18px">
<div style="display:flex;justify-content:space-between;padding:12px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">Votre déclaration du 1 déc.</span><span style="font-weight:600">42 000</span></div>
<div style="display:flex;justify-content:space-between;padding:12px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">5 opérations depuis</span><span style="font-weight:600">+ 22 850</span></div>
<div style="display:flex;justify-content:space-between;padding:12px 0;font-size:15px"><span style="font-weight:600">Solde estimé</span><span style="font-weight:700">64 850</span></div>
</div>
<div class="r3" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:16px 20px 0">
{btn("Déclarer le solde", "Declare.dc.html", False)}
{btn("Virement", "Transfer.dc.html", False)}
</div>
<div class="r4" role="tablist" aria-label="Contenu du compte" style="display:flex;gap:6px;margin:24px 20px 8px;padding:4px;border-radius:16px;background:#142B37">
<button type="button" role="tab" aria-selected="true" style="flex:1;height:40px;border:0;border-radius:12px;background:#1D3A48;color:#F1EBDD;font:600 14px Archivo,sans-serif">Opérations</button>
<button type="button" role="tab" aria-selected="false" style="flex:1;height:40px;border:0;border-radius:12px;background:transparent;color:{MUTED};font:600 14px Archivo,sans-serif">Déclarations de solde</button>
</div>
<div style="display:flex;flex-direction:column;gap:2px">
<span style="padding:12px 20px 4px;font-size:13px;color:{MUTED}">Aujourd'hui</span>
{oprow("OpDeclared.dc.html", "R", "#C7A46A", "Recharge crédit", "Téléphone et internet · déclarée", "− 2 000")}
<span style="padding:12px 20px 4px;font-size:13px;color:{MUTED}">Mercredi 11 déc.</span>
{oprow("Transfer.dc.html", "", "", "Depuis Banque", "Virement · reçu 49 500 sur 50 000", "+ 49 500", transfer=True)}
<span style="padding:12px 20px 4px;font-size:13px;color:{MUTED}">Lundi 9 déc.</span>
{oprow("OpImported.dc.html", "P", "#F1EBDD", "Pharmacie du Grand Marché", "Santé · importée", "− 8 150")}
{oprow("OpImported.dc.html", "T", "#F1EBDD", "Taxi-moto Bè", "Transport · importée", "− 3 000")}
<span style="padding:12px 20px 4px;font-size:13px;color:{MUTED}">Jeudi 5 déc.</span>
{oprow("OpDeclared.dc.html", "F", "#C7A46A", "Envoi à maman", "Famille et solidarité · déclarée", "− 13 500")}
</div>""", tab="accounts"))

# 04 Add operation (sheet over the home)
keys = ""
for k in ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "⌫"]:
    lab = ' aria-label="Effacer"' if k == "⌫" else ""
    keys += f'<button type="button"{lab} class="press" style="height:46px;border:0;border-radius:16px;background:transparent;color:#F1EBDD;font:500 24px Archivo,sans-serif">{k}</button>'
def field(label, value, kind=None):
    m = mod(kind, 18) if kind else ""
    return (f'<button type="button" class="press" style="height:52px;border:0;border-bottom:1px solid #2A4757;background:transparent;color:#F1EBDD;font:500 15px Archivo,sans-serif;display:flex;align-items:center;justify-content:space-between;padding:0 2px">'
            f'<span style="color:{MUTED}">{label}</span><span style="display:flex;align-items:center;gap:8px;font-weight:600">{m}{value}{ic("chev", MUTED, 16)}</span></button>')
FILES["AddOperation"] = page("Déclarer une opération", f"""<div style="{PHONE}">
<div aria-hidden="true" style="position:absolute;inset:0;padding:60px 20px;opacity:.35"><span style="font-size:52px;font-weight:650;font-stretch:112%">248 350</span></div>
<div class="scrim" style="position:absolute;inset:0;background:rgba(5,12,17,.6)"></div>
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="add-title" style="position:absolute;left:0;right:0;bottom:0;top:64px;background:#142B37;border-radius:28px 28px 0 0;padding:10px 20px 24px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px">
<span style="align-self:center;width:40px;height:5px;border-radius:3px;background:#3A5562"></span>
<div style="display:flex;align-items:center;justify-content:space-between"><h1 id="add-title" style="margin:0;font-size:20px;font-weight:650">Nouvelle opération</h1><a href="Home.dc.html" aria-label="Fermer" style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;margin-right:-10px">{ic("x")}</a></div>
<div role="radiogroup" aria-label="Sens" style="display:flex;gap:6px;padding:4px;border-radius:16px;background:#0B1720">
<button type="button" role="radio" aria-checked="true" style="flex:1;height:38px;border:0;border-radius:12px;background:#1D3A48;color:#F1EBDD;font:600 14px Archivo,sans-serif">Dépense</button>
<button type="button" role="radio" aria-checked="false" style="flex:1;height:38px;border:0;border-radius:12px;background:transparent;color:{MUTED};font:600 14px Archivo,sans-serif">Entrée</button>
</div>
<div style="display:flex;align-items:baseline;justify-content:center;gap:8px;padding:8px 0 2px"><span style="font-size:52px;font-weight:650;font-stretch:112%;letter-spacing:-.02em">− 6 500</span><span style="width:2px;height:40px;background:#C7A46A;align-self:center"></span><span style="font-size:18px;color:{MUTED}">FCFA</span></div>
<div style="display:flex;flex-direction:column">
{field("Compte", "Espèces", "cash")}
{field("Catégorie", "Alimentation")}
{field("Date", "Aujourd'hui")}
{field("Libellé", "Marché d'Adawlato")}
</div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px">{keys}</div>
{btn("Enregistrer la dépense", "Home.dc.html")}
<p style="margin:0;text-align:center;font-size:12px;color:{MUTED}">Déclarée par vous : modifiable ensuite, chaque changement est conservé.</p>
</div></div>""")

# 05 Imported operation
FILES["OpImported"] = page("Opération importée", screen(f"""
{topbar("Opération", "Account.dc.html")}
<div class="r1" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 20px 0;text-align:center">
<span style="width:60px;height:60px;border-radius:20px;background:#1D3A48;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:22px">P</span>
<span style="font-size:17px;font-weight:600">Pharmacie du Grand Marché</span>
<span style="font-size:44px;line-height:1;font-weight:650;font-stretch:112%">− 8 150 <span style="font-size:18px;color:{MUTED};font-weight:500">FCFA</span></span>
<span style="display:flex;gap:8px">{badge("Importée", "import", MUTED)}{badge("Compte dans les totaux", "check", "#8FD1AE")}</span>
</div>
<div class="r2" style="margin:24px 20px 0;border-radius:22px;background:#142B37;padding:4px 18px">
<div style="display:flex;justify-content:space-between;padding:13px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">Date</span><span style="display:flex;align-items:center;gap:6px">Lundi 9 déc. {ic("lock", MUTED, 14)}</span></div>
<div style="display:flex;justify-content:space-between;padding:13px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">Compte</span><span style="display:flex;align-items:center;gap:8px">{mod("momo", 16)} Mobile money</span></div>
<div style="display:flex;justify-content:space-between;padding:13px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">Catégorie</span><span style="display:flex;align-items:center;gap:4px;color:#C7A46A;font-weight:600">Santé {ic("chev", "#C7A46A", 14)}</span></div>
<div style="display:flex;justify-content:space-between;padding:13px 0;font-size:15px"><span style="color:{MUTED}">Source</span><span style="text-align:right">Relevé T-Money, ligne 14<br><span style="font-size:13px;color:{MUTED}">importé le 10 déc.</span></span></div>
</div>
<div class="r3" style="margin:16px 20px 0;display:flex;gap:12px;padding:14px 16px;border-radius:18px;border:1px solid #2A4757;font-size:14px;line-height:1.45;color:{MUTED}">{ic("info", "#C7A46A", 20)}<span>Ce qu'un relevé dit ne se réécrit pas. Pour rectifier un montant ou une date, créez une correction : l'original reste visible et sort des totaux.</span></div>
<div class="r4" style="display:flex;flex-direction:column;gap:12px;padding:20px 20px 0">
{btn("Corriger cette opération", "OpDeclared.dc.html")}
{btn("Exclure des totaux", "OpImported.dc.html", False)}
<p style="margin:0;text-align:center;font-size:13px;color:{MUTED}">Exclure demande un motif (doublon, opération annulée…). Réversible.</p>
</div>""", tab="accounts"))

# 06 Declared operation + history
def hist(when, what, why=None, last=False):
    w = f'<span style="font-size:13px;color:{MUTED}">Motif : {why}</span>' if why else ""
    line = "" if last else '<span style="position:absolute;left:5px;top:16px;bottom:-14px;width:2px;background:#2A4757"></span>'
    return (f'<li style="position:relative;display:flex;gap:16px;padding-bottom:14px">{line}<span style="flex:0 0 12px;height:12px;margin-top:4px;border-radius:6px;background:#C7A46A"></span>'
            f'<span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:13px;color:{MUTED}">{when}</span><span style="font-size:15px">{what}</span>{w}</span></li>')
FILES["OpDeclared"] = page("Opération déclarée et historique", screen(f"""
{topbar("Opération", "Account.dc.html", '<a href="AddOperation.dc.html" style="font-size:15px;font-weight:600;margin-left:-34px">Modifier</a>')}
<div class="r1" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 20px 0;text-align:center">
<span style="width:60px;height:60px;border-radius:20px;background:#1D3A48;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:22px;color:#C7A46A">R</span>
<span style="font-size:17px;font-weight:600">Recharge crédit</span>
<span style="font-size:44px;line-height:1;font-weight:650;font-stretch:112%">− 2 000 <span style="font-size:18px;color:{MUTED};font-weight:500">FCFA</span></span>
<span style="display:flex;gap:8px">{badge("Déclarée par vous", "pen", "#C7A46A")}</span>
</div>
<div class="r2" style="margin:24px 20px 0;border-radius:22px;background:#142B37;padding:4px 18px">
<div style="display:flex;justify-content:space-between;padding:13px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">Date</span><span>Aujourd'hui</span></div>
<div style="display:flex;justify-content:space-between;padding:13px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">Compte</span><span style="display:flex;align-items:center;gap:8px">{mod("momo", 16)} Mobile money</span></div>
<div style="display:flex;justify-content:space-between;padding:13px 0;font-size:15px"><span style="color:{MUTED}">Catégorie</span><span>Téléphone et internet</span></div>
</div>
<div class="r3" style="padding:24px 20px 0;display:flex;flex-direction:column;gap:14px">
<h2 style="margin:0;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{MUTED}">Historique</h2>
<ol style="margin:0;padding:0;list-style:none">
{hist("Aujourd'hui, 18:42", "Montant : 1 500 → 2 000", "erreur de saisie")}
{hist("Aujourd'hui, 18:41", "Catégorie : Loisirs → Téléphone et internet")}
{hist("Aujourd'hui, 18:40", "Créée par vous", last=True)}
</ol>
</div>
<div class="r4" style="margin:4px 20px 0;display:flex;gap:12px;padding:14px 16px;border-radius:18px;border:1px solid #2A4757;font-size:13px;line-height:1.45;color:{MUTED}">{ic("info", MUTED, 18)}<span>Modifiée depuis un autre appareil entre-temps ? KORAYA vous montre la dernière version avant d'enregistrer, rien n'est écrasé en silence.</span></div>
<div style="padding:16px 20px 0">{btn("Exclure des totaux", "OpDeclared.dc.html", False)}</div>""", tab="accounts"))

# 07 Transfer
def acct_pick(label, kind, name, sub):
    return (f'<button type="button" class="press" style="width:100%;border:0;border-radius:20px;background:#142B37;padding:14px 16px;display:flex;align-items:center;gap:14px;color:#F1EBDD;font-family:Archivo,sans-serif;text-align:left">'
            f'{mod(kind, 30)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:12px;color:{MUTED}">{label}</span><span style="font-size:16px;font-weight:600">{name}</span><span style="font-size:13px;color:{MUTED}">{sub}</span></span>{ic("down", MUTED, 18)}</button>')
FILES["Transfer"] = page("Virement entre mes comptes", screen(f"""
{topbar("Virement entre mes comptes")}
<div class="r1" style="display:flex;flex-direction:column;gap:8px;padding:12px 20px 0;position:relative">
{acct_pick("De", "bank", "Banque", "Compte courant · estimé 165 000")}
<span aria-hidden="true" style="align-self:center;width:40px;height:40px;margin:-22px 0;z-index:1;border-radius:14px;background:#C7A46A;display:flex;align-items:center;justify-content:center;border:4px solid #0B1720">{ic("swap", "#0B1720", 18, 2.4)}</span>
{acct_pick("Vers", "momo", "Mobile money", "T-Money · estimé 64 850")}
</div>
<div class="r2" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:20px 20px 0">
<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:{MUTED}">Envoyé<input value="50 000" inputmode="numeric" style="height:56px;border-radius:16px;border:1px solid #3A5562;background:#0B1720;color:#F1EBDD;font:650 22px Archivo,sans-serif;padding:0 14px;box-sizing:border-box;width:100%"></label>
<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:{MUTED}">Reçu<input value="49 500" inputmode="numeric" style="height:56px;border-radius:16px;border:1px solid #C7A46A;background:#0B1720;color:#F1EBDD;font:650 22px Archivo,sans-serif;padding:0 14px;box-sizing:border-box;width:100%"></label>
</div>
<div class="r3" style="margin:16px 20px 0;border-radius:20px;background:#142B37;padding:4px 16px">
<div style="display:flex;justify-content:space-between;padding:12px 0;border-bottom:1px solid #22404E;font-size:15px"><span style="color:{MUTED}">Frais de transfert</span><span style="font-weight:600">500 FCFA</span></div>
<div style="display:flex;justify-content:space-between;padding:12px 0;font-size:15px"><span style="color:{MUTED}">Date</span><span>Aujourd'hui</span></div>
</div>
<div class="r4" style="display:flex;flex-direction:column;gap:12px;padding:16px 20px 0;font-size:14px;line-height:1.45;color:{MUTED}">
<p style="margin:0;display:flex;gap:10px">{ic("info", "#C7A46A", 18)}<span>Un virement déplace votre argent : il ne compte ni en entrée ni en sortie. Seuls les 500 FCFA de frais comptent comme dépense.</span></p>
<p style="margin:0;display:flex;gap:10px">{ic("info", MUTED, 18)}<span>Vers un compte en euros, indiquez ce que vous avez reçu : KORAYA n'invente aucun taux de change.</span></p>
</div>
<div style="display:flex;flex-direction:column;gap:12px;padding:20px 20px 0">
{btn("Valider le virement", "Account.dc.html")}
<a href="Account.dc.html" style="text-align:center;font-size:15px;font-weight:600;padding:8px">Relier deux opérations déjà présentes</a>
</div>""", pad_bottom=32))

# 08 Declare balance
FILES["Declare"] = page("Déclarer un solde", screen(f"""
{topbar("Déclarer un solde", "Account.dc.html")}
<div class="r1" style="padding:12px 20px 0">{acct_pick("Compte", "cash", "Espèces", "Portefeuille · FCFA")}</div>
<div class="r2" style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:28px 20px 0;text-align:center">
<span style="font-family:Newsreader,serif;font-style:italic;font-size:20px;color:#C7A46A">Combien avez-vous, en ce moment ?</span>
<span style="display:flex;align-items:baseline;gap:8px"><span style="font-size:56px;font-weight:650;font-stretch:112%;letter-spacing:-.02em">18 500</span><span style="width:2px;height:42px;background:#C7A46A;align-self:center"></span><span style="font-size:18px;color:{MUTED}">FCFA</span></span>
<button type="button" class="press" style="height:40px;border-radius:999px;border:1px solid #3A5562;background:transparent;color:#F1EBDD;font:600 14px Archivo,sans-serif;padding:0 14px;display:flex;align-items:center;gap:6px">Au soir du 13 déc. {ic("down", "#F1EBDD", 16)}</button>
</div>
<div class="r3" style="margin:28px 20px 0;border-radius:22px;background:#142B37;padding:16px 18px;display:flex;flex-direction:column;gap:12px">
<span style="font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{MUTED}">Ce qui va se passer</span>
<span style="display:flex;justify-content:space-between;font-size:15px"><span style="color:{MUTED}">Estimé aujourd'hui</span><span>21 000</span></span>
<span style="display:flex;justify-content:space-between;font-size:15px"><span style="color:{MUTED}">Votre déclaration</span><span style="font-weight:600">18 500</span></span>
<span style="display:flex;justify-content:space-between;font-size:15px"><span style="color:{MUTED}">Écart</span><span>− 2 500</span></span>
<p style="margin:0;font-size:13px;line-height:1.45;color:{MUTED}">L'estimation repartira de 18 500. L'écart n'est pas une dépense inventée : ajoutez l'opération oubliée si vous la retrouvez. L'ancienne déclaration (15 000 au 1 déc.) reste dans l'historique.</p>
</div>
<label class="r4" style="display:flex;flex-direction:column;gap:6px;padding:16px 20px 0;font-size:13px;color:{MUTED}">Note (facultative)<input placeholder="Compté ce soir" style="height:52px;border-radius:16px;border:1px solid #3A5562;background:#0B1720;color:#F1EBDD;font:500 16px Archivo,sans-serif;padding:0 14px"></label>
<div style="display:flex;flex-direction:column;gap:10px;padding:20px 20px 0">
{btn("Déclarer ce solde", "Account.dc.html")}
<a href="Account.dc.html" style="text-align:center;font-size:14px;font-weight:600;padding:8px">Retirer une déclaration erronée</a>
</div>""", pad_bottom=32))

# 09 Month overview
cats = [("Famille et solidarité", 32000), ("Alimentation", 24500), ("Logement", 20000), ("Transport", 9000), ("Santé", 8150), ("Téléphone et internet", 2000)]
mx = cats[0][1]
bars = ""
for name, v in cats:
    w = round(v / mx * 100)
    vs = f"{v:,}".replace(",", " ")
    bars += (f'<li style="display:flex;flex-direction:column;gap:6px"><span style="display:flex;justify-content:space-between;font-size:14px"><span>{name}</span><span style="font-weight:600">{vs}</span></span>'
             f'<span style="height:8px;border-radius:4px;background:#1D3A48;display:block"><span style="display:block;height:8px;width:{w}%;border-radius:4px;background:#C7A46A"></span></span></li>')
months = ""
for m, on in [("Oct.", False), ("Nov.", False), ("Déc.", True)]:
    st = "background:#F1EBDD;color:#0B1720" if on else f"border:1px solid #3A5562;color:{MUTED}"
    months += f'<button type="button" aria-pressed="{"true" if on else "false"}" style="height:36px;border-radius:999px;{st};background-color:{"#F1EBDD" if on else "transparent"};font:600 14px Archivo,sans-serif;padding:0 16px">{m}</button>'
FILES["Month"] = page("Bilan du mois", screen(f"""
<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 20px 0"><h1 style="margin:0;font-size:28px;font-weight:650">Bilan</h1><span style="display:flex;gap:8px">{months}</span></div>
<div class="r1" style="margin:20px 20px 0;border-radius:24px;background:#142B37;padding:20px 18px;display:flex;flex-direction:column;gap:14px">
<span style="display:flex;justify-content:space-between;font-size:14px"><span style="font-weight:600">Décembre · FCFA</span><span style="color:{MUTED}">du 1 au 13</span></span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:13px;color:{MUTED}">Net du mois</span><span style="font-size:44px;line-height:1.05;font-weight:650;font-stretch:112%">+ 188 850</span></span>
<span style="display:flex;justify-content:space-between;font-size:15px;border-top:1px solid #22404E;padding-top:12px"><span style="color:{MUTED}">Entrées</span><span style="font-weight:600;color:#8FD1AE">+ 285 000</span></span>
<span style="display:flex;justify-content:space-between;font-size:15px"><span style="color:{MUTED}">Sorties</span><span style="font-weight:600">− 95 650</span></span>
<span style="display:flex;justify-content:space-between;font-size:15px"><span style="color:{MUTED}">Frais de virement</span><span style="font-weight:600">− 500</span></span>
</div>
<div class="r2" style="padding:24px 20px 0;display:flex;flex-direction:column;gap:14px">
<h2 style="margin:0;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{MUTED}">Sorties par catégorie</h2>
<ul style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:14px">{bars}</ul>
</div>
<div class="r3" style="margin:24px 20px 0;border-radius:22px;background:#142B37;padding:4px 18px">
<a href="Transfer.dc.html" style="display:flex;justify-content:space-between;align-items:center;padding:13px 0;border-bottom:1px solid #22404E;font-size:15px;color:#F1EBDD"><span style="display:flex;flex-direction:column;gap:2px"><span>1 virement entre vos comptes</span><span style="font-size:13px;color:{MUTED}">50 000 déplacés, non comptés</span></span>{ic("chev", MUTED, 16)}</a>
<a href="OpImported.dc.html" style="display:flex;justify-content:space-between;align-items:center;padding:13px 0;border-bottom:1px solid #22404E;font-size:15px;color:#F1EBDD"><span style="display:flex;flex-direction:column;gap:2px"><span>1 opération exclue des totaux</span><span style="font-size:13px;color:{MUTED}">Taxi aéroport · doublon</span></span>{ic("chev", MUTED, 16)}</a>
<div style="display:flex;justify-content:space-between;padding:13px 0;font-size:15px"><span style="display:flex;flex-direction:column;gap:2px"><span>EUR</span><span style="font-size:13px;color:{MUTED}">aucune opération ce mois, jamais additionné aux FCFA</span></span></div>
</div>
<p class="r4" style="margin:16px 20px 0;font-size:13px;color:{MUTED}">Dernier import : 10 déc. · Les montants comptent vos opérations, pas un relevé bancaire vérifié.</p>""", tab="month"))

# States board: three phones
def mini(caption, inner):
    return (f'<div style="display:flex;flex-direction:column;gap:14px"><span style="font-size:15px;font-weight:600;color:#F1EBDD">{caption}</span>'
            f'<div style="{PHONE};border-radius:36px;border:1px solid #22404E">{inner}</div></div>')
sk = lambda w, h, extra="": f'<span class="sk" style="display:block;width:{w};height:{h}px;{extra}"></span>'
loading = (f'<div style="padding:60px 20px 0;display:flex;flex-direction:column;gap:14px">{sk("120px", 14)}{sk("210px", 50)}{sk("260px", 12)}'
           f'<div style="display:flex;gap:12px;padding-top:24px">{sk("148px", 150, "border-radius:22px")}{sk("148px", 150, "border-radius:22px")}</div>'
           f'{sk("100%", 96, "border-radius:22px;margin-top:8px")}'
           + "".join(f'<div style="display:flex;gap:14px;align-items:center;padding-top:8px">{sk("44px", 44, "border-radius:14px")}<div style="flex:1;display:flex;flex-direction:column;gap:6px">{sk("70%", 12)}{sk("45%", 10)}</div>{sk("56px", 12)}</div>' for _ in range(3))
           + f'<p style="margin:8px 0 0;font-size:13px;color:{MUTED}">Squelette à la forme exacte de l\'écran ; au-delà de 3 s, une phrase dit ce qui charge.</p></div>{tabbar("home")}')
empty = (f'<div style="padding:72px 24px 0;display:flex;flex-direction:column;gap:22px;align-items:center;text-align:center">{cube(120, True, (1, 2))}'
         f'<span style="font-family:Newsreader,serif;font-style:italic;font-size:20px;color:#C7A46A">Votre espace est prêt.</span>'
         f'<h2 style="margin:0;font-size:26px;line-height:1.15;font-weight:650">Ajoutez votre premier compte, il devient votre premier module.</h2>'
         f'<div style="width:100%;display:flex;flex-direction:column;gap:10px">'
         + "".join(f'<button type="button" class="press" style="height:60px;border:0;border-radius:18px;background:#142B37;color:#F1EBDD;font:600 16px Archivo,sans-serif;display:flex;align-items:center;gap:14px;padding:0 16px">{mod(k, 24)}{n}</button>' for k, n in [("cash", "Espèces"), ("momo", "Mobile money"), ("bank", "Banque")])
         + f'</div><p style="margin:0;font-size:13px;color:{MUTED}">Aucun solde ne s\'affiche tant que vous n\'en avez pas déclaré.</p></div>{tabbar("home")}')
error = (f'<div role="status" style="margin:56px 16px 0;border-radius:18px;background:#1D3A48;padding:14px 16px;display:flex;gap:12px;font-size:14px;line-height:1.4">{ic("wifi", "#F1EBDD", 20)}<span><strong>Hors ligne.</strong> Rien n\'a été enregistré. Réessayez quand le réseau revient : un double envoi ne crée jamais deux opérations.</span></div>'
         f'<div style="padding:28px 20px 0;display:flex;flex-direction:column;gap:6px;opacity:.5"><span style="font-size:14px;color:{MUTED}">Solde estimé · FCFA</span><span style="font-size:52px;font-weight:650;font-stretch:112%">248 350</span><span style="font-size:13px;color:{MUTED}">Dernière mise à jour : 18:40</span></div>'
         f'<div role="alert" style="margin:200px 16px 0;border-radius:18px;background:#3A2326;border:1px solid #F0A39C;padding:14px 16px;display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.4">'
         f'<span style="display:flex;gap:10px">{ic("alert", "#F0A39C", 20)}<span><strong>Cette opération a changé ailleurs.</strong> Votre modification n\'est pas perdue : comparez avant d\'enregistrer.</span></span>'
         f'<span style="display:flex;gap:10px;justify-content:flex-end"><button type="button" style="height:40px;border-radius:12px;border:1px solid #3A5562;background:transparent;color:#F1EBDD;font:600 14px Archivo,sans-serif;padding:0 14px">Abandonner</button><button type="button" style="height:40px;border:0;border-radius:12px;background:#C7A46A;color:#0B1720;font:600 14px Archivo,sans-serif;padding:0 14px">Comparer</button></span></div>{tabbar("home")}')
FILES["States"] = page("États de chargement, vide et erreur", f"""<div style="width:1340px;height:900px;box-sizing:border-box;padding:8px 25px;background:#08121A;font-family:Archivo,system-ui,sans-serif;display:flex;gap:60px">
{mini("Chargement", loading)}{mini("Premier jour : aucun compte", empty)}{mini("Hors ligne et conflit de version", error)}
</div>""", 1340, 900)

# Motion board
demo = lambda title, spec, anim: (f'<div style="background:#142B37;border-radius:24px;padding:22px;display:flex;flex-direction:column;gap:14px">'
                                   f'<div style="height:150px;border-radius:18px;background:#0B1720;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center">{anim}</div>'
                                   f'<strong style="font-size:17px">{title}</strong><span style="font-size:14px;line-height:1.45;color:{MUTED}">{spec}</span></div>')
loop = "animation-iteration-count:infinite;animation-direction:alternate"
FILES["Motion"] = page("Mouvement et transitions", f"""<div style="width:1340px;height:900px;box-sizing:border-box;padding:48px 56px;background:#0B1720;color:#F1EBDD;font-family:Archivo,system-ui,sans-serif;display:flex;flex-direction:column;gap:28px">
<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:40px"><h1 style="margin:0;font-size:40px;font-weight:650;font-stretch:110%">Le mouvement explique, il ne décore pas.</h1>
<span style="font-size:14px;color:{MUTED};max-width:420px;line-height:1.45">Une seule courbe de marque, cubic-bezier(.2, .8, .2, 1). Quatre durées : 120, 200, 320, 480 ms. Avec « réduire les animations », tout devient un fondu de 120 ms.</span></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px">
{demo("Assemblage des modules", "Ouverture de l'espace et accueil : les trois modules montent un à un, 60 ms d'écart, 420 ms chacun. Une fois par session.", f'<span style="animation:none">{cube(84)}</span>')}
{demo("Feuille du bas", "Ajouter, virement, solde : la feuille monte en 320 ms, le fond s'assombrit en 200 ms. Elle suit le doigt et se ferme au-delà d'un tiers.", f'<span style="position:absolute;left:24px;right:24px;bottom:0;height:96px;border-radius:18px 18px 0 0;background:#1D3A48;animation:sheet 900ms cubic-bezier(.2,.8,.2,1) both;{loop}"></span>')}
{demo("Appui et confirmation", "Chaque touche se compresse à 97 % en 120 ms. À l'enregistrement, le module doré pulse une fois et une vibration légère confirme.", f'<span style="width:64px;height:64px;border-radius:22px;background:#C7A46A;animation:pulse 1200ms cubic-bezier(.2,.8,.2,1) infinite"></span>')}
{demo("Chiffre héros", "Quand un solde change, les chiffres défilent de l'ancienne à la nouvelle valeur en 480 ms ; jamais au premier affichage, pour ne pas faire attendre.", f'<span style="font-size:40px;font-weight:650;font-stretch:112%;animation:rise 900ms cubic-bezier(.2,.8,.2,1) both;{loop}">248 350</span>')}
{demo("Chargement", "Squelette à la forme de l'écran, reflet lent de 1,2 s. Pas de toupie au-delà d'un bouton ; au-delà de 3 s, un texte dit ce qui charge.", f'<span style="display:flex;flex-direction:column;gap:10px;width:70%">{sk("60%", 12)}{sk("100%", 34)}{sk("80%", 12)}</span>')}
{demo("Navigation", "Entrer dans un détail : l'écran glisse de la droite en 320 ms, la ligne touchée reste en place et devient l'en-tête. Retour par balayage du bord.", f'<span style="position:absolute;top:24px;bottom:24px;width:46%;border-radius:16px;background:#1D3A48;animation:rise 900ms cubic-bezier(.2,.8,.2,1) both;{loop}"></span>')}
</div>
</div>""", 1340, 900)

for name, html in FILES.items():
    io.open(os.path.join(OUT, name + ".dc.html"), "w", encoding="utf-8", newline="\n").write(html)
    print(name, len(html))
