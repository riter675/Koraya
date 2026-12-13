import { chromium } from "playwright";
const names = process.argv.slice(2);
const b = await chromium.launch();
for (const n of names) {
  const [file, w, h] = n.split(":");
  const p = await b.newPage({ viewport: { width: +w || 390, height: +h || 844 }, deviceScaleFactor: 1 });
  await p.goto(`http://localhost:4600/preview/${file}.html`);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `C:/Users/Utilisateur/AppData/Local/Temp/claude/s/167659251108/scratchpad/p2/shots/${file}.png` });
  await p.close();
}
await b.close();
