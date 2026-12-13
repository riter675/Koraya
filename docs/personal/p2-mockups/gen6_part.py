
# ================================================================= boards: motion (live), direction, platforms; static profile and states
TCSS = f"""
table.t{{width:100%;border-collapse:collapse;font-size:14px;line-height:1.45}}
table.t th{{text-align:left;font-size:12px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:{MUTED};padding:10px 12px;border-bottom:2px solid {INK}}}
table.t td{{padding:11px 12px;border-bottom:1px solid {RULE};vertical-align:top}}
table.t td:first-child{{font-weight:600}}"""

def bpage(title, body, js, w, h):
    return ipage(title, body, js, w, h).replace("</style>\n</helmet>", TCSS + "\n</style>\n</helmet>")

def tile(n, title, stage, spec, replay=True, label="Rejouer"):
    btn_ = (f'<button type="button" onClick="{{{{ replay.{n} }}}}" style="align-self:flex-start;height:40px;border:1px solid #857A68;border-radius:12px;background:transparent;font:600 14px Archivo,sans-serif;color:{INK};padding:0 14px;cursor:pointer;display:flex;align-items:center;gap:8px">'
            f'{ic("swap", INK, 16)}{label}</button>') if replay else ""
    return (f'<article style="border-radius:26px;background:{SURF};padding:18px;display:flex;flex-direction:column;gap:12px;box-shadow:0 1px 0 {RULE}">'
            f'<div style="height:230px;border-radius:18px;background:{RAISED};position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center">{stage}</div>'
            f'<h3 style="margin:0;font-size:18px;font-weight:650">{title}</h3><p style="margin:0;font-size:13px;line-height:1.5;color:{MUTED}">{spec}</p>{btn_}</article>')

mini_cards = "".join(f'<div class="pc" style="flex:0 0 150px;height:96px;scroll-snap-align:start;border-radius:18px;background:{bg};color:{fg};padding:12px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;transform:scale({{{{ mk.s{i} }}}});opacity:{{{{ mk.o{i} }}}}"><span style="font-size:13px;font-weight:650">{n}</span><span style="font-size:18px;font-weight:650">{v}</span></div>'
                     for i, (n, v, bg, fg) in enumerate([("Mobile money", "64 850", CHAMP, NAVY), ("Banque", "165 000", FOREST, IVORY), ("Espèces", "18 500", SAND, NAVY), ("Banque EUR", "—", NAVY, IVORY)]))
stage_car = (f'<div style="width:100%"><div class="scroll car" {car_attrs("cM")} style="display:flex;gap:10px;overflow-x:auto;padding:0 24px;scroll-padding:0 24px;cursor:grab">{mini_cards}<span style="flex:0 0 14px"></span></div>'
             f'{dots_html("dM", "Choisir une carte")}<p style="margin:10px 0 0;text-align:center;font-size:12px;color:{MUTED}">Glissez à la souris ou au doigt</p></div>')
stage_sheet = (f'<div style="width:190px;height:210px;border-radius:22px;background:{G};position:relative;overflow:hidden;border:1px solid {RULE}">'
               f'<div style="padding:14px"><span style="display:block;width:60%;height:10px;border-radius:5px;background:{RULE}"></span><span style="display:block;width:40%;height:22px;margin-top:10px;border-radius:6px;background:{SAND}"></span></div>'
               f'<sc-if value="{{{{ mSheet }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="{{{{ mScrim }}}}" style="position:absolute;inset:0;background:rgba(11,23,32,.48)"></div>'
               f'<div class="{{{{ mSheetCls }}}}" style="position:absolute;left:0;right:0;bottom:0;height:140px;border-radius:18px 18px 0 0;background:{SURF};padding:8px 14px"><span style="display:block;width:30px;height:4px;margin:0 auto;border-radius:2px;background:{RULE}"></span>'
               f'<span style="display:block;margin-top:12px;font-size:20px;font-weight:650;text-align:center">− 6 500</span><span style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:10px">' + "".join(f'<span style="height:14px;border-radius:4px;background:{RAISED}"></span>' for _ in range(6)) + '</span></div></sc-if></div>')
stage_expand = (f'<div style="width:190px;height:210px;border-radius:22px;background:{G};position:relative;overflow:hidden;border:1px solid {RULE}">'
                f'<sc-if value="{{{{ mExp }}}}" hint-placeholder-val="{{{{ true }}}}"><div class="xp" style="position:absolute;background:{CHAMP};"></div><div class="xpt" style="position:absolute;left:14px;top:40px;color:{NAVY}"><span style="display:block;font-size:11px">Mobile money</span><span style="display:block;font-size:24px;font-weight:650">64 850</span></div>'
                f'<div class="xpl" style="position:absolute;left:14px;right:14px;top:120px;display:flex;flex-direction:column;gap:8px">' + "".join(f'<span style="height:12px;border-radius:4px;background:{RULE}"></span>' for _ in range(4)) + '</div></sc-if></div>')
stage_bars = ('<div style="width:240px;display:flex;flex-direction:column;gap:9px">' + "".join(
    f'<span style="display:flex;flex-direction:column;gap:4px"><span style="display:flex;justify-content:space-between;font-size:12px"><span>{c}</span><strong>{{{{ mb.v{i} }}}}</strong></span><span style="height:7px;border-radius:4px;background:{SURF};display:block"><span style="display:block;height:7px;border-radius:4px;background:{FOREST};width:{{{{ mb.w{i} }}}}%;transition:width 480ms cubic-bezier(.2,.8,.2,1) {i * 40}ms"></span></span></span>'
    for i, c in enumerate(["Famille", "Alimentation", "Logement", "Transport"])) + '</div>')
