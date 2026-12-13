// Static-site integrity checks. Runs after "astro build", without network access.
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const output = resolve("dist");
const siteOrigin = "https://itchylemon.com";
const routes = [
  "/",
  "/music/",
  "/bio/",
  "/discography/",
  "/press-kit/",
  "/booking/",
  "/media/",
  "/sets/",
  "/connect",
  "/privacy-policy/",
  "/epk-download/",
];

const read = (name) => readFileSync(join(output, name), "utf8");
const isFile = (path) => existsSync(path) && statSync(path).isFile();

function resolveOutputUrl(url) {
  const pathname = decodeURIComponent(new URL(url, siteOrigin).pathname);
  const path = resolve(output, pathname.replace(/^\/+/, ""));
  assert.ok(path === output || path.startsWith(output + sep), "Unsafe URL: " + url);

  const candidates = [path, join(path, "index.html"), path + ".html"];
  return candidates.some(isFile);
}

const redirects = new Set(
  read("_redirects")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split(/\s+/)[0])
);

for (const route of routes) {
  const file = route === "/" ? "index.html" : join(route.slice(1), "index.html");
  assert.ok(isFile(join(output, file)), "Missing route: " + route);

  const html = read(file);
  const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
  assert.ok(canonical, "Missing canonical URL for " + route);
  assert.equal(
    new URL(canonical).origin,
    siteOrigin,
    "Wrong canonical origin for " + route
  );
  assert.equal(
    new URL(canonical).pathname.replace(/\/$/, "") || "/",
    route.replace(/\/$/, "") || "/",
    "Wrong canonical path for " + route
  );
}

