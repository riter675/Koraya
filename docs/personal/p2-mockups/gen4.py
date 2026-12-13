# Boards: recommendation, system (light/dark), states, motion & interaction.
import io, os
exec(open(os.path.join(os.path.dirname(__file__), "gen2.py"), encoding="utf-8").read().split("for name, html in FILES.items():")[0])
FILES.clear()
L, D = LIGHT, DARK
TBLCSS = """.t{border-collapse:separate;border-spacing:0;overflow:clip;width:100%}.t th,.t td{border-bottom:1px solid #E2D8C6;padding:12px 14px;text-align:left;vertical-align:top;font-size:15px}.t thead th{border-bottom:2px solid #0B1720;font-size:13px;letter-spacing:.04em}.t tbody tr:last-child td,.t tbody tr:last-child th{border-bottom:0}.t tfoot td,.t tfoot th{border-top:2px solid #0B1720;border-bottom:0;font-weight:700}"""
CSS += "\n" + TBLCSS
TBL = ""

def board(w, h, inner, bg=L["ground"], color=L["ink"]):
    return f'{TBL}<div style="width:{w}px;height:{h}px;box-sizing:border-box;padding:64px 72px;background:{bg};color:{color};font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums;display:flex;flex-direction:column;gap:36px">{inner}</div>'

# ---------------- Recommendation
score = [("Cohérence de marque", 5, 3, 3), ("Utilisabilité", 4, 3, 5), ("Qualité visuelle", 4, 5, 3), ("Accessibilité", 4, 4, 4),
         ("Expérience mobile", 4, 3, 5), ("Faisabilité technique", 5, 3, 3), ("Cohérence à long terme", 5, 3, 4)]
rows = "".join(f'<tr><th scope="row" style="font-weight:600">{n}</th><td style="text-align:center">{a}</td><td style="text-align:center">{b}</td><td style="text-align:center">{c}</td></tr>' for n, a, b, c in score)
tot = [sum(s[i] for s in score) for i in (1, 2, 3)]
FILES["Reco"] = page("Recommandation", board(1440, 980, f"""
<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:40px"><div style="display:flex;flex-direction:column;gap:12px;max-width:820px">
<span style="font-size:13px;font-weight:700;letter-spacing:.14em;color:{L["storytext"]}">ÉTAPE 4 · RECOMMANDATION</span>
<h1 style="margin:0;font-size:56px;line-height:1.02;font-weight:650;font-stretch:110%;letter-spacing:-.02em">Retenir A « Modules » comme ossature, y greffer la voix de B et le geste de C.</h1></div>
<span style="display:flex;align-items:center;gap:10px">{cube(L, 40, False)}{wordmark(L, 16)}</span></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px">
<div style="border-top:3px solid {L["ink"]};padding-top:18px;display:flex;flex-direction:column;gap:10px"><strong style="font-size:22px">A · Modules</strong><span style="font-size:15px;line-height:1.5;color:{L["muted"]}">Sombre, structuré. Chaque compte est un module du cube, en carrousel. Le solde montre son calcul. Le plus fidèle à la marque et au backend ; manque de chaleur, et tout sombre fatigue en plein soleil.</span></div>
<div style="border-top:3px solid {L["story"]};padding-top:18px;display:flex;flex-direction:column;gap:10px"><strong style="font-size:22px">B · Récit</strong><span style="font-size:15px;line-height:1.5;color:{L["muted"]}">Clair, éditorial. L'accueil est une phrase, l'analyse un diagramme de flux, l'onboarding une photo et des personnages. Le plus mémorable ; mais une phrase ne se compare pas d'un coup d'œil, et le diagramme de flux devient illisible au-delà de 6 catégories.</span></div>
<div style="border-top:3px solid {L["action"]};padding-top:18px;display:flex;flex-direction:column;gap:10px"><strong style="font-size:22px">C · Pouls</strong><span style="font-size:15px;line-height:1.5;color:{L["muted"]}">Clair, centré données. Un seul écran filtré par compte, des barres par jour, un calendrier des dépenses. Le plus rapide à l'usage ; générique dans l'apparence, et les séries par jour supposent une agrégation côté client.</span></div></div>
<div style="display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:48px">
<table class="t"><thead><tr><th scope="col" style="width:46%">Critère (1 à 5)</th><th scope="col" style="width:18%;text-align:center">A</th><th scope="col" style="width:18%;text-align:center">B</th><th scope="col" style="width:18%;text-align:center">C</th></tr></thead>
<tbody>{rows}</tbody><tfoot><tr><th scope="row">Total</th><td style="text-align:center">{tot[0]}</td><td style="text-align:center">{tot[1]}</td><td style="text-align:center">{tot[2]}</td></tr></tfoot></table>
<div style="display:flex;flex-direction:column;gap:16px"><h2 style="margin:0;font-size:24px;font-weight:650">La direction retenue : « Modules vivants »</h2>
<ul style="margin:0;padding:0 0 0 20px;display:flex;flex-direction:column;gap:10px;font-size:16px;line-height:1.5">
<li><strong>De A</strong> : les modules de compte en carrousel, la carte qui montre le calcul du solde, la retenue de la marque.</li>
<li><strong>De B</strong> : une phrase humaine par écran, la photo et les personnages pour l'onboarding et les états vides, la Latérite pour ces moments seulement.</li>
<li><strong>De C</strong> : les filtres par compte dans l'historique, l'onboarding qui fait cocher ses comptes et assemble le cube.</li>
<li><strong>Thèmes</strong> : clair par défaut (lisible au soleil), sombre complet, choix automatique par l'appareil.</li>
<li><strong>Écarté</strong> : le diagramme de flux de B et le calendrier de C restent des pistes pour un lot d'analyse, quand un endpoint par catégorie existera.</li></ul></div></div>"""), 1440, 980)