stage_toast = (f'<div style="width:240px;display:flex;flex-direction:column;gap:10px"><sc-if value="{{{{ mToast }}}}" hint-placeholder-val="{{{{ true }}}}"><div class="rowin hl" style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px">{avatar("M")}<span style="flex:1;font-size:13px"><strong>Marché d\'Adawlato</strong><br><span style="color:{MUTED}">Alimentation · Espèces</span></span><strong style="font-size:13px">− 6 500</strong></div>'
               f'<div class="toast" style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:{NAVY};color:{IVORY};font-size:13px"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8FD1AE" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="checkd" d="M5 12l4 4 10-10"/></svg><span style="flex:1">Dépense enregistrée</span><span style="color:{CHAMP};font-weight:650">Annuler</span></div></sc-if></div>')
stage_skel = (f'<div style="width:240px;display:flex;flex-direction:column;gap:10px"><sc-if value="{{{{ mLoading }}}}" hint-placeholder-val="{{{{ true }}}}">'
              + "".join(f'<span style="display:block;height:{h}px;width:{w}%;border-radius:10px;background:linear-gradient(90deg,{RULE} 0,{SURF} 50%,{RULE} 100%);background-size:480px 100%;animation:skel 1.2s linear infinite"></span>' for h, w in [(14, 50), (34, 80), (70, 100), (14, 70)])
              + f'</sc-if><sc-if value="{{{{ mLoaded }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="f-in" style="display:flex;flex-direction:column;gap:8px"><span style="font-size:12px;color:{MUTED}">Solde estimé · FCFA</span><span style="font-size:30px;font-weight:650">248 350</span>'
              f'<span style="height:70px;border-radius:14px;background:{CHAMP};display:block"></span><span style="font-size:12px;color:{MUTED}">Mis à jour à l\'instant</span></div></sc-if></div>')

