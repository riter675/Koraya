# Final direction "Modules vivants": full proposal screens (light default + dark variants), states, motion, system, recommendation.
import io, os
exec(open(os.path.join(os.path.dirname(__file__), "gen2.py"), encoding="utf-8").read().split("for name, html in FILES.items():")[0])
FILES.clear()

def sfx(T):
    return "" if T["name"] == "light" else "-dark"

def home_modules(T):
    out = ""
    for k, n, s, v in [("momo", "Mobile money", "T-Money", "64 850"), ("bank", "Banque", "Courant", "165 000"), ("cash", "Espèces", "Portefeuille", "18 500"), ("eur", "Banque EUR", "Épargne", None)]:
        fig = (f'<span style="font-size:21px;font-weight:650">{v}</span><span style="font-size:12px;color:{T["muted"]}">estimé</span>' if v
               else f'<span style="font-size:14px;font-weight:600;color:{T["accent"] if T["name"]=="light" else T["action"]}">Déclarer un solde</span><span style="font-size:12px;color:{T["muted"]}">aucun solde, des flux</span>')
        out += (f'<a href="F-Account{sfx(T)}.dc.html" class="press" style="flex:0 0 156px;height:172px;box-sizing:border-box;border-radius:22px;background:{T["surface"]};box-shadow:{T["shadow"]};padding:16px;display:flex;flex-direction:column;justify-content:space-between">'
                f'{mod(tint(T, k), 28)}<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:14px;font-weight:600">{n}</span><span style="font-size:12px;color:{T["muted"]}">{s}</span><span style="height:6px"></span>{fig}</span></a>')
    out += (f'<a href="F-Accounts.dc.html" class="press" style="flex:0 0 120px;height:172px;box-sizing:border-box;border-radius:22px;border:1.5px dashed {T["boundary"]};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;font-size:14px;font-weight:600;color:{T["muted"]}">{ic("plus", T["muted"], 22)}Ajouter<br>un compte</a>')
    return out

def inout_bar(T):
    return (f'<span style="display:flex;height:8px;border-radius:4px;overflow:hidden;gap:2px"><span class="gx" style="flex:285;background:{T["income"]}"></span><span class="gx" style="flex:96;background:{T["ink"]};opacity:.75"></span></span>'
            f'<span style="display:flex;justify-content:space-between;font-size:13px;color:{T["muted"]}"><span>Entrées <strong style="color:{T["income"]}">+ 285 000</strong></span><span>Sorties et frais <strong style="color:{T["ink"]}">− 96 150</strong></span></span>')

def f_home(T):
    return page("Accueil" + (" · sombre" if T["name"] == "dark" else ""), phone(T, f"""
<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 20px 0"><span style="display:flex;align-items:center;gap:10px">{cube(T, 22, False)}{voice(T, "Bonsoir Ama", 19)}</span>
<button type="button" class="press" aria-label="Changer d'espace, actuel : Personnel" style="height:40px;border-radius:14px;border:1px solid {T["rule"]};background:transparent;color:{T["ink"]};font:600 13px Archivo,sans-serif;display:flex;align-items:center;gap:6px;padding:0 12px">Personnel {ic("down", T["ink"], 16)}</button></div>
<div class="r1" style="padding:26px 20px 0;display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;color:{T["muted"]}">Solde estimé · FCFA</span>
<span style="font-size:52px;line-height:1;font-weight:650;font-stretch:112%;letter-spacing:-.02em">248 350</span>
<a href="F-Accounts.dc.html" style="margin-top:4px;font-size:13px;color:{T["muted"]};display:flex;align-items:center;gap:4px">Déclaré + opérations depuis · EUR à part {ic("chev", T["muted"], 14)}</a></div>
<div class="r2 scroll" role="list" aria-roledescription="carrousel" aria-label="Vos comptes" style="display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:22px 20px 2px">{home_modules(T)}</div>
<a href="F-Analytics{sfx(T)}.dc.html" class="r3 press" style="margin:18px 20px 0;display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:22px;background:{T["surface"]};box-shadow:{T["shadow"]}">
<span style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:13px;font-weight:600;color:{T["muted"]}">DÉCEMBRE, DU 1 AU 13</span>{ic("chev", T["muted"], 16)}</span>
<span style="font-size:22px;line-height:1.25;font-weight:600">Vous avez gardé <span style="color:{T["income"]}">188 850 FCFA</span> ce mois-ci.</span>
{inout_bar(T)}</a>
<div class="r4" style="padding-top:22px"><div style="display:flex;justify-content:space-between;align-items:center;padding-right:20px">{label(T, "Récemment")}<a href="F-History.dc.html" style="font-size:14px;font-weight:600;color:{T["accent"] if T["name"]=="light" else T["action"]}">Tout voir</a></div>
{row(T, "F-OpDeclared.dc.html", "R", "Recharge crédit", "Téléphone · Mobile money · déclarée", "− 2 000", lcolor=T["accent"])}
{row(T, "F-Transfer.dc.html", "", "Banque → Mobile money", "Virement · ni entrée ni sortie", "50 000", transfer=True)}
{row(T, "F-OpImported.dc.html", "P", "Pharmacie du Grand Marché", "Santé · Mobile money · importée", "− 8 150")}</div>""", tabbar(T, "home")))

