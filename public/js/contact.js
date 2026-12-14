/* Contact form + support FAQ search.
   The form posts to the Portal API (<meta name="whsto-api">). When no API is configured or it cannot be reached,
   the visitor is offered a ready-made e-mail to the official address instead — a message is never silently lost. */
(function () {
  "use strict";
  var D = document;
  var meta = D.querySelector('meta[name="whsto-api"]'), base = meta ? (meta.getAttribute("content") || "").trim() : "";
  var api = base ? (base === "self" ? "" : base.replace(/\/+$/, "")) + "/api/contact" : "";

  /* ---------- contact form ---------- */
  var f = D.getElementById("cf"), out = D.getElementById("cf-out");
  if (f && out) {
    var btn = f.querySelector("button[type=submit]"), label = btn ? btn.textContent : "";
    var say = function (kind, d) {
      out.className = "cf-msg" + (kind === "ok" ? "" : " err");
      out.textContent = out.getAttribute("data-" + kind) || "";
      if (kind !== "ok" && d) {
        var mail = f.getAttribute("data-mail");
        if (mail) {
          var a = D.createElement("a");
          a.href = "mailto:" + mail + "?subject=" + encodeURIComponent("WHSTO — " + d.name) + "&body=" + encodeURIComponent(d.message + "\n\n— " + d.name + " <" + d.email + ">");
          a.textContent = out.getAttribute("data-mailtxt") || mail;
          out.appendChild(D.createElement("br"));
          out.appendChild(a);
        }
      }
    };
    var check = function (el, ok) { el.setAttribute("aria-invalid", ok ? "false" : "true"); return ok; };
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var el = f.elements;
      var d = { name: el.name.value.trim(), email: el.email.value.trim(), message: el.message.value.trim(), website: el.website ? el.website.value : "", lang: D.documentElement.lang };
      var ok = check(el.name, d.name.length > 0) & check(el.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) & check(el.message, d.message.length >= 5);
      if (!ok) { say("err"); var bad = f.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); return; }
      if (!api) { say("offline", d); return; }
      if (btn) { btn.disabled = true; btn.textContent = btn.getAttribute("data-sending") || label; }
      // text/plain keeps this a "simple" CORS request (no preflight); the API parses the JSON body.
      fetch(api, { method: "POST", mode: "cors", credentials: "omit", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(d) })
        .then(function (r) { return r.json().then(function (j) { return r.ok && j && j.ok; }, function () { return false; }); })
        .then(function (sent) {
          if (sent) { f.reset(); say("ok"); if (window.WHSTO && WHSTO.track) WHSTO.track("contact"); }
          else say("err", d);
        })
        .catch(function () { say("offline", d); })
        .then(function () { if (btn) { btn.disabled = false; btn.textContent = label; } });
    });
  }

  /* ---------- FAQ search ---------- */
  var box = D.querySelector(".faq-search"), q = D.getElementById("faq-q"), faqs = D.getElementById("faqs"), none = D.getElementById("faq-none");
  if (box && q && faqs) {
    box.hidden = false;
    var items = [].slice.call(faqs.querySelectorAll(".faq"));
    var norm = function (s) { return (s || "").toLowerCase().normalize("NFKD").replace(/[ً-ٰٟ̀-ͯ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه"); };
    var idx = items.map(function (it) { return norm(it.textContent); });
    var tm = 0;
    q.addEventListener("input", function () {
      var v = norm(q.value.trim()), words = v.split(/\s+/).filter(Boolean), shown = 0;
      items.forEach(function (it, i) {
        var hit = !words.length || words.every(function (w) { return idx[i].indexOf(w) >= 0; });
        it.hidden = !hit; if (hit) shown++;
        if (words.length && hit && shown === 1) it.open = true;
      });
      if (none) none.hidden = shown > 0;
      clearTimeout(tm);
      if (words.length && window.WHSTO && WHSTO.track) tm = setTimeout(function () { WHSTO.track("search", { q: q.value.trim().slice(0, 40), c: shown }); }, 1200);
    });
  }
})();