MOTION_ROWS = [
    ("Assemblage du cube", "620 ms ×3, décalage 90 ms", "ressort léger (.34, 1.45, .64, 1)", "notificationSuccess", "CONFIRM", "le cube apparaît assemblé, fondu 120 ms"),
    ("Nombre qui change", "650 ms", "sortie cubique (.2, .8, .2, 1)", "aucune", "aucune", "valeur finale directe, lue une fois"),
    ("Carrousel : arrêt sur carte", "≈ 300 ms (inertie native)", "défilement natif + snap", "selectionChanged", "CLOCK_TICK", "snap sans inertie animée"),
    ("Feuille : ouverture / fermeture", "340 ms / 220 ms", "(.2, .9, .25, 1) / (.4, 0, 1, 1)", "impactLight à l’ouverture", "KEYBOARD_TAP", "fondu 120 ms, pas de glissement"),
    ("Carte → détail du compte", "420 ms", "élément partagé, ressort amorti", "aucune", "aucune", "fondu enchaîné 150 ms"),
    ("Barres et catégories", "480 ms, décalage 40 ms", "sortie cubique", "aucune", "aucune", "barres à leur valeur, sans croissance"),
    ("Enregistrement réussi", "toast 320 ms, ligne surlignée 1,6 s", "(.2, .9, .25, 1)", "notificationSuccess", "CONFIRM", "toast sans translation, surlignage fixe 1,6 s"),
    ("Erreur de saisie", "secousse 3 × 6 px, 240 ms", "linéaire", "notificationError", "REJECT", "message seul, sans secousse"),
    ("Chargement", "squelette après 300 ms, fondu 200 ms", "linéaire", "aucune", "aucune", "squelette statique"),
]
MOTION_JS = JS_COMMON + r"""
constructor(props) { super(props); this.state = { c1: true, mSheet: false, mSheetCls: 's-in', mScrim: 'f-in', mExp: true, mbAlt: false, mToast: true, mLoading: true, cM: 0, disp: { n: 248350 }, nAlt: false }; this._lt = setTimeout(() => this.setState({ mLoading: false }), 1400); }
componentWillUnmount() { if (this._raf) cancelAnimationFrame(this._raf); clearTimeout(this._lt); clearTimeout(this._st); }
remount(k) { this.setState({ [k]: false }, () => requestAnimationFrame(() => this.setState({ [k]: true }))); }
renderVals() {
  const s = this.state, A = [32000, 24500, 20000, 9000], B = [41300, 58000, 20000, 24000], cur = s.mbAlt ? B : A, mx = Math.max.apply(null, cur), mb = {};
  cur.forEach((v, i) => { mb['v' + i] = this.fmt(v); mb['w' + i] = Math.round(v / mx * 100); });
  const mk = {}; for (let i = 0; i < 4; i++) { mk['s' + i] = i === s.cM ? 1 : 0.94; mk['o' + i] = i === s.cM ? 1 : 0.72; }
  return {
    c1: s.c1, n: this.fmt(s.disp.n), mSheet: s.mSheet, mSheetCls: s.mSheetCls, mScrim: s.mScrim, mExp: s.mExp, mb, mToast: s.mToast, mLoading: s.mLoading, mLoaded: !s.mLoading,
    cM: this.carousel('cM', 160, 4), mk, dM: this.dots('cM', 4, '#0B1720', '#D9CBB5'), barsLabel: s.mbAlt ? 'Novembre (mois complet)' : 'Décembre, du 1 au 13',
    replay: {
      cube: () => this.remount('c1'),
      num: () => { const to = s.nAlt ? 248350 : 241850; this.setState({ nAlt: !s.nAlt }); this.tweenTo({ n: to }, 650); },
      car: () => this._cars.cM.go((s.cM + 1) % 4)(),
      sheet: () => { if (s.mSheet) { this.setState({ mSheetCls: 's-out', mScrim: 'f-out' }); clearTimeout(this._st); this._st = setTimeout(() => this.setState({ mSheet: false }), 210); } else this.setState({ mSheet: true, mSheetCls: 's-in', mScrim: 'f-in' }); },
      exp: () => this.remount('mExp'),
      bars: () => this.setState({ mbAlt: !s.mbAlt }),
      toast: () => this.remount('mToast'),
      load: () => { this.setState({ mLoading: true }); clearTimeout(this._lt); this._lt = setTimeout(() => this.setState({ mLoading: false }), 1400); },
    },
  };
}"""
XP_CSS = """
@keyframes xp{0%{left:20px;top:30px;width:150px;height:70px;border-radius:14px}100%{left:0;top:0;width:190px;height:104px;border-radius:0}}
.xp{animation:xp 420ms 300ms cubic-bezier(.2,.9,.25,1) both}
@keyframes xpt{0%{transform:translate(8px,2px)}100%{transform:translate(0,0)}}.xpt{animation:xpt 420ms 300ms cubic-bezier(.2,.9,.25,1) both}
.xpl{animation:rise 300ms 640ms cubic-bezier(.2,.8,.2,1) both}"""
mrows = "".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td><td>{d}</td><td>{e}</td><td>{f}</td></tr>" for a, b, c, d, e, f in MOTION_ROWS)
motion_body = f"""<div style="width:1440px;min-height:2120px;box-sizing:border-box;padding:72px;background:{G};color:{INK};font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums">
<span style="font-size:13px;font-weight:650;letter-spacing:.12em;color:{LATD}">MOUVEMENT · DÉMOS EN DIRECT</span>
<h1 style="margin:10px 0 0;font-size:52px;line-height:1.05;font-weight:650;font-stretch:106%;max-width:1000px">Le mouvement montre où va l'argent. Il n'est jamais là pour décorer.</h1>
<p style="margin:16px 0 0;font-size:17px;line-height:1.55;color:{MUTED};max-width:900px">Chaque démo est jouable : touchez « Rejouer ». Les mêmes courbes servent sur le web, iOS et Android. Quand l'appareil demande moins de mouvement, chaque animation a sa version réduite, indiquée dans le tableau.</p>
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;margin-top:40px">
{tile("cube", "Assemblage du cube", '<sc-if value="{{ c1 }}" hint-placeholder-val="{{ true }}"><div style="width:150px;height:170px;display:flex;align-items:center;justify-content:center">' + cube_live(150, cls="a") + '</div></sc-if>', "Fin de l'onboarding et premier compte créé. Les trois modules du cube officiel arrivent de trois côtés, puis la face champagne s'éclaire. Le cube ne change jamais de forme.")}
{tile("num", "Un solde qui change", f'<div style="text-align:center"><span style="display:block;font-size:13px;color:{MUTED}">Solde estimé · FCFA</span><span aria-live="polite" style="display:block;font-size:44px;font-weight:650;font-stretch:112%">{{{{ n }}}}</span></div>', "Après un enregistrement, le chiffre roule vers sa nouvelle valeur. Chiffres à chasse fixe : rien ne saute. Le lecteur d'écran n'annonce que la valeur finale.", label="Changer le solde")}
{tile("car", "Carrousel des poches", stage_car, "Une carte par geste. La voisine reste visible pour inviter au glissement. Arrêt net sur la carte, petit retour haptique, points qui s'étirent.", label="Carte suivante")}
{tile("sheet", "Feuille de saisie", stage_sheet, "Monte avec un amorti doux, redescend plus vite qu'elle n'est montée. Se ferme en glissant la poignée vers le bas au-delà de 120 px ou d'un geste rapide.", label="Ouvrir / fermer")}
{tile("exp", "Carte vers détail", stage_expand, "La carte du compte devient l'en-tête de l'écran Compte : même couleur, même chiffre, au même endroit. On ne perd jamais le fil.")}
{tile("bars", "Graphiques", stage_bars + f'<span style="position:absolute;left:14px;top:12px;font-size:12px;font-weight:650;color:{MUTED}">{{{{ barsLabel }}}}</span>', "Au chargement, les barres montent depuis la ligne de base. Au changement de mois, elles glissent vers leur nouvelle longueur, sans réordonnancement brutal.", label="Changer de mois")}
{tile("toast", "Enregistrement réussi", stage_toast, "La ligne arrive en tête de liste, surlignée 1,6 s. Le toast confirme et propose d'annuler. Retour haptique « succès ».")}
{tile("load", "Chargement", stage_skel, "Rien pendant 300 ms : pas de clignotement si le réseau répond vite. Ensuite un squelette à la forme de l'écran, puis un fondu.")}
</div>
<h2 style="margin:56px 0 0;font-size:28px;font-weight:650">Spécification</h2>
<div style="margin-top:16px;border-radius:24px;background:{SURF};padding:8px 20px 14px"><table class="t"><thead><tr><th style="width:18%">Moment</th><th style="width:17%">Durée</th><th style="width:17%">Courbe</th><th style="width:14%">Haptique iOS</th><th style="width:13%">Haptique Android</th><th style="width:21%">Mouvement réduit</th></tr></thead><tbody>{mrows}</tbody></table></div>
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;margin-top:28px">
{"".join(f'<div style="border-radius:22px;background:{bg};color:{fg};padding:20px;display:flex;flex-direction:column;gap:8px"><span style="font-size:17px;font-weight:650">{t}</span><span style="font-size:14px;line-height:1.55;opacity:.9">{d}</span></div>' for t, d, bg, fg in [
 ("Web (Next.js)", "Transitions CSS et Web Animations pour les micro-gestes ; View Transitions pour carte → détail, avec repli sans animation. Défilement natif avec scroll-snap pour les carrousels.", FOREST, IVORY),
 ("iOS (futur natif)", "SwiftUI .spring(response: 0.42, dampingFraction: 0.82), matchedGeometryEffect pour carte → détail, UIImpactFeedbackGenerator / UINotificationFeedbackGenerator.", NAVY, IVORY),
 ("Android (futur natif)", "Compose spring(dampingRatio = 0.8, stiffness = 380), SharedTransitionLayout, HapticFeedbackConstants (CONFIRM, REJECT, CLOCK_TICK, à partir d'Android 11 ; repli VIRTUAL_KEY).", CHAMP, NAVY),
 ("App Expo actuelle", "Ni react-native-reanimated ni expo-haptics ne sont installés aujourd'hui. Les ajouter en P3 demande une justification et une validation, comme toute dépendance.", SAND, NAVY)])}
</div></div>"""
FILES["M-Motion"] = bpage("Mouvement", motion_body, MOTION_JS, 1440, 2120).replace("</style>\n</helmet>", XP_CSS + "\n</style>\n</helmet>")

