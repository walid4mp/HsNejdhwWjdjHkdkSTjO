/* WHSTO privacy-first analytics beacon.
   · No cookies, no localStorage/sessionStorage, no persistent identifiers, no fingerprinting on the client.
     The Portal API derives an anonymous, daily-rotating visitor hash on the server and never stores IPs.
   · Respects Do-Not-Track and Global Privacy Control: nothing is sent at all.
   · Fire-and-forget (sendBeacon / keepalive fetch, text/plain → no CORS preflight). Any failure is swallowed:
     analytics can never break the page.
   Events: pv (page view) · clk (outbound / store / download click) · vid (video watch time) · search · ev (custom,
   [data-track]) · vit (Core Web Vitals: LCP, CLS, INP, TTFB). */
(function () {
  "use strict";
  var W = window, D = document, N = navigator;
  W.WHSTO = W.WHSTO || {};
  W.WHSTO.track = function () {};
  try {
    if (N.doNotTrack === "1" || W.doNotTrack === "1" || N.globalPrivacyControl === true) return;
    var m = D.querySelector('meta[name="whsto-api"]'), base = m ? (m.getAttribute("content") || "").trim() : "";
    if (!base) return;
    var url = (base === "self" ? "" : base.replace(/\/+$/, "")) + "/api/t";
    var k = Math.random().toString(36).slice(2, 10), path = location.pathname, lang = D.documentElement.lang || "";

    var send = function (o) {
      o.p = path; o.k = k; o.l = lang;
      var b = JSON.stringify(o);
      try { if (N.sendBeacon && N.sendBeacon(url, new Blob([b], { type: "text/plain" }))) return; } catch (e) {}
      try { fetch(url, { method: "POST", body: b, keepalive: true, mode: "cors", credentials: "omit", headers: { "Content-Type": "text/plain" } }).catch(function () {}); } catch (e) {}
    };
    W.WHSTO.track = function (name, data) {
      var o = { t: name === "search" || name === "world" ? name : "ev", n: String(name || "").slice(0, 40) };
      if (data) for (var x in data) if (Object.prototype.hasOwnProperty.call(data, x) && /^[a-z]$/.test(x)) o[x] = typeof data[x] === "number" ? data[x] : String(data[x]).slice(0, 80);
      send(o);
    };

    // page view — the referrer is reduced to its origin + path (no query strings that could carry personal data)
    var ref = "";
    try { if (D.referrer) { var ru = new URL(D.referrer); ref = ru.origin === location.origin ? "" : ru.origin + ru.pathname; } } catch (e) {}
    var q = new URLSearchParams(location.search), utm = q.get("utm_source") || q.get("ref") || "";
    send({ t: "pv", r: ref.slice(0, 200), u: utm.slice(0, 40), w: innerWidth });

    // clicks: outbound links, store buttons, downloads and [data-track] elements
    D.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a,button");
      if (!a) return;
      var tr = a.getAttribute("data-track");
      if (tr) { W.WHSTO.track(tr, { a: a.getAttribute("data-app") || "" }); return; }
      var h = a.getAttribute("href") || "", store = a.getAttribute("data-store") || "";
      var outbound = /^https?:/.test(h) && h.indexOf(location.origin) !== 0;
      if (store || outbound || /^(mailto:|tel:)/.test(h) || /\/dl\//.test(h))
        send({ t: "clk", h: h.replace(/^mailto:[^?]*/, "mailto:").replace(/\?.*$/, "").slice(0, 150), a: a.getAttribute("data-app") || "", s: store, n: (a.textContent || "").trim().slice(0, 40) });
    }, true);

    // video watch time (heartbeat every 10 s while playing)
    var watch = function (el) {
      var sec = 0, last = 0, tm = 0;
      var src = function () { return (el.currentSrc || (el.querySelector("source") || {}).src || "").replace(location.origin, "").slice(0, 150); };
      var hb = function () { if (sec >= 1) send({ t: "vid", x: src(), c: Math.round(sec), d: Math.round(el.duration || 0) }); };
      el.addEventListener("timeupdate", function () { var c = el.currentTime; if (!el.paused && c > last && c - last < 2) sec += c - last; last = c; });
      el.addEventListener("seeked", function () { last = el.currentTime; });
      el.addEventListener("play", function () { tm = tm || setInterval(hb, 10000); });
      el.addEventListener("pause", hb); el.addEventListener("ended", hb);
      W.addEventListener("pagehide", hb);
    };
    var vids = D.querySelectorAll("video");
    for (var i = 0; i < vids.length; i++) watch(vids[i]);

    // Core Web Vitals (field data, reported once when the page is hidden)
    var vit = { lcp: 0, cls: 0, inp: 0, ttfb: 0 }, sent = false;
    var po = function (type, cb, extra) { try { var o = new PerformanceObserver(function (l) { l.getEntries().forEach(cb); }); var opt = { type: type, buffered: true }; for (var x in extra || {}) opt[x] = extra[x]; o.observe(opt); } catch (e) {} };
    po("largest-contentful-paint", function (en) { vit.lcp = Math.round(en.startTime); });
    po("layout-shift", function (en) { if (!en.hadRecentInput) vit.cls += en.value; });
    po("event", function (en) { if (en.interactionId && en.duration > vit.inp) vit.inp = Math.round(en.duration); }, { durationThreshold: 40 });
    try { var nav = performance.getEntriesByType("navigation")[0]; if (nav) vit.ttfb = Math.round(nav.responseStart); } catch (e) {}
    var flush = function () {
      if (sent || D.visibilityState !== "hidden") return;
      sent = true;
      send({ t: "vit", m: { lcp: vit.lcp, cls: Math.round(vit.cls * 1000) / 1000, inp: vit.inp, ttfb: vit.ttfb } });
    };
    D.addEventListener("visibilitychange", flush);
    W.addEventListener("pagehide", function () { flush(); });
  } catch (e) { /* analytics must never break the page */ }
})();