const store = read("store/index.html");
assert.match(store, /<meta\s+name=["']robots["']\s+content=["']noindex,\s*nofollow["']/i);
const headers = read("_headers");
assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
assert.match(headers, /X-Frame-Options:\s*SAMEORIGIN/);
assert.match(headers, /X-Robots-Tag:\s*noindex/i);

// Guard critical HubSpot form embeds against accidental regressions.
// These are static integrity checks, not live submission tests.
for (const config of [
  {
    route: "booking",
    formVar: "bookingFormId",
    formId: "06399ad4-ccd6-4cfa-a1a0-9b7eb2d587a2",
    openMarker: "data-open-booking-modal",
    modalMarker: "data-booking-modal",
  },
  {
    route: "press-kit",
    formVar: "epkFormId",
    formId: "c48c62f5-f0b6-4153-8aaa-b4f9f4b952ab",
    openMarker: "data-open-epk-modal",
    modalMarker: "data-epk-modal",
  },
]) {
  const html = read(config.route + "/index.html");
  const source = readFileSync(
    resolve("src", "pages", config.route + ".astro"),
    "utf8"
  );
  const idAttribute = html.match(/data-form-id=["']([^"']+)["']/i)?.[1];
  const jsId = source.match(
    new RegExp("const\\s+" + config.formVar + "\\s*=\\s*[\"']([^\"']+)[\"']")
  )?.[1];

  assert.equal(idAttribute, config.formId, config.route + ": wrong embed form ID");
  if (config.route === "press-kit") assert.equal(jsId, config.formId, config.route + ": callback form ID mismatch");
  assert.match(html, /class=["']hs-form-frame["']/i);
  assert.match(html, /data-portal-id=["']148590426["']/i);
  assert.match(html, /data-region=["']eu1["']/i);
  assert.ok(html.includes(config.openMarker), "Missing form button: " + config.route);
  assert.ok(html.includes(config.modalMarker), "Missing modal: " + config.route);
  assert.ok(
    html.includes("https://js-eu1.hsforms.net/forms/embed/148590426.js"),
    "Missing HubSpot form loader: " + config.route
  );
  if (config.route === "press-kit") {
    assert.ok(source.includes("isTrustedHubSpotOrigin(event.origin)"), "Missing legacy callback origin check");
    assert.ok(source.includes("submittedFormId !== " + config.formVar), "Missing exact form ID validation");
    assert.ok(source.includes("handleSuccessfulEpkSubmission"), "Missing EPK success handling");
  }
}

const pressKitHtml = read("press-kit/index.html");
assert.ok(
  pressKitHtml.includes('href="/downloads/Itchy_Lemon_EPK_2026.pdf"'),
  "EPK download path missing from Press Kit"
);
assert.ok(
  pressKitHtml.includes("data-epk-download-confirmation"),
  "EPK download confirmation missing"
);
assert.ok(
  isFile(join(output, "downloads", "Itchy_Lemon_EPK_2026.pdf")),
  "EPK PDF missing from build"
);

function allHtmlFiles(dir) {
  const paths = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) paths.push(...allHtmlFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".html")) paths.push(path);
  }
  return paths;
}

const failures = [];
const htmlFiles = allHtmlFiles(output);
let checkedLinks = 0;

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  const attributes = /\b(?:href|src|poster)\s*=\s*(["'])(.*?)\1/gi;
  for (const match of html.matchAll(attributes)) {
    const value = match[2];
    if (!value.startsWith("/") || value.startsWith("//")) continue;
    checkedLinks += 1;

    try {
      const pathname = new URL(value, siteOrigin).pathname;
      if (!redirects.has(pathname) && !resolveOutputUrl(value)) {
        failures.push(file.replace(output + sep, "") + " → " + value);
      }
    } catch (error) {
      failures.push(file.replace(output + sep, "") + " → " + value + ": " + error.message);
    }
  }
}

assert.deepEqual(
  failures,
  [],
  "Broken internal links or missing assets:\n" + failures.join("\n")
);

console.log("Static-site audit passed: " + routes.length + " routes, " +
  htmlFiles.length + " HTML pages, " + checkedLinks + " local references.");


// Exercise the actual generated consent controller in a network-free DOM harness.
const consentScripts = [...read("index.html").matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
const consentScript = consentScripts.find((match) => match[1].includes("itchyLemonCloudflareAnalyticsConsentV1"))?.[1];
assert.ok(consentScript, "Missing Cloudflare consent controller");
const cfKey = "itchyLemonCloudflareAnalyticsConsentV1";
const oldKey = "itchyLemonTrackingConsentV2";
function consentHarness(initial = {}, hostname = "itchylemon.com") {
  const values = new Map(Object.entries(initial));
  const nodes = new Map();
  const scripts = [];
  const events = [];
  let reloads = 0;
  let ready;
  const listeners = {};
  const node = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, { hidden: true, handlers: {}, textContent: "", querySelector: node, addEventListener(name, fn) { this.handlers[name] = fn; } });
    return nodes.get(selector);
  };
  const doc = {
    querySelector: node,
    createElement() { return { setAttribute(key, value) { this[key] = value; }, remove() { this.removed = true; } }; },
    head: { appendChild(script) { scripts.push(script); } },
    getElementById(id) { return scripts.find((s) => s.id === id); },
    addEventListener(name, fn) { if (name === "DOMContentLoaded") ready = fn; },
    cookie: "",
  };
  const window = {
    addEventListener(name, fn) { listeners[name] = fn; },
    dispatchEvent(event) { events.push([event.type, event.detail]); },
  };
  runInNewContext(consentScript, {
    document: doc, window,
    location: { hostname, reload() { reloads += 1; } },
    localStorage: { getItem(key) { return values.get(key) ?? null; }, setItem(key, value) { values.set(key, value); }, removeItem(key) { values.delete(key); } },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
  });
  assert.ok(ready);
  ready();
  return { values, nodes, scripts, events, listeners, click(selector) { node(selector).handlers.click(); }, count() { return scripts.filter(s => s.id === "il-cf-analytics").length; }, reloads() { return reloads; } };
}
const fresh = consentHarness();
assert.equal(fresh.count(), 0, "Cloudflare loaded before a choice");
fresh.click("[data-consent-customize]");
fresh.click("[data-cf-consent-reject]");
assert.equal(fresh.count(), 0);
assert.equal(fresh.values.get(cfKey), "denied");
assert.equal(fresh.values.has(oldKey), false, "Cloudflare choice changes existing tracking");
fresh.click("[data-contact-consent-accept]");
assert.equal(fresh.count(), 0);
assert.equal(fresh.values.get(oldKey), "granted");
const legacy = consentHarness({ [oldKey]: "granted" });
assert.equal(legacy.count(), 0, "Legacy grant must not imply Cloudflare consent");
assert.equal(legacy.nodes.get("[data-consent-compact]").hidden, false);
legacy.click("[data-consent-customize]");
assert.equal(legacy.nodes.get("[data-contact-consent-group]").hidden, false);
assert.equal(legacy.nodes.get("[data-cf-consent-group]").hidden, false);
legacy.click("[data-cf-consent-accept]");
assert.equal(legacy.count(), 1);
assert.equal(legacy.values.get(oldKey), "granted");
legacy.click("[data-privacy-consent-settings]");
legacy.click("[data-cf-consent-accept]");
assert.equal(legacy.count(), 1, "Duplicate manual beacon");
legacy.click("[data-privacy-consent-settings]");
legacy.click("[data-cf-consent-reject]");
assert.equal(legacy.values.get(cfKey), "denied");
assert.equal(legacy.values.get(oldKey), "granted");
assert.equal(legacy.reloads(), 1);
assert.equal(consentHarness({ [cfKey]: "denied", [oldKey]: "granted" }).count(), 0);
assert.equal(consentHarness({ [cfKey]: "granted", [oldKey]: "denied" }).count(), 1);
assert.equal(consentHarness({ [cfKey]: "granted" }, "www.itchylemon.com").count(), 1);
assert.equal(consentHarness({ [cfKey]: "granted" }, "preview.itchy-lemon.pages.dev").count(), 0);
const allRejected = consentHarness();
allRejected.click("[data-consent-all-reject]");
assert.equal(allRejected.count(), 0);
assert.equal(allRejected.values.get(cfKey), "denied");
assert.equal(allRejected.values.get(oldKey), "denied");
const allAccepted = consentHarness();
allAccepted.click("[data-consent-all-accept]");
assert.equal(allAccepted.count(), 1);
assert.equal(allAccepted.values.get(cfKey), "granted");
assert.equal(allAccepted.values.get(oldKey), "granted");
assert.equal(allAccepted.nodes.get("[data-privacy-consent]").hidden,true);
assert.ok(allAccepted.events.some(([name,detail]) => name === "itchylemon:analytics-consent" && detail === "granted"));
const alreadyDecided = consentHarness({ [cfKey]: "denied", [oldKey]: "denied" });
assert.equal(alreadyDecided.nodes.get("[data-privacy-consent]").hidden,true);
assert.equal(alreadyDecided.nodes.get("[data-privacy-consent-settings]").hidden,false);
assert.match(read("promo/index.html"), /data-consent-all-reject[^>]*>Deny all<\/button>/);
assert.match(read("promo/index.html"), /data-consent-all-accept[^>]*>Accept all<\/button>/);
const revoked = consentHarness({ [cfKey]: "granted" });
revoked.values.set(cfKey, "denied");
revoked.listeners.storage({ key: cfKey });
assert.equal(revoked.reloads(), 1);
for (const route of routes) {
  const file = route === "/" ? "index.html" : join(route.slice(1), "index.html");
  const html = read(file);
  // Public pages with the existing privacy controls must carry the new service choice.
  if (html.includes("data-contact-consent-accept")) {
    assert.ok(html.includes("data-cf-consent-accept"), "Missing Cloudflare choice: " + route);
    assert.ok(html.includes("data-cf-consent-reject"), "Missing Cloudflare rejection: " + route);
  }
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=["']https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js/i, "Unconditional beacon in static build: " + route);
}
assert.match(read("privacy-policy/index.html"), /Cloudflare Web Analytics/);
assert.match(read("privacy-policy/index.html"), /HubSpot/);
for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  assert.doesNotMatch(html, /connect\.facebook\.net|facebook\.com\/tr\b|2110078442878718|\bfbq\s*\(/i, "Advertising pixel found: "+file);
  if (html.includes("data-consent-compact")) {
    const compact = html.match(/<p class="compact-copy"[^>]*>([\s\S]*?)<\/p>/)?.[1];
    assert.ok(compact, "Missing generic privacy notice");
    assert.doesNotMatch(compact, /Cloudflare|HubSpot|Meta Pixel/i);
  }
}
function checkBuiltJs(dir) {
  for (const entry of readdirSync(dir, {withFileTypes:true})) {
    const path = join(dir,entry.name);
    if (entry.isDirectory()) checkBuiltJs(path);
    else if (/\.(?:m?js)$/.test(entry.name)) assert.doesNotMatch(readFileSync(path,"utf8"), /connect\.facebook\.net|facebook\.com\/tr\b|2110078442878718|\bfbq\s*\(/i, "Advertising SDK in built JS: "+path);
  }
}
checkBuiltJs(output);
console.log("Website-wide advertising pixel removal checks passed.");
console.log("Cloudflare consent smoke tests passed (fresh, legacy, independent choices, rejection, repeat grant, revocation, cross-tab, preview host).");


// Exercise the exact compiled DJ PROMO metrics script with no network.
const promoHtml = read("promo/index.html");
const promoScript = [...promoHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].find(match => match[1].includes("DJ PROMO website metrics"))?.[1];
assert.ok(promoScript, "Missing DJ PROMO metrics script");
assert.doesNotMatch(promoScript, /fbq|itchyLemonTrackingConsentV2/);
function promoHarness({ consent = null, hostname = "itchylemon.com", search = "?utm_source=gmail&utm_medium=email&utm_campaign=dj_promo_pilot&utm_content=dj", sdk = true, storageFails = false } = {}) {
  const calls = [];
  let choice = consent;
  const makeNode = (fields = {}) => ({ ...fields, handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; } });
  const base = "https://itchy-lemon-promo-audio.itchylemon-booking.workers.dev/promo/";
  const audio = makeNode({ currentSrc: base + "blasted/listen" });
  const other = makeNode({ currentSrc: base + "unknown/listen" });
  const link = makeNode({ href: base + "blasted/download" });
  const pack = makeNode({ href: base + "pack" });
  const document = makeNode({ querySelectorAll(selector) { return selector === "article audio" ? [audio, other] : selector === ".downloads a[download]" ? [link] : []; }, querySelector(selector) { return selector === "a.packbutton[download]" ? pack : null; } });
  const window = makeNode();
  runInNewContext(promoScript, { document, window, fetch: sdk ? (url, opts) => { calls.push([url,opts]); return Promise.resolve({ok:true}); } : undefined, location: { hostname, search }, localStorage: { getItem(key) { assert.equal(key,"itchyLemonCloudflareAnalyticsConsentV1"); if (storageFails) throw new Error("storage unavailable"); return choice; } }, URL, URLSearchParams });
  return { calls, setConsent(value) { choice = value; window.handlers["itchylemon:analytics-consent"](); }, visit() { document.handlers.click(); }, play() { audio.handlers.playing(); }, invalidPlay() { other.handlers.playing(); }, download(trusted = true) { link.handlers.click({ isTrusted: trusted }); }, pack(trusted = true) { pack.handlers.click({ isTrusted: trusted }); } };
}
const promoFresh = promoHarness();
promoFresh.visit(); promoFresh.play(); promoFresh.download(); promoFresh.pack();
assert.equal(promoFresh.calls.length, 0, "Promo event without consent");
promoFresh.setConsent("granted");
promoFresh.visit(); promoFresh.visit(); promoFresh.play(); promoFresh.play(); promoFresh.invalidPlay(); promoFresh.download(false); promoFresh.pack(false);
assert.equal(promoFresh.calls.length, 2, "Consent, duplicate play or untrusted action handling");
promoFresh.download(); promoFresh.pack();
assert.equal(promoFresh.calls.length, 4);
assert.ok(promoFresh.calls[0][0].endsWith("/visit/none/gmail/dj"));
assert.ok(promoFresh.calls[1][0].endsWith("/play/blasted/gmail/dj"));
assert.ok(promoFresh.calls[2][0].endsWith("/download_click/blasted/gmail/dj"));
assert.ok(promoFresh.calls[3][0].endsWith("/pack_click/none/gmail/dj"));
assert.equal(promoFresh.calls[0][1].credentials,"omit");
assert.equal(promoFresh.calls[0][1].method,"POST");
promoFresh.setConsent("denied");
promoFresh.download(); promoFresh.pack();
assert.equal(promoFresh.calls.length, 4, "Promo event after revocation");
for (const opts of [{ consent: "denied" }, { consent: "granted", hostname: "preview.itchy-lemon.pages.dev" }, { consent: "granted", sdk: false }, { consent: "granted", storageFails: true }]) {
  const h = promoHarness(opts); h.visit(); h.play(); h.download(); h.pack();
  assert.equal(h.calls.length, 0, "Promo tracking must fail closed");
}
const agencyPromo = promoHarness({ consent: "granted", search: "?utm_source=gmail&utm_medium=email&utm_campaign=dj_promo_pilot&utm_content=agency" }); agencyPromo.play();
assert.ok(agencyPromo.calls[1][0].endsWith("/play/blasted/gmail/agency"));
const testPromo = promoHarness({ consent: "granted", search: "?promo_test=1&utm_source=gmail&utm_medium=email&utm_campaign=dj_promo_pilot&utm_content=dj" }); testPromo.play();
assert.ok(testPromo.calls[1][0].endsWith("/play/blasted/qa/other"));
const unknownPromo = promoHarness({ consent: "granted", search: "?utm_content=agency" }); unknownPromo.play();
assert.ok(unknownPromo.calls[1][0].endsWith("/play/blasted/other/other"));
console.log("DJ PROMO website metrics smoke tests passed (independent consent, revocation, deduplication, trusted clicks, attribution, preview, SDK/storage failures).");

const { default: metricsWorker } = await import("../workers/promo-metrics.mjs");
const writes = [];
const env = { METRICS: { prepare(sql) { assert.match(sql,/ON CONFLICT/); return { bind(...args) { return { async run() { writes.push(args); } }; } }; } } };
const req = (path, method = "POST", origin = "https://itchylemon.com") => new Request("https://metrics.example/event/" + path,{method,headers:{Origin:origin}});
for (const path of ["visit/none/gmail/dj","play/amsterdam/gmail/agency","download_click/blasted/other/other","pack_click/none/gmail/dj","visit/none/qa/other"]) {
  const res = await metricsWorker.fetch(req(path),env);
  assert.equal(res.status,204); assert.equal(res.headers.get("Access-Control-Allow-Origin"),"https://itchylemon.com");
}
assert.equal(writes.length,5);
assert.deepEqual(writes[1].slice(1),["play","amsterdam","gmail","agency"]);
for (const path of ["visit/amsterdam/gmail/dj","play/none/gmail/dj","play/unknown/gmail/dj","pack_click/none/other/dj","play/blasted/bad/dj","visit/none/gmail/dj?x=1"]) assert.equal((await metricsWorker.fetch(req(path),env)).status,400);
assert.equal((await metricsWorker.fetch(req("visit/none/gmail/dj","GET"),env)).status,405);
assert.equal((await metricsWorker.fetch(req("visit/none/gmail/dj","POST","https://evil.example"),env)).status,403);
assert.equal((await metricsWorker.fetch(req("visit/none/gmail/dj"),{})).status,503);
assert.equal(writes.length,5);
const emptyStream = new Request("https://metrics.example/event/visit/none/qa/other",{method:"POST",headers:{Origin:"https://itchylemon.com","Content-Length":"0"},body:""});
assert.equal((await metricsWorker.fetch(emptyStream,env)).status,204);
const nonemptyBody = new Request("https://metrics.example/event/visit/none/qa/other",{method:"POST",headers:{Origin:"https://itchylemon.com","Content-Length":"1"},body:"x"});
assert.equal((await metricsWorker.fetch(nonemptyBody,env)).status,400);
assert.equal(writes.length,6);
console.log("DJ PROMO aggregate endpoint smoke tests passed.");

// Live integration check restricted to dedicated promo metrics PRs. QA is never counted in reports.
if (process.env.GITHUB_HEAD_REF?.startsWith("preview/dj-promo-website-metrics-")) {
  const endpoint = "https://itchy-lemon-promo-metrics.itchylemon-booking.workers.dev/event/";
  for (const path of ["visit/none/qa/other","play/blasted/qa/other","download_click/blasted/qa/other","pack_click/none/qa/other"]) {
    const res = await fetch(endpoint + path, { method:"POST", headers:{Origin:"https://itchylemon.com"}, signal:AbortSignal.timeout(10000) });
    assert.equal(res.status,204,"Live metrics QA failed: "+path);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"),"https://itchylemon.com");
  }
  const rejected = await fetch(endpoint+"visit/none/qa/other",{method:"POST",headers:{Origin:"https://invalid.example"},signal:AbortSignal.timeout(10000)});
  assert.equal(rejected.status,403);
  console.log("DJ PROMO live metrics endpoint QA passed (4 isolated QA events, rejected foreign origin).");
}

// Check the DJ PROMO audio/download Worker using mocked R2.
await import('./check-promo-downloads.mjs');