# ---------------------------------------------------------------- D-Direction (consolidated direction + one ledger)
def swatch(hexv, name, role, fg):
    return f'<div style="border-radius:18px;background:{hexv};color:{fg};height:120px;padding:14px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;gap:2px;{"border:1px solid " + RULE if hexv in (G, SURF) else ""}"><strong style="font-size:15px">{name}</strong><span style="font-size:12px;opacity:.85">{hexv} · {role}</span></div>'
screens_strip = [("Bienvenue", [SAND, FOREST, G, NAVY], "photo sur ivoire, puis forêt, ivoire, nuit : une couleur par étape"),
                 ("Accueil", [CHAMP, FOREST, SAND, NAVY], "les poches portent leur couleur, la page reste claire"),
                 ("Compte", [CHAMP, FOREST, SAND], "l'en-tête prend la couleur du compte choisi"),
                 ("Analyse", [FOREST, G], "bandeau forêt, détails sur fond clair"),
                 ("Saisie", [SURF, NAVY], "blanc chaud, un seul bouton plein")]
strip_html = "".join(f'<div style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;height:72px;border-radius:16px;overflow:hidden;border:1px solid {RULE}">' + "".join(f'<span style="flex:1;background:{c}"></span>' for c in cols) + f'</div><strong style="font-size:15px">{n}</strong><span style="font-size:13px;line-height:1.45;color:{MUTED}">{d}</span></div>' for n, cols, d in screens_strip)
acc_rows_t = "".join(f'<tr><td>{a["name"]}</td><td>{fmt(a["declared"])} le {a["declared_on"]}</td><td>{LG.op_count(a["id"])}</td><td>{sgn(LG.flows(a["id"]))}</td><td><strong>{fmt(LG.BAL[a["id"]])}</strong></td></tr>' for a in LG.ACCOUNTS)
acc_rows_t += f'<tr><td>Total FCFA</td><td>{fmt(sum(a["declared"] for a in LG.ACCOUNTS))}</td><td></td><td>{sgn(sum(LG.flows(a["id"]) for a in LG.ACCOUNTS))}</td><td><strong>{fmt(LG.TOTAL)}</strong></td></tr>'
mon_rows_t = "".join(f'<tr><td>{m["long"].capitalize()}{" (1–13)" if m["partial"] else ""}</td><td>{fmt(m["income"])}</td><td>{fmt(m["expenses"])}</td><td>{fmt(m["fees"])}</td><td>{fmt(m["out"])}</td><td><strong>{sgn(m["net"])}</strong></td></tr>' for m in LG.MONTHS)
links = [("X-Onboarding", "Bienvenue (4 étapes)"), ("X-Home", "Accueil + saisie"), ("X-Accounts", "Comptes"), ("X-Account", "Compte"), ("X-History", "Historique"), ("X-Analytics", "Analyse"), ("M-Motion", "Mouvement")]
direction_body = f"""<div style="width:1440px;min-height:2420px;box-sizing:border-box;padding:72px;background:{G};color:{INK};font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums">
<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:40px"><div><span style="font-size:13px;font-weight:650;letter-spacing:.12em;color:{LATD}">P2 · DIRECTION CONSOLIDÉE</span>
<h1 style="margin:10px 0 0;font-size:64px;line-height:1.02;font-weight:650;font-stretch:106%">Récit modulaire</h1>
<p style="margin:16px 0 0;font-size:20px;line-height:1.5;max-width:900px">{voice(LIGHT, "Une voix éditoriale,", 22)} un cube qui range chaque poche, des chiffres qui se recoupent partout. La personnalité vient de B, la structure de C, les pièces premium de A.</p></div>
<span style="display:flex;align-items:center;gap:12px;flex:0 0 auto">{cube_live(64)}<span style="font-weight:700;letter-spacing:.22em;font-size:18px">KORAYA</span></span></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin-top:44px">
{"".join(f'<div style="border-radius:26px;background:{bg};color:{fg};padding:24px;display:flex;flex-direction:column;gap:12px"><span style="font-size:13px;font-weight:650;letter-spacing:.12em;opacity:.8">{k}</span><strong style="font-size:24px;line-height:1.2">{t}</strong><ul style="margin:0;padding-left:18px;font-size:15px;line-height:1.6">{"".join("<li>" + x + "</li>" for x in items)}</ul></div>' for k, t, items, bg, fg in [
 ("DE B · IDENTITÉ", "La voix et la matière", ["Une phrase humaine en tête d'écran, Newsreader italique pour la voix", "Photographie éditoriale et personnages modulaires", "Beige, vert profond, tons naturels, Latérite pour les récits"], FOREST, IVORY),
 ("DE C · STRUCTURE", "Le geste rapide", ["Filtres par compte et recherche dans l'historique", "Calendrier des dépenses, détail d'un jour", "Onboarding où l'on coche ses comptes"], SURF, INK),
 ("DE A · PREMIUM", "Les objets qui comptent", ["Poches en cartes, en carrousel tactile", "Portefeuille empilé qui s'ouvre sur son calcul", "Carte « comment ce solde est calculé »"], NAVY, IVORY)])}</div>
<h2 style="margin:56px 0 0;font-size:30px;font-weight:650">Pas tout beige : un bloc dominant par écran</h2>
<div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:20px;margin-top:18px">{strip_html}</div>
<h2 style="margin:56px 0 0;font-size:30px;font-weight:650">Palette</h2>
<div style="display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:14px;margin-top:18px">
{swatch(G, "Ivoire", "fond", INK)}{swatch(SURF, "Surface", "cartes, feuilles", INK)}{swatch(SAND, "Sable", "Espèces", INK)}{swatch(CHAMP, "Champagne", "Mobile money", INK)}
{swatch(FOREST, "Forêt", "action, Banque", IVORY)}{swatch(NAVY, "Nuit", "texte, EUR", IVORY)}{swatch(LATD, "Latérite profonde", "récits (nouveau)", IVORY)}{swatch(INCOME, "Gardé", "entrées, net positif", "#FFFFFF")}</div>
<p style="margin:12px 0 0;font-size:14px;line-height:1.5;color:{MUTED};max-width:1100px">Contrastes mesurés pour le texte : nuit sur champagne 7,7:1 · ivoire sur forêt 8,9:1 · ivoire sur latérite profonde 5,5:1 · texte secondaire sur forêt (#A9C9BC) 5,6:1. La Latérite est la seule couleur ajoutée aux couleurs officielles, validée avec la direction le 13 décembre 2026.</p>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin-top:40px">
<div style="border-radius:26px;background:{SURF};padding:24px;display:flex;flex-direction:column;gap:10px"><strong style="font-size:20px">Le cube</strong><span style="font-size:15px;line-height:1.55;color:{MUTED}">Géométrie officielle, jamais redessinée. Chaque module correspond à une poche : il arrive quand on crée le compte. Le cube s'assemble une fois, en fin d'onboarding. Ce n'est pas une mascotte.</span><div style="display:flex;gap:18px;align-items:center;margin-top:6px">{cube_live(70)}{cube_live(70, ghost=True).replace('class="m1"', 'style="opacity:0" class="m1"').replace('class="m2"', 'style="opacity:0" class="m2"')}</div></div>
<div style="border-radius:26px;background:{SURF};padding:24px;display:flex;flex-direction:column;gap:10px"><strong style="font-size:20px">Photographie</strong><span style="font-size:15px;line-height:1.55;color:{MUTED}">Des personnes réelles du quotidien, lumière naturelle, jamais de mise en scène bancaire. Aux moments d'accueil, dans « À la une », les sources et le premier jour ; jamais dans les écrans de chiffres. Huit photos, toutes du dépôt.</span><span style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px">{"".join(f'<img src="{u}" alt="{a}" style="width:100%;height:84px;object-fit:cover;object-position:{o};border-radius:12px;display:block">' for u, a, o in [(PHOTO_MARKET, "Commerçante au téléphone", "50% 25%"), (PH_FAMILLE, "Un fils et sa mère dans la cour", "50% 30%"), (PH_TRAJETS, "Conducteur de taxi-moto", "62% 40%"), (PH_RECOMPTER, "Femme qui recompte ses billets", "40% 35%"), (PH_SEUL, "Femme près d’une fenêtre", "50% 30%"), (PH_BANQUE, "Femme lisant un relevé", "50% 30%")])}</span></div>
<div style="border-radius:26px;background:{SURF};padding:24px;display:flex;flex-direction:column;gap:10px"><strong style="font-size:20px">Illustration</strong><span style="font-size:15px;line-height:1.55;color:{MUTED}">Figures modulaires à aplats, palette de la marque, sans contour. Une scène par poche (téléphone, cartes, billets), des scènes de vie pour les récits et les états vides.</span><div style="display:flex;gap:6px;margin-top:6px;border-radius:16px;background:{RAISED};padding:8px;justify-content:space-around">{ill_momo()}{ill_cash()}{scene_count(110, 100)}</div></div></div>
<h2 style="margin:56px 0 0;font-size:30px;font-weight:650">Un seul registre fictif, partout</h2>
<p style="margin:10px 0 0;font-size:16px;line-height:1.55;color:{MUTED};max-width:1100px">Chaque montant des maquettes est calculé à partir de la même liste d'opérations (1–13 décembre 2026), avec les règles de P1 : un virement n'est ni une entrée ni une sortie, ses frais sont la différence entre l'envoyé et le reçu, une opération exclue ne compte nulle part.</p>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;margin-top:18px">
<div style="border-radius:24px;background:{SURF};padding:8px 20px 14px"><table class="t"><thead><tr><th>Compte</th><th>Déclaré</th><th>Opérations</th><th>Flux depuis</th><th>Estimé</th></tr></thead><tbody>{acc_rows_t}</tbody></table>
<p style="margin:10px 12px 0;font-size:13px;line-height:1.5;color:{MUTED}">59 500 déclarés + 285 000 entrés − 95 650 dépensés − 500 de frais = 248 350. Les virements s'annulent entre comptes.</p></div>
<div style="border-radius:24px;background:{SURF};padding:8px 20px 14px"><table class="t"><thead><tr><th>Mois</th><th>Entrées</th><th>Dépenses</th><th>Frais</th><th>Sorties</th><th>Net</th></tr></thead><tbody>{mon_rows_t}</tbody></table>
<p style="margin:10px 12px 0;font-size:13px;line-height:1.5;color:{MUTED}">Décembre : catégories 95 650, jours 96 150 (frais compris), flux par compte 96 150. Les trois vues se recoupent.</p></div></div>
<div style="margin-top:24px;border-radius:24px;background:{LATD};color:{IVORY};padding:22px 26px;display:flex;flex-direction:column;gap:8px"><strong style="font-size:18px">Incohérences corrigées (explorations A, B, C)</strong>
<span style="font-size:15px;line-height:1.6">Analyse C : « Sorties − 95 650 » à côté d'un net de + 188 850 (95 650 étaient les dépenses sans les 500 de frais) → « Sorties et frais − 96 150 ». · Calendrier C : les jours totalisaient 47 650 au lieu de 96 150, et le « jour le plus dépensé » ne l'était pas → valeurs tirées du registre, le loyer du 2 est le plus gros jour. · Flux B : volumes inventés par compte → flux réels (Banque 39 000, Mobile money 26 650, Espèces 30 500). · Accueil B et Analyse A : déjà justes, recalculés depuis le registre.</span></div>
<h2 style="margin:56px 0 0;font-size:30px;font-weight:650">Prototypes jouables</h2>
<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:16px">{"".join(f'<a href="{f}.dc.html" style="height:48px;border-radius:16px;background:{FOREST if i == 0 else SURF};color:{IVORY if i == 0 else INK};border:1px solid {FOREST if i == 0 else RULE};padding:0 18px;display:flex;align-items:center;gap:8px;font-size:15px;font-weight:650">{t}{ic("chev", IVORY if i == 0 else INK, 16)}</a>' for i, (f, t) in enumerate(links))}</div>
</div>"""
FILES["D-Direction"] = bpage("Direction consolidée", direction_body, "renderVals() { return {}; }", 1440, 2420)

