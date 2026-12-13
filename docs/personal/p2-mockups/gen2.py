# KORAYA Personnel P2 v2: explorations A/B/C, recommendation, full proposal (light + dark), states, motion, system.
import io, os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "project")
PHOTO = "/_blob/962e9f8f702b22c469641a4e19739544"

FONT = '<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&amp;family=Newsreader:ital,opsz,wght@1,6..72,400..500&amp;display=swap" rel="stylesheet">'
CSS = """body{margin:0}
a{text-decoration:none;color:inherit}
@keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes sheet{from{transform:translateY(100%)}to{transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes growy{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@keyframes shimmer{0%{background-position:-200px 0}100%{background-position:200px 0}}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
@keyframes draw{from{stroke-dashoffset:600}to{stroke-dashoffset:0}}
.r1{animation:rise 420ms cubic-bezier(.2,.8,.2,1) both}.r2{animation:rise 420ms 60ms cubic-bezier(.2,.8,.2,1) both}.r3{animation:rise 420ms 120ms cubic-bezier(.2,.8,.2,1) both}.r4{animation:rise 420ms 180ms cubic-bezier(.2,.8,.2,1) both}
.gx{transform-origin:left center;animation:grow 480ms cubic-bezier(.2,.8,.2,1) both}.gy{transform-origin:center bottom;animation:growy 480ms cubic-bezier(.2,.8,.2,1) both}
.sheet{animation:sheet 320ms cubic-bezier(.2,.8,.2,1) both}.scrim{animation:fade 200ms ease-out both}
.press{transition:transform 120ms ease-out}.press:active{transform:scale(.97)}
.scroll{scrollbar-width:none}.scroll::-webkit-scrollbar{display:none}
.draw{stroke-dasharray:600;animation:draw 900ms cubic-bezier(.2,.8,.2,1) both}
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

LIGHT = dict(name="light", ground="#F6F1E7", surface="#FFFDF8", raised="#EFE8DA", rule="#E2D8C6", boundary="#857A68",
             ink="#0B1720", muted="#5E686E", action="#174B3B", onaction="#FFFFFF", accent="#7D5F2C", income="#1E7751",
             danger="#AF4743", story="#C2683F", storytext="#9A4A2E", bank="#174B3B", shadow="0 1px 0 #E2D8C6")
DARK = dict(name="dark", ground="#0B1720", surface="#142B37", raised="#1D3A48", rule="#22404E", boundary="#3A5562",
            ink="#F1EBDD", muted="#A9B4B8", action="#C7A46A", onaction="#0B1720", accent="#C7A46A", income="#8FD1AE",
            danger="#F0A39C", story="#E08A64", storytext="#E08A64", bank="#5E9C84", shadow="none")

def tint(T, kind):
    return {"cash": "#D9CBB5", "momo": "#C7A46A", "bank": T["bank"], "eur": "#8E9A93"}[kind]

def phone(T, inner, bar="", pad_bottom=110, pad_top=52):
    return (f'<div style="width:390px;height:844px;position:relative;overflow:hidden;background:{T["ground"]};color:{T["ink"]};font-family:Archivo,system-ui,sans-serif;font-variant-numeric:tabular-nums;box-sizing:border-box">'
            f'<div class="scroll" style="position:absolute;inset:0;overflow-y:auto;padding:{pad_top}px 0 {pad_bottom}px;box-sizing:border-box">{inner}</div>{bar}</div>')

ICON = {
    "plus": '<path d="M12 5v14M5 12h14"/>', "swap": '<path d="M4 8h14l-4-4M20 16H6l4 4"/>', "check": '<path d="M5 12l4 4 10-10"/>',
    "import": '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', "back": '<path d="M15 5l-7 7 7 7"/>', "home": '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    "cards": '<path d="M4 7h16v12H4zM4 11h16"/>', "chart": '<path d="M5 20V10M12 20V4M19 20v-7"/>', "pen": '<path d="M4 20l4-1 11-11-3-3L5 16z"/>',
    "lock": '<path d="M6 11h12v9H6zM9 11V8a3 3 0 016 0v3"/>', "info": '<path d="M12 8h.01M11 12h1v5h1"/><circle cx="12" cy="12" r="9"/>',
    "chev": '<path d="M9 5l7 7-7 7"/>', "down": '<path d="M6 9l6 6 6-6"/>', "x": '<path d="M6 6l12 12M18 6L6 18"/>',
    "wifi": '<path d="M3 3l18 18M8.5 16.5a5 5 0 017 0M5 13a10 10 0 015-2.7M19 13a10 10 0 00-2.3-1.6M12 20h.01"/>',
    "alert": '<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>', "user": '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
    "search": '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', "shield": '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
    "key": '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>', "phone": '<path d="M8 3h8v18H8zM11 18h2"/>',
    "file": '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>', "trash": '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
    "bell": '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4"/>', "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    "filter": '<path d="M4 6h16M7 12h10M10 18h4"/>', "sparkle": '<path d="M12 3v6M12 15v6M3 12h6M15 12h6"/>',
}
def ic(name, color, s=22, sw=2):
    return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICON[name]}</svg>'

def mod(color, s=28):
    return (f'<svg width="{s}" height="{round(s*28/24)}" viewBox="0 0 24 28" aria-hidden="true"><polygon points="12,0 24,7 12,14 0,7" fill="{color}"/>'
            f'<polygon points="0,7 12,14 12,28 0,21" fill="{color}" fill-opacity=".55"/><polygon points="12,14 24,7 24,21 12,28" fill="{color}" fill-opacity=".8"/></svg>')

CUBE_COLOR = {"top": "#D9CBB5", "left": "#0B1720", "right": "#174B3B", "accent": "#C7A46A"}
CUBE_DARK = {"top": "#F1EBDD", "left": "#D9CBB5", "right": "#8E9A93", "accent": "#C7A46A"}
FACES = [("top", 0, "50,0 73.3,13.4 23.3,42.3 0,28.9"), ("right", 0, "73.3,71.2 23.3,100 23.3,42.3 73.3,13.4"), ("left", 0, "0,86.6 23.3,100 23.3,42.3 0,28.9"),
         ("top", 1, "76.8,46.3 100,59.8 50,88.6 26.8,75.2"), ("right", 1, "100,86.6 50,115.5 50,88.6 100,59.8"), ("left", 1, "26.8,102 50,115.5 50,88.6 26.8,75.2"),
         ("top", 2, "76.8,15.4 100,28.9 76.8,42.3 53.5,28.9"), ("right", 2, "100,55.7 76.8,69.1 76.8,42.3 100,28.9"), ("left", 2, "53.5,55.7 76.8,69.1 76.8,42.3 53.5,28.9")]
def cube(T, w, animate=True, missing=()):
    pal = CUBE_DARK if T["name"] == "dark" else CUBE_COLOR
    groups = {0: "", 1: "", 2: ""}
    for kind, m, pts in FACES:
        fill = pal["accent"] if (kind == "top" and m == 2) else pal[kind]
        groups[m] += f'<polygon points="{pts}" fill="{fill}"/>'
    gs = "".join(f'<g{" class=" + chr(34) + "r" + str(m + 1) + chr(34) if animate else ""}>{g}</g>' for m, g in groups.items() if m not in missing)
    return f'<svg viewBox="0 0 100 115.5" width="{w}" height="{round(w * 1.155)}" aria-hidden="true">{gs}</svg>'

def wordmark(T, size=14):
    return f'<span style="font-weight:700;letter-spacing:.22em;font-size:{size}px;color:{T["ink"]}">KORAYA</span>'

# ---------------------------------------------------------------- illustration: figures modulaires
SKIN = ["#6B4A35", "#8C5E3C", "#A8744F"]
def person(x, y, s=1.0, skin="#8C5E3C", top="#174B3B", bottom="#0B1720", hair="short", item=None, wrap="#C2683F", flip=False):
    sx = -s if flip else s
    p = [f'<g transform="translate({x} {y}) scale({sx} {s})">']
    p.append(f'<rect x="-15" y="-12" width="12" height="44" rx="5" fill="{bottom}"/><rect x="3" y="-12" width="12" height="44" rx="5" fill="{bottom}"/>')
    p.append(f'<ellipse cx="-9" cy="33" rx="9" ry="4" fill="#0B1720"/><ellipse cx="9" cy="33" rx="9" ry="4" fill="#0B1720"/>')
    p.append(f'<path d="M-17 -58 Q0 -64 17 -58 L21 -8 Q0 -2 -21 -8 Z" fill="{top}"/>')
    p.append(f'<rect x="-27" y="-56" width="10" height="38" rx="5" fill="{top}" transform="rotate(8 -22 -56)"/>')
    if item == "phone":
        p.append(f'<rect x="16" y="-56" width="10" height="30" rx="5" fill="{top}" transform="rotate(-38 21 -56)"/>')
        p.append(f'<rect x="30" y="-52" width="11" height="19" rx="2.5" fill="#0B1720"/><rect x="32" y="-49" width="7" height="11" rx="1" fill="#C7A46A"/>')
        p.append(f'<circle cx="34" cy="-36" r="4.5" fill="{skin}"/>')
    elif item == "notes":
        p.append(f'<rect x="17" y="-56" width="10" height="34" rx="5" fill="{top}" transform="rotate(-20 22 -56)"/>')
        p.append(f'<rect x="26" y="-30" width="22" height="12" rx="1.5" fill="#D9CBB5" transform="rotate(-12 26 -30)"/><rect x="28" y="-33" width="22" height="12" rx="1.5" fill="#EFE3CC" transform="rotate(-6 28 -33)"/>')
        p.append(f'<circle cx="31" cy="-24" r="4.5" fill="{skin}"/>')
    elif item == "card":
        p.append(f'<rect x="17" y="-56" width="10" height="34" rx="5" fill="{top}" transform="rotate(-24 22 -56)"/>')
        p.append(f'<rect x="27" y="-36" width="24" height="15" rx="2.5" fill="#174B3B"/><rect x="30" y="-32" width="6" height="4" rx="1" fill="#C7A46A"/>')
        p.append(f'<circle cx="31" cy="-24" r="4.5" fill="{skin}"/>')
    elif item == "module":
        p.append(f'<rect x="12" y="-62" width="10" height="34" rx="5" fill="{top}" transform="rotate(-160 17 -58)"/>')
        p.append(f'<g transform="translate(14 -104)"><polygon points="12,0 24,7 12,14 0,7" fill="#C7A46A"/><polygon points="0,7 12,14 12,28 0,21" fill="#C7A46A" fill-opacity=".55"/><polygon points="12,14 24,7 24,21 12,28" fill="#C7A46A" fill-opacity=".8"/></g>')
    else:
        p.append(f'<rect x="17" y="-56" width="10" height="38" rx="5" fill="{top}" transform="rotate(-8 22 -56)"/>')
    p.append(f'<rect x="-5" y="-68" width="10" height="10" rx="3" fill="{skin}"/><circle cx="0" cy="-80" r="13" fill="{skin}"/>')
    if hair == "short":
        p.append('<path d="M-13 -82 Q-12 -96 0 -95 Q13 -96 13 -82 Q8 -89 0 -89 Q-8 -89 -13 -82 Z" fill="#1A1410"/>')
    elif hair == "bun":
        p.append('<circle cx="-6" cy="-96" r="7" fill="#1A1410"/><path d="M-13 -80 Q-13 -95 0 -94 Q13 -95 13 -80 Q6 -88 0 -88 Q-7 -88 -13 -80 Z" fill="#1A1410"/>')
    elif hair == "wrap":
        p.append(f'<path d="M-15 -82 Q-14 -102 2 -101 Q16 -100 15 -84 Q8 -92 0 -92 Q-9 -92 -15 -82 Z" fill="{wrap}"/><circle cx="12" cy="-98" r="6" fill="{wrap}"/>')
    p.append('</g>')
    return "".join(p)

def scene_three(w=342, h=210, ground="#EFE8DA"):
    return (f'<svg viewBox="0 0 342 210" width="{w}" height="{h}" role="img" aria-label="Trois personnes : l\'une tient des billets, l\'autre un téléphone, la troisième une carte bancaire">'
            f'<rect x="0" y="0" width="342" height="210" rx="24" fill="{ground}"/><rect x="0" y="176" width="342" height="34" fill="#D9CBB5" opacity=".55"/>'
            + person(70, 172, 1.0, SKIN[0], "#C2683F", "#0B1720", "wrap", "notes", "#C7A46A")
            + person(170, 168, 1.05, SKIN[1], "#174B3B", "#5E686E", "short", "phone")
            + person(268, 172, 1.0, SKIN[2], "#C7A46A", "#0B1720", "bun", "card") + '</svg>')

def scene_shelf(T, w=300, h=200):
    g = T["raised"]
    return (f'<svg viewBox="0 0 300 200" width="{w}" height="{h}" role="img" aria-label="Une personne pose un module doré sur une étagère encore vide">'
            f'<rect x="150" y="70" width="120" height="8" rx="3" fill="{T["boundary"]}" opacity=".5"/><rect x="150" y="130" width="120" height="8" rx="3" fill="{T["boundary"]}" opacity=".5"/>'
            f'<g transform="translate(232 98)" opacity=".35"><polygon points="12,0 24,7 12,14 0,7" fill="none" stroke="{T["muted"]}" stroke-dasharray="3 3"/><polygon points="0,7 12,14 12,28 0,21" fill="none" stroke="{T["muted"]}" stroke-dasharray="3 3"/><polygon points="12,14 24,7 24,21 12,28" fill="none" stroke="{T["muted"]}" stroke-dasharray="3 3"/></g>'
            f'<rect x="0" y="186" width="300" height="14" rx="7" fill="{g}"/>'
            + person(110, 184, 1.1, SKIN[1], "#174B3B", "#0B1720", "bun", "module") + '</svg>')

def scene_market(w=342, h=190):
    return (f'<svg viewBox="0 0 342 190" width="{w}" height="{h}" role="img" aria-label="Une commerçante consulte son téléphone derrière son étal">'
            f'<rect width="342" height="190" rx="24" fill="#174B3B"/><rect x="0" y="0" width="342" height="70" rx="24" fill="#1E5A47"/>'
            f'<path d="M30 70 L70 30 L272 30 L312 70 Z" fill="#C2683F"/><path d="M30 70 h282 v8 h-282z" fill="#9A4A2E"/>'
            + person(171, 168, 1.05, SKIN[0], "#C7A46A", "#0B1720", "wrap", "phone", "#C2683F")
            + '<rect x="40" y="128" width="262" height="62" rx="4" fill="#D9CBB5"/><circle cx="80" cy="124" r="10" fill="#C2683F"/><circle cx="102" cy="124" r="10" fill="#E08A64"/><circle cx="91" cy="112" r="10" fill="#C2683F"/>'
            + '<rect x="230" y="110" width="44" height="18" rx="3" fill="#F1EBDD"/><rect x="236" y="104" width="32" height="8" rx="2" fill="#C7A46A"/></svg>')

# ---------------------------------------------------------------- shared UI pieces
def tabbar(T, active, variant="final"):
    tabs = [("home", "Accueil", "home", "F-Home.dc.html"), ("accounts", "Comptes", "cards", "F-Accounts.dc.html"), None,
            ("analytics", "Analyse", "chart", "F-Analytics.dc.html"), ("profile", "Profil", "user", "F-Profile.dc.html")]
    out = ""
    for t in tabs:
        if t is None:
            out += (f'<span style="flex:1;display:flex;justify-content:center"><a href="F-Add.dc.html" aria-label="Ajouter une opération" class="press" style="width:56px;height:56px;margin-top:-16px;border-radius:20px;background:{T["action"]};display:flex;align-items:center;justify-content:center">{ic("plus", T["onaction"], 26, 2.4)}</a></span>')
            continue
        key, label, icon, href = t
        on = key == active
        col = T["ink"] if on else T["muted"]
        dot = f'<span style="width:4px;height:4px;border-radius:2px;background:{"#C7A46A" if on else "transparent"}"></span>'
        out += (f'<a href="{href}"{" aria-current=" + chr(34) + "page" + chr(34) if on else ""} style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;color:{col};font-size:12px;font-weight:{600 if on else 500};padding-top:10px">{ic(icon, col, 22)}<span>{label}</span>{dot}</a>')
    bg = "rgba(246,241,231,.96)" if T["name"] == "light" else "rgba(11,23,32,.95)"
    return f'<nav aria-label="Navigation principale" style="position:absolute;left:0;right:0;bottom:0;height:86px;background:{bg};border-top:1px solid {T["rule"]};display:flex;align-items:flex-start;padding:0 6px 18px;box-sizing:border-box">{out}</nav>'

def topbar(T, title, back, right=""):
    return (f'<div style="display:flex;align-items:center;gap:8px;padding:0 12px;height:48px"><a href="{back}" aria-label="Retour" class="press" style="width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center">{ic("back", T["ink"])}</a>'
            f'<span style="flex:1;font-size:17px;font-weight:600;text-align:center">{title}</span><span style="width:44px;display:flex;justify-content:center">{right}</span></div>')

def btn(T, label, href, primary=True, h=56):
    st = f'background:{T["action"]};color:{T["onaction"]}' if primary else f'border:1px solid {T["boundary"]};color:{T["ink"]}'
    return f'<a href="{href}" class="press" style="height:{h}px;border-radius:18px;{st};display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:600;box-sizing:border-box">{label}</a>'

def label(T, t, pad="0 20px"):
    return f'<h2 style="margin:0;padding:{pad};font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{T["muted"]}">{t}</h2>'

def badge(T, text, icon=None, color=None, dashed=False):
    color = color or T["ink"]
    st = f'border:1px dashed {T["muted"]};color:{T["muted"]}' if dashed else f'background:{T["raised"]};color:{T["ink"]}'
    return f'<span style="display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:5px 11px;{st};font-size:12px;font-weight:600">{ic(icon, color, 12, 2.6) if icon else ""}{text}</span>'

def row(T, href, letter, title, sub, amount, income=False, dim=False, transfer=False, lcolor=None):
    if transfer:
        av = f'<span style="width:44px;height:44px;border-radius:14px;background:{T["raised"]};display:flex;align-items:center;justify-content:center">{ic("swap", T["ink"], 20)}</span>'
    else:
        dash = f"border:1px dashed {T['muted']};" if dim else f"background:{T['raised']};"
        av = f'<span style="width:44px;height:44px;border-radius:14px;{dash}display:flex;align-items:center;justify-content:center;font-weight:700;color:{lcolor or T["ink"]}">{letter}</span>'
    strike = "text-decoration:line-through;" if dim else ""
    return (f'<a href="{href}" class="press" style="{"opacity:.6;" if dim else ""}display:flex;align-items:center;gap:14px;padding:10px 20px;min-height:64px;box-sizing:border-box">{av}'
            f'<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="{strike}font-size:16px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{title}</span>'
            f'<span style="font-size:13px;color:{T["muted"]};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{sub}</span></span><span style="font-size:16px;font-weight:600;white-space:nowrap;color:{T["income"] if income else T["ink"]}">{amount}</span></a>')

def daylabel(T, t):
    return f'<span style="display:block;padding:14px 20px 2px;font-size:13px;font-weight:600;color:{T["muted"]}">{t}</span>'

def kv(T, k, v, last=False, vstyle=""):
    return f'<div style="display:flex;justify-content:space-between;gap:12px;padding:13px 0;{"" if last else "border-bottom:1px solid " + T["rule"] + ";"}font-size:15px"><span style="color:{T["muted"]}">{k}</span><span style="text-align:right;{vstyle}">{v}</span></div>'

def group(T, inner, m="16px 20px 0", pad="2px 18px"):
    return f'<div style="margin:{m};border-radius:22px;background:{T["surface"]};padding:{pad};box-shadow:{T["shadow"]}">{inner}</div>'

def note(T, text, icon="info", color=None):
    return f'<div style="margin:14px 20px 0;display:flex;gap:12px;padding:14px 16px;border-radius:18px;border:1px solid {T["rule"]};font-size:14px;line-height:1.45;color:{T["muted"]}">{ic(icon, color or T["accent"], 20)}<span>{text}</span></div>'

def voice(T, t, size=20):
    return f'<span style="font-family:Newsreader,serif;font-style:italic;font-size:{size}px;color:{T["storytext"] if T["name"]=="light" else T["action"]}">{t}</span>'

def fmt(n):
    return f"{abs(n):,}".replace(",", " ")

MONTHS = [("Juil.", 260000, 217700), ("Août", 240000, 252400), ("Sept.", 285000, 220000), ("Oct.", 270000, 231100), ("Nov.", 285000, 213800), ("Déc.", 285000, 96150)]
CATS = [("Famille et solidarité", 32000), ("Alimentation", 24500), ("Logement", 20000), ("Transport", 9000), ("Santé", 8150), ("Téléphone et internet", 2000)]

def month_bars(T, w=350, h=150, sel=5):
    mx = 300000
    cin = "#1A73A8" if T["name"] == "light" else "#7CB8DE"
    cout = "#A2487F" if T["name"] == "light" else "#D98BB9"
    out = f'<svg viewBox="0 0 {w} {h + 28}" width="{w}" height="{h + 28}" role="img" aria-label="Entrées et sorties des six derniers mois">'
    out += f'<line x1="0" y1="{h}" x2="{w}" y2="{h}" stroke="{T["rule"]}"/>'
    slot = w / 6
    for i, (m, a, b) in enumerate(MONTHS):
        x = i * slot + slot / 2
        ha, hb = a / mx * (h - 10), b / mx * (h - 10)
        if i == sel:
            out += f'<rect x="{x - 26:.0f}" y="0" width="52" height="{h}" rx="10" fill="{T["raised"]}"/>'
        part = i == len(MONTHS) - 1
        op = ' fill-opacity=".55"' if part else ""
        out += f'<rect class="gy" style="animation-delay:{i*40}ms" x="{x - 13:.0f}" y="{h - ha:.0f}" width="11" height="{ha:.0f}" rx="4" fill="{cin}"{op}/>'
        out += f'<rect class="gy" style="animation-delay:{i*40+20}ms" x="{x + 2:.0f}" y="{h - hb:.0f}" width="11" height="{hb:.0f}" rx="4" fill="{cout}"{op}/>'
        out += f'<text x="{x:.0f}" y="{h + 20}" text-anchor="middle" font-size="12" font-family="Archivo" font-weight="{700 if i == sel else 500}" fill="{T["ink"] if i == sel else T["muted"]}">{m}{"*" if part else ""}</text>'
    return out + '</svg>'

def legend_inout(T):
    cin = "#1A73A8" if T["name"] == "light" else "#7CB8DE"
    cout = "#A2487F" if T["name"] == "light" else "#D98BB9"
    return (f'<span style="display:flex;gap:16px;font-size:13px;color:{T["muted"]}"><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:{cin}"></span>Entrées</span>'
            f'<span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:{cout}"></span>Sorties</span><span>* mois en cours</span></span>')

def cat_bars(T, color=None):
    color = color or T["action"]
    mx = CATS[0][1]
    out = ""
    for i, (n, v) in enumerate(CATS):
        out += (f'<li style="display:flex;flex-direction:column;gap:6px"><span style="display:flex;justify-content:space-between;font-size:14px"><span>{n}</span><span style="font-weight:600">{fmt(v)}</span></span>'
                f'<span style="height:8px;border-radius:4px;background:{T["raised"]};display:block"><span class="gx" style="animation-delay:{i*40}ms;display:block;height:8px;width:{round(v/mx*100)}%;border-radius:4px;background:{color}"></span></span></li>')
    return f'<ul style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:14px">{out}</ul>'

FILES = {}

# ================================================================= EXPLORATION A — "Modules" (dark, structure)
D = DARK
def a_tab(active):
    return tabbar(D, active)
def a_modules():
    out = ""
    for k, n, s, v, b in [("momo", "Mobile money", "T-Money", "64 850", "Estimé"), ("bank", "Banque", "Courant", "165 000", "Estimé"), ("cash", "Espèces", "Portefeuille", "18 500", "Estimé"), ("eur", "Banque EUR", "Épargne", None, "Non déclaré")]:
        fig = f'<span style="font-size:21px;font-weight:650">{v}</span>' if v else f'<span style="font-size:14px;font-weight:600;color:{D["action"]}">Déclarer un solde</span>'
        out += (f'<a href="A-Account.dc.html" class="press" style="flex:0 0 156px;height:168px;box-sizing:border-box;border-radius:22px;background:{D["surface"]};padding:16px;display:flex;flex-direction:column;justify-content:space-between">'
                f'{mod(tint(D, k), 28)}<span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:14px;font-weight:600">{n}</span><span style="font-size:12px;color:{D["muted"]}">{s} · {b}</span>{fig}</span></a>')
    return out
FILES["A-Home"] = page("Exploration A · Accueil", phone(D, f"""
<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 20px 0"><span style="display:flex;align-items:center;gap:10px">{cube(D, 22, False)}{voice(D, "Bonsoir Ama", 19)}</span>{badge(D, "Personnel", "down")}</div>
<div class="r1" style="padding:28px 20px 0;display:flex;flex-direction:column;gap:6px"><span style="font-size:14px;color:{D["muted"]}">Solde estimé · FCFA</span><span style="font-size:52px;line-height:1;font-weight:650;font-stretch:112%;letter-spacing:-.02em">248 350</span><span style="font-size:13px;color:{D["muted"]}">3 comptes estimés · 1 compte EUR sans solde</span></div>
<div class="r2 scroll" style="display:flex;gap:12px;overflow-x:auto;padding:24px 20px 0">{a_modules()}</div>
<div class="r3" style="margin:20px 20px 0;display:flex;gap:10px">{"".join(f'<a href="#" class="press" style="flex:1;height:52px;border-radius:16px;background:{D["raised"]};display:flex;align-items:center;justify-content:center;gap:8px;font-size:14px;font-weight:600">{ic(i, D["ink"], 18)}{t}</a>' for i, t in [("swap", "Virement"), ("check", "Solde"), ("import", "Importer")])}</div>
<div style="padding-top:22px">{label(D, "Récemment")}
{row(D, "#", "R", "Recharge crédit", "Téléphone · Mobile money · déclarée", "− 2 000", lcolor=D["action"])}
{row(D, "#", "", "Banque → Mobile money", "Virement · ni entrée ni sortie", "50 000", transfer=True)}
{row(D, "#", "P", "Pharmacie du Grand Marché", "Santé · Mobile money · importée", "− 8 150")}</div>""", a_tab("home")))
FILES["A-Account"] = page("Exploration A · Compte", phone(D, f"""
{topbar(D, "", "A-Home.dc.html")}
<div class="r1" style="margin:4px 20px 0;border-radius:28px;background:{D["surface"]};padding:22px;display:flex;flex-direction:column;gap:14px">
<span style="display:flex;justify-content:space-between;align-items:center">{mod(tint(D, "momo"), 36)}{badge(D, "Estimé", "info", D["action"])}</span>
<span style="display:flex;flex-direction:column;gap:2px"><span style="font-size:15px;color:{D["muted"]}">Mobile money · T-Money</span><span style="font-size:46px;line-height:1.05;font-weight:650;font-stretch:112%">64 850</span></span>
<span style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;border-top:1px solid {D["rule"]};padding-top:14px;font-size:13px"><span style="display:flex;flex-direction:column;gap:2px"><span style="color:{D["muted"]}">Déclaré 1 déc.</span><strong style="font-size:15px">42 000</strong></span><span style="display:flex;flex-direction:column;gap:2px"><span style="color:{D["muted"]}">5 opérations</span><strong style="font-size:15px">+ 22 850</strong></span><span style="display:flex;flex-direction:column;gap:2px"><span style="color:{D["muted"]}">Estimé</span><strong style="font-size:15px">64 850</strong></span></span></div>
<div class="r2" style="display:flex;gap:10px;padding:14px 20px 0">{btn(D, "Déclarer", "#", False, 48).replace("display:flex", "flex:1;display:flex")}{btn(D, "Virement", "#", False, 48).replace("display:flex", "flex:1;display:flex")}</div>
<div class="r3">{daylabel(D, "Aujourd'hui")}{row(D, "#", "R", "Recharge crédit", "Téléphone et internet · déclarée", "− 2 000", lcolor=D["action"])}
{daylabel(D, "Vendredi 11 déc.")}{row(D, "#", "", "Depuis Banque", "Virement · 500 de frais", "+ 49 500", transfer=True)}
{daylabel(D, "Mercredi 9 déc.")}{row(D, "#", "P", "Pharmacie du Grand Marché", "Santé · importée", "− 8 150")}{row(D, "#", "T", "Taxi-moto Bè", "Transport · importée", "− 3 000")}</div>""", a_tab("accounts")))
FILES["A-Analytics"] = page("Exploration A · Analyse", phone(D, f"""
<div style="padding:4px 20px 0;display:flex;justify-content:space-between;align-items:center"><h1 style="margin:0;font-size:28px;font-weight:650">Analyse</h1>{badge(D, "FCFA", "down")}</div>
<div class="r1" style="padding:20px 20px 0;display:flex;flex-direction:column;gap:4px"><span style="font-size:14px;color:{D["muted"]}">Décembre, du 1 au 13 · net</span><span style="font-size:44px;line-height:1.05;font-weight:650;font-stretch:112%">+ 188 850</span></div>
<div class="r2" style="padding:18px 20px 0;display:flex;flex-direction:column;gap:10px">{month_bars(D)}{legend_inout(D)}</div>
<div class="r3" style="padding:22px 0 0;display:flex;flex-direction:column;gap:14px">{label(D, "Sorties par catégorie")}<div style="padding:0 20px">{cat_bars(D)}</div></div>""", a_tab("analytics")))
FILES["A-Onboarding"] = page("Exploration A · Onboarding", phone(D, f"""
<div style="display:flex;flex-direction:column;align-items:center;gap:30px;padding:70px 28px 0;text-align:center">
<div style="position:relative;width:180px;height:208px;display:flex;align-items:center;justify-content:center">{cube(D, 170)}</div>
<div class="r3" style="display:flex;flex-direction:column;gap:12px"><span style="font-size:13px;font-weight:600;letter-spacing:.12em;color:{D["action"]}">1 / 3 · UN MODULE PAR COMPTE</span>
<h1 style="margin:0;font-size:30px;line-height:1.12;font-weight:650;font-stretch:110%">Espèces, mobile money, banque : chaque compte prend sa place.</h1>
<p style="margin:0;font-size:16px;line-height:1.5;color:{D["muted"]}">Le cube s'assemble à mesure que vous ajoutez vos comptes.</p></div>
<div style="display:flex;gap:8px"><span style="width:22px;height:6px;border-radius:3px;background:{D["action"]}"></span><span style="width:6px;height:6px;border-radius:3px;background:{D["boundary"]}"></span><span style="width:6px;height:6px;border-radius:3px;background:{D["boundary"]}"></span></div>
</div>
<div style="position:absolute;left:24px;right:24px;bottom:40px">{btn(D, "Continuer", "#")}</div>""", pad_bottom=0, pad_top=0))

# ================================================================= EXPLORATION B — "Récit" (light, expressive)
L = LIGHT
def b_tab(active):
    return tabbar(L, active)
FILES["B-Home"] = page("Exploration B · Accueil", phone(L, f"""
<div style="padding:4px 20px 0;display:flex;justify-content:space-between;align-items:center">{wordmark(L, 13)}<span style="width:40px;height:40px;border-radius:14px;background:{L["raised"]};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px">AK</span></div>
<div class="r1" style="padding:24px 20px 0;display:flex;flex-direction:column;gap:10px">{voice(L, "Dimanche 13 décembre", 19)}
<h1 style="margin:0;font-size:34px;line-height:1.1;font-weight:650;font-stretch:108%;letter-spacing:-.01em">Ce mois-ci, vous avez gardé <span style="color:{L["income"]}">188 850 FCFA</span>.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">285 000 sont entrés, 96 150 sont sortis, frais compris. Le virement vers votre mobile money ne compte pas : votre argent a seulement changé de poche.</p></div>
<div class="r2" style="margin:20px 20px 0;border-radius:24px;background:#174B3B;color:#F1EBDD;padding:18px;display:flex;gap:16px;align-items:center">
<svg viewBox="0 0 80 80" width="72" height="72" aria-hidden="true"><circle cx="40" cy="40" r="32" fill="none" stroke="#1E5A47" stroke-width="10"/><circle cx="40" cy="40" r="32" fill="none" stroke="#C7A46A" stroke-width="10" stroke-dasharray="67 201" transform="rotate(-90 40 40)" class="draw"/></svg>
<span style="display:flex;flex-direction:column;gap:4px"><span style="font-size:13px;color:#A9C9BC">Où sont partis les 96 150</span><span style="font-size:17px;font-weight:600">Un tiers pour la famille</span><span style="font-size:13px;color:#A9C9BC">32 000 · Famille et solidarité</span></span></div>
<div class="r3" style="padding-top:22px">{label(L, "Vos poches")}
<div style="display:flex;flex-direction:column;gap:0;margin:10px 20px 0;border-top:1px solid {L["rule"]}">
{"".join(f'<a href="B-Account.dc.html" style="display:flex;align-items:center;gap:14px;padding:14px 0;border-bottom:1px solid {L["rule"]}">{mod(tint(L, k), 22)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:600">{n}</span><span style="font-size:13px;color:{L["muted"]}">{s}</span></span><span style="font-size:17px;font-weight:650">{v}</span></a>' for k, n, s, v in [("momo", "Mobile money", "estimé", "64 850"), ("bank", "Banque", "estimé", "165 000"), ("cash", "Espèces", "estimé", "18 500")])}
</div></div>""", b_tab("home")))
FILES["B-Account"] = page("Exploration B · Compte", phone(L, f"""
{topbar(L, "Mobile money", "B-Home.dc.html")}
<div class="r1" style="padding:8px 20px 0;display:flex;flex-direction:column;gap:8px">{voice(L, "Votre poche du quotidien", 19)}
<span style="font-size:48px;line-height:1;font-weight:650;font-stretch:112%">64 850 <span style="font-size:18px;color:{L["muted"]};font-weight:500">FCFA estimés</span></span></div>
<div class="r2" style="margin:20px 20px 0;display:flex;flex-direction:column;gap:0">
<svg viewBox="0 0 350 80" width="350" height="80" role="img" aria-label="Déclaration de 42 000 le 1 décembre, puis cinq opérations jusqu'à 64 850">
<line x1="10" y1="60" x2="340" y2="60" stroke="{L["rule"]}" stroke-width="2"/>
<circle cx="14" cy="60" r="7" fill="{L["accent"]}"/><text x="14" y="34" font-size="12" font-family="Archivo" fill="{L["muted"]}">1 déc. · déclaré 42 000</text>
{"".join(f'<circle cx="{x}" cy="60" r="4" fill="{L["ink"]}"/>' for x in (90, 150, 190, 250, 300))}
<circle cx="336" cy="60" r="7" fill="{L["action"]}"/><text x="336" y="34" text-anchor="end" font-size="12" font-family="Archivo" fill="{L["muted"]}">aujourd'hui · 64 850</text></svg>
<p style="margin:4px 0 0;font-size:14px;line-height:1.5;color:{L["muted"]}">Vous avez compté 42 000 le 1 décembre. Depuis, cinq opérations ont ajouté 22 850.</p></div>
<div class="r3" style="padding-top:18px">{daylabel(L, "Aujourd'hui")}{row(L, "#", "R", "Recharge crédit", "Téléphone · déclarée", "− 2 000", lcolor=L["storytext"])}
{daylabel(L, "Vendredi 11 déc.")}{row(L, "#", "", "Depuis Banque", "Virement · 500 de frais", "+ 49 500", transfer=True)}
{daylabel(L, "Mercredi 9 déc.")}{row(L, "#", "P", "Pharmacie du Grand Marché", "Santé · importée", "− 8 150")}</div>""", b_tab("accounts")))
def sankey(T):
    # sources (left) -> categories (right), widths proportional
    src = [("Banque", 165), ("Mobile money", 70), ("Espèces", 30)]
    dst = [("Famille", 32), ("Alimentation", 24.5), ("Logement", 20), ("Transport", 9), ("Santé", 8.2), ("Téléphone", 2)]
    out = f'<svg viewBox="0 0 350 330" width="350" height="330" role="img" aria-label="Flux des sorties de décembre, de vos comptes vers vos catégories">'
    flows = [(0, 2, 20), (0, 0, 18), (1, 0, 14), (1, 4, 8.2), (1, 5, 2), (1, 3, 4), (2, 1, 24.5), (0, 3, 5)]
    tot = sum(f[2] for f in flows)
    sc = 260 / tot
    sy = {}
    y = 10
    for i in range(3):
        h = sum(f[2] for f in flows if f[0] == i) * sc
        sy[i] = [y, y]
        out += f'<rect x="0" y="{y:.0f}" width="10" height="{h:.0f}" rx="3" fill="{[T["bank"], "#C7A46A", "#D9CBB5"][i]}"/><text x="16" y="{y + 14:.0f}" font-size="12" font-family="Archivo" font-weight="600" fill="{T["ink"]}">{src[i][0]}</text>'
        y += h + 12
    dy = {}
    y = 10
    for j in range(6):
        h = sum(f[2] for f in flows if f[1] == j) * sc
        dy[j] = [y, y]
        out += f'<rect x="340" y="{y:.0f}" width="10" height="{max(h, 2):.0f}" rx="3" fill="{T["story"]}"/><text x="334" y="{y + 12:.0f}" text-anchor="end" font-size="12" font-family="Archivo" fill="{T["ink"]}">{dst[j][0]}</text>'
        y += h + 9
    for (i, j, v) in flows:
        h = v * sc
        y0 = sy[i][1]; sy[i][1] += h
        y1 = dy[j][1]; dy[j][1] += h
        out += (f'<path d="M10 {y0:.1f} C 175 {y0:.1f}, 175 {y1:.1f}, 340 {y1:.1f} L 340 {y1 + h:.1f} C 175 {y1 + h:.1f}, 175 {y0 + h:.1f}, 10 {y0 + h:.1f} Z" fill="{T["story"]}" fill-opacity=".18"/>')
    return out + '</svg>'
FILES["B-Analytics"] = page("Exploration B · Analyse", phone(L, f"""
<div style="padding:4px 20px 0"><h1 style="margin:0;font-size:28px;font-weight:650">Le mois en flux</h1></div>
<div class="r1" style="padding:12px 20px 0">{voice(L, "Décembre, du 1 au 13", 18)}<p style="margin:8px 0 0;font-size:15px;line-height:1.5;color:{L["muted"]}">De quelle poche vient chaque dépense, et où elle va.</p></div>
<div class="r2" style="padding:18px 20px 0">{sankey(L)}</div>
<div class="r3">{note(L, "Le virement de 50 000 entre vos comptes n'apparaît pas : il n'a rien dépensé. Ses 500 de frais sont comptés à part.", "info", L["storytext"])}</div>""", b_tab("analytics")))
FILES["B-Onboarding"] = page("Exploration B · Onboarding", phone(L, f"""
<div style="position:relative;height:430px;overflow:hidden"><img src="{PHOTO}" alt="Une commerçante consulte son téléphone derrière son comptoir de tissus" style="width:100%;height:430px;object-fit:cover;object-position:50% 20%;display:block"></div>
<div style="padding:24px 24px 0;display:flex;flex-direction:column;gap:12px">{voice(L, "Akwaba, Ama.", 22)}
<h1 style="margin:0;font-size:30px;line-height:1.12;font-weight:650;font-stretch:108%">Votre argent raconte votre semaine. KORAYA vous la raconte clairement.</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{L["muted"]}">Le marché, le transport, la famille, la tontine : tout au même endroit, rien que pour vous.</p></div>
<div style="position:absolute;left:24px;right:24px;bottom:36px;display:flex;align-items:center;gap:16px"><span style="display:flex;gap:6px"><span style="width:22px;height:6px;border-radius:3px;background:{L["story"]}"></span><span style="width:6px;height:6px;border-radius:3px;background:{L["boundary"]}"></span><span style="width:6px;height:6px;border-radius:3px;background:{L["boundary"]}"></span></span><span style="flex:1">{btn(L, "Continuer", "#")}</span></div>""", pad_bottom=0, pad_top=0))

# ================================================================= EXPLORATION C — "Pouls" (adaptive, data-first)
def chips(T, items, sel=0):
    out = ""
    for i, (t, k) in enumerate(items):
        on = i == sel
        st = f'background:{T["ink"]};color:{T["ground"]}' if on else f'border:1px solid {T["rule"]};color:{T["ink"]}'
        g = mod(tint(T, k), 14) if k else ""
        out += f'<button type="button" aria-pressed="{"true" if on else "false"}" style="flex:0 0 auto;height:40px;border-radius:14px;{st};background-color:{T["ink"] if on else "transparent"};font:600 14px Archivo,sans-serif;padding:0 14px;display:flex;align-items:center;gap:8px">{g}{t}</button>'
    return f'<div class="scroll" style="display:flex;gap:8px;overflow-x:auto;padding:0 20px">{out}</div>'
def daily_bars(T, w=350, h=110):
    vals = [-6, -2, 0, -14, -3, -9, 0, 0, -11, 0, 49.5, 0, -2]  # thousands, Dec 1..13 (net per day, transfers excluded)
    vals[0] = 285 - 6
    out = f'<svg viewBox="0 0 {w} {h + 22}" width="{w}" height="{h + 22}" role="img" aria-label="Dépenses par jour en décembre">'
    spend = [6, 2, 0, 14, 3, 9, 0, 0, 11.15, 0, 0.5, 0, 2]
    mx = 14
    slot = w / 13
    out += f'<line x1="0" y1="{h}" x2="{w}" y2="{h}" stroke="{T["rule"]}"/>'
    for i, v in enumerate(spend):
        hh = v / mx * (h - 8)
        x = i * slot + 4
        col = T["action"] if i == 12 else T["muted"]
        if v:
            out += f'<rect class="gy" style="animation-delay:{i*30}ms" x="{x:.0f}" y="{h - hh:.0f}" width="{slot - 8:.0f}" height="{hh:.0f}" rx="4" fill="{col}" fill-opacity="{1 if i == 12 else .45}"/>'
        if i in (0, 6, 12):
            out += f'<text x="{x + (slot - 8) / 2:.0f}" y="{h + 16}" text-anchor="middle" font-size="11" font-family="Archivo" fill="{T["muted"]}">{i + 1}</text>'
    return out + '</svg>'
def heatmap(T):
    spend = [6, 2, 0, 14, 3, 9, 0, 0, 11.15, 0, 0.5, 0, 2]
    out = ""
    days = ["L", "M", "M", "J", "V", "S", "D"]
    head = "".join(f'<span style="font-size:11px;color:{T["muted"]};text-align:center">{d}</span>' for d in days)
    cells = '<span></span>' * 6  # Dec 1 2026 is a Tuesday -> 1 leading blank (Mon)
    cells = '<span></span>'
    for d in range(1, 32):
        v = spend[d - 1] if d <= 13 else None
        if v is None:
            st = f"border:1px dashed {T['rule']};color:{T['muted']}"
        else:
            a = 0.12 + min(v / 14, 1) * 0.88 if v else 0.06
            base = "23,75,59" if T["name"] == "light" else "199,164,106"
            txt = T["onaction"] if v and v / 14 > .55 else T["ink"]
            st = f"background:rgba({base},{a:.2f});color:{txt}"
        out += f'<span style="height:40px;border-radius:10px;{st};display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600">{d}</span>'
    return f'<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px">{head}{cells}{out}</div>'
CT = LIGHT
FILES["C-Home"] = page("Exploration C · Accueil", phone(CT, f"""
<div style="padding:4px 20px 0;display:flex;justify-content:space-between;align-items:center"><span style="display:flex;align-items:center;gap:10px">{cube(CT, 20, False)}<span style="font-size:17px;font-weight:650">Ama</span></span><span style="display:flex;gap:8px"><a href="#" aria-label="Rechercher" style="width:44px;height:44px;border-radius:14px;background:{CT["raised"]};display:flex;align-items:center;justify-content:center">{ic("search", CT["ink"], 20)}</a></span></div>
<div style="padding-top:18px">{chips(CT, [("Tout", None), ("Mobile money", "momo"), ("Banque", "bank"), ("Espèces", "cash"), ("EUR", "eur")])}</div>
<div class="r1" style="padding:22px 20px 0;display:flex;flex-direction:column;gap:4px"><span style="font-size:14px;color:{CT["muted"]}">Solde estimé · FCFA · 3 comptes</span><span style="font-size:52px;line-height:1;font-weight:650;font-stretch:112%;letter-spacing:-.02em">248 350</span><span style="font-size:14px;color:{CT["muted"]}">Dépensé aujourd'hui : <strong style="color:{CT["ink"]}">2 000</strong> · ce mois : <strong style="color:{CT["ink"]}">96 150</strong></span></div>
<div class="r2" style="padding:16px 20px 0">{daily_bars(CT)}</div>
<div class="r3" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:8px 20px 0">{"".join(f'<a href="#" class="press" style="height:64px;border-radius:16px;border:1px solid {CT["rule"]};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:13px;font-weight:600">{ic(i, CT["ink"], 20)}{t}</a>' for i, t in [("plus", "Opération"), ("swap", "Virement"), ("check", "Solde")])}</div>
<div style="padding-top:18px">{label(CT, "Aujourd'hui")}{row(CT, "#", "R", "Recharge crédit", "Téléphone · Mobile money · déclarée", "− 2 000")}</div>""", tabbar(CT, "home")))
FILES["C-Account"] = page("Exploration C · Compte", phone(CT, f"""
<div style="padding:4px 20px 0;display:flex;justify-content:space-between;align-items:center"><span style="display:flex;align-items:center;gap:10px">{cube(CT, 20, False)}<span style="font-size:17px;font-weight:650">Ama</span></span></div>
<div style="padding-top:18px">{chips(CT, [("Tout", None), ("Mobile money", "momo"), ("Banque", "bank"), ("Espèces", "cash")], 1)}</div>
<div class="r1" style="padding:22px 20px 0;display:flex;flex-direction:column;gap:4px"><span style="font-size:14px;color:{CT["muted"]}">Mobile money · T-Money · estimé</span><span style="font-size:52px;line-height:1;font-weight:650;font-stretch:112%;letter-spacing:-.02em">64 850</span>
<span style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">{badge(CT, "Déclaré 42 000 le 1 déc.", "check", CT["action"])}{badge(CT, "+ 22 850 depuis", None)}</span></div>
<div class="r2" style="padding:18px 20px 0;display:flex;gap:10px">{btn(CT, "Déclarer le solde", "#", False, 48).replace("display:flex", "flex:1;display:flex")}{btn(CT, "Virement", "#", False, 48).replace("display:flex", "flex:1;display:flex")}</div>
<div class="r3" style="padding-top:12px">{daylabel(CT, "Aujourd'hui")}{row(CT, "#", "R", "Recharge crédit", "Téléphone · déclarée", "− 2 000")}
{daylabel(CT, "Vendredi 11 déc.")}{row(CT, "#", "", "Depuis Banque", "Virement · 500 de frais", "+ 49 500", transfer=True)}
{daylabel(CT, "Mercredi 9 déc.")}{row(CT, "#", "P", "Pharmacie du Grand Marché", "Santé · importée", "− 8 150")}{row(CT, "#", "T", "Taxi-moto Bè", "Transport · importée", "− 3 000")}</div>""", tabbar(CT, "home")))
FILES["C-Analytics"] = page("Exploration C · Analyse", phone(CT, f"""
<div style="padding:4px 20px 0;display:flex;justify-content:space-between;align-items:center"><h1 style="margin:0;font-size:28px;font-weight:650">Décembre</h1><span style="font-size:14px;color:{CT["muted"]}">du 1 au 13</span></div>
<div class="r1" style="padding:18px 20px 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">
{"".join(f'<span style="border-radius:16px;border:1px solid {CT["rule"]};padding:12px;display:flex;flex-direction:column;gap:4px"><span style="font-size:12px;color:{CT["muted"]}">{k}</span><span style="font-size:17px;font-weight:650;color:{c}">{v}</span></span>' for k, v, c in [("Entrées", "+ 285 000", CT["income"]), ("Sorties", "− 95 650", CT["ink"]), ("Net", "+ 188 850", CT["ink"])])}</div>
<div class="r2" style="padding:20px 20px 0;display:flex;flex-direction:column;gap:12px"><span style="font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{CT["muted"]}">Dépenses par jour</span>{heatmap(CT)}
<span style="font-size:13px;color:{CT["muted"]}">Plus foncé = plus dépensé. Vendredi 4 : envoi à maman, 13 500.</span></div>
<div class="r3" style="padding:20px 20px 0;display:flex;flex-direction:column;gap:12px"><span style="font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{CT["muted"]}">Top catégories</span>{cat_bars(CT)}</div>""", tabbar(CT, "analytics")))
FILES["C-Onboarding"] = page("Exploration C · Onboarding", phone(CT, f"""
<div style="padding:60px 24px 0;display:flex;flex-direction:column;gap:22px">
<span style="font-size:13px;font-weight:600;letter-spacing:.12em;color:{CT["accent"]}">ÉTAPE 2 SUR 3</span>
<h1 style="margin:0;font-size:32px;line-height:1.1;font-weight:650;font-stretch:108%">Où est votre argent aujourd'hui ?</h1>
<p style="margin:0;font-size:15px;line-height:1.5;color:{CT["muted"]}">Cochez ce que vous utilisez. Vous pourrez tout changer plus tard.</p>
<div style="display:flex;flex-direction:column;gap:10px">
{"".join(f'<label style="display:flex;align-items:center;gap:14px;min-height:64px;border-radius:18px;border:{"2px solid " + CT["action"] if on else "1px solid " + CT["rule"]};background:{CT["surface"]};padding:0 16px">{mod(tint(CT, k), 24)}<span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:600">{n}</span><span style="font-size:13px;color:{CT["muted"]}">{s}</span></span><input type="checkbox" {"checked" if on else ""} style="width:22px;height:22px;accent-color:{CT["action"]}"></label>' for k, n, s, on in [("cash", "Espèces", "Le portefeuille, la caisse", True), ("momo", "Mobile money", "T-Money, Flooz…", True), ("bank", "Banque", "Compte courant ou épargne", False), ("eur", "Autre devise", "EUR, USD…", False)])}
</div>
<div style="display:flex;align-items:center;gap:12px;padding:6px 0 0">{cube(CT, 34, True, (2,))}<span style="font-size:14px;color:{CT["muted"]}">2 modules sur 3 : votre cube prend forme.</span></div>
</div>
<div style="position:absolute;left:24px;right:24px;bottom:36px">{btn(CT, "Continuer", "#")}</div>""", pad_bottom=0, pad_top=0))

for name, html in FILES.items():
    io.open(os.path.join(OUT, name + ".dc.html"), "w", encoding="utf-8", newline="\n").write(html)
    print(name, len(html))