def f_account(T):
    return page("Compte mobile money" + (" · sombre" if T["name"] == "dark" else ""), phone(T, f"""
{topbar(T, "", "F-Home" + sfx(T) + ".dc.html", f'<a href="#" aria-label="Réglages du compte" style="width:44px;height:44px;display:flex;align-items:center;justify-content:center">{ic("filter", T["ink"], 20)}</a>')}
<div class="r1" style="margin:4px 20px 0;border-radius:28px;background:{T["surface"]};box-shadow:{T["shadow"]};padding:22px;display:flex;flex-direction:column;gap:16px">
<span style="display:flex;justify-content:space-between;align-items:center">{mod(tint(T, "momo"), 36)}{badge(T, "Estimé, pas un relevé vérifié", "info", T["accent"])}</span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:15px;color:{T["muted"]}">Mobile money · T-Money · FCFA</span><span style="font-size:46px;line-height:1.05;font-weight:650;font-stretch:112%">64 850</span></span>
<span style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;border-top:1px solid {T["rule"]};padding-top:14px;font-size:13px">
<span style="display:flex;flex-direction:column;gap:2px"><span style="color:{T["muted"]}">Déclaré le 1 déc.</span><strong style="font-size:15px">42 000</strong></span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="color:{T["muted"]}">5 opérations depuis</span><strong style="font-size:15px">+ 22 850</strong></span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="color:{T["muted"]}">= estimé</span><strong style="font-size:15px">64 850</strong></span></span></div>
<div class="r2" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:14px 20px 0">
{"".join(f'<a href="{h}" class="press" style="height:64px;border-radius:18px;border:1px solid {T["rule"]};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;font-weight:600">{ic(i, T["ink"], 20)}{t}</a>' for i, t, h in [("check", "Déclarer", "F-Declare.dc.html"), ("swap", "Virement", "F-Transfer.dc.html"), ("import", "Importer", "#")])}</div>
<div class="r3" role="tablist" aria-label="Contenu du compte" style="display:flex;gap:4px;margin:20px 20px 4px;padding:4px;border-radius:16px;background:{T["raised"]}">
<button type="button" role="tab" aria-selected="true" style="flex:1;height:40px;border:0;border-radius:12px;background:{T["surface"]};color:{T["ink"]};font:600 14px Archivo,sans-serif">Opérations</button>
<button type="button" role="tab" aria-selected="false" style="flex:1;height:40px;border:0;border-radius:12px;background:transparent;color:{T["muted"]};font:600 14px Archivo,sans-serif">Déclarations (2)</button></div>
<div class="r4">{daylabel(T, "Aujourd'hui")}{row(T, "F-OpDeclared.dc.html", "R", "Recharge crédit", "Téléphone et internet · déclarée", "− 2 000", lcolor=T["accent"])}
{daylabel(T, "Vendredi 11 déc.")}{row(T, "F-Transfer.dc.html", "", "Depuis Banque", "Virement · 500 de frais", "+ 49 500", transfer=True)}
{daylabel(T, "Mercredi 9 déc.")}{row(T, "F-OpImported.dc.html", "P", "Pharmacie du Grand Marché", "Santé · importée", "− 8 150")}{row(T, "F-OpImported.dc.html", "T", "Taxi-moto Bè", "Transport · importée", "− 3 000")}
{daylabel(T, "Vendredi 4 déc.")}{row(T, "F-OpDeclared.dc.html", "F", "Envoi à maman", "Famille et solidarité · déclarée", "− 13 500", lcolor=T["accent"])}</div>""", tabbar(T, "accounts")))