# ---------------- System board (light + dark)
def swatch(c, n, v, txt):
    return f'<div style="display:flex;flex-direction:column;gap:6px"><div style="height:64px;border-radius:14px;background:{c};border:1px solid rgba(127,127,127,.25)"></div><strong style="font-size:13px">{n}</strong><span style="font-size:12px;color:{txt}">{v}</span></div>'
def theme_col(T, title):
    sw = "".join(swatch(T[k], k, T[k], T["muted"]) for k in ["ground", "surface", "raised", "ink", "muted", "action", "income", "story"])
    return (f'<div style="background:{T["ground"]};color:{T["ink"]};border-radius:28px;padding:32px;display:flex;flex-direction:column;gap:22px;border:1px solid {T["rule"]}">'
            f'<div style="display:flex;justify-content:space-between;align-items:center"><strong style="font-size:22px">{title}</strong>{cube(T, 30, False)}</div>'
            f'<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px">{sw}</div>'
            f'<div style="display:flex;flex-direction:column;gap:12px">{btn(T, "Enregistrer", "#")}{btn(T, "Annuler", "#", False)}</div>'
            f'<div style="display:flex;flex-wrap:wrap;gap:8px">{badge(T, "Importée", "import", T["muted"])}{badge(T, "Déclarée", "pen", T["accent"])}{badge(T, "Exclue", None, dashed=True)}{badge(T, "Virement", "swap")}{badge(T, "Estimé", "info", T["accent"])}</div>'
            f'<div style="background:{T["surface"]};border-radius:22px;box-shadow:{T["shadow"]};padding:4px 0">{row(T, "#", "M", "Marché d&#39;Adawlato", "Alimentation · Espèces · déclarée", "− 6 500", lcolor=T["accent"])}{row(T, "#", "S", "Salaire novembre", "Revenus · Banque · importée", "+ 285 000", income=True, lcolor=T["income"])}{row(T, "#", "T", "Taxi aéroport", "Exclue · doublon", "− 4 000", dim=True)}</div>'
            f'<div style="display:flex;gap:12px">{"".join(f'<span style="flex:1;height:120px;border-radius:22px;background:{T["surface"]};box-shadow:{T["shadow"]};padding:14px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between">{mod(tint(T, k), 24)}<span style="font-size:13px;font-weight:600">{n}</span></span>' for k, n in [("cash", "Espèces"), ("momo", "Mobile money"), ("bank", "Banque"), ("eur", "Autre devise")])}</div></div>')
