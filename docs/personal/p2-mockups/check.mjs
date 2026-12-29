import { chromium } from "playwright";
const DIR = process.env.SHOTS_DIR || "shots";
const files = (process.argv[2] || "X-Home").split(",");
const sizes = (process.argv[3] || "390x844").split(",").map(s => s.split("x").map(Number));
const b = await chromium.launch();
const report = [];
for (const f of files) for (const [w, h] of sizes) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: false });
  const logs = []; p.on("console", m => { if (m.type() === "error") logs.push(m.text().slice(0, 300)); }); p.on("pageerror", e => logs.push("PAGEERROR " + e.message));
  await p.goto(`http://localhost:4600/harness/run.html?f=${f}&w=${w}&h=${h}`);
  await p.waitForTimeout(1600);
  const over = await p.evaluate((W) => {
    const out = [];
    const inHScroll = el => { for (let e = el.parentElement; e; e = e.parentElement) { const cs = getComputedStyle(e); if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && e.scrollWidth > e.clientWidth + 1) return true; if (cs.overflow === 'hidden' && e !== document.body && e.id !== 'root' && e.getBoundingClientRect().width <= W + 1 && e.parentElement && e.parentElement.id === 'root') return false; } return false; };
    for (const el of document.querySelectorAll('#root *')) {
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > W + 1 && !inHScroll(el)) out.push(el.tagName + ' ' + (el.textContent || '').trim().slice(0, 40) + ' right=' + Math.round(r.right));
      if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible' && getComputedStyle(el).textOverflow !== 'ellipsis') out.push('CLIP ' + el.tagName + ' ' + (el.textContent || '').trim().slice(0, 40));
    }
    return out.slice(0, 12);
  }, w);
  await p.screenshot({ path: `${DIR}/${f}-${w}x${h}.png` });
  report.push({ f, size: `${w}x${h}`, errors: logs.filter(l => !/value` prop|Each child|unique "key"|validateDOMNesting|non-boolean|Unknown event|Invalid DOM property|React does not recognize/.test(l)).slice(0, 5), overflow: over });
  await p.close();
}
await b.close();
console.log(JSON.stringify(report, null, 1));