def f_add(T):
    keys = "".join(f'<button type="button"{" aria-label=" + chr(34) + "Effacer" + chr(34) if k == "⌫" else ""} class="press" style="height:50px;border:0;border-radius:14px;background:transparent;color:{T["ink"]};font:500 24px Archivo,sans-serif">{k}</button>' for k in ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "⌫"])
    def field(lbl, val, kind=None):
        return (f'<button type="button" class="press" style="height:50px;border:0;border-bottom:1px solid {T["rule"]};background:transparent;color:{T["ink"]};font:500 15px Archivo,sans-serif;display:flex;align-items:center;justify-content:space-between;padding:0 2px">'
                f'<span style="color:{T["muted"]}">{lbl}</span><span style="display:flex;align-items:center;gap:8px;font-weight:600">{mod(tint(T, kind), 16) if kind else ""}{val}{ic("chev", T["muted"], 16)}</span></button>')
    seg = ""
    for i, t in enumerate(["Dépense", "Entrée", "Virement"]):
        on = i == 0
        href = "F-Transfer.dc.html" if t == "Virement" else "#"
        seg += f'<a href="{href}" role="radio" aria-checked="{"true" if on else "false"}" style="flex:1;height:38px;border-radius:12px;background:{T["surface"] if on else "transparent"};color:{T["ink"] if on else T["muted"]};font-size:14px;font-weight:600;display:flex;align-items:center;justify-content:center">{t}</a>'
    return page("Ajouter une opération" + (" · sombre" if T["name"] == "dark" else ""), f"""<div style="width:390px;height:844px;position:relative;overflow:hidden;background:{T["ground"]};color:{T["ink"]};font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums">
<div aria-hidden="true" style="position:absolute;inset:0;padding:78px 20px;opacity:.4"><span style="font-size:52px;font-weight:650;font-stretch:112%">248 350</span></div>
<div class="scrim" style="position:absolute;inset:0;background:rgba(11,23,32,.55)"></div>
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="add-t" style="position:absolute;left:0;right:0;bottom:0;top:56px;background:{T["surface"]};border-radius:28px 28px 0 0;padding:10px 20px 22px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px">
<span style="align-self:center;width:40px;height:5px;border-radius:3px;background:{T["boundary"]};opacity:.6"></span>
<div style="display:flex;align-items:center;justify-content:space-between"><h1 id="add-t" style="margin:0;font-size:20px;font-weight:650">Nouvelle opération</h1><a href="F-Home{sfx(T)}.dc.html" aria-label="Fermer" style="width:44px;height:44px;margin-right:-10px;display:flex;align-items:center;justify-content:center">{ic("x", T["ink"])}</a></div>
<div role="radiogroup" aria-label="Type" style="display:flex;gap:4px;padding:4px;border-radius:16px;background:{T["raised"]}">{seg}</div>
<div style="display:flex;align-items:baseline;justify-content:center;gap:8px;padding:6px 0 0"><span style="font-size:50px;font-weight:650;font-stretch:112%;letter-spacing:-.02em">− 6 500</span><span style="width:2px;height:38px;background:{T["action"]};align-self:center"></span><span style="font-size:17px;color:{T["muted"]}">FCFA</span></div>
<div style="display:flex;flex-direction:column">{field("Compte", "Espèces", "cash")}{field("Catégorie", "Alimentation")}{field("Date", "Aujourd'hui")}{field("Libellé", "Marché d'Adawlato")}</div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px">{keys}</div>
{btn(T, "Enregistrer la dépense", "F-History.dc.html")}
<p style="margin:0;text-align:center;font-size:12px;color:{T["muted"]}">Déclarée par vous : modifiable, chaque changement reste dans l'historique.</p>
</div></div>""")

def f_analytics(T):
    months = "".join(f'<button type="button" aria-pressed="{"true" if m == "Déc." else "false"}" style="flex:0 0 auto;height:36px;border-radius:12px;border:{"0" if m == "Déc." else "1px solid " + T["rule"]};background:{T["ink"] if m == "Déc." else "transparent"};color:{T["ground"] if m == "Déc." else T["muted"]};font:600 14px Archivo,sans-serif;padding:0 14px">{m}</button>' for m in ["Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."])
    return page("Analyse" + (" · sombre" if T["name"] == "dark" else ""), phone(T, f"""
<div style="padding:4px 20px 0;display:flex;justify-content:space-between;align-items:center"><h1 style="margin:0;font-size:28px;font-weight:650">Analyse</h1><button type="button" style="height:36px;border-radius:12px;border:1px solid {T["rule"]};background:transparent;color:{T["ink"]};font:600 13px Archivo,sans-serif;padding:0 12px;display:flex;align-items:center;gap:6px">FCFA {ic("down", T["ink"], 14)}</button></div>
<div class="r1" style="padding:20px 20px 0;display:flex;flex-direction:column;gap:6px">{voice(T, "Décembre, du 1 au 13", 18)}<span style="font-size:44px;line-height:1.05;font-weight:650;font-stretch:112%">+ 188 850</span><span style="font-size:14px;color:{T["muted"]}">net du mois en cours · touchez un mois pour le choisir</span></div>
<div class="r2" style="padding:18px 20px 0;display:flex;flex-direction:column;gap:10px">{month_bars(T)}{legend_inout(T)}</div>
<div class="r3" style="padding:24px 0 0;display:flex;flex-direction:column;gap:14px">{label(T, "Sorties par catégorie · 95 650")}<div style="padding:0 20px">{cat_bars(T)}</div></div>
<div class="r4">{group(T, kv(T, "Virement entre vos comptes", "50 000 déplacés, non comptés") + kv(T, "Frais de virement", "− 500 · comptés") + kv(T, "Opération exclue", "1 · Taxi aéroport, doublon", True), "20px 20px 0")}
<p style="margin:12px 20px 0;font-size:13px;color:{T["muted"]}">EUR : aucune opération ce mois. Les devises ne sont jamais additionnées. Dernier import le 10 déc.</p></div>""", tabbar(T, "analytics")))

L, D = LIGHT, DARK
FILES["F-Home"] = f_home(L); FILES["F-Home-dark"] = f_home(D)
FILES["F-Account"] = f_account(L); FILES["F-Account-dark"] = f_account(D)
FILES["F-Add"] = f_add(L); FILES["F-Add-dark"] = f_add(D)
FILES["F-Analytics"] = f_analytics(L); FILES["F-Analytics-dark"] = f_analytics(D)

# Onboarding: 3 pages + creation
def dots(T, n):
    return "".join(f'<span style="width:{22 if i == n else 6}px;height:6px;border-radius:3px;background:{T["story"] if i == n else T["boundary"]}"></span>' for i in range(3))
