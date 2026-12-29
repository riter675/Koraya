# KORAYA Personnel P2 v3 — consolidated direction "Récit modulaire": B's editorial identity, C's structure, A's premium pieces.
# Interactive prototypes (state, carousels, sheets, number transitions) driven by ONE fictional ledger (ledger.py).
import io, os, json, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(os.path.join(HERE, "gen2.py"), encoding="utf-8").read().split("FILES = {}")[0])
import ledger as LG

OUT = os.path.join(HERE, "project")
PHOTO_MARKET = "/_blob/51c8ee2b58d4a98c9ac0d1e348324354"   # commercante-1120.webp (repo photo)
PHOTO_TEAM = "/_blob/ff7a77dc189a2febcb3cada0b408ac24"     # equipe-640.webp (repo photo, Enterprise)
# user-supplied photos (frontend/public/photos/*.png -> 1200 px WebP canvas assets)
PH_SEUL = "/_blob/2f0f79f58daf10ed3f2ed37fc8e19a67"
PH_FAMILLE = "/_blob/f572b9358b5d775dacb372c4bb24f7b6"
PH_IMPORT = "/_blob/1d07c0b4eb12504bc80f7536e7b78498"
PH_PREMIER = "/_blob/073a212edd047051effffd2de3cd1d2d"
PH_RECOMPTER = "/_blob/dfa905d112febb311a2d6d862b4c0b6f"
PH_BANQUE = "/_blob/0cd2383411e281d471712bc48d2f80f4"
PH_TRAJETS = "/_blob/78054a92e75e92022811ece219b39de3"
def photo_card(i, href, src, alt, pos, bg, fg, kicker, kc, title, sub, sc, side=""):
    return (f'<a href="{href}" class="pc press" role="listitem" style="flex:0 0 300px;height:206px;scroll-snap-align:start;border-radius:26px;background:{bg};color:{fg};overflow:hidden;display:flex;flex-direction:column;transform:scale({{{{ fk.s{i} }}}});opacity:{{{{ fk.o{i} }}}}">'
            f'<img src="{src}" alt="{alt}" style="width:100%;height:100px;object-fit:cover;object-position:{pos};display:block;flex:0 0 auto">'
            f'<span style="flex:1;padding:12px 16px 14px;display:flex;align-items:center;gap:12px"><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">'
            f'<span style="font-family:Newsreader,serif;font-style:italic;font-size:15px;color:{kc}">{kicker}</span>'
            f'<span style="font-size:16px;font-weight:650;line-height:1.22">{title}</span><span style="font-size:12px;color:{sc}">{sub}</span></span>{side}</span></a>')

# ---------------------------------------------------------------- palette of the consolidated direction
G = "#F6F1E7"; SURF = "#FFFDF8"; RAISED = "#EFE8DA"; RULE = "#E2D8C6"; INK = "#0B1720"; MUTED = "#5E686E"
FOREST = "#174B3B"; FOREST2 = "#1E5A47"; NAVY = "#0B1720"; DEEP = "#142B37"; CHAMP = "#C7A46A"; SAND = "#D9CBB5"; IVORY = "#F1EBDD"
LAT = "#C2683F"; LATD = "#9A4A2E"; LATL = "#E08A64"; INCOME = "#1E7751"; ACCENT = "#7D5F2C"; DANGER = "#AF4743"
ONF = "#A9C9BC"  # muted text on forest

def fill(tpl, **kw):
    for k, v in kw.items():
        tpl = tpl.replace("[[" + k + "]]", str(v))
    assert "[[" not in tpl, tpl[tpl.index("[["):tpl.index("[[") + 40]
    return tpl

CSS5 = CSS + """
.m0,.m1,.m2{transform-box:fill-box;transform-origin:50% 50%}
@keyframes fly0{from{opacity:0;transform:translate(-30px,-24px) rotate(-10deg) scale(.8)}to{opacity:1;transform:none}}
@keyframes fly1{from{opacity:0;transform:translate(26px,30px) rotate(8deg) scale(.8)}to{opacity:1;transform:none}}
@keyframes fly2{from{opacity:0;transform:translate(30px,-28px) rotate(10deg) scale(.8)}to{opacity:1;transform:none}}
.a0{animation:fly0 620ms cubic-bezier(.34,1.45,.64,1) both}.a1{animation:fly1 620ms 90ms cubic-bezier(.34,1.45,.64,1) both}.a2{animation:fly2 620ms 180ms cubic-bezier(.34,1.45,.64,1) both}
@keyframes glint{0%,60%{opacity:0}75%{opacity:.9}100%{opacity:0}}.glint{animation:glint 1200ms 520ms ease-out both}
@keyframes sheetin{from{transform:translateY(100%)}to{transform:translateY(0)}}@keyframes sheetout{from{transform:translateY(0)}to{transform:translateY(100%)}}
@keyframes fadein{from{opacity:0}to{opacity:1}}@keyframes fadeout{from{opacity:1}to{opacity:0}}
.s-in{animation:sheetin 340ms cubic-bezier(.2,.9,.25,1) both}.s-out{animation:sheetout 220ms cubic-bezier(.4,0,1,1) both}
.f-in{animation:fadein 220ms ease-out both}.f-out{animation:fadeout 200ms ease-in both}
@keyframes toastin{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}.toast{animation:toastin 320ms cubic-bezier(.2,.9,.25,1) both}
@keyframes hl{0%{background:#EADBB9}100%{background:rgba(234,219,185,0)}}.hl{animation:hl 1600ms 200ms ease-out both}
@keyframes rowin{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}.rowin{animation:rowin 360ms cubic-bezier(.2,.8,.2,1) both}
@keyframes caret{0%,100%{opacity:1}50%{opacity:0}}.caret{animation:caret 1s steps(1) infinite}
@keyframes check{from{stroke-dashoffset:40}to{stroke-dashoffset:0}}.checkd{stroke-dasharray:40;animation:check 420ms 120ms cubic-bezier(.2,.8,.2,1) both}
@keyframes swap{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}.swapin{animation:swap 260ms cubic-bezier(.2,.8,.2,1) both}
@keyframes skel{0%{background-position:-240px 0}100%{background-position:240px 0}}
.car{scroll-snap-type:x mandatory;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y}
.pc{transition:transform 260ms cubic-bezier(.2,.8,.2,1),opacity 260ms ease-out}
.dot{transition:width 260ms cubic-bezier(.2,.8,.2,1),background-color 260ms}
.key{transition:background-color 120ms,transform 120ms}.key:active{transform:scale(.94);background:#E2D8C6}
@media (prefers-reduced-motion:reduce){.pc,.dot{transition:none}}"""

