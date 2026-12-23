/* Account deletion form (/apps/<app>/delete-account/). Everything is decided by the app's own API:
   the right password deletes at once; without it the request waits until the owner is verified. */
(function () {
  "use strict";
  var D = document, box = D.getElementById("del"); if (!box) return;
  var api = box.getAttribute("data-api") + "/v1/deletion-requests", mail = box.getAttribute("data-mail"), ref = "";
  var f = D.getElementById("del-f"), c = D.getElementById("del-c"), r = D.getElementById("del-r"), out = D.getElementById("del-out"), rout = D.getElementById("del-rout");
  var msg = function (k) { return box.getAttribute("data-" + k.replace(/_/g, "-")) || box.getAttribute("data-network"); };
  // parts: strings, or {ref} / {mail} — always added as text, never as markup
  function say(el, bad, parts) {
    el.className = "cf-msg" + (bad ? " err" : ""); el.textContent = "";
    parts.forEach(function (p) {
      if (typeof p === "string") { el.appendChild(D.createTextNode(p + " ")); return; }
      var n = D.createElement(p.mail ? "a" : "b"); n.dir = "ltr"; n.textContent = p.mail || p.ref;
      if (p.mail) n.href = "mailto:" + p.mail + "?subject=" + encodeURIComponent(msg("mail_subject") + (ref ? " " + ref : ""));
      el.appendChild(n); el.appendChild(D.createTextNode(" "));
    });
  }
  function call(el, form, method, path, body) {
    var btn = form.querySelector("button"); btn.disabled = true; say(el, false, [msg("sending")]);
    var slow = setTimeout(function () { say(el, false, [msg("waking")]); }, 6000), stop = window.AbortController ? new AbortController() : null, end = setTimeout(function () { if (stop) stop.abort(); }, 100000);
    return fetch(api + path, { method: method, mode: "cors", credentials: "omit", cache: "no-store", signal: stop ? stop.signal : undefined, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (q) { return q.json().then(function (j) { if (!q.ok) throw { code: j && typeof j.error === "string" ? j.error : "network" }; return j; }); })
      .catch(function (e) { var k = e && e.code ? e.code : "network", known = box.hasAttribute("data-" + k.replace(/_/g, "-")); say(el, true, known && k !== "network" ? [msg(k)] : [msg("network"), { mail: mail }]); return null; })
      .then(function (j) { clearTimeout(slow); clearTimeout(end); btn.disabled = false; return j; });
  }
  function done(j) { f.reset(); f.hidden = true; c.hidden = true; say(out, false, [msg("done"), { ref: j.ref }]); }
  f.addEventListener("submit", function (e) {
    e.preventDefault(); var el = f.elements, email = el.email.value.trim(), ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    el.email.setAttribute("aria-invalid", ok ? "false" : "true"); if (!ok) { say(out, true, [msg("badmail")]); el.email.focus(); return; }
    if (!el.confirm.checked) { say(out, true, [msg("consent")]); el.confirm.focus(); return; }
    var body = { email: email, confirm: true, lang: box.getAttribute("data-lang") }; if (el.password.value) body.password = el.password.value;
    call(out, f, "POST", "", body).then(function (j) {
      el.password.value = ""; if (!j) return; ref = j.ref;
      if (j.status === "completed") { done(j); return; }
      f.hidden = true; c.hidden = !j.codeSent;
      say(out, false, j.codeSent ? [msg("pending"), { ref: j.ref }, msg("code_sent")] : [msg("pending"), { ref: j.ref }, msg("verify"), { mail: mail }]);
      if (j.codeSent) c.elements.code.focus();
    });
  });
  c.addEventListener("submit", function (e) {
    e.preventDefault(); var code = c.elements.code.value.trim(); if (!code) { c.elements.code.focus(); return; }
    call(out, c, "POST", "/" + encodeURIComponent(ref) + "/confirm", { code: code }).then(function (j) { if (j && j.status === "completed") done({ ref: j.ref || ref }); });
  });
  r.addEventListener("submit", function (e) {
    e.preventDefault(); var v = r.elements.ref.value.trim().toUpperCase(); if (!/^[A-Z0-9]{6,20}$/.test(v)) { say(rout, true, [msg("not_found")]); return; }
    call(rout, r, "GET", "/" + v).then(function (j) { if (j) say(rout, false, [msg("st_" + j.status)].concat(j.status === "rejected" && j.reason ? [String(j.reason)] : [])); });
  });
})();