FILES["F-Welcome"] = page("Bienvenue", phone(L, f"""
<div style="position:relative;height:420px;overflow:hidden"><img src="{PHOTO}" alt="Une commerçante consulte son téléphone derrière son comptoir de tissus" style="width:100%;height:420px;object-fit:cover;object-position:50% 18%;display:block">
<span style="position:absolute;left:20px;top:54px;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:14px;background:rgba(246,241,231,.92)">{cube(L, 18, False)}{wordmark(L, 12)}</span></div>
<div class="r2" style="padding:24px 24px 0;display:flex;flex-direction:column;gap:12px">{voice(L, "Akwaba.", 22)}
<h1 style="margin:0;font-size:30px;line-height:1.12;font-weight:650;font-stretch:108%">Tout votre argent, enfin au même endroit.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">Espèces, mobile money, banque : suivez ce qui entre, ce qui sort, et ce qu'il vous reste.</p></div>
<div style="position:absolute;left:24px;right:24px;bottom:34px;display:flex;flex-direction:column;gap:14px"><span style="display:flex;gap:6px;justify-content:center">{dots(L, 0)}</span>{btn(L, "Commencer", "F-Onboard2.dc.html")}<a href="#" style="text-align:center;font-size:15px;font-weight:600;color:{L["accent"]}">J'ai déjà un compte KORAYA</a></div>""", pad_bottom=0, pad_top=0))
FILES["F-Onboard2"] = page("Onboarding · vos poches", phone(L, f"""
<div style="padding:64px 24px 0;display:flex;flex-direction:column;gap:24px">
<div class="r1">{scene_three(342, 210)}</div>
<div class="r2" style="display:flex;flex-direction:column;gap:12px"><span style="font-size:13px;font-weight:600;letter-spacing:.12em;color:{L["storytext"]}">À VOUS SEUL</span>
<h1 style="margin:0;font-size:30px;line-height:1.12;font-weight:650;font-stretch:108%">Un espace personnel que personne d'autre ne voit.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">Ni votre employeur, ni les membres de vos entreprises KORAYA. Il est séparé de KORAYA Entreprise et s'efface si vous fermez votre compte.</p></div></div>
<div style="position:absolute;left:24px;right:24px;bottom:34px;display:flex;flex-direction:column;gap:14px"><span style="display:flex;gap:6px;justify-content:center">{dots(L, 1)}</span>{btn(L, "Continuer", "F-Onboard3.dc.html")}</div>""", pad_bottom=0, pad_top=0))
FILES["F-Onboard3"] = page("Onboarding · vos comptes", phone(L, f"""
<div style="padding:60px 24px 0;display:flex;flex-direction:column;gap:18px">
<span style="font-size:13px;font-weight:600;letter-spacing:.12em;color:{L["storytext"]}">VOS COMPTES</span>
<h1 style="margin:0;font-size:30px;line-height:1.1;font-weight:650;font-stretch:108%">Où est votre argent aujourd'hui ?</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">Cochez ce que vous utilisez. Chaque compte devient un module de votre espace.</p>
<div style="display:flex;flex-direction:column;gap:10px">
{"".join(f'<label style="display:flex;align-items:center;gap:14px;min-height:62px;border-radius:18px;border:{"2px solid " + L["action"] if on else "1px solid " + L["rule"]};background:{L["surface"]};padding:0 16px;box-sizing:border-box">{mod(tint(L, k), 24)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:600">{n}</span><span style="font-size:13px;color:{L["muted"]}">{s}</span></span><input type="checkbox" aria-label="{n}" {"checked" if on else ""} style="width:22px;height:22px;accent-color:{L["action"]}"></label>' for k, n, s, on in [("cash", "Espèces", "Le portefeuille, la caisse", True), ("momo", "Mobile money", "T-Money, Flooz…", True), ("bank", "Banque", "Courant ou épargne", True), ("eur", "Autre devise", "EUR, USD…", False)])}
</div>
<label style="display:flex;justify-content:space-between;align-items:center;min-height:52px;border-bottom:1px solid {L["rule"]};font-size:15px"><span style="color:{L["muted"]}">Devise principale</span><select style="border:0;background:transparent;font:600 15px Archivo,sans-serif;color:{L["ink"]}"><option>FCFA (XOF)</option></select></label>
</div>
<div style="position:absolute;left:24px;right:24px;bottom:34px;display:flex;flex-direction:column;gap:14px"><span style="display:flex;gap:6px;justify-content:center">{dots(L, 2)}</span>{btn(L, "Ouvrir mon espace", "F-Ready.dc.html")}</div>""", pad_bottom=0, pad_top=0))
FILES["F-Ready"] = page("Espace créé", phone(L, f"""
<div style="padding:110px 28px 0;display:flex;flex-direction:column;align-items:center;gap:26px;text-align:center">
{cube(L, 150)}
<div class="r4" style="display:flex;flex-direction:column;gap:12px">{voice(L, "Votre espace est prêt.", 22)}
<h1 style="margin:0;font-size:28px;line-height:1.15;font-weight:650">Trois modules : espèces, mobile money, banque.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">Dernière étape facultative : dites combien vous avez sur chaque compte. Sans cela, KORAYA montre vos flux mais n'invente aucun solde.</p></div></div>
<div style="position:absolute;left:24px;right:24px;bottom:34px;display:flex;flex-direction:column;gap:12px">{btn(L, "Déclarer mes soldes", "F-Declare.dc.html")}{btn(L, "Plus tard", "F-Home.dc.html", False)}</div>""", pad_bottom=0, pad_top=0))