def ipage(title, body, js, w=390, h=844):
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
{CSS5}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
{js}
}}
</script>
</body>
</html>
"""

def sroot(bg, inner, extra=""):
    """Fluid phone root: 390x844 on the canvas, any device size in the local size check (--pw/--ph)."""
    return (f'<div style="width:var(--pw,390px);height:var(--ph,844px);position:relative;overflow:hidden;background:{bg};color:{INK};'
            f'font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums;box-sizing:border-box">{inner}{extra}</div>')

def scroller(inner, pb=110, pt=52, bg=""):
    return f'<div class="scroll" style="position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;padding:{pt}px 0 {pb}px;box-sizing:border-box{";background:" + bg if bg else ""}">{inner}</div>'

# ---------------------------------------------------------------- shared JS (number tweens, carousels, formatting)
JS_COMMON = r"""
fmt(n) { const s = String(Math.abs(Math.round(n))); return s.replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
sfmt(n) { return (n < 0 ? '− ' : n > 0 ? '+ ' : '') + this.fmt(n); }
reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
tweenTo(targets, ms) {
  const from = Object.assign({}, this.state.disp || {});
  if (this._raf) cancelAnimationFrame(this._raf);
  if (this.reduced()) { this.setState({ disp: Object.assign({}, targets) }); return; }
  const t0 = performance.now();
  const ease = t => 1 - Math.pow(1 - t, 3);
  const step = now => {
    const p = Math.min(1, (now - t0) / ms), e = ease(p), d = {};
    for (const k in targets) { const a = from[k] === undefined ? targets[k] : from[k]; d[k] = a + (targets[k] - a) * e; }
    this.setState({ disp: d });
    if (p < 1) this._raf = requestAnimationFrame(step);
  };
  this._raf = requestAnimationFrame(step);
}
carousel(key, stepPx, count) {
  if (!this._cars) this._cars = {};
  if (this._cars[key]) return this._cars[key];
  const clamp = i => Math.max(0, Math.min(count - 1, i));
  const c = {
    ref: el => { c.el = el; },
    onScroll: e => { const i = clamp(Math.round(e.currentTarget.scrollLeft / stepPx)); if (i !== this.state[key]) this.setState({ [key]: i }); },
    onPointerDown: e => { if (e.pointerType !== 'mouse') return; const el = e.currentTarget; c.drag = { x: e.clientX, left: el.scrollLeft, moved: false }; el.style.scrollSnapType = 'none'; el.style.cursor = 'grabbing'; },
    onPointerMove: e => { if (!c.drag) return; const dx = e.clientX - c.drag.x; if (Math.abs(dx) > 5) c.drag.moved = true; c.el.scrollLeft = c.drag.left - dx; },
    onPointerUp: e => {
      if (!c.drag) return; const d = c.drag; c.drag = null; c.moved = d.moved;
      const dx = c.el.scrollLeft - d.left, base = Math.round(d.left / stepPx);
      const i = clamp(Math.abs(dx) > stepPx * 0.18 ? base + Math.sign(dx) : base);
      c.el.style.cursor = '';
      c.el.scrollTo({ left: i * stepPx, behavior: this.reduced() ? 'auto' : 'smooth' });
      setTimeout(() => { if (c.el) c.el.style.scrollSnapType = ''; }, 420);
    },
    onClickCapture: e => { if (c.moved) { e.preventDefault(); e.stopPropagation(); c.moved = false; } },
    go: i => () => { if (c.el) c.el.scrollTo({ left: clamp(i) * stepPx, behavior: this.reduced() ? 'auto' : 'smooth' }); },
  };
  c.onPointerLeave = c.onPointerUp;
  this._cars[key] = c;
  return c;
}
dots(key, count, on, off) {
  const a = this.state[key] || 0, out = [];
  for (let i = 0; i < count; i++) out.push({ w: i === a ? 22 : 6, bg: i === a ? on : off, go: this._cars && this._cars[key] ? this._cars[key].go(i) : null, label: 'Aller à ' + (i + 1) });
  return out;
}
haptic(kind) { try { if (navigator.vibrate) navigator.vibrate(kind === 'success' ? [10, 40, 18] : 8); } catch (e) {} }
"""

def car_attrs(key):
    return (f'ref="{{{{ {key}.ref }}}}" onScroll="{{{{ {key}.onScroll }}}}" onPointerDown="{{{{ {key}.onPointerDown }}}}" onPointerMove="{{{{ {key}.onPointerMove }}}}" '
            f'onPointerUp="{{{{ {key}.onPointerUp }}}}" onPointerLeave="{{{{ {key}.onPointerLeave }}}}" onClickCapture="{{{{ {key}.onClickCapture }}}}"')

def dots_html(key, label):
    return (f'<div role="tablist" aria-label="{label}" style="display:flex;justify-content:center;gap:6px;padding-top:12px">'
            f'<sc-for list="{{{{ {key} }}}}" as="d" hint-placeholder-count="4"><button type="button" class="dot" aria-label="{{{{ d.label }}}}" onClick="{{{{ d.go }}}}" '
            f'style="width:{{{{ d.w }}}}px;height:6px;border-radius:3px;border:0;padding:0;background:{{{{ d.bg }}}};cursor:pointer"></button></sc-for></div>')

# ---------------------------------------------------------------- cube (official geometry) with per-module state
def cube_live(w, hole=None, cls=None, dark=False, ghost=False):
    pal = CUBE_DARK if dark else CUBE_COLOR
    out = f'<svg viewBox="-12 -12 124 140" width="{w}" height="{round(w * 140 / 124)}" aria-hidden="true">'
    if ghost:
        for kind, m, pts in FACES:
            out += f'<polygon points="{pts}" fill="none" stroke="{MUTED}" stroke-opacity=".45" stroke-width="1" stroke-dasharray="3 3"/>'
    for m in range(3):
        polys = "".join(f'<polygon points="{pts}" fill="{pal["accent"] if (k == "top" and mm == 2) else pal[k]}"/>' for k, mm, pts in FACES if mm == m)
        if hole:
            out += f'<g class="m{m}" style="opacity:{{{{ {hole}.o{m} }}}};transform:{{{{ {hole}.t{m} }}}};transition:opacity 360ms ease-out,transform 620ms cubic-bezier(.34,1.45,.64,1)">{polys}</g>'
        else:
            out += f'<g class="m{m}{" " + cls + str(m) if cls else ""}">{polys}</g>'
    if cls:
        out += f'<polygon class="glint" points="76.8,15.4 100,28.9 76.8,42.3 53.5,28.9" fill="#FFF6DD"/>'
    return out + '</svg>'

# ---------------------------------------------------------------- original illustrations (flat, modular, brand palette)
def ill_momo(fg=NAVY):
    return (f'<svg viewBox="0 0 120 90" width="120" height="90" aria-hidden="true">'
            f'<rect x="38" y="6" width="40" height="76" rx="9" fill="{fg}"/><rect x="43" y="14" width="30" height="54" rx="3" fill="#F1EBDD"/>'
            f'<circle cx="58" cy="32" r="9" fill="{CHAMP}"/><path d="M54 32h8M58 28v8" stroke="{fg}" stroke-width="2" stroke-linecap="round"/>'
            f'<rect x="48" y="48" width="20" height="3" rx="1.5" fill="{fg}" opacity=".35"/><rect x="48" y="55" width="14" height="3" rx="1.5" fill="{fg}" opacity=".35"/>'
            f'<path d="M86 30a14 14 0 010 20M92 24a22 22 0 010 32M98 18a30 30 0 010 44" fill="none" stroke="{fg}" stroke-width="3" stroke-linecap="round" opacity=".45"/></svg>')
def ill_bank():
    return (f'<svg viewBox="0 0 120 90" width="120" height="90" aria-hidden="true">'
            f'<rect x="30" y="18" width="74" height="46" rx="7" fill="{FOREST2}" transform="rotate(-10 67 41)"/>'
            f'<rect x="20" y="30" width="78" height="48" rx="7" fill="{CHAMP}"/><rect x="28" y="40" width="14" height="10" rx="2" fill="{FOREST}"/>'
            f'<rect x="28" y="62" width="40" height="4" rx="2" fill="{FOREST}" opacity=".55"/><circle cx="84" cy="66" r="6" fill="{FOREST}" opacity=".5"/><circle cx="76" cy="66" r="6" fill="{FOREST}" opacity=".3"/></svg>')
def ill_cash():
    return (f'<svg viewBox="0 0 120 90" width="120" height="90" aria-hidden="true">'
            f'<rect x="22" y="22" width="70" height="38" rx="4" fill="{LATD}" transform="rotate(-14 57 41)"/>'
            f'<rect x="26" y="28" width="70" height="38" rx="4" fill="#F1EBDD" transform="rotate(-4 61 47)"/><circle cx="61" cy="47" r="9" fill="none" stroke="{LAT}" stroke-width="3"/>'
            f'<ellipse cx="92" cy="76" rx="15" ry="5" fill="{ACCENT}"/><rect x="77" y="66" width="30" height="10" fill="{CHAMP}"/><ellipse cx="92" cy="66" rx="15" ry="5" fill="#E2C48C"/>'
            f'<ellipse cx="92" cy="60" rx="15" ry="5" fill="{CHAMP}"/><ellipse cx="92" cy="58" rx="15" ry="5" fill="#E2C48C"/></svg>')
def ill_eur():
    return (f'<svg viewBox="0 0 120 90" width="120" height="90" aria-hidden="true"><circle cx="62" cy="44" r="30" fill="none" stroke="{CHAMP}" stroke-width="3" stroke-dasharray="4 6"/>'
            f'<circle cx="62" cy="44" r="18" fill="{DEEP}"/><text x="62" y="51" text-anchor="middle" font-family="Archivo" font-size="20" font-weight="700" fill="{CHAMP}">€</text></svg>')

def scene_count(w=160, h=150):
    """Person counting notes at a table (cash recount)."""
    return (f'<svg viewBox="0 0 160 150" width="{w}" height="{h}" aria-hidden="true"><rect x="0" y="118" width="160" height="10" rx="5" fill="{LAT}" opacity=".55"/>'
            + person(78, 140, 0.95, SKIN[2], CHAMP, NAVY, "bun", "notes", LAT)
            + f'<rect x="96" y="104" width="34" height="14" rx="2" fill="#F1EBDD"/><rect x="100" y="100" width="34" height="14" rx="2" fill="{SAND}"/></svg>')

def scene_tontine(w=300, h=150, ground=FOREST2):
    return (f'<svg viewBox="0 0 300 150" width="{w}" height="{h}" role="img" aria-label="Quatre personnes réunies autour d\'une table, l\'une tend des billets">'
            f'<rect x="0" y="0" width="300" height="150" rx="22" fill="{ground}"/><ellipse cx="150" cy="128" rx="120" ry="12" fill="{NAVY}" opacity=".25"/>'
            + person(60, 132, .8, SKIN[0], LAT, NAVY, "wrap", "notes", CHAMP) + person(120, 128, .85, SKIN[1], CHAMP, DEEP, "short", "phone")
            + person(184, 130, .82, SKIN[2], IVORY, NAVY, "bun", None) + person(244, 132, .8, SKIN[1], LATL, NAVY, "short", "card") + '</svg>')

def scene_empty(w=220, h=150):
    return (f'<svg viewBox="0 0 220 150" width="{w}" height="{h}" aria-hidden="true"><rect x="20" y="132" width="180" height="10" rx="5" fill="{RAISED}"/>'
            f'<circle cx="150" cy="60" r="34" fill="none" stroke="{SAND}" stroke-width="10"/><path d="M174 84l22 22" stroke="{SAND}" stroke-width="10" stroke-linecap="round"/>'
            + person(80, 132, .9, SKIN[0], FOREST, NAVY, "wrap", None, LAT) + '</svg>')

# ---------------------------------------------------------------- tab bar (prototype links; + opens the add sheet)
def tabbar5(active, plus_handler=None):
    tabs = [("home", "Accueil", "home", "X-Home.dc.html"), ("accounts", "Comptes", "cards", "X-Accounts.dc.html"), None,
            ("analytics", "Analyse", "chart", "X-Analytics.dc.html"), ("profile", "Profil", "user", "S-Profile.dc.html")]
    out = ""
    for t in tabs:
        if t is None:
            if plus_handler:
                out += (f'<span style="flex:1;display:flex;justify-content:center"><button type="button" aria-label="Ajouter une opération" class="press" onClick="{{{{ {plus_handler} }}}}" '
                        f'style="width:58px;height:58px;margin-top:-18px;border-radius:20px;border:0;background:{FOREST};display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 6px 18px rgba(23,75,59,.28)">{ic("plus", "#FFFFFF", 26, 2.4)}</button></span>')
            else:
                out += (f'<span style="flex:1;display:flex;justify-content:center"><a href="X-Add.dc.html" aria-label="Ajouter une opération" class="press" '
                        f'style="width:58px;height:58px;margin-top:-18px;border-radius:20px;background:{FOREST};display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(23,75,59,.28)">{ic("plus", "#FFFFFF", 26, 2.4)}</a></span>')
            continue
        key, lab, icon, href = t
        on = key == active
        col = INK if on else MUTED
        out += (f'<a href="{href}"{" aria-current=" + chr(34) + "page" + chr(34) if on else ""} style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;color:{col};font-size:12px;font-weight:{650 if on else 500};padding-top:10px">'
                f'{ic(icon, col, 22)}<span>{lab}</span><span style="width:4px;height:4px;border-radius:2px;background:{CHAMP if on else "transparent"}"></span></a>')
    return (f'<nav aria-label="Navigation principale" style="position:absolute;left:0;right:0;bottom:0;height:86px;background:rgba(246,241,231,.96);'
            f'border-top:1px solid {RULE};display:flex;align-items:flex-start;padding:0 6px 18px;box-sizing:border-box">{out}</nav>')

def sec(title, link=None, href="#", color=INK):
    l = f'<a href="{href}" style="font-size:14px;font-weight:600;color:{ACCENT}">{link}</a>' if link else ""
    return f'<div style="display:flex;justify-content:space-between;align-items:baseline;padding:0 20px"><h2 style="margin:0;font-size:20px;font-weight:650;color:{color}">{title}</h2>{l}</div>'

def avatar(letter, bg=RAISED, fg=INK, transfer=False):
    if transfer:
        return f'<span style="flex:0 0 44px;height:44px;border-radius:14px;background:{bg};display:flex;align-items:center;justify-content:center">{ic("swap", fg, 20)}</span>'
    return f'<span style="flex:0 0 44px;height:44px;border-radius:14px;background:{bg};display:flex;align-items:center;justify-content:center;font-weight:700;color:{fg}">{letter}</span>'

def row5(title, sub, amount, letter="", income=False, transfer=False, extra_attr="", tag="div", strike=False):
    amt_col = INCOME if income else INK
    return (f'<{tag} {extra_attr} style="display:flex;align-items:center;gap:14px;padding:10px 20px;min-height:64px;box-sizing:border-box;width:100%;border:0;background:transparent;text-align:left;font:inherit;color:inherit;cursor:pointer">'
            f'{avatar(letter, transfer=transfer)}<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis{";text-decoration:line-through" if strike else ""}">{title}</span>'
            f'<span style="font-size:13px;color:{MUTED};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{sub}</span></span>'
            f'<span style="font-size:16px;font-weight:600;white-space:nowrap;color:{amt_col}">{amount}</span></{tag}>')

def daylab(t):
    return f'<span style="display:block;padding:16px 20px 2px;font-size:13px;font-weight:600;color:{MUTED}">{t}</span>'

# ---------------------------------------------------------------- ledger rows for the prototypes
fmt = LG.fmt
def sgn(n):
    return ("+ " if n > 0 else "− ") + fmt(n)
ROWS = []   # every visible line: ops (incl. excluded) + transfer legs
for i, (d, ac, lab, cat, amt, org, exc) in enumerate(LG.OPS):
    ROWS.append(dict(id=f"o{i}", day=d, acc=ac, title=lab, cat=cat, amt=amt, origin=org, excluded=exc, kind="op", letter=lab[0].upper(),
                     reason="Doublon" if exc else ""))
for j, (d, fr, to, sent, rec, lab) in enumerate(LG.TRANSFERS):
    fee = sent - rec
    ROWS.append(dict(id=f"t{j}o", day=d, acc=fr, title=f"Vers {LG.ACC[to]['name']}" if lab != "Retrait au guichet" else "Retrait au guichet", cat="Virement", amt=-sent,
                     origin="déclarée", excluded=False, kind="leg", letter="", fee=fee, peer=to, sent=sent, rec=rec))
    ROWS.append(dict(id=f"t{j}i", day=d, acc=to, title=f"Depuis {LG.ACC[fr]['name']}" if lab != "Retrait au guichet" else "Retrait au guichet", cat="Virement", amt=rec, origin="déclarée", excluded=False, kind="leg", letter="",
                     fee=fee, peer=fr, sent=sent, rec=rec))
ROWS.sort(key=lambda r: (-r["day"], r["id"]))

def row_sub(r, with_acc=True):
    if r["kind"] == "leg":
        s = "Virement · ni entrée ni sortie"
        if r["fee"] and r["amt"] < 0:
            s = f"Virement · dont {fmt(r['fee'])} de frais"
        elif r["fee"]:
            s = f"Virement · {fmt(r['sent'])} envoyés, {fmt(r['fee'])} de frais"
        return s
    if r["excluded"]:
        return f"Exclue · {r['reason'].lower()} · ne compte pas"
    return f"{r['cat']}{' · ' + LG.ACC[r['acc']]['name'] if with_acc else ''} · {r['origin']}"

def daytitle(d):
    return "Aujourd'hui" if d == 13 else ("Hier" if d == 12 else f"{LG.weekday(d)} {d} déc.")

# ================================================================= X-Home (+ X-Add: same screen, sheet open)
CATS_EXP = ["Alimentation", "Transport", "Famille et solidarité", "Logement", "Santé", "Téléphone et internet", "Scolarité", "Loisirs", "Tontine", "Épargne"]
CATS_INC = ["Salaire et revenus", "Autres revenus"]
ACC_ORDER = ["cash", "momo", "bank"]

def pocket_card(i, aid, bg, fg, sub_fg, name, sub, ill, value_hole, foot, href="X-Account.dc.html"):
    return (f'<a href="{href}" class="pc press" role="listitem" aria-label="{name}" style="flex:0 0 272px;height:186px;scroll-snap-align:start;border-radius:26px;background:{bg};color:{fg};'
            f'padding:18px;box-sizing:border-box;position:relative;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;transform:scale({{{{ pk.s{i} }}}});opacity:{{{{ pk.o{i} }}}}">'
            f'<span style="position:absolute;right:-6px;top:6px">{ill}</span>'
            f'<span style="display:flex;flex-direction:column;gap:2px;position:relative"><span style="font-size:16px;font-weight:650">{name}</span><span style="font-size:13px;color:{sub_fg}">{sub}</span></span>'
            f'<span style="display:flex;flex-direction:column;gap:2px;position:relative">{value_hole}<span style="font-size:12px;color:{sub_fg}">{foot}</span></span></a>')

def home_body(open_sheet):
    a = LG.ACC
    pockets = (
        pocket_card(0, "momo", CHAMP, NAVY, "#3B3322", "Mobile money", "T-Money", ill_momo(), '<span style="font-size:30px;font-weight:650;font-stretch:110%;letter-spacing:-.01em">{{ dv.momo }}</span>', f"estimé · déclaré le {a['momo']['declared_on']} + {LG.op_count('momo')} opérations")
        + pocket_card(1, "bank", FOREST, IVORY, ONF, "Banque", "Compte courant", ill_bank(), '<span style="font-size:30px;font-weight:650;font-stretch:110%;letter-spacing:-.01em">{{ dv.bank }}</span>', f"estimé · déclaré le {a['bank']['declared_on']} + {LG.op_count('bank')} opérations")
        + pocket_card(2, "cash", SAND, NAVY, "#4A4234", "Espèces", "Portefeuille", ill_cash(), '<span style="font-size:30px;font-weight:650;font-stretch:110%;letter-spacing:-.01em">{{ dv.cash }}</span>', "{{ cashFoot }}")
        + pocket_card(3, "eur", NAVY, IVORY, "#A9B4B8", "Banque EUR", "Épargne", ill_eur(), f'<span style="font-size:18px;font-weight:650;color:{CHAMP}">Aucun solde déclaré</span>', "des flux en EUR, comptés à part", "X-Accounts.dc.html")
        + f'<a href="X-Accounts.dc.html" class="pc press" role="listitem" style="flex:0 0 132px;height:186px;scroll-snap-align:start;border-radius:26px;border:1.5px dashed #857A68;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-size:14px;font-weight:600;color:{MUTED};text-align:center;transform:scale({{{{ pk.s4 }}}});opacity:{{{{ pk.o4 }}}}">{cube_live(34, ghost=True).replace("<g class", "<g style=" + chr(34) + "opacity:.0" + chr(34) + " class")}Ajouter<br>un compte</a>')
    donut = (f'<svg viewBox="0 0 84 84" width="54" height="54" aria-hidden="true" style="flex:0 0 auto"><circle cx="42" cy="42" r="32" fill="none" stroke="{FOREST2}" stroke-width="14"/>'
             f'<circle cx="42" cy="42" r="32" fill="none" stroke="{CHAMP}" stroke-width="14" stroke-linecap="round" stroke-dasharray="{{{{ famDash }}}} 201" transform="rotate(-90 42 42)" style="transition:stroke-dasharray 600ms cubic-bezier(.2,.8,.2,1)"/></svg>')
    feature = (
        photo_card(0, "X-Analytics.dc.html", PH_FAMILLE, "Un homme montre son téléphone à sa mère, assis côte à côte dans la cour", "50% 28%", FOREST, IVORY, "Où va votre argent", CHAMP, "{{ famTitle }}", "{{ famSub }}", ONF, donut)
        + photo_card(1, "X-Account.dc.html", PH_RECOMPTER, "Une femme recompte ses billets à côté de son carnet de comptes", "40% 35%", LATD, IVORY, "Vos espèces", "#F3C9B4", "Dernier comptage le 1 déc.", "comptez vos billets", "#F3C9B4",
                     f'<span style="flex:0 0 auto;height:36px;border-radius:12px;background:{IVORY};color:{LATD};font-size:14px;font-weight:650;padding:0 12px;display:flex;align-items:center">Recompter</span>')
        + photo_card(2, "X-Accounts.dc.html", PH_IMPORT, "Des mains tiennent un téléphone devant un kiosque de mobile money", "72% 40%", NAVY, IVORY, "Gagnez du temps", CHAMP, "Importez votre relevé T-Money", "vos opérations arrivent sans les retaper", "#A9B4B8")
        + photo_card(3, "X-History.dc.html", PH_TRAJETS, "Un conducteur de taxi-moto consulte son téléphone, assis sur sa moto à l'ombre", "62% 40%", SAND, NAVY, "Vos trajets", "#7A4A1F", "{{ trips.title }}", "{{ trips.sub }}", "#4A4234"))
    recent = ""
    for r in ROWS[:5]:
        if r["kind"] == "leg" and r["amt"] < 0:
            continue
        recent += row5(r["title"], row_sub(r), (sgn(r["amt"]) if r["kind"] != "leg" else fmt(r["amt"])), r["letter"], income=r["amt"] > 0 and r["kind"] != "leg", transfer=r["kind"] == "leg", tag="a", extra_attr='href="X-History.dc.html"', strike=r["excluded"])
    body = f"""
<div style="display:flex;justify-content:space-between;align-items:center;padding:0 20px"><span style="display:flex;align-items:center;gap:10px">{cube_live(24)}<span style="font-weight:700;letter-spacing:.22em;font-size:13px">KORAYA</span></span>
<a href="S-Profile.dc.html" aria-label="Profil" style="width:42px;height:42px;border-radius:14px;background:{RAISED};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px">AK</a></div>
<div class="r1" style="padding:22px 20px 0;display:flex;flex-direction:column;gap:10px">{voice(LIGHT, "Dimanche 13 décembre", 19)}
<h1 style="margin:0;font-size:33px;line-height:1.1;font-weight:650;font-stretch:106%;letter-spacing:-.01em">Ce mois-ci, vous avez gardé <span style="color:{INCOME};white-space:nowrap">{{{{ dv.net }}}} FCFA</span>.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{MUTED}">{{{{ dv.inc }}}} entrés, {{{{ dv.out }}}} sortis, frais compris. Vos virements entre comptes ne comptent pas : l'argent a seulement changé de poche.</p></div>
<div class="r2" style="padding-top:26px">{sec("Vos poches", "Tout voir", "X-Accounts.dc.html")}
<p style="margin:4px 20px 0;font-size:13px;color:{MUTED}">{{{{ dv.total }}}} FCFA estimés au total · EUR à part</p>
<div class="scroll car" role="list" aria-roledescription="carrousel" aria-label="Vos comptes" {car_attrs("cP")} style="display:flex;gap:12px;overflow-x:auto;padding:14px 20px 4px;scroll-padding:0 20px;cursor:grab">{pockets}<span style="flex:0 0 8px"></span></div>
{dots_html("dP", "Choisir un compte")}</div>
<div class="r3" style="padding-top:24px">{sec("À la une")}
<div class="scroll car" role="list" aria-roledescription="carrousel" aria-label="À la une" {car_attrs("cF")} style="display:flex;gap:12px;overflow-x:auto;padding:14px 20px 4px;scroll-padding:0 20px;cursor:grab">{feature}<span style="flex:0 0 8px"></span></div>
{dots_html("dF", "Choisir un article")}</div>
<div class="r4" style="padding-top:22px">{sec("Récemment", "Historique", "X-History.dc.html")}<div style="padding-top:6px">
<sc-for list="{{{{ added }}}}" as="a" hint-placeholder-count="0"><div class="rowin hl">{row5("{{ a.title }}", "{{ a.sub }}", "{{ a.amt }}", "{{ a.letter }}")}</div></sc-for>
{recent}</div></div>"""
    return body

def add_sheet():
    keys = "".join(
        f'<button type="button" class="key" aria-label="{lab}" onClick="{{{{ kp.{k} }}}}" style="height:50px;border:0;border-radius:14px;background:transparent;font:500 24px Archivo,sans-serif;color:{INK};display:flex;align-items:center;justify-content:center;cursor:pointer">{txt}</button>'
        for k, lab, txt in [("k1", "1", "1"), ("k2", "2", "2"), ("k3", "3", "3"), ("k4", "4", "4"), ("k5", "5", "5"), ("k6", "6", "6"), ("k7", "7", "7"), ("k8", "8", "8"), ("k9", "9", "9"),
                            ("k000", "000", "000"), ("k0", "0", "0"), ("kb", "Effacer", ic("back", INK, 24))])
    chip = lambda grp, val, label, extra="": (f'<button type="button" onClick="{{{{ pick.{grp}_{val} }}}}" aria-pressed="{{{{ on.{grp}_{val} }}}}" '
                                          f'style="flex:0 0 auto;height:38px;border-radius:12px;border:1px solid {{{{ bd.{grp}_{val} }}}};background:{{{{ bg.{grp}_{val} }}}};color:{{{{ fg.{grp}_{val} }}}};font:600 14px Archivo,sans-serif;padding:0 12px;display:flex;align-items:center;gap:8px;cursor:pointer;transition:background-color 160ms,color 160ms">{extra}{label}</button>')
    acc_chips = lambda grp: "".join(chip(grp, k, LG.ACC[k]["name"], mod(LG.ACC[k]["color"], 14)) for k in ACC_ORDER)
    cats_e = "".join(chip("ce", f"c{i}", c) for i, c in enumerate(CATS_EXP))
    cats_i = "".join(chip("ci", f"c{i}", c) for i, c in enumerate(CATS_INC))
    seg = "".join(f'<button type="button" onClick="{{{{ pick.k_{k} }}}}" aria-pressed="{{{{ on.k_{k} }}}}" style="flex:1;height:38px;border:0;border-radius:11px;background:{{{{ bg.k_{k} }}}};color:{INK};font:600 14px Archivo,sans-serif;cursor:pointer;transition:background-color 200ms;box-shadow:{{{{ sh.k_{k} }}}}">{lab}</button>'
                  for k, lab in [("exp", "Dépense"), ("inc", "Entrée"), ("tr", "Virement")])
    return f"""
<sc-if value="{{{{ sheetOn }}}}" hint-placeholder-val="{{{{ false }}}}">
<div class="{{{{ scrimCls }}}}" onClick="{{{{ closeSheet }}}}" style="position:absolute;inset:0;background:rgba(11,23,32,.48)"></div>
<div role="dialog" aria-modal="true" aria-label="Nouvelle opération" class="{{{{ sheetCls }}}}" style="position:absolute;left:0;right:0;bottom:0;max-height:96%;overflow-y:auto;background:{SURF};border-radius:28px 28px 0 0;padding:0 20px 22px;box-sizing:border-box;transform:translateY({{{{ sheetDy }}}}px);transition:{{{{ sheetTr }}}}">
<div onPointerDown="{{{{ hDown }}}}" onPointerMove="{{{{ hMove }}}}" onPointerUp="{{{{ hUp }}}}" onPointerCancel="{{{{ hUp }}}}" style="height:26px;display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none"><span style="width:40px;height:5px;border-radius:3px;background:{RULE}"></span></div>
<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:20px;font-weight:650">Nouvelle opération</h2>
<button type="button" aria-label="Fermer" onClick="{{{{ closeSheet }}}}" style="width:44px;height:44px;border:0;border-radius:14px;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer">{ic("x", INK, 22)}</button></div>
<div style="display:flex;gap:4px;padding:4px;border-radius:14px;background:{RAISED};margin-top:8px">{seg}</div>
<div aria-live="polite" style="display:flex;align-items:baseline;justify-content:center;gap:8px;padding:16px 0 6px"><span style="font-size:44px;font-weight:650;font-stretch:112%;letter-spacing:-.02em;color:{{{{ amtColor }}}}">{{{{ amtTxt }}}}</span><span class="caret" style="width:2px;height:36px;background:{FOREST};align-self:center"></span><span style="font-size:16px;color:{MUTED}">FCFA</span></div>
<sc-if value="{{{{ isTr }}}}" hint-placeholder-val="{{{{ false }}}}">
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
<button type="button" onClick="{{{{ focusSent }}}}" style="text-align:left;border-radius:14px;border:{{{{ sentBd }}}};background:{SURF};padding:10px 12px;font:inherit;color:inherit;cursor:pointer"><span style="display:block;font-size:12px;color:{MUTED}">Envoyé</span><strong style="font-size:17px">{{{{ sentTxt }}}}</strong></button>
<button type="button" onClick="{{{{ focusRec }}}}" style="text-align:left;border-radius:14px;border:{{{{ recBd }}}};background:{SURF};padding:10px 12px;font:inherit;color:inherit;cursor:pointer"><span style="display:block;font-size:12px;color:{MUTED}">Reçu</span><strong style="font-size:17px">{{{{ recTxt }}}}</strong></button></div>
<p style="margin:8px 0 0;font-size:13px;color:{{{{ feeColor }}}}">{{{{ feeTxt }}}}</p>
<span style="display:block;margin-top:10px;font-size:12px;font-weight:600;letter-spacing:.06em;color:{MUTED}">DE</span><div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding-top:6px">{acc_chips("fr")}</div>
<span style="display:block;margin-top:10px;font-size:12px;font-weight:600;letter-spacing:.06em;color:{MUTED}">VERS</span><div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding-top:6px">{acc_chips("to")}</div>
</sc-if>
<sc-if value="{{{{ notTr }}}}" hint-placeholder-val="{{{{ true }}}}">
<div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding-top:6px">{acc_chips("ac")}</div>
<sc-if value="{{{{ isExp }}}}" hint-placeholder-val="{{{{ true }}}}"><div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding-top:8px">{cats_e}</div></sc-if>
<sc-if value="{{{{ isInc }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding-top:8px">{cats_i}</div></sc-if>
<label style="display:flex;align-items:center;gap:10px;margin-top:10px;height:46px;border-radius:14px;background:{RAISED};padding:0 14px"><span style="font-size:14px;color:{MUTED}">Libellé</span>
<input value="{{{{ labelVal }}}}" onChange="{{{{ onLabel }}}}" placeholder="Marché, taxi, recharge…" style="flex:1;min-width:0;border:0;background:transparent;font:500 15px Archivo,sans-serif;color:{INK};outline-offset:4px"></label>
</sc-if>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;padding-top:8px">{keys}</div>
<button type="button" onClick="{{{{ save }}}}" style="width:100%;height:54px;margin-top:8px;border:0;border-radius:18px;background:{{{{ saveBg }}}};color:#FFFFFF;font:650 17px Archivo,sans-serif;cursor:pointer;transition:background-color 200ms">{{{{ saveTxt }}}}</button>
<p style="margin:8px 0 0;font-size:12px;line-height:1.4;color:{MUTED};text-align:center">{{{{ hint }}}}</p>
</div>
</sc-if>"""

def toast_html():
    return f"""<sc-if value="{{{{ toastOn }}}}" hint-placeholder-val="{{{{ false }}}}"><div role="status" class="toast" style="position:absolute;left:16px;right:16px;bottom:100px;min-height:52px;padding:0 8px 0 16px;border-radius:16px;background:{NAVY};color:{IVORY};display:flex;align-items:center;gap:12px;font-size:14px;box-shadow:0 10px 30px rgba(11,23,32,.25)">
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8FD1AE" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="checkd" d="M5 12l4 4 10-10"/></svg>
<span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{{{{ toastTxt }}}}</span>
<button type="button" onClick="{{{{ undo }}}}" style="height:40px;border:0;border-radius:12px;background:transparent;color:{CHAMP};font:650 14px Archivo,sans-serif;padding:0 12px;cursor:pointer">Annuler</button></div></sc-if>"""

HOME_JS = JS_COMMON + r"""
constructor(props) {
  super(props);
  this.BASE = [[BASE]];
  const t = this.targets([]);
  this.state = { disp: t, added: [], sheetOn: [[OPEN]], sheetCls: 's-in', scrimCls: 'f-in', sheetDy: 0, dragging: false,
    kind: 'exp', amt: '6500', sent: '', rec: '', focus: 'sent', acc: 'cash', fr: 'bank', to: 'momo', cat: 'Alimentation', label: "Marché d'Adawlato",
    toastOn: false, toastTxt: '', cP: 0, cF: 0, err: '' };
}
targets(added) {
  const b = this.BASE, d = { momo: b.bal.momo, bank: b.bal.bank, cash: b.bal.cash, inc: b.inc, out: b.out, fam: b.fam };
  for (const a of added) {
    if (a.type === 'tr') { d[a.fr] -= a.sent; d[a.to] += a.rec; d.out += a.sent - a.rec; }
    else { d[a.acc] += a.value; if (a.value > 0) d.inc += a.value; else { d.out -= a.value; if (a.cat === 'Famille et solidarité') d.fam -= a.value; } }
  }
  d.total = d.momo + d.bank + d.cash; d.net = d.inc - d.out;
  return d;
}
componentWillUnmount() { if (this._raf) cancelAnimationFrame(this._raf); clearTimeout(this._tt); clearTimeout(this._st); }
openSheet() { this.setState({ sheetOn: true, sheetCls: 's-in', scrimCls: 'f-in', sheetDy: 0, err: '' }); this.haptic('light'); }
closeSheet() { this.setState({ sheetCls: 's-out', scrimCls: 'f-out' }); clearTimeout(this._st); this._st = setTimeout(() => this.setState({ sheetOn: false, sheetDy: 0 }), 210); }
press(k) {
  const field = this.state.kind === 'tr' ? this.state.focus : 'amt';
  let v = this.state[field];
  if (k === 'b') v = v.slice(0, -1); else v = (v === '0' ? '' : v) + k;
  v = v.replace(/^0+(?=\d)/, '').slice(0, 9);
  const patch = { [field]: v, err: '' };
  if (this.state.kind === 'tr' && field === 'sent' && (this.state.rec === '' || this.state.rec === this.state.sent)) patch.rec = v;
  this.setState(patch);
}
save() {
  const s = this.state;
  if (s.kind === 'tr') {
    const sent = +s.sent || 0, rec = +s.rec || 0;
    if (!sent) return this.setState({ err: 'Indiquez le montant envoyé.' });
    if (s.fr === s.to) return this.setState({ err: 'Choisissez deux comptes différents.' });
    if (rec > sent) return this.setState({ err: 'Le montant reçu ne peut pas dépasser le montant envoyé.' });
    const a = { type: 'tr', fr: s.fr, to: s.to, sent, rec: rec || sent, title: this.BASE.names[s.fr] + ' → ' + this.BASE.names[s.to],
      sub: 'Virement · ' + (sent - (rec || sent) ? this.fmt(sent - (rec || sent)) + ' de frais' : 'sans frais'), amt: this.fmt(rec || sent), letter: '' };
    return this.commit(a, 'Virement enregistré');
  }
  const v = +s.amt || 0;
  if (!v) return this.setState({ err: 'Indiquez un montant.' });
  const value = s.kind === 'exp' ? -v : v;
  const a = { type: s.kind, acc: s.acc, cat: s.cat, value, title: s.label || s.cat, sub: s.cat + ' · ' + this.BASE.names[s.acc] + ' · déclarée', amt: this.sfmt(value), letter: (s.label || s.cat).charAt(0).toUpperCase() };
  this.commit(a, (s.kind === 'exp' ? 'Dépense' : 'Entrée') + ' enregistrée · ' + (s.label || s.cat));
}
commit(a, msg) {
  const added = [a].concat(this.state.added);
  this.setState({ added, toastOn: true, toastTxt: msg });
  this.closeSheet(); this.haptic('success');
  setTimeout(() => this.tweenTo(this.targets(added), 650), 180);
  clearTimeout(this._tt); this._tt = setTimeout(() => this.setState({ toastOn: false }), 4200);
}
undo() {
  const added = this.state.added.slice(1);
  this.setState({ added, toastOn: false });
  this.tweenTo(this.targets(added), 500);
}
renderVals() {
  const s = this.state, d = s.disp, b = this.BASE;
  const cP = this.carousel('cP', 284, 5), cF = this.carousel('cF', 312, 4);
  const scale = (key, n) => { const o = {}; for (let i = 0; i < n; i++) { o['s' + i] = i === s[key] ? 1 : 0.94; o['o' + i] = i === s[key] ? 1 : 0.72; } return o; };
  const sel = (cur, val) => cur === val;
  const pick = {}, on = {}, bg = {}, fg = {}, bd = {}, sh = {};
  const chip = (grp, val, active, set) => { const k = grp + '_' + val; pick[k] = () => this.setState(set); on[k] = active ? 'true' : 'false';
    bg[k] = active ? '#0B1720' : 'transparent'; fg[k] = active ? '#F6F1E7' : '#0B1720'; bd[k] = active ? '#0B1720' : '#E2D8C6'; };
  for (const a of ['cash', 'momo', 'bank']) { chip('ac', a, s.acc === a, { acc: a }); chip('fr', a, s.fr === a, { fr: a, err: '' }); chip('to', a, s.to === a, { to: a, err: '' }); }
  b.catsExp.forEach((c, i) => chip('ce', 'c' + i, s.cat === c, { cat: c }));
  b.catsInc.forEach((c, i) => chip('ci', 'c' + i, s.cat === c, { cat: c }));
  for (const k of ['exp', 'inc', 'tr']) { pick['k_' + k] = () => this.setState({ kind: k, err: '', cat: k === 'inc' ? 'Salaire et revenus' : k === 'exp' ? 'Alimentation' : s.cat });
    on['k_' + k] = s.kind === k ? 'true' : 'false'; bg['k_' + k] = s.kind === k ? '#FFFDF8' : 'transparent'; sh['k_' + k] = s.kind === k ? '0 1px 3px rgba(11,23,32,.12)' : 'none'; }
  const kp = {}; ['1','2','3','4','5','6','7','8','9','000','0'].forEach(k => kp['k' + k] = () => this.press(k)); kp.kb = () => this.press('b');
  const isTr = s.kind === 'tr', sent = +s.sent || 0, rec = s.rec === '' ? sent : (+s.rec || 0), fee = sent - rec;
  const amtVal = isTr ? (s.focus === 'sent' ? sent : rec) : (+s.amt || 0);
  const fam = d.fam, famPct = d.out ? fam / d.out : 0;
  const famTitle = famPct > 0.3 && famPct < 0.37 ? 'Un tiers de vos sorties va à la famille' : 'Famille : ' + Math.round(famPct * 100) + ' % de vos sorties';
  const valid = isTr ? (sent > 0 && s.fr !== s.to && rec <= sent) : amtVal > 0;
  return {
    dv: { net: this.fmt(d.net), inc: this.fmt(d.inc), out: this.fmt(d.out), total: this.fmt(d.total), momo: this.fmt(d.momo), bank: this.fmt(d.bank), cash: this.fmt(d.cash) },
    cashFoot: s.added.some(a => a.acc === 'cash' || a.fr === 'cash' || a.to === 'cash') ? 'estimé · mis à jour à l’instant' : 'estimé · déclaré le 1 déc. + 7 opérations',
    famDash: Math.round(famPct * 201), famTitle, famSub: this.fmt(fam) + ' sur ' + this.fmt(d.out) + ' sortis en décembre',
    cP, cF, pk: scale('cP', 5), fk: scale('cF', 4), dP: this.dots('cP', 5, '#0B1720', '#D9CBB5'), dF: this.dots('cF', 4, '#0B1720', '#D9CBB5'), trips: (() => { const t = s.added.filter(a => a.type === 'exp' && a.cat === 'Transport'); const n = 3 + t.length, v = 9000 + t.reduce((x, a) => x - a.value, 0); return { title: n + ' courses, ' + this.fmt(v) + ' FCFA', sub: 'zémidjan et taxi-moto, en décembre' }; })(),
    added: s.added, openSheet: () => this.openSheet(), closeSheet: () => this.closeSheet(),
    sheetOn: s.sheetOn, sheetCls: s.sheetCls, scrimCls: s.scrimCls, sheetDy: s.sheetDy, sheetTr: s.dragging ? 'none' : 'transform 260ms cubic-bezier(.2,.9,.25,1)',
    hDown: e => { this._hy = e.clientY; this.setState({ dragging: true }); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {} },
    hMove: e => { if (this._hy == null) return; this.setState({ sheetDy: Math.max(0, e.clientY - this._hy) }); },
    hUp: () => { if (this._hy == null) return; this._hy = null; const close = this.state.sheetDy > 120; this.setState({ dragging: false, sheetDy: close ? this.state.sheetDy : 0 }); if (close) this.closeSheet(); },
    pick, on, bg, fg, bd, sh, kp,
    isTr, notTr: !isTr, isExp: s.kind === 'exp', isInc: s.kind === 'inc',
    amtTxt: (s.kind === 'exp' && amtVal ? '− ' : s.kind === 'inc' && amtVal ? '+ ' : '') + this.fmt(amtVal),
    amtColor: s.kind === 'inc' ? '#1E7751' : '#0B1720',
    sentTxt: this.fmt(sent), recTxt: this.fmt(rec), sentBd: s.focus === 'sent' ? '2px solid #174B3B' : '1px solid #E2D8C6', recBd: s.focus === 'rec' ? '2px solid #174B3B' : '1px solid #E2D8C6',
    focusSent: () => this.setState({ focus: 'sent' }), focusRec: () => this.setState({ focus: 'rec' }),
    feeTxt: rec > sent ? 'Le reçu dépasse l’envoyé : impossible dans une même devise.' : fee > 0 ? 'Frais : ' + this.fmt(fee) + ', comptés comme dépense. Le reste n’est ni entrée ni sortie.' : 'Sans frais : ni entrée ni sortie, l’argent change de poche.',
    feeColor: rec > sent ? '#AF4743' : '#5E686E',
    labelVal: s.label, onLabel: e => this.setState({ label: e.target.value }),
    save: () => this.save(), saveBg: valid ? '#174B3B' : '#857A68',
    saveTxt: isTr ? 'Enregistrer le virement' : s.kind === 'inc' ? 'Enregistrer l’entrée' : 'Enregistrer la dépense',
    hint: s.err || 'Déclarée par vous, aujourd’hui : modifiable, chaque changement reste dans l’historique.',
    toastOn: s.toastOn, toastTxt: s.toastTxt, undo: () => this.undo(),
  };
}"""

BASE_JSON = json.dumps(dict(bal=LG.BAL, inc=LG.INCOME, out=LG.OUT, fam=LG.CATS["Famille et solidarité"],
                            names={a["id"]: a["name"] for a in LG.ACCOUNTS}, catsExp=CATS_EXP, catsInc=CATS_INC), ensure_ascii=False)

def x_home(open_sheet):
    body = sroot(G, scroller(home_body(open_sheet)), tabbar5("home", "openSheet") + toast_html() + add_sheet())
    return ipage("Accueil" if not open_sheet else "Ajouter une opération", body, HOME_JS.replace("[[BASE]]", BASE_JSON).replace("[[OPEN]]", "true" if open_sheet else "false"))

FILES = {}
FILES["X-Home"] = x_home(False)
FILES["X-Add"] = x_home(True)

# ================================================================= X-Accounts: stacked wallet (A's premium) + sources carousel
WALLET = [("momo", CHAMP, NAVY, "#3B3322", ill_momo()), ("bank", FOREST, IVORY, ONF, ill_bank()), ("cash", SAND, NAVY, "#4A4234", ill_cash())]
def wallet_card(i, aid, bg, fg, sub, ill):
    a = LG.ACC[aid]; fl = LG.flows(aid)
    return f"""<div style="position:absolute;left:20px;right:20px;top:{{{{ wt.t{i} }}}}px;height:{{{{ wt.h{i} }}}}px;border-radius:26px;background:{bg};color:{fg};overflow:hidden;box-shadow:0 -1px 0 rgba(11,23,32,.06),0 8px 24px rgba(11,23,32,.08);transition:top 380ms cubic-bezier(.2,.9,.25,1),height 380ms cubic-bezier(.2,.9,.25,1)">
<button type="button" onClick="{{{{ wopen.{aid} }}}}" aria-expanded="{{{{ wexp.{aid} }}}}" style="width:100%;height:76px;border:0;background:transparent;color:inherit;font:inherit;display:flex;align-items:center;gap:12px;padding:0 18px;text-align:left;cursor:pointer">
{mod(IVORY if bg == FOREST else NAVY, 22)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:650">{a["name"]}</span><span style="font-size:13px;color:{sub}">{a["sub"]}</span></span>
<span style="font-size:21px;font-weight:650">{fmt(LG.BAL[aid])}</span></button>
<span style="position:absolute;right:6px;top:70px;opacity:.9">{ill}</span>
<div style="padding:4px 18px 0;display:flex;flex-direction:column;gap:12px;max-width:62%">
<span style="font-size:13px;line-height:1.5;color:{sub}">Déclaré <strong style="color:{fg}">{fmt(a["declared"])}</strong> le {a["declared_on"]}<br>{LG.op_count(aid)} opérations depuis <strong style="color:{fg}">{sgn(fl)}</strong><br>= estimé <strong style="color:{fg}">{fmt(LG.BAL[aid])}</strong></span>
<span style="display:flex;gap:8px"><a href="X-Account.dc.html" style="height:38px;border-radius:12px;background:{fg};color:{bg};font-size:14px;font-weight:650;padding:0 14px;display:flex;align-items:center">Ouvrir</a>
<a href="X-Account.dc.html" style="height:38px;border-radius:12px;border:1px solid {sub};color:{fg};font-size:14px;font-weight:600;padding:0 12px;display:flex;align-items:center">Déclarer</a></span></div></div>"""

SOURCES = [("Relevé Banque", "Fichier CSV · dernier import le 12 déc.", "3 opérations en décembre", FOREST, IVORY, ONF, "import"),
           ("Export T-Money", "Fichier CSV · dernier import le 10 déc.", "4 opérations, dont 1 doublon exclu", CHAMP, NAVY, "#3B3322", "phone"),
           ("Saisie manuelle", "Espèces et petits montants", "8 opérations déclarées par vous", SAND, NAVY, "#4A4234", "pen")]
def source_cards():
    out = ""
    for i, (t, s, n, bg, fg, sub, icon) in enumerate(SOURCES):
        if i == 0:
            out += (f'<div role="listitem" class="pc" style="flex:0 0 236px;height:150px;scroll-snap-align:start;border-radius:22px;background:{bg};color:{fg};overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;transform:scale({{{{ sk.s0 }}}});opacity:{{{{ sk.o0 }}}}">'
                    f'<img src="{PH_BANQUE}" alt="Une femme lit son relevé bancaire à la terrasse d’un café" style="width:100%;height:62px;object-fit:cover;object-position:50% 30%;display:block">'
                    f'<span style="padding:10px 16px 12px;display:flex;flex-direction:column;gap:3px"><span style="font-size:16px;font-weight:650">{t}</span><span style="font-size:12px;color:{sub}">{s}</span><span style="font-size:12px;color:{sub}">{n}</span></span></div>')
            continue
        out += (f'<div role="listitem" class="pc" style="flex:0 0 236px;height:150px;scroll-snap-align:start;border-radius:22px;background:{bg};color:{fg};padding:16px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;transform:scale({{{{ sk.s{i} }}}});opacity:{{{{ sk.o{i} }}}}">'
                f'<span style="width:40px;height:40px;border-radius:12px;background:rgba(255,253,248,.18);display:flex;align-items:center;justify-content:center">{ic(icon, fg, 20)}</span>'
                f'<span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:16px;font-weight:650">{t}</span><span style="font-size:12px;color:{sub}">{s}</span><span style="font-size:12px;color:{sub}">{n}</span></span></div>')
    out += (f'<div role="listitem" class="pc" style="flex:0 0 150px;height:150px;scroll-snap-align:start;border-radius:22px;border:1.5px dashed #857A68;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;font-size:14px;font-weight:600;color:{MUTED};transform:scale({{{{ sk.s3 }}}});opacity:{{{{ sk.o3 }}}}">{ic("import", MUTED, 22)}Importer un fichier</div>')
    return out

ACCOUNTS_JS = JS_COMMON + r"""
constructor(props) { super(props); this.state = { open: 'momo', cS: 0 }; }
renderVals() {
  const order = ['momo', 'bank', 'cash'], s = this.state, t = {}, wopen = {}, wexp = {};
  let y = 0;
  order.forEach((k, i) => { t['t' + i] = y; t['h' + i] = s.open === k ? 236 : 76; y += (s.open === k ? 236 : 76) + 10; wopen[k] = () => { this.setState({ open: s.open === k ? null : k }); this.haptic('light'); }; wexp[k] = s.open === k ? 'true' : 'false'; });
  const sk = {}; for (let i = 0; i < 4; i++) { sk['s' + i] = i === s.cS ? 1 : 0.95; sk['o' + i] = i === s.cS ? 1 : 0.75; }
  return { wt: t, wh: y, wopen, wexp, cS: this.carousel('cS', 248, 4), sk, dS: this.dots('cS', 4, '#0B1720', '#D9CBB5') };
}"""
acc_body = f"""
<div style="padding:0 20px"><h1 style="margin:0;font-size:30px;font-weight:650">Vos comptes</h1>
<p style="margin:8px 0 0;font-size:15px;line-height:1.5;color:{MUTED}">{voice(LIGHT, fmt(LG.TOTAL) + " FCFA", 18)} estimés sur trois comptes. Touchez un compte pour voir son calcul.</p></div>
<div style="position:relative;margin-top:18px;height:{{{{ wh }}}}px;transition:height 380ms cubic-bezier(.2,.9,.25,1)">{"".join(wallet_card(i, *w) for i, w in enumerate(WALLET))}</div>
<div style="margin:6px 20px 0;border-radius:22px;background:{NAVY};color:{IVORY};padding:16px 18px;display:flex;align-items:center;gap:14px">
{ill_eur().replace('width="120" height="90"', 'width="64" height="48"')}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:650">Banque EUR · Épargne</span><span style="font-size:13px;color:#A9B4B8">Aucun solde déclaré : pas d'estimation, jamais convertie en FCFA</span></span></div>
<div style="padding-top:26px">{sec("D'où viennent vos opérations")}
<div class="scroll car" role="list" aria-roledescription="carrousel" aria-label="Sources de vos opérations" {car_attrs("cS")} style="display:flex;gap:12px;overflow-x:auto;padding:14px 20px 4px;scroll-padding:0 20px;cursor:grab">{source_cards()}<span style="flex:0 0 8px"></span></div>
{dots_html("dS", "Choisir une source")}</div>
<div style="margin:22px 20px 0">{btn(LIGHT, "Ajouter un compte", "#", False, 52)}</div>"""
FILES["X-Accounts"] = ipage("Comptes", sroot(G, scroller(acc_body), tabbar5("accounts")), ACCOUNTS_JS)

# ================================================================= X-Account: header pager per account, balance calc, ops, detail + declare sheets
HEAD = [("momo", CHAMP, NAVY, "#3B3322", ill_momo()), ("bank", FOREST, IVORY, ONF, ill_bank()), ("cash", SAND, NAVY, "#4A4234", ill_cash())]
def head_panel(aid, bg, fg, sub, ill):
    a = LG.ACC[aid]
    return (f'<section aria-label="{a["name"]}" style="flex:0 0 100%;scroll-snap-align:start;scroll-snap-stop:always;background:{bg};color:{fg};padding:56px 20px 22px;box-sizing:border-box;position:relative;overflow:hidden;height:250px">'
            f'<span style="position:absolute;right:4px;top:96px;transform:scale(1.25);transform-origin:right top">{ill}</span>'
            f'<a href="X-Accounts.dc.html" aria-label="Retour aux comptes" style="position:absolute;left:8px;top:8px;width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center">{ic("back", fg)}</a>'
            f'<span style="display:flex;flex-direction:column;gap:6px;position:relative"><span style="font-size:15px;color:{sub}">{a["name"]} · {a["sub"]} · FCFA</span>'
            f'<span style="font-size:50px;line-height:1;font-weight:650;font-stretch:112%;letter-spacing:-.02em">{{{{ hv.{aid} }}}}</span>'
            f'<span style="align-self:flex-start;margin-top:6px;border-radius:999px;padding:5px 11px;background:rgba(255,253,248,.22);font-size:12px;font-weight:600">{{{{ hb.{aid} }}}}</span></span></section>')

def acc_rows(aid):
    out = ""
    last = None
    for r in [r for r in ROWS if r["acc"] == aid]:
        if r["day"] != last:
            out += daylab(daytitle(r["day"]))
            last = r["day"]
        amt = (sgn(r["amt"]))
        out += (f'<div style="opacity:{{{{ ro.{r["id"]} }}}};transition:opacity 260ms">' +
                row5(r["title"], f'{{{{ rs.{r["id"]} }}}}', amt, r["letter"], income=r["amt"] > 0 and r["kind"] == "op", transfer=r["kind"] == "leg", tag="button", extra_attr=f'type="button" onClick="{{{{ openOp.{r["id"]} }}}}"') + '</div>')
    return out

DECLS = {"momo": [("1 déc.", 42000, "active"), ("1 nov.", 38000, "remplacée")], "bank": [("30 nov.", 3500, "active"), ("31 oct.", 12500, "remplacée")],
         "cash": [("1 déc.", 14000, "active"), ("15 nov.", 9000, "retirée")]}
def decl_rows(aid):
    out = ""
    for d, v, st in DECLS[aid]:
        col = INCOME if st == "active" else MUTED
        out += (f'<div style="display:flex;align-items:center;gap:14px;padding:12px 20px;min-height:60px;box-sizing:border-box">{avatar("", RAISED).replace("></span>", ">" + ic("check", col, 20) + "</span>")}'
                f'<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:500">Solde déclaré le {d}</span><span style="font-size:13px;color:{MUTED}">{"Point de départ actuel" if st == "active" else "Remplacée par une déclaration plus récente" if st == "remplacée" else "Retirée par vous, gardée dans l’historique"}</span></span>'
                f'<span style="font-size:16px;font-weight:600;{"text-decoration:line-through;color:" + MUTED if st == "retirée" else ""}">{fmt(v)}</span></div>')
    return out

OPS_JSON = json.dumps({r["id"]: dict(acc=r["acc"], day=r["day"], title=r["title"], cat=r["cat"], amt=r["amt"], origin=r["origin"], kind=r["kind"],
                                     excluded=r["excluded"], reason=r.get("reason", ""), fee=r.get("fee", 0), peer=r.get("peer", ""), sent=r.get("sent", 0), rec=r.get("rec", 0)) for r in ROWS}, ensure_ascii=False)
DECL_JSON = json.dumps({a["id"]: dict(amount=a["declared"], on=a["declared_on"], day=0.5 if a["declared_on"] == "1 déc." else 0) for a in LG.ACCOUNTS}, ensure_ascii=False)

ACCOUNT_JS = JS_COMMON + r"""
constructor(props) {
  super(props);
  this.OPS = [[OPS]]; this.DECL0 = [[DECL]]; this.NAMES = [[NAMES]];
  const ex = {}; for (const id in this.OPS) if (this.OPS[id].excluded) ex[id] = this.OPS[id].reason;
  this.state = { cH: 0, tab: 'ops', excluded: ex, decl: {}, sheet: null, sheetCls: 's-in', scrimCls: 'f-in', op: null, reason: 'Doublon', amt: '', disp: null, toastOn: false, toastTxt: '', lastUndo: null };
  this.state.disp = this.balances(ex, {});
}
decl(acc, d) { return (d || this.state.decl)[acc] || this.DECL0[acc]; }
balances(ex, decl) {
  const out = {};
  for (const acc of ['momo', 'bank', 'cash']) {
    const dc = decl[acc] || this.DECL0[acc]; let f = 0, n = 0;
    for (const id in this.OPS) { const o = this.OPS[id]; if (o.acc !== acc || ex[id] || o.day <= dc.day) continue; f += o.amt; n++; }
    out[acc] = dc.amount + f; out[acc + 'F'] = f; out[acc + 'N'] = n;
  }
  return out;
}
componentWillUnmount() { if (this._raf) cancelAnimationFrame(this._raf); clearTimeout(this._tt); clearTimeout(this._st); }
open(sheet, extra) { this.setState(Object.assign({ sheet, sheetCls: 's-in', scrimCls: 'f-in' }, extra || {})); }
close() { this.setState({ sheetCls: 's-out', scrimCls: 'f-out' }); clearTimeout(this._st); this._st = setTimeout(() => this.setState({ sheet: null }), 210); }
toast(txt, undo) { this.setState({ toastOn: true, toastTxt: txt, lastUndo: undo }); clearTimeout(this._tt); this._tt = setTimeout(() => this.setState({ toastOn: false }), 4200); }
apply(ex, decl, msg, undo) { this.setState({ excluded: ex, decl }); this.close(); this.haptic('success'); setTimeout(() => this.tweenTo(this.balances(ex, decl), 650), 160); this.toast(msg, undo); }
press(k) { let v = this.state.amt; v = k === 'b' ? v.slice(0, -1) : (v + k); this.setState({ amt: v.replace(/^0+(?=\d)/, '').slice(0, 9) }); }
renderVals() {
  const s = this.state, d = s.disp, accs = ['momo', 'bank', 'cash'], acc = accs[s.cH] || 'momo', dc = this.decl(acc);
  const hv = {}, hb = {}; for (const a of accs) { hv[a] = this.fmt(d[a]); const x = this.decl(a); hb[a] = x.day >= 13 ? 'Déclaré à l’instant' : 'Estimé, pas un relevé vérifié'; }
  const ro = {}, rs = {}, openOp = {};
  for (const id in this.OPS) {
    const o = this.OPS[id], ex = s.excluded[id], before = o.day <= this.decl(o.acc).day;
    ro[id] = ex || before ? 0.5 : 1;
    rs[id] = ex ? 'Exclue · ' + ex.toLowerCase() + ' · ne compte pas' : o.kind === 'leg' ? (o.fee ? (o.amt < 0 ? 'Virement · dont ' + this.fmt(o.fee) + ' de frais' : 'Virement · ' + this.fmt(o.fee) + ' de frais retenus') : 'Virement · sans frais')
      : o.cat + ' · ' + o.origin + (before ? ' · avant la déclaration' : '');
    openOp[id] = () => this.open('op', { op: id });
  }
  const o = s.op ? this.OPS[s.op] : null, oEx = o ? s.excluded[s.op] : null;
  const est = d[acc], amtN = +s.amt || 0, diff = amtN - Math.round(est);
  const kp = {}; ['1','2','3','4','5','6','7','8','9','000','0'].forEach(k => kp['k' + k] = () => this.press(k)); kp.kb = () => this.press('b');
  const reasons = ['Doublon', 'Pas à moi', 'Autre'], rsn = {};
  reasons.forEach((r, i) => rsn['r' + i] = { on: s.reason === r, bg: s.reason === r ? '#0B1720' : 'transparent', fg: s.reason === r ? '#F6F1E7' : '#0B1720', pick: () => this.setState({ reason: r }) });
  return {
    cH: this.carousel('cH', this._w || 390, 3), hRef: el => { if (el) this._w = el.clientWidth; },
    dH: this.dots('cH', 3, '#0B1720', '#D9CBB5'), hv, hb, ro, rs, openOp,
    isMomo: acc === 'momo', isBank: acc === 'bank', isCash: acc === 'cash',
    calc: { declared: this.fmt(dc.amount), on: dc.day >= 13 ? 'aujourd’hui' : 'le ' + dc.on, flows: this.sfmt(Math.round(d[acc + 'F'])), n: Math.round(d[acc + 'N']), est: this.fmt(est),
      nTxt: Math.round(d[acc + 'N']) === 1 ? 'opération depuis' : 'opérations depuis' },
    tabOps: s.tab === 'ops', tabDecl: s.tab === 'decl', tOps: () => this.setState({ tab: 'ops' }), tDecl: () => this.setState({ tab: 'decl' }),
    tbg: { ops: s.tab === 'ops' ? '#FFFDF8' : 'transparent', decl: s.tab === 'decl' ? '#FFFDF8' : 'transparent' },
    sheetOp: s.sheet === 'op', sheetDecl: s.sheet === 'decl', sheetCls: s.sheetCls, scrimCls: s.scrimCls, close: () => this.close(),
    od: o ? { title: o.title, amt: this.sfmt(o.amt), acc: this.NAMES[o.acc], day: o.day + ' déc. 2026', cat: o.cat,
      origin: o.origin === 'importée' ? 'Importée d’un relevé : le montant ne se modifie pas' : 'Déclarée par vous : modifiable, historique conservé',
      isImport: o.origin === 'importée' && o.kind === 'op', isManual: o.origin !== 'importée' && o.kind === 'op', isLeg: o.kind === 'leg',
      legTxt: o.kind === 'leg' ? ('Envoyé ' + this.fmt(o.sent) + ' · reçu ' + this.fmt(o.rec) + (o.fee ? ' · frais ' + this.fmt(o.fee) + ', comptés comme dépense' : ' · sans frais')) : '',
      excluded: !!oEx, notExcluded: !oEx, exTxt: oEx ? 'Exclue de vos totaux : ' + oEx.toLowerCase() + '. Elle reste visible ici.' : '' } : {},
    rsn,
    doExclude: () => { const ex = Object.assign({}, s.excluded, { [s.op]: s.reason }); const prev = s.excluded; this.apply(ex, s.decl, 'Opération exclue de vos totaux', { ex: prev, decl: s.decl }); },
    doInclude: () => { const ex = Object.assign({}, s.excluded); delete ex[s.op]; const prev = s.excluded; this.apply(ex, s.decl, 'Opération réintégrée', { ex: prev, decl: s.decl }); },
    openDecl: () => this.open('decl', { amt: '' }), kp,
    dAmt: this.fmt(amtN), dEst: this.fmt(est),
    dDiff: amtN ? (diff === 0 ? 'Identique à l’estimation.' : 'Écart de ' + this.sfmt(diff) + ' avec l’estimation. Votre comptage devient le nouveau point de départ.') : 'Comptez ce que vous avez vraiment, puis saisissez-le.',
    dSaveBg: amtN ? '#174B3B' : '#857A68',
    doDecl: () => { if (!amtN) return; const decl = Object.assign({}, s.decl, { [acc]: { amount: amtN, on: '13 déc.', day: 13.5 } }); this.apply(s.excluded, decl, 'Solde déclaré · ' + this.fmt(amtN) + ' FCFA', { ex: s.excluded, decl: s.decl }); },
    toastOn: s.toastOn, toastTxt: s.toastTxt,
    undo: () => { const u = s.lastUndo; if (!u) return; this.setState({ excluded: u.ex, decl: u.decl, toastOn: false }); this.tweenTo(this.balances(u.ex, u.decl), 500); },
  };
}"""

def op_sheet():
    reason_btn = "".join(f'<button type="button" onClick="{{{{ rsn.r{i}.pick }}}}" style="height:38px;border-radius:12px;border:1px solid {RULE};background:{{{{ rsn.r{i}.bg }}}};color:{{{{ rsn.r{i}.fg }}}};font:600 14px Archivo,sans-serif;padding:0 14px;cursor:pointer">{r}</button>' for i, r in enumerate(["Doublon", "Pas à moi", "Autre"]))
    kv5 = lambda k, v: f'<div style="display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid {RULE};font-size:15px"><span style="color:{MUTED}">{k}</span><span style="text-align:right">{v}</span></div>'
    return f"""<sc-if value="{{{{ sheetOp }}}}" hint-placeholder-val="{{{{ false }}}}">
<div class="{{{{ scrimCls }}}}" onClick="{{{{ close }}}}" style="position:absolute;inset:0;background:rgba(11,23,32,.48)"></div>
<div role="dialog" aria-modal="true" aria-label="Détail de l'opération" class="{{{{ sheetCls }}}}" style="position:absolute;left:0;right:0;bottom:0;background:{SURF};border-radius:28px 28px 0 0;padding:10px 20px 28px;box-sizing:border-box">
<div style="height:16px;display:flex;justify-content:center"><span style="width:40px;height:5px;border-radius:3px;background:{RULE}"></span></div>
<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px"><span style="display:flex;flex-direction:column;gap:4px"><span style="font-size:15px;color:{MUTED}">{{{{ od.title }}}}</span><span style="font-size:36px;font-weight:650;font-stretch:110%">{{{{ od.amt }}}}</span></span>
<button type="button" aria-label="Fermer" onClick="{{{{ close }}}}" style="width:44px;height:44px;border:0;border-radius:14px;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer">{ic("x", INK, 22)}</button></div>
<div style="margin-top:8px">{kv5("Compte", "{{ od.acc }}")}{kv5("Date", "{{ od.day }}")}{kv5("Catégorie", "{{ od.cat }}")}</div>
<p style="margin:12px 0 0;font-size:14px;line-height:1.45;color:{MUTED}">{{{{ od.origin }}}}</p>
<sc-if value="{{{{ od.isLeg }}}}" hint-placeholder-val="{{{{ false }}}}"><p style="margin:8px 0 0;font-size:14px;line-height:1.45">{{{{ od.legTxt }}}}</p></sc-if>
<sc-if value="{{{{ od.excluded }}}}" hint-placeholder-val="{{{{ false }}}}"><p style="margin:10px 0 0;padding:12px 14px;border-radius:14px;background:{RAISED};font-size:14px;line-height:1.45">{{{{ od.exTxt }}}}</p>
<button type="button" onClick="{{{{ doInclude }}}}" style="width:100%;height:52px;margin-top:12px;border:1px solid #857A68;border-radius:18px;background:transparent;font:650 16px Archivo,sans-serif;color:{INK};cursor:pointer">Réintégrer dans mes totaux</button></sc-if>
<sc-if value="{{{{ od.isImport }}}}" hint-placeholder-val="{{{{ false }}}}"><sc-if value="{{{{ od.notExcluded }}}}" hint-placeholder-val="{{{{ true }}}}">
<span style="display:block;margin-top:14px;font-size:13px;font-weight:600;letter-spacing:.06em;color:{MUTED}">EXCLURE DE MES TOTAUX ?</span>
<div style="display:flex;gap:8px;margin-top:8px">{reason_btn}</div>
<button type="button" onClick="{{{{ doExclude }}}}" style="width:100%;height:52px;margin-top:12px;border:0;border-radius:18px;background:{INK};color:{IVORY};font:650 16px Archivo,sans-serif;cursor:pointer">Exclure, sans supprimer</button></sc-if></sc-if>
<sc-if value="{{{{ od.isManual }}}}" hint-placeholder-val="{{{{ false }}}}"><span style="display:flex;gap:8px;margin-top:14px">{btn(LIGHT, "Modifier", "#", False, 50).replace("display:flex", "flex:1;display:flex")}</span></sc-if>
</div></sc-if>"""

def decl_sheet():
    keys = "".join(f'<button type="button" class="key" aria-label="{lab}" onClick="{{{{ kp.{k} }}}}" style="height:48px;border:0;border-radius:14px;background:transparent;font:500 23px Archivo,sans-serif;color:{INK};display:flex;align-items:center;justify-content:center;cursor:pointer">{txt}</button>'
                   for k, lab, txt in [("k1", "1", "1"), ("k2", "2", "2"), ("k3", "3", "3"), ("k4", "4", "4"), ("k5", "5", "5"), ("k6", "6", "6"), ("k7", "7", "7"), ("k8", "8", "8"), ("k9", "9", "9"), ("k000", "000", "000"), ("k0", "0", "0"), ("kb", "Effacer", ic("back", INK, 24))])
    return f"""<sc-if value="{{{{ sheetDecl }}}}" hint-placeholder-val="{{{{ false }}}}">
<div class="{{{{ scrimCls }}}}" onClick="{{{{ close }}}}" style="position:absolute;inset:0;background:rgba(11,23,32,.48)"></div>
<div role="dialog" aria-modal="true" aria-label="Déclarer un solde" class="{{{{ sheetCls }}}}" style="position:absolute;left:0;right:0;bottom:0;background:{SURF};border-radius:28px 28px 0 0;padding:10px 20px 24px;box-sizing:border-box">
<div style="height:16px;display:flex;justify-content:center"><span style="width:40px;height:5px;border-radius:3px;background:{RULE}"></span></div>
<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:20px;font-weight:650">Combien avez-vous, là, maintenant ?</h2>
<button type="button" aria-label="Fermer" onClick="{{{{ close }}}}" style="width:44px;height:44px;border:0;border-radius:14px;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer">{ic("x", INK, 22)}</button></div>
<div style="display:flex;align-items:baseline;justify-content:center;gap:8px;padding:14px 0 4px"><span style="font-size:44px;font-weight:650;font-stretch:112%">{{{{ dAmt }}}}</span><span class="caret" style="width:2px;height:36px;background:{FOREST};align-self:center"></span><span style="font-size:16px;color:{MUTED}">FCFA</span></div>
<p style="margin:0;text-align:center;font-size:14px;color:{MUTED}">Estimation actuelle : {{{{ dEst }}}}</p>
<p aria-live="polite" style="margin:10px 0 0;padding:12px 14px;border-radius:14px;background:{RAISED};font-size:14px;line-height:1.45">{{{{ dDiff }}}}</p>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;padding-top:8px">{keys}</div>
<button type="button" onClick="{{{{ doDecl }}}}" style="width:100%;height:54px;margin-top:8px;border:0;border-radius:18px;background:{{{{ dSaveBg }}}};color:#FFFFFF;font:650 17px Archivo,sans-serif;cursor:pointer">Déclarer ce solde</button>
<p style="margin:8px 0 0;font-size:12px;text-align:center;color:{MUTED}">Une déclaration ne s'efface pas : vous pouvez la retirer, elle reste dans l'historique.</p>
</div></sc-if>"""

timeline = lambda aid: (f'<svg viewBox="0 0 350 40" width="100%" height="40" preserveAspectRatio="none" aria-hidden="true"><line x1="8" y1="20" x2="342" y2="20" stroke="{RULE}" stroke-width="2"/>'
                        f'<circle cx="10" cy="20" r="7" fill="{ACCENT}"/>' + "".join(f'<circle cx="{40 + i * (260 // max(1, LG.op_count(aid)))}" cy="20" r="4" fill="{INK}"/>' for i in range(LG.op_count(aid)))
                        + f'<circle cx="340" cy="20" r="7" fill="{FOREST}"/></svg>')
account_body = f"""
<div class="scroll car" ref="{{{{ hRef }}}}" {car_attrs("cH")} style="display:flex;overflow-x:auto;cursor:grab" role="region" aria-roledescription="carrousel" aria-label="Choisir un compte">{"".join(head_panel(*h) for h in HEAD)}</div>
<div style="margin-top:-14px;position:relative;display:flex;justify-content:center"><div style="padding:6px 10px;border-radius:999px;background:{SURF};box-shadow:0 2px 10px rgba(11,23,32,.08)">{dots_html("dH", "Choisir un compte").replace("padding-top:12px", "padding-top:0")}</div></div>
<div class="swapin" style="margin:14px 20px 0;border-radius:24px;background:{SURF};padding:18px;box-shadow:0 1px 0 {RULE}">
<span style="display:block;font-family:Newsreader,serif;font-style:italic;font-size:17px;color:{LATD}">Comment ce solde est calculé</span>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px;font-size:13px">
<span style="display:flex;flex-direction:column;gap:2px"><span style="color:{MUTED}">Déclaré {{{{ calc.on }}}}</span><strong style="font-size:16px">{{{{ calc.declared }}}}</strong></span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="color:{MUTED}">{{{{ calc.n }}}} {{{{ calc.nTxt }}}}</span><strong style="font-size:16px">{{{{ calc.flows }}}}</strong></span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="color:{MUTED}">= estimé</span><strong style="font-size:16px;color:{FOREST}">{{{{ calc.est }}}}</strong></span></div>
<sc-if value="{{{{ isMomo }}}}" hint-placeholder-val="{{{{ true }}}}">{timeline("momo")}</sc-if><sc-if value="{{{{ isBank }}}}" hint-placeholder-val="{{{{ false }}}}">{timeline("bank")}</sc-if><sc-if value="{{{{ isCash }}}}" hint-placeholder-val="{{{{ false }}}}">{timeline("cash")}</sc-if>
<div style="display:flex;gap:8px;margin-top:6px"><button type="button" onClick="{{{{ openDecl }}}}" style="flex:1;height:46px;border:0;border-radius:14px;background:{FOREST};color:#FFFFFF;font:650 15px Archivo,sans-serif;cursor:pointer">Déclarer le solde</button>
<a href="X-Add.dc.html" style="flex:1;height:46px;border-radius:14px;border:1px solid #857A68;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:600">Virement</a></div></div>
<div style="margin:18px 20px 0;display:flex;gap:4px;padding:4px;border-radius:14px;background:{RAISED}">
<button type="button" onClick="{{{{ tOps }}}}" style="flex:1;height:40px;border:0;border-radius:11px;background:{{{{ tbg.ops }}}};font:600 14px Archivo,sans-serif;color:{INK};cursor:pointer">Opérations</button>
<button type="button" onClick="{{{{ tDecl }}}}" style="flex:1;height:40px;border:0;border-radius:11px;background:{{{{ tbg.decl }}}};font:600 14px Archivo,sans-serif;color:{INK};cursor:pointer">Déclarations</button></div>
<sc-if value="{{{{ tabOps }}}}" hint-placeholder-val="{{{{ true }}}}">
<sc-if value="{{{{ isMomo }}}}" hint-placeholder-val="{{{{ true }}}}"><div class="swapin">{acc_rows("momo")}</div></sc-if>
<sc-if value="{{{{ isBank }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="swapin">{acc_rows("bank")}</div></sc-if>
<sc-if value="{{{{ isCash }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="swapin">{acc_rows("cash")}</div></sc-if></sc-if>
<sc-if value="{{{{ tabDecl }}}}" hint-placeholder-val="{{{{ false }}}}">
<sc-if value="{{{{ isMomo }}}}" hint-placeholder-val="{{{{ true }}}}">{decl_rows("momo")}</sc-if><sc-if value="{{{{ isBank }}}}" hint-placeholder-val="{{{{ false }}}}">{decl_rows("bank")}</sc-if><sc-if value="{{{{ isCash }}}}" hint-placeholder-val="{{{{ false }}}}">{decl_rows("cash")}</sc-if></sc-if>"""
FILES["X-Account"] = ipage("Compte", sroot(G, scroller(account_body, pt=0), tabbar5("accounts") + toast_html() + op_sheet() + decl_sheet()),
                           ACCOUNT_JS.replace("[[OPS]]", OPS_JSON).replace("[[DECL]]", DECL_JSON).replace("[[NAMES]]", json.dumps({a["id"]: a["name"] for a in LG.ACCOUNTS}, ensure_ascii=False)))

# ================================================================= X-History: search + account chips + type filter (C's structure)
hist_rows = ""
last = None
HIST = []
for r in ROWS:
    # one line per transfer when "Tout" (the outgoing leg carries the pair), legs per account otherwise
    HIST.append(r)
for r in HIST:
    if r["day"] != last:
        hist_rows += f'<sc-if value="{{{{ dv.d{r["day"]} }}}}" hint-placeholder-val="{{{{ true }}}}">{daylab(daytitle(r["day"]))}</sc-if>'
        last = r["day"]
    if r["kind"] == "leg":
        sub = row_sub(r)
        title = f'{LG.ACC[r["acc"]]["name"]} → {LG.ACC[r["peer"]]["name"]}' if r["amt"] < 0 else f'{LG.ACC[r["peer"]]["name"]} → {LG.ACC[r["acc"]]["name"]}'
        hist_rows += f'<sc-if value="{{{{ v.{r["id"]} }}}}" hint-placeholder-val="{{{{ true }}}}">' + row5(r["title"], sub, sgn(r["amt"]), transfer=True) + '</sc-if>'
        if r["amt"] < 0:
            hist_rows += f'<sc-if value="{{{{ v.{r["id"]}all }}}}" hint-placeholder-val="{{{{ false }}}}">' + row5(title, "Virement · ni entrée ni sortie" + (f" · {fmt(r['fee'])} de frais" if r["fee"] else ""), fmt(r["sent"]), transfer=True) + '</sc-if>'
    else:
        hist_rows += f'<sc-if value="{{{{ v.{r["id"]} }}}}" hint-placeholder-val="{{{{ true }}}}"><div style="opacity:{".55" if r["excluded"] else "1"}">' + row5(r["title"], row_sub(r), sgn(r["amt"]), r["letter"], income=r["amt"] > 0, strike=r["excluded"]) + '</div></sc-if>'

HIST_JSON = json.dumps([dict(id=r["id"], day=r["day"], acc=r["acc"], kind=r["kind"], amt=r["amt"], excluded=r["excluded"], fee=r.get("fee", 0),
                             text=(r["title"] + " " + r["cat"] + " " + LG.ACC[r["acc"]]["name"] + (" " + LG.ACC[r["peer"]]["name"] if r.get("peer") else "")).lower()) for r in HIST], ensure_ascii=False)
HISTORY_JS = JS_COMMON + r"""
constructor(props) { super(props); this.R = [[HIST]]; this.state = { acc: 'all', type: 'all', q: '' }; }
renderVals() {
  const s = this.state, v = {}, dv = {}; let n = 0, out = 0, inc = 0;
  const q = s.q.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const r of this.R) {
    const txt = r.text.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const okQ = !q || txt.indexOf(q) >= 0;
    const okT = s.type === 'all' || (s.type === 'out' && r.kind === 'op' && r.amt < 0) || (s.type === 'in' && r.kind === 'op' && r.amt > 0) || (s.type === 'tr' && r.kind === 'leg');
    let show;
    if (r.kind === 'leg') {
      show = okQ && okT && s.acc !== 'all' && r.acc === s.acc;
      if (r.amt < 0) { const all = okQ && okT && s.acc === 'all'; v[r.id + 'all'] = all; if (all) { n++; dv['d' + r.day] = true; out += r.fee; } }
      if (show) { out += r.amt < 0 ? r.fee : 0; }
    } else {
      show = okQ && okT && (s.acc === 'all' || r.acc === s.acc);
      if (show && !r.excluded) { if (r.amt < 0) out -= r.amt; else inc += r.amt; }
    }
    v[r.id] = show; if (show) { n++; dv['d' + r.day] = true; }
  }
  const chips = [['all', 'Tout'], ['cash', 'Espèces'], ['momo', 'Mobile money'], ['bank', 'Banque']].map(([k, l]) => ({ label: l, pick: () => this.setState({ acc: k }),
    bg: s.acc === k ? '#0B1720' : 'transparent', fg: s.acc === k ? '#F6F1E7' : '#0B1720', bd: s.acc === k ? '#0B1720' : '#E2D8C6', pressed: s.acc === k ? 'true' : 'false' }));
  const types = [['all', 'Tout'], ['out', 'Sorties'], ['in', 'Entrées'], ['tr', 'Virements']].map(([k, l]) => ({ label: l, pick: () => this.setState({ type: k }),
    bg: s.type === k ? '#FFFDF8' : 'transparent', sh: s.type === k ? '0 1px 3px rgba(11,23,32,.12)' : 'none', pressed: s.type === k ? 'true' : 'false' }));
  return { v, dv, chips, types, q: s.q, onQ: e => this.setState({ q: e.target.value }), empty: n === 0, some: n > 0,
    summary: n + (n > 1 ? ' lignes' : ' ligne') + ' · sorties et frais ' + this.fmt(out) + (inc ? ' · entrées ' + this.fmt(inc) : ''),
    reset: () => this.setState({ acc: 'all', type: 'all', q: '' }) };
}"""
history_body = f"""
<div style="display:flex;align-items:center;gap:8px;padding:0 12px"><a href="X-Home.dc.html" aria-label="Retour" style="width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center">{ic("back", INK)}</a><h1 style="margin:0;font-size:22px;font-weight:650">Historique</h1></div>
<label style="margin:10px 20px 0;height:48px;border-radius:16px;background:{RAISED};display:flex;align-items:center;gap:10px;padding:0 14px">{ic("search", MUTED, 20)}<span style="position:absolute;left:-9999px">Rechercher</span>
<input type="search" value="{{{{ q }}}}" onChange="{{{{ onQ }}}}" placeholder="Taxi, marché, maman…" style="flex:1;min-width:0;border:0;background:transparent;font:500 16px Archivo,sans-serif;color:{INK}"></label>
<div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding:12px 20px 0"><sc-for list="{{{{ chips }}}}" as="c" hint-placeholder-count="4"><button type="button" onClick="{{{{ c.pick }}}}" aria-pressed="{{{{ c.pressed }}}}" style="flex:0 0 auto;height:40px;border-radius:14px;border:1px solid {{{{ c.bd }}}};background:{{{{ c.bg }}}};color:{{{{ c.fg }}}};font:600 14px Archivo,sans-serif;padding:0 14px;cursor:pointer;transition:background-color 160ms,color 160ms">{{{{ c.label }}}}</button></sc-for></div>
<div style="margin:10px 20px 0;display:flex;gap:4px;padding:4px;border-radius:14px;background:{RAISED}"><sc-for list="{{{{ types }}}}" as="t" hint-placeholder-count="4"><button type="button" onClick="{{{{ t.pick }}}}" aria-pressed="{{{{ t.pressed }}}}" style="flex:1;height:36px;border:0;border-radius:11px;background:{{{{ t.bg }}}};box-shadow:{{{{ t.sh }}}};font:600 13px Archivo,sans-serif;color:{INK};cursor:pointer">{{{{ t.label }}}}</button></sc-for></div>
<p aria-live="polite" style="margin:12px 20px 0;font-size:13px;color:{MUTED}">{{{{ summary }}}}</p>
<sc-if value="{{{{ some }}}}" hint-placeholder-val="{{{{ true }}}}">{hist_rows}</sc-if>
<sc-if value="{{{{ empty }}}}" hint-placeholder-val="{{{{ false }}}}"><div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:30px 30px 0;text-align:center">{scene_empty()}
<span style="font-size:18px;font-weight:650">Rien ne correspond</span><span style="font-size:14px;color:{MUTED}">Essayez un autre mot, ou retirez un filtre.</span>
<button type="button" onClick="{{{{ reset }}}}" style="height:44px;border:1px solid #857A68;border-radius:14px;background:transparent;font:600 15px Archivo,sans-serif;padding:0 18px;cursor:pointer;color:{INK}">Effacer les filtres</button></div></sc-if>"""
FILES["X-History"] = ipage("Historique", sroot(G, scroller(history_body), tabbar5("home")), HISTORY_JS.replace("[[HIST]]", HIST_JSON))

# ================================================================= X-Analytics: forest band, months, Catégories / Flux / Jours
MONTHS_JSON = json.dumps([dict(short=m["short"], long=m["long"], inc=m["income"], out=m["out"], exp=m["expenses"], fees=m["fees"], net=m["net"], partial=m["partial"],
                               cats=[dict(name=c, v=v) for c, v in m["cats"]]) for m in LG.MONTHS], ensure_ascii=False)
CATOPS = {}
for r in ROWS:
    if r["kind"] == "op" and r["amt"] < 0 and not r["excluded"]:
        CATOPS.setdefault(r["cat"], []).append(dict(t=r["title"], s=f'{r["day"]} déc. · {LG.ACC[r["acc"]]["name"]}', a=sgn(r["amt"])))
DAYOPS = {}
for r in ROWS:
    if (r["kind"] == "op" and r["amt"] < 0 and not r["excluded"]) or (r["kind"] == "leg" and r["amt"] < 0 and r["fee"]):
        DAYOPS.setdefault(str(r["day"]), []).append(dict(t=r["title"] if r["kind"] == "op" else "Frais de virement", s=r["cat"] if r["kind"] == "op" else f'{fmt(r["sent"])} envoyés, {fmt(r["rec"])} reçus',
                                                       a=sgn(r["amt"]) if r["kind"] == "op" else "− " + fmt(r["fee"])))

def month_chart():
    mx = 300000
    out = f'<svg viewBox="0 0 350 150" width="100%" height="150" role="img" aria-label="Entrées et sorties de juillet à décembre">'
    out += f'<line x1="0" y1="124" x2="350" y2="124" stroke="{FOREST2}"/>'
    for i, m in enumerate(LG.MONTHS):
        x = i * 350 / 6 + 350 / 12
        hi, ho = m["income"] / mx * 110, m["out"] / mx * 110
        op = ' opacity=".6"' if m["partial"] else ""
        out += f'<rect x="{x - 25:.0f}" y="2" width="50" height="146" rx="12" fill="{{{{ mb.b{i} }}}}" style="transition:fill 220ms"/>'
        out += f'<rect class="gy" style="animation-delay:{i*40}ms" x="{x - 12:.0f}" y="{124 - hi:.0f}" width="10" height="{hi:.0f}" rx="4" fill="{IVORY}"{op}/>'
        out += f'<rect class="gy" style="animation-delay:{i*40+20}ms" x="{x + 2:.0f}" y="{124 - ho:.0f}" width="10" height="{ho:.0f}" rx="4" fill="{CHAMP}"{op}/>'
        out += f'<text x="{x:.0f}" y="142" text-anchor="middle" font-size="12" font-family="Archivo" font-weight="600" fill="{{{{ mb.t{i} }}}}">{m["short"]}{"*" if m["partial"] else ""}</text>'
    return out + '</svg>'

def month_buttons():
    return "".join(f'<button type="button" onClick="{{{{ mPick.m{i} }}}}" aria-label="{m["long"]}" aria-pressed="{{{{ mPressed.m{i} }}}}" style="flex:1;height:150px;border:0;background:transparent;cursor:pointer;padding:0"></button>' for i, m in enumerate(LG.MONTHS))

SRC = ["bank", "momo", "cash"]
DST = [c for c, _ in LG.CATS_SORTED] + ["Frais de virement"]
def sankey5():
    tot = LG.OUT
    H = 270; gap_s = 14; gap_d = 8
    sc = (H - gap_s * 2) / tot
    out = f'<svg viewBox="0 0 350 290" width="100%" height="290" role="img" aria-label="Sorties de décembre : de vos comptes vers vos catégories">'
    sy = {}; y = 6
    srcv = {s: sum(v for (a, c), v in LG.FLOWS.items() if a == s) for s in SRC}
    for s in SRC:
        h = srcv[s] * sc; sy[s] = [y, y]
        col = LG.ACC[s]["color"]
        out += (f'<rect x="0" y="{y:.1f}" width="12" height="{h:.1f}" rx="3" fill="{col}" onClick="{{{{ fPick.{s} }}}}" style="cursor:pointer"/>'
                f'<text x="18" y="{y + 14:.1f}" font-size="12" font-family="Archivo" font-weight="650" fill="{INK}" paint-order="stroke" stroke="{G}" stroke-width="4" stroke-linejoin="round">{LG.ACC[s]["name"]}</text>'
                f'<text x="18" y="{y + 28:.1f}" font-size="11" font-family="Archivo" fill="{MUTED}" paint-order="stroke" stroke="{G}" stroke-width="4" stroke-linejoin="round">{fmt(srcv[s])}</text>')
        y += h + gap_s
    dstv = {c: sum(v for (a, cc), v in LG.FLOWS.items() if cc == c) for c in DST}
    gd = (H - gap_s * 2 + gap_s * 2 - sum(dstv.values()) * sc) / (len(DST) - 1)
    dy = {}; y = 6
    for c in DST:
        h = max(dstv[c] * sc, 2); dy[c] = [y, y]
        out += (f'<rect x="338" y="{y:.1f}" width="12" height="{h:.1f}" rx="3" fill="{INK}" fill-opacity=".8"/>'
                f'<text x="332" y="{y + min(h, 20) / 2 + 4:.1f}" text-anchor="end" font-size="11" font-family="Archivo" fill="{INK}" paint-order="stroke" stroke="{G}" stroke-width="4" stroke-linejoin="round">{c.replace(" et solidarité", "").replace(" et internet", "")} · {fmt(dstv[c])}</text>')
        y += h + gd
    paths = ""
    for s in SRC:
        for c in DST:
            v = LG.FLOWS.get((s, c))
            if not v:
                continue
            h = v * sc; y0 = sy[s][1]; sy[s][1] += h; y1 = dy[c][1]; dy[c][1] += max(h, 2) if h < 2 else h
            paths += (f'<path d="M12 {y0:.1f} C 175 {y0:.1f}, 175 {y1:.1f}, 338 {y1:.1f} L 338 {y1 + h:.1f} C 175 {y1 + h:.1f}, 175 {y0 + h:.1f}, 12 {y0 + h:.1f} Z" '
                      f'fill="{LG.ACC[s]["color"] if s != "cash" else "#B9A684"}" fill-opacity="{{{{ fo.{s} }}}}" style="transition:fill-opacity 240ms"/>')
    return out.replace('<rect x="0"', paths + '<rect x="0"', 1) + '</svg>'

def calendar():
    head = "".join(f'<span style="font-size:11px;color:{MUTED};text-align:center">{d}</span>' for d in "LMMJVSD")
    cells = '<span></span>'  # Dec 1 2026 = Tuesday
    mx = max(LG.DAILY)
    for d in range(1, 32):
        if d <= 13:
            v = LG.DAILY[d - 1]
            a = 0.10 + v / mx * 0.9 if v else 0.05
            txt = "#FFFFFF" if v / mx > .5 else INK
            cells += (f'<button type="button" onClick="{{{{ dPick.d{d} }}}}" aria-label="{d} décembre : {fmt(v)} sortis" aria-pressed="{{{{ dSel.p{d} }}}}" '
                      f'style="height:42px;border-radius:11px;border:0;background:rgba(23,75,59,{a:.2f});color:{txt};font:650 12px Archivo,sans-serif;cursor:pointer;box-shadow:{{{{ dSel.r{d} }}}};transition:box-shadow 160ms">{d}</button>')
        else:
            cells += f'<span style="height:42px;border-radius:11px;border:1px dashed {RULE};color:{MUTED};display:flex;align-items:center;justify-content:center;font-size:12px">{d}</span>'
    return f'<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px">{head}{cells}</div>'

ANALYTICS_JS = JS_COMMON + r"""
constructor(props) {
  super(props);
  this.M = [[MONTHS]]; this.CO = [[CATOPS]]; this.DO = [[DAYOPS]]; this.FL = [[FLOWS]]; this.NAMES = [[NAMES]];
  this.state = { m: 5, view: 'cat', open: null, src: null, day: 9, disp: { net: this.M[5].net } };
}
componentWillUnmount() { if (this._raf) cancelAnimationFrame(this._raf); }
pickMonth(i) { if (i === this.state.m) return; this.setState({ m: i, open: null }); this.tweenTo({ net: this.M[i].net }, 520); this.haptic('light'); }
renderVals() {
  const s = this.state, m = this.M[s.m], prev = s.m > 0 ? this.M[s.m - 1] : null;
  const mb = {}, mPick = {}, mPressed = {};
  this.M.forEach((x, i) => { mb['b' + i] = i === s.m ? 'rgba(199,164,106,.22)' : 'transparent'; mb['t' + i] = i === s.m ? '#F1EBDD' : '#A9C9BC'; mPick['m' + i] = () => this.pickMonth(i); mPressed['m' + i] = i === s.m ? 'true' : 'false'; });
  const max = m.cats.length ? m.cats[0].v : 1, tot = m.exp;
  const cats = m.cats.map((c, i) => {
    const pc = prev ? (prev.cats.find(p => p.name === c.name) || { v: 0 }).v : null;
    const open = s.open === c.name;
    return { name: c.name, val: this.fmt(c.v), w: Math.max(2, Math.round(c.v / max * 100)), share: Math.round(c.v / tot * 100) + ' %',
      toggle: () => { this.setState({ open: open ? null : c.name }); this.haptic('light'); }, open, exp: open ? 'true' : 'false', chev: open ? 'rotate(90deg)' : 'none',
      detail: (m.partial ? 'Sur les 13 premiers jours.' : 'Mois complet.') + (pc !== null && !m.partial ? ' ' + prev.long.charAt(0).toUpperCase() + prev.long.slice(1) + ' : ' + this.fmt(pc) + '.' : ''),
      ops: m.partial ? (this.CO[c.name] || []) : [], noOps: !m.partial, delay: (i * 40) + 'ms' };
  });
  const fo = {}; for (const a of ['bank', 'momo', 'cash']) fo[a] = !s.src || s.src === a ? 0.42 : 0.07;
  const fPick = {}; for (const a of ['bank', 'momo', 'cash']) fPick[a] = () => this.setState({ src: s.src === a ? null : a });
  let fTxt = 'Touchez un compte pour suivre son argent.';
  if (s.src) { const parts = Object.entries(this.FL).filter(([k]) => k.startsWith(s.src + '|')).sort((a, b) => b[1] - a[1]); const sum = parts.reduce((t, p) => t + p[1], 0);
    fTxt = this.NAMES[s.src] + ' : ' + this.fmt(sum) + ' sortis, surtout ' + parts.slice(0, 2).map(p => p[0].split('|')[1].toLowerCase() + ' (' + this.fmt(p[1]) + ')').join(' et ') + '.'; }
  const srcChips = [[null, 'Tous'], ['bank', 'Banque'], ['momo', 'Mobile money'], ['cash', 'Espèces']].map(([k, l]) => ({ label: l, pick: () => this.setState({ src: k }),
    bg: s.src === k ? '#0B1720' : 'transparent', fg: s.src === k ? '#F6F1E7' : '#0B1720', bd: s.src === k ? '#0B1720' : '#E2D8C6' }));
  const dPick = {}, dSel = {}; for (let d = 1; d <= 13; d++) { dPick['d' + d] = () => this.setState({ day: d }); dSel['r' + d] = s.day === d ? '0 0 0 2px #F6F1E7, 0 0 0 4px #0B1720' : 'none'; dSel['p' + d] = s.day === d ? 'true' : 'false'; }
  const dOps = this.DO[String(s.day)] || [], dTot = dOps.reduce((t, o) => t + (+o.a.replace(/[^0-9]/g, '')), 0);
  const views = [['cat', 'Catégories'], ['flow', 'Flux'], ['day', 'Jours']].map(([k, l]) => ({ label: l, pick: () => this.setState({ view: k }), bg: s.view === k ? '#FFFDF8' : 'transparent', sh: s.view === k ? '0 1px 3px rgba(11,23,32,.12)' : 'none', pressed: s.view === k ? 'true' : 'false' }));
  const netN = Math.round(s.disp.net);
  const kept = m.net >= 0;
  return { mb, mPick, mPressed, views, cats,
    vCat: s.view === 'cat', vFlow: s.view === 'flow' && m.partial, vDay: s.view === 'day' && m.partial, vOther: s.view !== 'cat' && !m.partial,
    net: (netN < 0 ? '− ' : '+ ') + this.fmt(netN),
    title: (m.long.charAt(0).toUpperCase() + m.long.slice(1)) + (m.partial ? ', du 1 au 13' : ''),
    sentence: (kept ? 'Gardé : ' : 'Dépensé plus que gagné : ') + this.fmt(m.inc) + ' entrés, ' + this.fmt(m.out) + ' sortis dont ' + this.fmt(m.fees) + ' de frais.',
    catTotal: this.fmt(tot), fo, fPick, fTxt, srcChips, dPick, dSel, dOps, dayTitle: s.day + ' décembre', dayTot: dOps.length ? this.fmt(dTot) + ' sortis' : 'Aucune sortie ce jour-là', otherMonth: m.long };
}"""
FLOWS_JSON = json.dumps({f"{a}|{c}": v for (a, c), v in LG.FLOWS.items()}, ensure_ascii=False)
seg = lambda lst: (f'<div style="display:flex;gap:4px;padding:4px;border-radius:14px;background:{RAISED}"><sc-for list="{{{{ {lst} }}}}" as="t" hint-placeholder-count="3"><button type="button" onClick="{{{{ t.pick }}}}" aria-pressed="{{{{ t.pressed }}}}" '
                   f'style="flex:1;height:38px;border:0;border-radius:11px;background:{{{{ t.bg }}}};box-shadow:{{{{ t.sh }}}};font:600 14px Archivo,sans-serif;color:{INK};cursor:pointer;transition:background-color 200ms">{{{{ t.label }}}}</button></sc-for></div>')
analytics_body = f"""
<div style="background:{FOREST};color:{IVORY};padding:52px 20px 20px;border-radius:0 0 30px 30px">
<div style="display:flex;justify-content:space-between;align-items:center"><h1 style="margin:0;font-size:28px;font-weight:650">Analyse</h1><span style="height:36px;border-radius:12px;border:1px solid {FOREST2};padding:0 12px;display:flex;align-items:center;font-size:13px;font-weight:650;color:{ONF}">FCFA</span></div>
<span style="display:block;margin-top:16px;font-family:Newsreader,serif;font-style:italic;font-size:18px;color:{CHAMP}">{{{{ title }}}}</span>
<span aria-live="polite" style="display:block;font-size:44px;line-height:1.05;font-weight:650;font-stretch:112%;letter-spacing:-.02em">{{{{ net }}}}</span>
<span style="display:block;margin-top:6px;font-size:14px;line-height:1.45;color:{ONF}">{{{{ sentence }}}}</span><span style="display:block;margin-top:4px;font-size:12px;color:{ONF}">Touchez un mois pour l'explorer.</span>
<div style="position:relative;margin-top:14px">{month_chart()}<div style="position:absolute;inset:0;display:flex">{month_buttons()}</div></div>
<span style="display:flex;gap:16px;font-size:12px;color:{ONF};margin-top:2px"><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:{IVORY}"></span>Entrées</span><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:{CHAMP}"></span>Sorties et frais</span><span>* en cours</span></span></div>
<div style="padding:18px 20px 0">{seg("views")}</div>
<sc-if value="{{{{ vCat }}}}" hint-placeholder-val="{{{{ true }}}}"><div style="padding:16px 20px 0"><span style="font-size:13px;font-weight:600;letter-spacing:.06em;color:{MUTED}">DÉPENSES PAR CATÉGORIE · {{{{ catTotal }}}}</span>
<ul style="margin:10px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px">
<sc-for list="{{{{ cats }}}}" as="c" hint-placeholder-count="6"><li><button type="button" onClick="{{{{ c.toggle }}}}" aria-expanded="{{{{ c.exp }}}}" style="width:100%;border:0;background:transparent;padding:8px 0;font:inherit;color:inherit;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:7px">
<span style="display:flex;justify-content:space-between;align-items:center;font-size:15px"><span style="display:flex;align-items:center;gap:6px"><span style="display:inline-flex;transform:{{{{ c.chev }}}};transition:transform 200ms">{ic("chev", MUTED, 14)}</span>{{{{ c.name }}}}</span><span><span style="color:{MUTED};font-size:13px">{{{{ c.share }}}}</span>  <strong>{{{{ c.val }}}}</strong></span></span>
<span style="height:8px;border-radius:4px;background:{RAISED};display:block"><span class="gx" style="display:block;height:8px;border-radius:4px;background:{FOREST};width:{{{{ c.w }}}}%;transition:width 480ms cubic-bezier(.2,.8,.2,1);animation-delay:{{{{ c.delay }}}}"></span></span></button>
<sc-if value="{{{{ c.open }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="swapin" style="margin:2px 0 8px;padding:10px 14px;border-radius:16px;background:{SURF}"><span style="display:block;font-size:13px;color:{MUTED}">{{{{ c.detail }}}}</span>
<sc-for list="{{{{ c.ops }}}}" as="o" hint-placeholder-count="2"><span style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid {RULE};font-size:14px"><span style="display:flex;flex-direction:column"><span>{{{{ o.t }}}}</span><span style="font-size:12px;color:{MUTED}">{{{{ o.s }}}}</span></span><strong>{{{{ o.a }}}}</strong></span></sc-for>
<sc-if value="{{{{ c.noOps }}}}" hint-placeholder-val="{{{{ false }}}}"><span style="display:block;padding-top:6px;font-size:13px;color:{MUTED}">Les opérations se chargent depuis l'historique filtré sur ce mois.</span></sc-if></div></sc-if></li></sc-for></ul></div></sc-if>
<sc-if value="{{{{ vFlow }}}}" hint-placeholder-val="{{{{ false }}}}"><div style="padding:16px 20px 0"><div class="scroll" style="display:flex;gap:8px;overflow-x:auto"><sc-for list="{{{{ srcChips }}}}" as="c" hint-placeholder-count="4"><button type="button" onClick="{{{{ c.pick }}}}" style="flex:0 0 auto;height:38px;border-radius:12px;border:1px solid {{{{ c.bd }}}};background:{{{{ c.bg }}}};color:{{{{ c.fg }}}};font:600 14px Archivo,sans-serif;padding:0 12px;cursor:pointer">{{{{ c.label }}}}</button></sc-for></div>
<div style="margin-top:12px">{sankey5()}</div><p aria-live="polite" style="margin:8px 0 0;font-size:14px;line-height:1.45">{{{{ fTxt }}}}</p>
<p style="margin:8px 0 0;font-size:13px;line-height:1.45;color:{MUTED}">Les virements entre vos comptes n'apparaissent pas : ils n'ont rien dépensé. Seuls leurs frais comptent.</p></div></sc-if>
<sc-if value="{{{{ vDay }}}}" hint-placeholder-val="{{{{ false }}}}"><div style="padding:16px 20px 0">{calendar()}<span style="display:block;margin-top:8px;font-size:12px;color:{MUTED}">Plus foncé = plus dépensé. Touchez un jour.</span>
<div class="swapin" style="margin-top:12px;padding:12px 16px;border-radius:18px;background:{SURF}"><span style="display:flex;justify-content:space-between;font-size:15px"><strong>{{{{ dayTitle }}}}</strong><span style="color:{MUTED}">{{{{ dayTot }}}}</span></span>
<sc-for list="{{{{ dOps }}}}" as="o" hint-placeholder-count="2"><span style="display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid {RULE};font-size:14px"><span style="display:flex;flex-direction:column"><span>{{{{ o.t }}}}</span><span style="font-size:12px;color:{MUTED}">{{{{ o.s }}}}</span></span><strong>{{{{ o.a }}}}</strong></span></sc-for></div></div></sc-if>
<sc-if value="{{{{ vOther }}}}" hint-placeholder-val="{{{{ false }}}}"><p style="margin:16px 20px 0;padding:14px 16px;border-radius:18px;background:{SURF};font-size:14px;line-height:1.5;color:{MUTED}">Pour {{{{ otherMonth }}}}, cette vue se calcule à partir des opérations du mois. La maquette la montre sur décembre : choisissez « Déc. ».</p></sc-if>"""
FILES["X-Analytics"] = ipage("Analyse", sroot(G, scroller(analytics_body, pt=0), tabbar5("analytics")),
                             ANALYTICS_JS.replace("[[MONTHS]]", MONTHS_JSON).replace("[[CATOPS]]", json.dumps(CATOPS, ensure_ascii=False)).replace("[[DAYOPS]]", json.dumps(DAYOPS, ensure_ascii=False))
                             .replace("[[FLOWS]]", FLOWS_JSON).replace("[[NAMES]]", json.dumps({a["id"]: a["name"] for a in LG.ACCOUNTS}, ensure_ascii=False)))

# ================================================================= X-Onboarding: 4 swipeable steps, live cube assembly
ONB_JS = JS_COMMON + r"""
constructor(props) { super(props); this.state = { step: 0, dx: 0, drag: false, pick: { cash: true, momo: true, bank: false, other: false } }; }
go(i) { const step = Math.max(0, Math.min(3, i)); if (step !== this.state.step) this.haptic('light'); this.setState({ step, dx: 0 }); }
renderVals() {
  const s = this.state, p = s.pick, n = (p.cash ? 1 : 0) + (p.momo ? 1 : 0) + (p.bank ? 1 : 0);
  const cm = {}; [['cash', 0], ['momo', 1], ['bank', 2]].forEach(([k, i]) => { cm['o' + i] = p[k] ? 1 : 0; cm['t' + i] = p[k] ? 'none' : ['translate(-26px,-20px) rotate(-10deg) scale(.85)', 'translate(22px,26px) rotate(8deg) scale(.85)', 'translate(26px,-24px) rotate(10deg) scale(.85)'][i]; });
  const opt = {}; for (const k of ['cash', 'momo', 'bank', 'other']) opt[k] = { toggle: () => { this.setState({ pick: Object.assign({}, p, { [k]: !p[k] }) }); this.haptic('light'); }, bd: p[k] ? '2px solid #174B3B' : '1px solid #E2D8C6', on: p[k] ? 'true' : 'false', mark: p[k] ? 1 : 0 };
  const bgs = ['#F6F1E7', '#174B3B', '#F6F1E7', '#0B1720'], btnBg = ['#174B3B', '#C7A46A', '#174B3B', '#C7A46A'], btnFg = ['#FFFFFF', '#0B1720', '#FFFFFF', '#0B1720'];
  const dots = [0, 1, 2, 3].map(i => ({ w: i === s.step ? 22 : 6, bg: i === s.step ? (s.step % 2 ? '#C7A46A' : '#C2683F') : (s.step % 2 ? 'rgba(241,235,221,.4)' : '#857A68'), go: () => this.go(i), label: 'Étape ' + (i + 1) }));
  return { tx: 'calc(' + (-s.step * 100) + '% + ' + s.dx + 'px)', tr: s.drag ? 'none' : 'transform 520ms cubic-bezier(.2,.9,.25,1)', bg: bgs[s.step], cm, opt,
    count: n === 0 ? 'Cochez au moins un compte : votre cube attend son premier module.' : n + (n > 1 ? ' modules sur 3 : votre cube prend forme.' : ' module sur 3 : votre cube prend forme.'),
    dots, btnBg: btnBg[s.step], btnFg: btnFg[s.step], notLast: s.step < 3, isLast: s.step === 3, ready: s.step === 3, skipFg: s.step % 2 ? '#F1EBDD' : '#0B1720',
    next: () => this.go(s.step + 1), skip: () => this.go(3),
    btnTxt: ['Commencer', 'Continuer', n ? 'Créer ' + n + (n > 1 ? ' comptes' : ' compte') : 'Continuer sans compte', ''][s.step],
    readyList: [p.cash && 'Espèces', p.momo && 'Mobile money', p.bank && 'Banque', p.other && 'Autre devise'].filter(Boolean).join(' · ') || 'Aucun compte pour l’instant',
    down: e => { if (e.target.closest && e.target.closest('button,a,label,input')) return; this._x = e.clientX; this.setState({ drag: true }); },
    move: e => { if (this._x == null) return; let dx = e.clientX - this._x; if ((s.step === 0 && dx > 0) || (s.step === 3 && dx < 0)) dx = dx / 3; this.setState({ dx }); },
    up: () => { if (this._x == null) return; this._x = null; const dx = this.state.dx; this.setState({ drag: false }); if (dx < -60) this.go(s.step + 1); else if (dx > 60) this.go(s.step - 1); else this.setState({ dx: 0 }); } };
}"""
opt_row = lambda k, name, sub, color: (f'<button type="button" onClick="{{{{ opt.{k}.toggle }}}}" aria-pressed="{{{{ opt.{k}.on }}}}" style="display:flex;align-items:center;gap:14px;min-height:62px;border-radius:18px;border:{{{{ opt.{k}.bd }}}};background:{SURF};padding:0 16px;font:inherit;color:inherit;text-align:left;cursor:pointer;transition:border-color 160ms">'
                                        f'{mod(color, 24)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:600">{name}</span><span style="font-size:13px;color:{MUTED}">{sub}</span></span>'
                                        f'<span style="width:26px;height:26px;border-radius:9px;border:2px solid {FOREST};display:flex;align-items:center;justify-content:center"><span style="opacity:{{{{ opt.{k}.mark }}}};transition:opacity 160ms;display:flex">{ic("check", FOREST, 16, 3)}</span></span></button>')
onb_body = f"""
<div style="position:absolute;inset:0;background:{{{{ bg }}}};transition:background-color 520ms ease"></div>
<div onPointerDown="{{{{ down }}}}" onPointerMove="{{{{ move }}}}" onPointerUp="{{{{ up }}}}" onPointerLeave="{{{{ up }}}}" style="position:absolute;inset:0;overflow:hidden;touch-action:pan-y">
<div style="display:flex;height:100%;transform:translateX({{{{ tx }}}});transition:{{{{ tr }}}}">
<section aria-label="Bienvenue" style="flex:0 0 100%;height:100%;position:relative;overflow:hidden">
<img src="{PHOTO_MARKET}" alt="Une commerçante consulte son téléphone derrière son comptoir de tissus" style="width:100%;height:max(300px,calc(100% - 440px));object-fit:cover;object-position:50% 18%;display:block">
<span style="position:absolute;left:20px;top:52px;height:40px;border-radius:14px;background:rgba(246,241,231,.92);display:flex;align-items:center;gap:8px;padding:0 12px">{cube_live(20)}<span style="font-weight:700;letter-spacing:.22em;font-size:12px">KORAYA</span></span>
<div style="padding:22px 24px 0;display:flex;flex-direction:column;gap:10px">{voice(LIGHT, "Akwaba.", 22)}<h1 style="margin:0;font-size:31px;line-height:1.1;font-weight:650;font-stretch:106%">Tout votre argent, enfin au même endroit.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{MUTED}">Espèces, mobile money, banque : ce qui entre, ce qui sort, ce qu'il vous reste.</p></div></section>
<section aria-label="À vous seul" style="flex:0 0 100%;height:100%;color:{IVORY};padding:72px 24px 0;box-sizing:border-box;display:flex;flex-direction:column;gap:20px">
<img src="{PH_SEUL}" alt="Une femme seule près d'une fenêtre consulte son téléphone" style="width:100%;height:clamp(180px,32vh,270px);object-fit:cover;object-position:50% 30%;border-radius:26px;display:block">
<span style="font-size:13px;font-weight:650;letter-spacing:.12em;color:{CHAMP}">À VOUS SEUL</span>
<h1 style="margin:0;font-size:31px;line-height:1.1;font-weight:650;font-stretch:106%">Un espace que personne d'autre ne voit.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{ONF}">Ni votre employeur, ni vos entreprises KORAYA. Il est séparé, et il s'efface si vous fermez votre compte.</p></section>
<section aria-label="Vos comptes" style="flex:0 0 100%;height:100%;padding:60px 24px 0;box-sizing:border-box;display:flex;flex-direction:column;gap:14px">
<div style="display:flex;align-items:center;gap:14px">{cube_live(70, hole="cm", ghost=True)}<span style="display:flex;flex-direction:column;gap:4px"><span style="font-size:13px;font-weight:650;letter-spacing:.12em;color:{LATD}">ÉTAPE 3 SUR 4</span><span aria-live="polite" style="font-size:14px;line-height:1.4;color:{MUTED}">{{{{ count }}}}</span></span></div>
<h1 style="margin:0;font-size:29px;line-height:1.12;font-weight:650;font-stretch:106%">Où est votre argent aujourd'hui ?</h1>
<div style="display:flex;flex-direction:column;gap:10px">{opt_row("cash", "Espèces", "Le portefeuille, la caisse", SAND)}{opt_row("momo", "Mobile money", "T-Money, Flooz…", CHAMP)}{opt_row("bank", "Banque", "Compte courant ou épargne", FOREST)}{opt_row("other", "Autre devise", "EUR, USD… jamais convertie", "#8E9A93")}</div></section>
<section aria-label="Espace prêt" style="flex:0 0 100%;height:100%;color:{IVORY};padding:96px 28px 0;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center">
<sc-if value="{{{{ ready }}}}" hint-placeholder-val="{{{{ false }}}}"><div style="width:190px;height:214px;display:flex;align-items:center;justify-content:center">{cube_live(184, cls="a", dark=False)}</div></sc-if>
<span style="font-family:Newsreader,serif;font-style:italic;font-size:22px;color:{CHAMP}">Votre espace est prêt.</span>
<h1 style="margin:0;font-size:28px;line-height:1.15;font-weight:650">Premier geste : dites combien vous avez.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:#A9B4B8">{{{{ readyList }}}}</p></section>
</div></div>
<div style="position:absolute;left:24px;right:24px;bottom:30px;display:flex;flex-direction:column;gap:14px">
<div role="tablist" aria-label="Étapes" style="display:flex;justify-content:center;gap:6px"><sc-for list="{{{{ dots }}}}" as="d" hint-placeholder-count="4"><button type="button" class="dot" aria-label="{{{{ d.label }}}}" onClick="{{{{ d.go }}}}" style="width:{{{{ d.w }}}}px;height:6px;border-radius:3px;border:0;padding:0;background:{{{{ d.bg }}}};cursor:pointer"></button></sc-for></div>
<sc-if value="{{{{ notLast }}}}" hint-placeholder-val="{{{{ true }}}}"><button type="button" onClick="{{{{ next }}}}" class="press" style="height:56px;border:0;border-radius:18px;background:{{{{ btnBg }}}};color:{{{{ btnFg }}}};font:650 17px Archivo,sans-serif;cursor:pointer;transition:background-color 300ms">{{{{ btnTxt }}}}</button>
<button type="button" onClick="{{{{ skip }}}}" style="height:28px;border:0;background:transparent;color:{{{{ skipFg }}}};font:600 14px Archivo,sans-serif;cursor:pointer">J'ai déjà un compte KORAYA</button></sc-if>
<sc-if value="{{{{ isLast }}}}" hint-placeholder-val="{{{{ false }}}}"><a href="X-Home.dc.html" class="press" style="height:56px;border-radius:18px;background:{CHAMP};color:{NAVY};font-size:17px;font-weight:650;display:flex;align-items:center;justify-content:center">Découvrir mon accueil</a><span style="height:28px"></span></sc-if></div>"""
FILES["X-Onboarding"] = ipage("Bienvenue", sroot(G, onb_body), ONB_JS)

exec(open(os.path.join(HERE, "gen6_part.py"), encoding="utf-8").read())

if __name__ == "__main__":
    for name, html in FILES.items():
        io.open(os.path.join(OUT, name + ".dc.html"), "w", encoding="utf-8", newline="\n").write(html)
        print(name, len(html))