missing = [("Totaux par catégorie", "Agrégation côté client de GET /transactions sur un mois ; endpoint à ajouter pour l'analyse longue"),
           ("Historique du solde", "N'existe pas : pas de courbe de solde dans cette proposition"),
           ("Budgets et objectifs", "Hors P1 : absents des maquettes"),
           ("Synchronisation bancaire", "Hors P1 : seul l'import CSV est montré"),
           ("Doublon déclaré / importé", "Hors P1 : l'exclusion manuelle est proposée"),
           ("File hors ligne", "Hors P1 : l'écran hors ligne dit que rien n'est enregistré"),
           ("Photo de profil", "Hors P1 : initiales"),
           ("Préférences de notification par type", "Hors P1 : seul l'appareil est géré")]
mrows = "".join(f'<tr><th scope="row" style="font-weight:600">{a}</th><td>{b}</td></tr>' for a, b in missing)
typ = [("52 · Archivo 650, chasse 112", "248 350", "font-size:52px;font-weight:650;font-stretch:112%;letter-spacing:-.02em"),
       ("28 · titre d'écran", "Analyse", "font-size:28px;font-weight:650"), ("20 · titre de feuille", "Nouvelle opération", "font-size:20px;font-weight:650"),
       ("17 · libellé", "Pharmacie du Grand Marché", "font-size:17px;font-weight:500"), ("15 · texte second", "Santé · Mobile money · importée", f"font-size:15px;color:{L['muted']}"),
       ("Newsreader italique · une voix par écran", "Bonsoir Ama", f"font-family:Newsreader,serif;font-style:italic;font-size:22px;color:{L['storytext']}")]
trows = "".join(f'<div style="display:flex;justify-content:space-between;align-items:baseline;gap:20px;padding:12px 0;border-bottom:1px solid {L["rule"]}"><span style="{s}">{t}</span><span style="font-size:13px;color:{L["muted"]};white-space:nowrap">{n}</span></div>' for n, t, s in typ)
FILES["System"] = page("Design system", board(1440, 2160, f"""
<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:40px"><div style="display:flex;flex-direction:column;gap:12px;max-width:860px"><span style="font-size:13px;font-weight:700;letter-spacing:.14em;color:{L["storytext"]}">DESIGN SYSTEM · KORAYA PERSONNEL</span>
<h1 style="margin:0;font-size:56px;line-height:1.02;font-weight:650;font-stretch:110%;letter-spacing:-.02em">Les couleurs officielles, en clair et en nuit.</h1>
<p style="margin:0;font-size:18px;line-height:1.5;color:{L["muted"]}">Une seule couleur ajoutée, la Latérite, réservée aux illustrations et aux moments de récit. Contrastes mesurés (WCAG 2.x). Les mêmes jetons serviront au web et à l'application Expo.</p></div>
<span style="display:flex;align-items:center;gap:10px">{cube(L, 44, False)}{wordmark(L, 18)}</span></div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px">{theme_col(L, "Clair · Ivoire")}{theme_col(D, "Sombre · Nuit")}</div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:48px">
<div style="display:flex;flex-direction:column;gap:8px"><h2 style="margin:0 0 8px;font-size:26px;font-weight:650">Typographie</h2>{trows}</div>
<div style="display:flex;flex-direction:column;gap:16px"><h2 style="margin:0;font-size:26px;font-weight:650">Illustration : figures modulaires</h2>{scene_three(560, 344)}
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">Des personnes faites de quelques volumes, sans visage détaillé, dans des scènes du quotidien. Seulement sur l'onboarding, les états vides et les moments d'explication, jamais sur un écran qui liste de l'argent.</p></div></div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:48px">
<div style="display:flex;flex-direction:column;gap:14px"><h2 style="margin:0;font-size:26px;font-weight:650">Règles de composition</h2>
<ul style="margin:0;padding:0 0 0 20px;display:flex;flex-direction:column;gap:8px;font-size:16px;line-height:1.5">
<li>Une action principale par écran, dans le tiers bas.</li><li>Des lignes et des filets plutôt que des cartes ; une carte = une chose touchable.</li>
<li>Un seul carrousel dans l'application : les comptes de l'accueil.</li><li>Rayons 14 · 18 · 22 · 28 ; pas de pilule partout.</li>
<li>Aucun dégradé décoratif, aucun graphique sans donnée.</li><li>Cibles tactiles 44 minimum, 56 pour l'action principale.</li>
<li>Entrées en vert avec « + », sorties en encre avec « − » ; le rouge est réservé aux erreurs.</li></ul></div>
<div style="display:flex;flex-direction:column;gap:14px"><h2 style="margin:0;font-size:26px;font-weight:650">Capacités absentes du backend</h2>
<table class="t"><thead><tr><th scope="col" style="width:38%">Capacité</th><th scope="col" style="width:62%">Traitement dans la proposition</th></tr></thead><tbody>{mrows}</tbody></table></div></div>"""), 1440, 2160)