# Accounts list
def acc_line(T, k, n, s, v, basis, href):
    fig = f'<span style="display:flex;flex-direction:column;align-items:flex-end;gap:2px"><span style="font-size:17px;font-weight:650">{v}</span><span style="font-size:12px;color:{T["muted"]}">{basis}</span></span>'
    return f'<a href="{href}" class="press" style="display:flex;align-items:center;gap:14px;padding:14px 18px;min-height:72px;box-sizing:border-box;border-bottom:1px solid {T["rule"]}">{mod(tint(T, k), 26)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:600">{n}</span><span style="font-size:13px;color:{T["muted"]}">{s}</span></span>{fig}</a>'
FILES["F-Accounts"] = page("Comptes", phone(L, f"""
<div style="padding:4px 20px 0;display:flex;justify-content:space-between;align-items:center"><h1 style="margin:0;font-size:28px;font-weight:650">Comptes</h1><a href="#" class="press" style="height:40px;border-radius:14px;background:{L["action"]};color:#fff;font-size:14px;font-weight:600;display:flex;align-items:center;gap:6px;padding:0 14px">{ic("plus", "#fff", 16, 2.4)}Ajouter</a></div>
<div class="r1" style="padding:18px 20px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
<span style="border-radius:18px;background:{L["surface"]};box-shadow:{L["shadow"]};padding:14px;display:flex;flex-direction:column;gap:4px"><span style="font-size:12px;color:{L["muted"]}">FCFA · 3 comptes estimés</span><span style="font-size:22px;font-weight:650">248 350</span></span>
<span style="border-radius:18px;border:1px dashed {L["boundary"]};padding:14px;display:flex;flex-direction:column;gap:4px"><span style="font-size:12px;color:{L["muted"]}">EUR · 1 compte</span><span style="font-size:15px;font-weight:600;color:{L["accent"]}">Aucun solde déclaré</span></span></div>
<div class="r2" style="padding-top:22px">{label(L, "Mobile money")}<div style="margin:8px 20px 0;border-radius:22px;background:{L["surface"]};box-shadow:{L["shadow"]};overflow:hidden">{acc_line(L, "momo", "T-Money", "Mobile money · FCFA", "64 850", "estimé", "F-Account.dc.html")}</div></div>
<div class="r3" style="padding-top:18px">{label(L, "Banque")}<div style="margin:8px 20px 0;border-radius:22px;background:{L["surface"]};box-shadow:{L["shadow"]};overflow:hidden">{acc_line(L, "bank", "Compte courant", "Ecobank · FCFA", "165 000", "estimé", "F-Account.dc.html")}{acc_line(L, "eur", "Épargne", "Banque · EUR", "—", "non déclaré", "F-Declare.dc.html")}</div></div>
<div class="r4" style="padding-top:18px">{label(L, "Espèces")}<div style="margin:8px 20px 0;border-radius:22px;background:{L["surface"]};box-shadow:{L["shadow"]};overflow:hidden">{acc_line(L, "cash", "Portefeuille", "Espèces · FCFA", "18 500", "estimé", "F-Account.dc.html")}</div>
<a href="#" class="press" style="margin:18px 20px 0;display:flex;align-items:center;gap:14px;padding:16px;border-radius:18px;border:1px solid {L["rule"]}">{ic("import", L["ink"], 22)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:15px;font-weight:600">Importer un relevé</span><span style="font-size:13px;color:{L["muted"]}">Fichier CSV de votre banque ou mobile money</span></span>{ic("chev", L["muted"], 16)}</a></div>""", tabbar(L, "accounts")))

# History
def hchips(T):
    out = ""
    for i, (t, k) in enumerate([("Tout", None), ("Mobile money", "momo"), ("Banque", "bank"), ("Espèces", "cash")]):
        on = i == 0
        out += f'<button type="button" aria-pressed="{"true" if on else "false"}" style="flex:0 0 auto;height:38px;border-radius:12px;border:{"0" if on else "1px solid " + T["rule"]};background:{T["ink"] if on else "transparent"};color:{T["ground"] if on else T["ink"]};font:600 14px Archivo,sans-serif;padding:0 12px;display:flex;align-items:center;gap:6px">{mod(tint(T, k), 12) if k else ""}{t}</button>'
    return out
