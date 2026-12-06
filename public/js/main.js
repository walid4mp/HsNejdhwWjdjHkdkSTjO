/* WHSTO site behaviour: language switch, mobile menu, modals, reveal-on-scroll.
   All content (contact links, social icons, stats, apps, news) is rendered by the server from the published content,
   so there is nothing to configure here. */
(function () {
  var de = document.documentElement;
  function setLang(l) {
    if (l !== "ar" && l !== "en") l = "ar";
    de.lang = l; de.dir = l === "ar" ? "rtl" : "ltr";
    try { localStorage.setItem("whsto_lang", l); } catch (e) {}
    document.querySelectorAll(".lang button").forEach(function (b) { b.classList.toggle("on", b.dataset.l === l); });
    var t = document.querySelector("title[data-ar]");
    if (t) document.title = t.getAttribute("data-" + l) || document.title;
  }
  var saved = null;
  try { saved = localStorage.getItem("whsto_lang"); } catch (e) {}
  setLang(saved === "en" ? "en" : "ar");

  function closeModal(md) { md.classList.remove("on"); var v = md.querySelector("video"); if (v) v.pause(); }
  document.addEventListener("click", function (e) {
    var b = e.target.closest(".lang button"); if (b) setLang(b.dataset.l);
    var nav = document.querySelector(".nav");
    if (nav) {
      if (e.target.closest(".burger")) nav.classList.toggle("on");
      if (e.target.closest(".nav a")) nav.classList.remove("on");
    }
    var m = e.target.closest("[data-modal]");
    if (m) {
      var el = document.getElementById(m.dataset.modal);
      if (el) { el.classList.add("on"); var v = el.querySelector("video"); if (v) { v.currentTime = 0; var p = v.play(); if (p && p.catch) p.catch(function () {}); } }
    }
    if (e.target.closest(".mod button") || (e.target.classList && e.target.classList.contains("mod"))) closeModal(e.target.closest(".mod") || e.target);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") document.querySelectorAll(".mod.on").forEach(closeModal); });

  var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
    es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("on"); io.unobserve(x.target); } });
  }, { threshold: 0.12 }) : null;
  document.querySelectorAll(".rv").forEach(function (el) { if (io) io.observe(el); else el.classList.add("on"); });
})();