# ---------------------------------------------------------------- S-Profile (static, new style)
def prow(icon, t, v="", danger=False, last=False):
    col = DANGER if danger else INK
    return (f'<a href="#" style="display:flex;align-items:center;gap:14px;min-height:56px;{"" if last else "border-bottom:1px solid " + RULE + ";"}color:{col}">{ic(icon, col, 20)}<span style="flex:1;font-size:16px">{t}</span>'
            f'<span style="font-size:14px;color:{MUTED}">{v}</span>{ic("chev", MUTED, 16)}</a>')
profile_body = f"""
<div style="padding:0 20px;display:flex;align-items:center;gap:16px"><span style="width:64px;height:64px;border-radius:22px;background:{LATD};color:{IVORY};display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700">AK</span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:22px;font-weight:650">Ama Kouassi</span><span style="font-size:13px;color:{MUTED}">a•••@exemple.tg · espace personnel</span></span></div>
<a href="#" style="margin:20px 20px 0;border-radius:24px;background:{NAVY};color:{IVORY};overflow:hidden;display:flex;flex-direction:column">
<img src="{PHOTO_TEAM}" alt="Trois personnes revoient des documents de comptabilité autour d'une table" style="width:100%;height:120px;object-fit:cover;object-position:50% 35%;display:block">
<span style="padding:14px 18px;display:flex;align-items:center;gap:12px"><span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:650">Vous gérez une activité ?</span><span style="font-size:13px;color:#A9B4B8">KORAYA Entreprise, séparé de cet espace</span></span>{ic("chev", CHAMP, 18)}</span></a>
<div style="padding:22px 20px 0"><span style="font-size:13px;font-weight:600;letter-spacing:.06em;color:{MUTED}">SÉCURITÉ</span><div style="margin-top:8px;border-radius:22px;background:{SURF};padding:0 18px">{prow("shield", "Double authentification", "activée")}{prow("phone", "Sessions et appareils", "2")}{prow("key", "Mot de passe", "", last=True)}</div></div>
<div style="padding:20px 20px 0"><span style="font-size:13px;font-weight:600;letter-spacing:.06em;color:{MUTED}">PRÉFÉRENCES</span>
<div style="margin-top:8px;border-radius:22px;background:{SURF};padding:14px 18px"><span style="display:flex;align-items:center;gap:14px;font-size:16px">{ic("sun", INK, 20)}Thème</span>
<div style="margin-top:10px;display:flex;gap:4px;padding:4px;border-radius:14px;background:{RAISED}">{"".join(f'<span style="flex:1;height:36px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:600;{"background:" + SURF + ";box-shadow:0 1px 3px rgba(11,23,32,.12)" if t == "Auto" else ""}">{t}</span>' for t in ["Clair", "Sombre", "Auto"])}</div>
<div style="margin-top:6px">{prow("bell", "Notifications", "cet appareil", last=True)}</div></div></div>
<div style="padding:20px 20px 0"><span style="font-size:13px;font-weight:600;letter-spacing:.06em;color:{MUTED}">VOS DONNÉES</span><div style="margin-top:8px;border-radius:22px;background:{SURF};padding:0 18px">{prow("file", "Exporter mes données", "JSON")}{prow("trash", "Fermer mon compte", "", True, True)}</div>
<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:{MUTED}">Fermer votre compte efface définitivement votre espace personnel. Vos entreprises KORAYA restent intactes.</p></div>"""
FILES["S-Profile"] = ipage("Profil", sroot(G, scroller(profile_body), tabbar5("profile")), "renderVals() { return {}; }")