FILES["F-History"] = page("Historique", phone(L, f"""
{topbar(L, "Historique", "F-Home.dc.html", f'<a href="#" aria-label="Filtres" style="width:44px;height:44px;display:flex;align-items:center;justify-content:center">{ic("filter", L["ink"], 20)}</a>')}
<label style="margin:6px 20px 0;height:48px;border-radius:16px;background:{L["raised"]};display:flex;align-items:center;gap:10px;padding:0 14px">{ic("search", L["muted"], 18)}<input placeholder="Rechercher une opération" aria-label="Rechercher une opération" style="flex:1;border:0;background:transparent;font:500 16px Archivo,sans-serif;color:{L["ink"]}"></label>
<div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding:14px 20px 0">{hchips(L)}</div>
<div class="r2">{daylabel(L, "Aujourd'hui")}
<div style="background:{L["surface"]};margin:0 0 0">{row(L, "F-OpDeclared.dc.html", "M", "Marché d'Adawlato", "Alimentation · Espèces · déclarée", "− 6 500", lcolor=L["accent"])}</div>
{row(L, "F-OpDeclared.dc.html", "R", "Recharge crédit", "Téléphone · Mobile money · déclarée", "− 2 000", lcolor=L["accent"])}
{daylabel(L, "Vendredi 11 déc.")}{row(L, "F-Transfer.dc.html", "", "Banque → Mobile money", "Virement · 500 de frais", "50 000", transfer=True)}
{daylabel(L, "Mercredi 9 déc.")}{row(L, "F-OpImported.dc.html", "P", "Pharmacie du Grand Marché", "Santé · Mobile money · importée", "− 8 150")}{row(L, "F-OpImported.dc.html", "T", "Taxi-moto Bè", "Transport · Mobile money · importée", "− 3 000")}{row(L, "F-OpImported.dc.html", "T", "Taxi aéroport", "Exclue · doublon", "− 4 000", dim=True)}
{daylabel(L, "Lundi 1 déc.")}{row(L, "F-OpImported.dc.html", "S", "Salaire novembre", "Revenus · Banque · importée", "+ 285 000", income=True, lcolor=L["income"])}</div>
<div role="status" class="r3" style="position:absolute;left:16px;right:16px;bottom:100px;padding:12px 16px;border-radius:16px;background:{L["ink"]};color:{L["ground"]};display:flex;align-items:center;gap:12px;font-size:14px">{ic("check", "#8FD1AE", 18, 2.4)}<span style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><strong>Enregistrée</strong> · Marché d'Adawlato</span><a href="#" style="font-weight:600;color:#C7A46A">Annuler</a></div>""", tabbar(L, "home")))

# Operation details
FILES["F-OpImported"] = page("Opération importée", phone(L, f"""
{topbar(L, "Opération", "F-History.dc.html")}
<div class="r1" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:14px 20px 0;text-align:center">
<span style="width:60px;height:60px;border-radius:20px;background:{L["raised"]};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:22px">P</span>
<span style="font-size:17px;font-weight:600">Pharmacie du Grand Marché</span>
<span style="font-size:44px;line-height:1;font-weight:650;font-stretch:112%">− 8 150 <span style="font-size:18px;color:{L["muted"]};font-weight:500">FCFA</span></span>
<span style="display:flex;gap:8px">{badge(L, "Importée", "import", L["muted"])}{badge(L, "Comptée", "check", L["income"])}</span></div>
<div class="r2">{group(L, kv(L, "Date", "Mercredi 9 déc. " + ic("lock", L["muted"], 13)) + kv(L, "Compte", mod(tint(L, "momo"), 14) + " Mobile money") + kv(L, "Catégorie", "Santé ›", vstyle="color:" + L["action"] + ";font-weight:600") + kv(L, "Source", "Relevé T-Money, ligne 14<br><span style='font-size:13px;color:" + L["muted"] + "'>importé le 10 déc.</span>", True), "22px 20px 0")}</div>
<div class="r3">{note(L, "Ce qu'un relevé dit ne se réécrit pas. Pour rectifier, créez une correction : l'original reste visible et sort des totaux.")}</div>
<div class="r4" style="display:flex;flex-direction:column;gap:12px;padding:18px 20px 0">{btn(L, "Corriger cette opération", "F-Add.dc.html")}{btn(L, "Exclure des totaux", "F-Exclude.dc.html", False)}</div>""", tabbar(L, "home")))
FILES["F-Exclude"] = page("Exclure une opération", f"""<div style="width:390px;height:844px;position:relative;overflow:hidden;background:{L["ground"]};color:{L["ink"]};font-family:Archivo,system-ui,sans-serif">
<div aria-hidden="true" style="position:absolute;inset:0;padding:110px 20px;opacity:.4;text-align:center"><span style="font-size:44px;font-weight:650;font-stretch:112%">− 8 150</span></div>
<div class="scrim" style="position:absolute;inset:0;background:rgba(11,23,32,.55)"></div>
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="ex-t" style="position:absolute;left:0;right:0;bottom:0;background:{L["surface"]};border-radius:28px 28px 0 0;padding:10px 20px 30px;display:flex;flex-direction:column;gap:16px">
<span style="align-self:center;width:40px;height:5px;border-radius:3px;background:{L["boundary"]};opacity:.6"></span>
<h1 id="ex-t" style="margin:0;font-size:20px;font-weight:650">Exclure des totaux</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">L'opération reste visible, barrée, et ne compte plus. Vous pourrez la réintégrer.</p>
<fieldset style="border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px"><legend style="font-size:13px;font-weight:600;color:{L["muted"]};margin-bottom:8px">Motif</legend>
{"".join(f'<button type="button" aria-pressed="{"true" if i == 0 else "false"}" style="height:40px;border-radius:12px;border:{"2px solid " + L["action"] if i == 0 else "1px solid " + L["rule"]};background:transparent;color:{L["ink"]};font:600 14px Archivo,sans-serif;padding:0 14px">{t}</button>' for i, t in enumerate(["Doublon", "Opération annulée", "Pas à moi", "Autre"]))}</fieldset>
<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:{L["muted"]}">Précision<input value="Déjà saisie à la main le 9 déc." style="height:52px;border-radius:16px;border:1px solid {L["boundary"]};background:{L["ground"]};color:{L["ink"]};font:500 16px Archivo,sans-serif;padding:0 14px"></label>
{btn(L, "Exclure", "F-History.dc.html")}
</div></div>""")
def hist(T, when, what, why=None, last=False):
    w = f'<span style="font-size:13px;color:{T["muted"]}">Motif : {why}</span>' if why else ""
    line = "" if last else f'<span style="position:absolute;left:5px;top:16px;bottom:-14px;width:2px;background:{T["rule"]}"></span>'
    return f'<li style="position:relative;display:flex;gap:16px;padding-bottom:14px">{line}<span style="flex:0 0 12px;height:12px;margin-top:4px;border-radius:6px;background:{T["story"]}"></span><span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:13px;color:{T["muted"]}">{when}</span><span style="font-size:15px">{what}</span>{w}</span></li>'