# ---------------- States board
def mini(T, cap, inner):
    return (f'<div style="display:flex;flex-direction:column;gap:14px"><span style="font-size:16px;font-weight:600;color:{L["ink"]}">{cap}</span>'
            f'<div style="width:390px;height:844px;position:relative;overflow:hidden;background:{T["ground"]};color:{T["ink"]};font-family:Archivo,system-ui,sans-serif;border-radius:36px;border:1px solid {T["rule"]};font-variant-numeric:tabular-nums">{inner}</div></div>')
def sk(T, w, h, extra=""):
    return f'<span style="display:block;width:{w};height:{h}px;border-radius:12px;background:linear-gradient(90deg,{T["rule"]} 0,{T["raised"]} 50%,{T["rule"]} 100%);background-size:400px 100%;animation:shimmer 1.2s linear infinite;{extra}"></span>'
loading = (f'<div style="padding:60px 20px 0;display:flex;flex-direction:column;gap:14px">{sk(L, "130px", 14)}{sk(L, "220px", 50)}{sk(L, "260px", 12)}'
           f'<div style="display:flex;gap:12px;padding-top:20px">{sk(L, "156px", 172, "border-radius:22px")}{sk(L, "156px", 172, "border-radius:22px")}</div>{sk(L, "100%", 110, "border-radius:22px;margin-top:6px")}'
           + "".join(f'<div style="display:flex;gap:14px;align-items:center;padding-top:6px">{sk(L, "44px", 44, "border-radius:14px")}<div style="flex:1;display:flex;flex-direction:column;gap:6px">{sk(L, "70%", 12)}{sk(L, "45%", 10)}</div></div>' for _ in range(2))
           + f'</div>{tabbar(L, "home")}')
empty = (f'<div style="padding:64px 24px 0;display:flex;flex-direction:column;gap:20px;align-items:center;text-align:center">{scene_shelf(L, 300, 200)}{voice(L, "Bienvenue chez vous, Ama.", 20)}'
         f'<h2 style="margin:0;font-size:26px;line-height:1.15;font-weight:650">Ajoutez un premier compte : il devient votre premier module.</h2>'
         f'<div style="width:100%;display:flex;flex-direction:column;gap:10px">' + "".join(f'<button type="button" class="press" style="height:58px;border:1px solid {L["rule"]};border-radius:18px;background:{L["surface"]};color:{L["ink"]};font:600 16px Archivo,sans-serif;display:flex;align-items:center;gap:14px;padding:0 16px">{mod(tint(L, k), 22)}{n}</button>' for k, n in [("cash", "Espèces"), ("momo", "Mobile money"), ("bank", "Banque")])
         + f'</div></div>{tabbar(L, "home")}')
offline = (f'<div role="status" style="margin:56px 16px 0;border-radius:18px;background:{L["ink"]};color:{L["ground"]};padding:14px 16px;display:flex;gap:12px;font-size:14px;line-height:1.4">{ic("wifi", L["ground"], 20)}<span><strong>Hors ligne.</strong> Rien n\'a été enregistré. Réessayez quand le réseau revient : un double envoi ne crée jamais deux opérations.</span></div>'
           f'<div style="padding:26px 20px 0;display:flex;flex-direction:column;gap:6px;opacity:.55"><span style="font-size:14px;color:{L["muted"]}">Solde estimé · FCFA</span><span style="font-size:52px;font-weight:650;font-stretch:112%">248 350</span><span style="font-size:13px;color:{L["muted"]}">Mis à jour à 18:40</span></div>'
           f'<div role="alert" style="position:absolute;left:16px;right:16px;bottom:110px;border-radius:18px;background:#F7E6E2;border:1px solid {L["danger"]};padding:14px 16px;display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.4">'
           f'<span style="display:flex;gap:10px">{ic("alert", L["danger"], 20)}<span><strong>Cette opération a changé sur un autre appareil.</strong> Votre modification n\'est pas perdue : comparez avant d\'enregistrer.</span></span>'
           f'<span style="display:flex;gap:10px;justify-content:flex-end"><button type="button" style="height:44px;border-radius:12px;border:1px solid {L["boundary"]};background:transparent;color:{L["ink"]};font:600 14px Archivo,sans-serif;padding:0 14px">Abandonner</button><button type="button" style="height:44px;border:0;border-radius:12px;background:{L["action"]};color:#fff;font:600 14px Archivo,sans-serif;padding:0 14px">Comparer</button></span></div>{tabbar(L, "home")}')