# ---------------------------------------------------------------- S-States (static)
def phone_static(inner, bg=G, bar=True, active="home"):
    return f'<div style="width:390px;height:844px;flex:0 0 390px;border-radius:40px;overflow:hidden;position:relative;background:{bg};box-shadow:0 1px 0 {RULE},0 20px 40px rgba(11,23,32,.08)">{inner}{tabbar5(active) if bar else ""}</div>'
skel = lambda h, w="100%", r=12, bgc=None: f'<span style="display:block;height:{h}px;width:{w};border-radius:{r}px;background:linear-gradient(90deg,{bgc or RULE} 0,{SURF} 50%,{bgc or RULE} 100%);background-size:480px 100%;animation:skel 1.2s linear infinite"></span>'
st1 = phone_static(f"""<div style="padding:70px 24px 0;display:flex;flex-direction:column;gap:16px">{voice(LIGHT, "Bienvenue chez vous, Ama.", 21)}
<h2 style="margin:0;font-size:28px;line-height:1.12;font-weight:650">Votre cube attend son premier module.</h2>
<img src="{PH_PREMIER}" alt="Une jeune femme range son téléphone, sa pochette et ses reçus sur une table de véranda" style="width:100%;height:200px;object-fit:cover;object-position:62% 45%;border-radius:24px;display:block">
<a href="#" style="border-radius:22px;background:{FOREST};color:{IVORY};padding:16px 18px;display:flex;align-items:center;gap:14px">{mod(CHAMP, 26)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><strong style="font-size:16px">Ajouter un premier compte</strong><span style="font-size:13px;color:{ONF}">Espèces, mobile money ou banque</span></span>{ic("chev", CHAMP, 18)}</a>
<a href="#" style="border-radius:22px;border:1px solid {RULE};padding:14px 18px;display:flex;align-items:center;gap:14px;font-size:15px;font-weight:600">{ic("import", INK, 20)}Importer un relevé</a></div>""")
st2 = phone_static(f"""<div style="padding:60px 20px 0;display:flex;flex-direction:column;gap:14px">{skel(14, "40%")}{skel(36, "92%", 10)}{skel(36, "70%", 10)}{skel(14, "60%")}
<div style="display:flex;gap:12px;margin-top:10px"><span style="flex:0 0 260px">{skel(186, "100%", 26, "#E6D3AE")}</span><span style="flex:1">{skel(186, "100%", 26, "#BFD0C8")}</span></div>
{skel(18, "30%")}{skel(64)}{skel(64)}</div>""")
st3 = phone_static(f"""<div style="padding:60px 20px 0;display:flex;flex-direction:column;gap:14px">
<div role="status" style="border-radius:18px;background:{NAVY};color:{IVORY};padding:14px 16px;display:flex;gap:12px;font-size:14px;line-height:1.45">{ic("wifi", CHAMP, 20)}<span><strong>Hors ligne.</strong> Vos chiffres datent de 18:40. Rien n'est enregistré tant que le réseau ne revient pas, et un double envoi ne crée jamais deux opérations.</span></div>
{voice(LIGHT, "Dimanche 13 décembre", 18)}<h2 style="margin:0;font-size:30px;line-height:1.1;font-weight:650;opacity:.6">Ce mois-ci, vous avez gardé 188 850 FCFA.</h2>
<div style="margin-top:auto"></div>
<div role="alert" style="margin-top:120px;border-radius:22px;background:#F6E3E1;border:1px solid #E7B9B4;padding:16px;display:flex;flex-direction:column;gap:12px"><span style="display:flex;gap:10px;font-size:14px;line-height:1.45">{ic("alert", DANGER, 20)}<span><strong>Cette opération a changé sur un autre appareil.</strong> Votre modification n'est pas perdue : comparez avant d'enregistrer.</span></span>
<span style="display:flex;gap:8px;justify-content:flex-end"><a href="#" style="height:42px;border-radius:12px;border:1px solid #857A68;padding:0 14px;display:flex;align-items:center;font-size:14px;font-weight:600">Abandonner</a><a href="#" style="height:42px;border-radius:12px;background:{FOREST};color:#FFFFFF;padding:0 14px;display:flex;align-items:center;font-size:14px;font-weight:650">Comparer</a></span></div></div>""")
st4 = phone_static(f"""<div style="padding:150px 28px 0;display:flex;flex-direction:column;align-items:center;gap:20px;text-align:center;color:{IVORY}">
<div style="width:150px;height:170px;display:flex;align-items:center;justify-content:center">{cube_live(150, cls="a")}</div>
<span style="font-family:Newsreader,serif;font-style:italic;font-size:22px;color:{CHAMP}">C'est noté.</span><h2 style="margin:0;font-size:28px;line-height:1.15;font-weight:650">Espèces : 17 000 FCFA déclarés</h2>
<p style="margin:0;font-size:15px;line-height:1.5;color:#A9B4B8">L'estimation repart de ce chiffre, aujourd'hui à 18:52. L'ancienne estimation (18 500) reste dans l'historique.</p></div>
<div style="position:absolute;left:24px;right:24px;bottom:40px;display:flex;flex-direction:column;gap:10px"><a href="#" style="height:56px;border-radius:18px;background:{CHAMP};color:{NAVY};display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:650">Revenir au compte</a><a href="#" style="height:32px;display:flex;align-items:center;justify-content:center;color:{CHAMP};font-size:14px;font-weight:600">Retirer cette déclaration</a></div>""", NAVY, bar=False)
states_body = f"""<div style="width:1840px;height:1020px;box-sizing:border-box;padding:60px 40px;background:{RAISED};color:{INK};font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums">
<div style="display:grid;grid-template-columns:repeat(4,390px);gap:60px;justify-content:center">
{"".join(f'<div style="display:flex;flex-direction:column;gap:12px"><strong style="font-size:16px">{t}</strong>{p}</div>' for t, p in [("Premier jour : aucun compte", st1), ("Chargement : squelette aux couleurs des cartes", st2), ("Hors ligne et conflit de version", st3), ("Succès : solde déclaré", st4)])}
</div></div>"""
FILES["S-States"] = ipage("États", states_body, "renderVals() { return {}; }", 1840, 1020)