FILES["F-OpDeclared"] = page("Opération déclarée", phone(L, f"""
{topbar(L, "Opération", "F-History.dc.html", f'<a href="F-Add.dc.html" style="font-size:15px;font-weight:600;color:{L["action"]}">Modifier</a>')}
<div class="r1" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:14px 20px 0;text-align:center">
<span style="width:60px;height:60px;border-radius:20px;background:{L["raised"]};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:22px;color:{L["accent"]}">R</span>
<span style="font-size:17px;font-weight:600">Recharge crédit</span>
<span style="font-size:44px;line-height:1;font-weight:650;font-stretch:112%">− 2 000 <span style="font-size:18px;color:{L["muted"]};font-weight:500">FCFA</span></span>
{badge(L, "Déclarée par vous", "pen", L["accent"])}</div>
<div class="r2">{group(L, kv(L, "Date", "Aujourd'hui") + kv(L, "Compte", mod(tint(L, "momo"), 14) + " Mobile money") + kv(L, "Catégorie", "Téléphone et internet", last=True), "22px 20px 0")}</div>
<div class="r3" style="padding:22px 20px 0;display:flex;flex-direction:column;gap:12px"><h2 style="margin:0;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{L["muted"]}">Historique</h2>
<ol style="margin:0;padding:0;list-style:none">{hist(L, "Aujourd'hui, 18:42", "Montant : 1 500 → 2 000", "erreur de saisie")}{hist(L, "Aujourd'hui, 18:41", "Catégorie : Loisirs → Téléphone et internet")}{hist(L, "Aujourd'hui, 18:40", "Créée par vous", last=True)}</ol></div>
<div class="r4" style="padding:4px 20px 0">{btn(L, "Exclure des totaux", "F-Exclude.dc.html", False)}</div>""", tabbar(L, "home")))

# Transfer, declare
def pick(T, lbl, k, n, s):
    return (f'<button type="button" class="press" style="width:100%;border:0;border-radius:20px;background:{T["surface"]};box-shadow:{T["shadow"]};padding:14px 16px;display:flex;align-items:center;gap:14px;color:{T["ink"]};font-family:Archivo,sans-serif;text-align:left">'
            f'{mod(tint(T, k), 30)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:12px;color:{T["muted"]}">{lbl}</span><span style="font-size:16px;font-weight:600">{n}</span><span style="font-size:13px;color:{T["muted"]}">{s}</span></span>{ic("down", T["muted"], 18)}</button>')
