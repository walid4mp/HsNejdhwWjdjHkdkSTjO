/* Contact form: posts to /api/contact. If the API is not reachable (e.g. the page is served by a static host),
   the visitor is offered a ready-made e-mail instead, so a message is never silently lost. */
(function () {
  var f = document.getElementById("cf"), out = document.getElementById("cfm");
  if (!f || !out) return;
  function lang() { return document.documentElement.lang === "en" ? "en" : "ar"; }
  function say(kind, extra) {
    out.className = "cf-msg" + (kind === "ok" ? "" : " err");
    out.textContent = out.getAttribute("data-" + kind + "-" + lang()) || "";
    if (extra) out.appendChild(extra);
  }
  function mailtoLink(d) {
    var a = document.querySelector('a[href^="mailto:"]'); if (!a) return null;
    var l = document.createElement("a");
    l.href = a.getAttribute("href").split("?")[0] + "?subject=" + encodeURIComponent("WHSTO — " + d.name) + "&body=" + encodeURIComponent(d.message + "\n\n" + d.name + " <" + d.email + ">");
    l.textContent = lang() === "en" ? " Send by e-mail instead" : " أرسلها عبر البريد بدلاً من ذلك"; return l;
  }
  f.addEventListener("submit", function (e) {
    e.preventDefault();
    var el = f.elements, d = { name: el["name"].value.trim(), email: el["email"].value.trim(), message: el["message"].value.trim(), website: el["website"].value };
    if (!d.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) || d.message.length < 5) { say("err"); return; }
    var btn = f.querySelector("button[type=submit]"); btn.disabled = true;
    fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok && j && j.ok, status: r.status }; }, function () { return { ok: false, status: r.status }; }); })
      .then(function (r) { if (r.ok) { f.reset(); say("ok"); } else say("err", r.status === 404 || r.status === 405 ? mailtoLink(d) : null); })
      .catch(function () { say("err", mailtoLink(d)); })
      .then(function () { btn.disabled = false; });
  });
})();