# ---------------------------------------------------------------- N-Platforms: real-size check + iOS / Android rules
SHOTS = [("eee5c3872fbc1b65cda1524a903a5faf", "Accueil · 360 × 780", "Android compact, très répandu"), ("e2567aabc0b59a3cd6b415b6dd5a7a33", "Accueil · 393 × 852", "iPhone 15 / 16"),
         ("9f9389a3f0e5adb5c75f6887d64f13f5", "Accueil · 412 × 915", "Android grand écran"), ("5fa714a7626a3da475ee40c77647d6e7", "Analyse · 360 × 780", "le cas le plus serré"),
         ("ca34c591d5b74544228c2d71e8ac8c8d", "Compte · 412 × 915", "en-tête à la couleur du compte"), ("1f1063c82693838781196490dfcafc11", "Bienvenue · 360 × 780", "après correction")]
shots_html = "".join(f'<figure style="margin:0;display:flex;flex-direction:column;gap:8px"><img src="/_blob/{b}" alt="Capture : {t}" style="width:100%;height:auto;border-radius:22px;display:block;box-shadow:0 10px 30px rgba(11,23,32,.12)"><figcaption style="display:flex;flex-direction:column;gap:2px"><strong style="font-size:14px">{t}</strong><span style="font-size:12px;color:{MUTED}">{d}</span></figcaption></figure>' for b, t, d in SHOTS)
PLAT = [("Navigation", "Barre d'onglets en bas, 5 entrées dont + central ; retour par glissement depuis le bord gauche", "Barre de navigation en bas (Material 3), même ordre ; retour système (geste ou bouton), prédictif depuis Android 14"),
        ("Zones sûres", "Encoche et indicateur d'accueil : 34 pt sous la barre d'onglets", "Barre système en bord à bord : marge inférieure dynamique (WindowInsets)"),
        ("Feuilles", "Feuille native à crans (moyen, grand), poignée visible", "Bottom sheet Material, poignée visible, fermeture par geste ou retour"),
        ("Cibles tactiles", "44 × 44 pt minimum", "48 × 48 dp minimum"),
        ("Texte", "Dynamic Type jusqu'à 200 % : les montants passent à la ligne, jamais tronqués", "Échelle de police système jusqu'à 200 %, même règle"),
        ("Haptique", "UIImpact / UINotification FeedbackGenerator (voir Mouvement)", "HapticFeedbackConstants ; rien si l'utilisateur a coupé les vibrations"),
        ("Nombres", "fr-FR : espace fine insécable pour les milliers, « FCFA » après", "Identique ; police à chiffres tabulaires pour que rien ne saute"),
        ("Hors ligne", "Bandeau, lecture seule, rien d'enregistré sans réseau", "Identique ; pas de file d'attente hors ligne tant que le backend n'en propose pas")]