FILES["F-Transfer"] = page("Virement entre mes comptes", phone(L, f"""
{topbar(L, "Virement entre mes comptes", "F-Home.dc.html")}
<div class="r1" style="display:flex;flex-direction:column;gap:8px;padding:10px 20px 0">{pick(L, "De", "bank", "Banque", "Compte courant · estimé 165 000")}
<span aria-hidden="true" style="align-self:center;width:40px;height:40px;margin:-22px 0;z-index:1;border-radius:14px;background:{L["action"]};display:flex;align-items:center;justify-content:center;border:4px solid {L["ground"]}">{ic("swap", "#fff", 18, 2.4)}</span>
{pick(L, "Vers", "momo", "Mobile money", "T-Money · estimé 64 850")}</div>
<div class="r2" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:20px 20px 0">
<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:{L["muted"]}">Envoyé<input value="50 000" inputmode="numeric" style="height:56px;border-radius:16px;border:1px solid {L["boundary"]};background:{L["surface"]};color:{L["ink"]};font:650 22px Archivo,sans-serif;padding:0 14px;box-sizing:border-box;width:100%"></label>
<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:{L["muted"]}">Reçu<input value="49 500" inputmode="numeric" style="height:56px;border-radius:16px;border:2px solid {L["action"]};background:{L["surface"]};color:{L["ink"]};font:650 22px Archivo,sans-serif;padding:0 14px;box-sizing:border-box;width:100%"></label></div>
<div class="r3">{group(L, kv(L, "Frais de transfert", "<strong>500 FCFA</strong> · comptés en dépense") + kv(L, "Date", "Aujourd'hui", True))}</div>
<div class="r4">{note(L, "Un virement déplace votre argent : il ne compte ni en entrée ni en sortie. Vers un compte en euros, indiquez ce que vous avez reçu : aucun taux n'est inventé.")}</div>
<div style="display:flex;flex-direction:column;gap:10px;padding:18px 20px 0">{btn(L, "Valider le virement", "F-Account.dc.html")}<a href="#" style="text-align:center;font-size:15px;font-weight:600;padding:8px;color:{L["accent"]}">Relier deux opérations déjà présentes</a></div>""", pad_bottom=30))
FILES["F-Declare"] = page("Déclarer un solde", phone(L, f"""
{topbar(L, "Déclarer un solde", "F-Account.dc.html")}
<div class="r1" style="padding:10px 20px 0">{pick(L, "Compte", "cash", "Espèces", "Portefeuille · FCFA")}</div>
<div class="r2" style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:26px 20px 0;text-align:center">{voice(L, "Combien avez-vous, en ce moment ?", 20)}
<span style="display:flex;align-items:baseline;gap:8px"><span style="font-size:56px;font-weight:650;font-stretch:112%;letter-spacing:-.02em">18 500</span><span style="width:2px;height:42px;background:{L["action"]};align-self:center"></span><span style="font-size:18px;color:{L["muted"]}">FCFA</span></span>
<button type="button" class="press" style="height:40px;border-radius:12px;border:1px solid {L["rule"]};background:transparent;color:{L["ink"]};font:600 14px Archivo,sans-serif;padding:0 14px;display:flex;align-items:center;gap:6px">Au soir du 13 déc. {ic("down", L["ink"], 16)}</button></div>
<div class="r3">{group(L, kv(L, "Estimé aujourd'hui", "21 000") + kv(L, "Votre déclaration", "<strong>18 500</strong>") + kv(L, "Écart", "− 2 500", True), "24px 20px 0")}
<p style="margin:12px 20px 0;font-size:13px;line-height:1.5;color:{L["muted"]}">L'estimation repartira de 18 500. L'écart n'est pas une dépense inventée : ajoutez l'opération oubliée si vous la retrouvez. L'ancienne déclaration reste dans l'historique.</p></div>
<div class="r4" style="display:flex;flex-direction:column;gap:10px;padding:20px 20px 0">{btn(L, "Déclarer ce solde", "F-Account.dc.html")}<a href="#" style="text-align:center;font-size:14px;font-weight:600;padding:8px;color:{L["accent"]}">Retirer une déclaration erronée</a></div>""", pad_bottom=30))

# Profile
def prow(T, icon, t, v="", danger=False, last=False):
    col = T["danger"] if danger else T["ink"]
    return f'<a href="#" class="press" style="display:flex;align-items:center;gap:14px;min-height:56px;{"" if last else "border-bottom:1px solid " + T["rule"] + ";"}color:{col}">{ic(icon, col, 20)}<span style="flex:1;font-size:16px;font-weight:500">{t}</span><span style="font-size:14px;color:{T["muted"]}">{v}</span>{ic("chev", T["muted"], 16)}</a>'
FILES["F-Profile"] = page("Profil et réglages", phone(L, f"""
<div class="r1" style="padding:8px 20px 0;display:flex;align-items:center;gap:16px"><span style="width:64px;height:64px;border-radius:22px;background:{L["raised"]};display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700">AK</span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:22px;font-weight:650">Ama Kouassi</span><span style="font-size:14px;color:{L["muted"]}">a•••@exemple.tg · espace créé le 13 déc.</span></span></div>
<a href="#" class="r2 press" style="margin:18px 20px 0;display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:18px;border:1px solid {L["rule"]}">{cube(L, 22, False)}<span style="flex:1;font-size:15px;font-weight:600">Passer à KORAYA Entreprise</span>{ic("chev", L["muted"], 16)}</a>
<div class="r3" style="padding-top:20px">{label(L, "Sécurité")}{group(L, prow(L, "shield", "Double authentification", "activée") + prow(L, "phone", "Sessions et appareils", "2") + prow(L, "key", "Mot de passe", "", last=True), "8px 20px 0", "0 16px")}</div>
<div class="r4" style="padding-top:20px">{label(L, "Préférences")}{group(L, prow(L, "sun", "Thème", "Automatique") + prow(L, "bell", "Notifications", "cet appareil", last=True), "8px 20px 0", "0 16px")}
<div style="padding-top:20px">{label(L, "Vos données")}{group(L, prow(L, "file", "Exporter mes données", "JSON") + prow(L, "trash", "Fermer mon compte", "", True, True), "8px 20px 0", "0 16px")}</div>
<p style="margin:12px 20px 0;font-size:13px;line-height:1.5;color:{L["muted"]}">Fermer votre compte efface définitivement votre espace personnel. Vos entreprises KORAYA restent, sans vous.</p></div>""", tabbar(L, "profile")))

for name, html in FILES.items():
    io.open(os.path.join(OUT, name + ".dc.html"), "w", encoding="utf-8", newline="\n").write(html)
    print(name, len(html))
