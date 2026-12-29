// Test-only relay for WebKit. The production CSP carries `upgrade-insecure-requests`; Chromium exempts http://localhost
// from it, WebKit does not, so over plain local HTTP no script or style would load. This relay removes that single
// directive and nothing else: every other header, the CSP included, reaches the browser unchanged. Online the site is
// served over HTTPS and the directive has no such effect.
// Usage: node tests/ios/http-relay.mjs <listen port> <app port>
import http from "node:http";

const [listen, app] = process.argv.slice(2).map(Number);
const own = `localhost:${listen}`, target = `localhost:${app}`;
const swap = (value, from, to) => (typeof value === "string" ? value.replace(`http://${from}`, `http://${to}`) : value);
const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });

http.createServer((req, res) => {
  const headers = { ...req.headers, host: target };
  if (headers.origin) headers.origin = swap(headers.origin, own, target);
  if (headers.referer) headers.referer = swap(headers.referer, own, target);
  const out = http.request({ host: "localhost", port: app, method: req.method, path: req.url, headers, agent }, (r) => {
    const h = { ...r.headers };
    const csp = h["content-security-policy"];
    if (csp) h["content-security-policy"] = csp.split(";").map((d) => d.trim()).filter((d) => d && d !== "upgrade-insecure-requests").join("; ");
    if (h.location) h.location = swap(h.location, target, own);
    res.writeHead(r.statusCode ?? 502, h);
    r.pipe(res);
  });
  out.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(out);
}).listen(listen, "localhost", () => console.log(`relay http://${own} -> http://${target}`));