success = (f'<div style="padding:120px 28px 0;display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center"><span style="width:96px;height:96px;border-radius:32px;background:{D["surface"]};display:flex;align-items:center;justify-content:center;animation:pulse 600ms cubic-bezier(.2,.8,.2,1) 1">{mod("#C7A46A", 44)}</span>'
           f'{voice(D, "C\'est noté.", 22)}<h2 style="margin:0;font-size:26px;line-height:1.15;font-weight:650">Espèces : 18 500 FCFA déclarés</h2>'
           f'<p style="margin:0;font-size:15px;line-height:1.5;color:{D["muted"]}">L\'estimation repart de ce chiffre à partir du 13 déc. au soir.</p></div>'
           f'<div style="position:absolute;left:24px;right:24px;bottom:40px;display:flex;flex-direction:column;gap:12px">{btn(D, "Revenir au compte", "#")}<a href="#" style="text-align:center;font-size:15px;font-weight:600;color:{D["action"]}">Annuler cette déclaration</a></div>')
FILES["P-States"] = page("États", f'<div style="width:1800px;height:960px;box-sizing:border-box;padding:40px 40px;background:#EDE6D8;font-family:Archivo,system-ui,sans-serif;display:flex;gap:40px">'
                   + mini(L, "Chargement : squelette de l'écran", loading) + mini(L, "Premier jour : aucun compte", empty) + mini(L, "Hors ligne et conflit de version", offline)
                   + mini(D, "Succès (sombre) : déclaration enregistrée", success) + '</div>', 1800, 960)

# ---------------- Motion & interaction board
def demo(title, spec, anim, h=170):
    return (f'<div style="border-top:2px solid {L["ink"]};padding-top:18px;display:flex;flex-direction:column;gap:12px">'
            f'<div style="height:{h}px;border-radius:22px;background:{D["ground"]};position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center">{anim}</div>'
            f'<strong style="font-size:18px">{title}</strong><span style="font-size:14px;line-height:1.5;color:{L["muted"]}">{spec}</span></div>')
loop = "animation-iteration-count:infinite;animation-direction:alternate"
mrows = [("Assemblage du cube", "ouverture de l'espace, premier compte", "3 modules, 420 ms, écart 60 ms", "une fois par session"),
         ("Pages d'onboarding", "balayage", "illustration 0,4×, texte en fondu, 320 ms", "suit le doigt, accroche à la vitesse"),
         ("Ouverture d'un compte", "toucher un module", "le module devient l'en-tête, 320 ms", "élément partagé ; retour inverse"),
         ("Carrousel des comptes", "glisser", "accroche native ; module actif 1 → 1,02", "jamais automatique"),
         ("Feuille du bas", "+, exclure, virement", "monte 320 ms, fond 200 ms ; ferme 220 ms", "glisser pour fermer au-delà d'1/3"),
         ("Chiffre qui change", "nouvelle valeur", "chiffres qui défilent, 480 ms", "jamais au premier affichage"),
         ("Graphiques", "entrée, changement de mois", "barres depuis la ligne de base, écart 40 ms", "6 barres au plus"),
         ("Enregistrement", "Enregistrer", "la feuille se ferme, la ligne arrive surlignée 1 s", "vibration de succès (natif)"),
         ("Appui", "toucher", "échelle 0,97, 120 ms", "transform seulement")]