prow_ = "".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td></tr>" for a, b, c in PLAT)
plat_body = f"""<div style="width:1440px;min-height:1440px;box-sizing:border-box;padding:72px;background:{G};color:{INK};font-family:Archivo,system-ui,sans-serif">
<span style="font-size:13px;font-weight:650;letter-spacing:.12em;color:{LATD}">TAILLES RÉELLES · iOS ET ANDROID</span>
<h1 style="margin:10px 0 0;font-size:52px;line-height:1.05;font-weight:650;font-stretch:106%;max-width:1100px">Vérifié sur trois tailles d'écran, pensé pour deux systèmes.</h1>
<p style="margin:16px 0 0;font-size:17px;line-height:1.55;color:{MUTED};max-width:1100px">Les prototypes ont été rendus et manipulés à 360 × 780, 393 × 852 et 412 × 915 (navigateur Chromium, rendu local des mêmes fichiers). Aucun débordement ni erreur sur les 7 écrans. Deux défauts trouvés à 360 px ont été corrigés : le texte de bienvenue passait sous les points de progression, et une carte repliée laissait dépasser une ligne. Captures refaites avec les photos définitives. Ce n'est pas un test sur appareil physique.</p>
<div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:22px;margin-top:36px;align-items:start">{shots_html}</div>
<h2 style="margin:52px 0 0;font-size:28px;font-weight:650">Une seule expérience, deux systèmes</h2>
<div style="margin-top:16px;border-radius:24px;background:{SURF};padding:8px 20px 14px"><table class="t"><thead><tr><th style="width:16%">Sujet</th><th style="width:42%">iOS</th><th style="width:42%">Android</th></tr></thead><tbody>{prow_}</tbody></table></div>
<p style="margin:16px 0 0;font-size:14px;line-height:1.55;color:{MUTED};max-width:1100px">Le web mobile (Next.js) reprend les mêmes jetons et composants : le prototype se transpose à l'app Expo actuelle sans changer de structure. Tailles de référence : 360 dp de large minimum, aucune mise en page ne doit dépendre d'une hauteur fixe.</p>
</div>"""
FILES["N-Platforms"] = bpage("Tailles réelles et plateformes", plat_body, "renderVals() { return {}; }", 1440, 1440)