mt = "".join(f'<tr><th scope="row" style="font-weight:600">{a}</th><td>{b}</td><td>{c}</td><td style="color:{L["muted"]}">{d}</td></tr>' for a, b, c, d in mrows)
FILES["P-Motion"] = page("Mouvement et interactions", board(1440, 1720, f"""
<div style="display:flex;flex-direction:column;gap:12px;max-width:900px"><span style="font-size:13px;font-weight:700;letter-spacing:.14em;color:{L["storytext"]}">MOUVEMENT ET INTERACTIONS</span>
<h1 style="margin:0;font-size:52px;line-height:1.04;font-weight:650;font-stretch:110%;letter-spacing:-.02em">Le mouvement explique un changement. Il ne retarde jamais l'argent.</h1>
<p style="margin:0;font-size:18px;line-height:1.5;color:{L["muted"]}">Une courbe, cubic-bezier(.2, .8, .2, 1). Quatre durées : 120, 200, 320, 480 ms. Avec « réduire les animations » : un fondu de 120 ms partout. Seuls transform et opacity s'animent, pour tenir sur un Android modeste.</p></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px">
{demo("Assemblage du cube", "La signature de marque : à l'ouverture de l'espace et au premier compte, puis plus jamais dans la session.", cube(D, 96))}
{demo("Carrousel des comptes", "Accroche au début de carte, la suivante dépasse de 24 px pour inviter au geste. Lecteur d'écran : une liste de liens.", f'<span style="display:flex;gap:12px;animation:rise 1400ms cubic-bezier(.2,.8,.2,1) both;{loop}">' + "".join(f'<span style="width:110px;height:120px;border-radius:18px;background:{D["surface"]};display:flex;align-items:flex-start;padding:12px;box-sizing:border-box">{mod(tint(D, k), 22)}</span>' for k in ("momo", "bank", "cash")) + '</span>')}
{demo("Feuille du bas", "Monte en 320 ms, le fond s'assombrit en 200 ms. Se ferme en glissant ; le clavier pousse le contenu sans cacher le bouton.", f'<span style="position:absolute;left:28px;right:28px;bottom:0;height:110px;border-radius:22px 22px 0 0;background:{D["raised"]};animation:sheet 1000ms cubic-bezier(.2,.8,.2,1) both;{loop}"></span>')}
{demo("Chiffre qui change", "Quand un solde change, les chiffres défilent de l'ancienne à la nouvelle valeur. Le nouveau chiffre est lisible dès la première image.", f'<span style="font-size:44px;font-weight:650;font-stretch:112%;color:{D["ink"]};animation:rise 1000ms cubic-bezier(.2,.8,.2,1) both;{loop}">248 350</span>')}
{demo("Graphiques", "Les barres poussent depuis la ligne de base au changement de mois. Pas d'animation au défilement de la page.", month_bars(D, 300, 110))}
{demo("Confirmation", "La confirmation s'affiche immédiatement ; le module doré pulse une fois après, avec une vibration légère sur mobile.", f'<span style="width:72px;height:72px;border-radius:24px;background:{D["surface"]};display:flex;align-items:center;justify-content:center;animation:pulse 1200ms cubic-bezier(.2,.8,.2,1) infinite">{mod("#C7A46A", 34)}</span>')}</div>
<table class="t"><thead><tr><th scope="col" style="width:22%">Moment</th><th scope="col" style="width:22%">Déclencheur</th><th scope="col" style="width:32%">Mouvement</th><th scope="col" style="width:24%">Règle</th></tr></thead><tbody>{mt}</tbody></table>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px;font-size:15px;line-height:1.5">
<div style="display:flex;flex-direction:column;gap:8px"><strong style="font-size:18px">Gestes</strong><span style="color:{L["muted"]}">Balayer une ligne vers la gauche : « Exclure ». Appui long : aperçu. Bord gauche : retour. Chaque geste a un bouton équivalent, pour le clavier et les lecteurs d'écran.</span></div>
<div style="display:flex;flex-direction:column;gap:8px"><strong style="font-size:18px">iOS et Android</strong><span style="color:{L["muted"]}">Barre d'onglets en bas sur les deux. Retour système Android ferme la feuille ouverte d'abord. Zones sûres respectées. Vibrations : succès, sélection, avertissement uniquement.</span></div>
<div style="display:flex;flex-direction:column;gap:8px"><strong style="font-size:18px">Tablette et ordinateur</strong><span style="color:{L["muted"]}">Au-delà de 768 px : la barre d'onglets devient un rail latéral, l'accueil passe sur deux colonnes (comptes et récent à gauche, détail à droite), les feuilles deviennent des panneaux. Les composants ne changent pas.</span></div></div>"""), 1440, 1720)

for name, html in FILES.items():
    io.open(os.path.join(OUT, name + ".dc.html"), "w", encoding="utf-8", newline="\n").write(html)
    print(name, len(html))
