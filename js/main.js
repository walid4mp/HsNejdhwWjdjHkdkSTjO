/* WHSTO portal — core behaviour (no dependencies, progressive enhancement: every page works without it).
   · device tier (high / mid / low) → html[data-tier], read by CSS and fx.js
   · glass header on scroll · mobile menu (<dialog>) · saved language preference
   · "portal" transition on [data-portal] links · video modal · pointer/scroll parallax · reveal fallback */
(function () {
  "use strict";
  var d = document, html = d.documentElement, w = window;
  var mq = function (q) { return w.matchMedia && w.matchMedia(q).matches; };
  var reduced = mq("(prefers-reduced-motion: reduce)");

  /* ---------- device tier ---------- */
  var tier = (function () {
    if (reduced) return "low";
    var n = navigator, c = n.connection || {}, mem = n.deviceMemory || 4, cpu = n.hardwareConcurrency || 4;
    if (c.saveData || /(^|-)2g$/.test(c.effectiveType || "")) return "low";
    if (mem <= 2 || cpu <= 2) return "low";
    var coarse = mq("(pointer: coarse)");
    if (mem >= 8 && cpu >= 8 && !coarse) return "high";
    if (!coarse && cpu >= 6 && mem >= 4) return "high";
    return "mid";
  })();
  try { var forced = sessionStorage.getItem("whsto-tier"); if (/^(high|mid|low)$/.test(forced || "")) tier = forced; } catch (e) {}
  html.setAttribute("data-tier", tier);
  w.WHSTO = w.WHSTO || {};
  w.WHSTO.tier = tier;
  w.WHSTO.reduced = reduced;

  /* ---------- saved language preference ---------- */
  var KEY = "whsto-lang", lang = html.lang;
  function alt(l) {
    var el = d.querySelector('link[rel="alternate"][hreflang="' + l + '"]');
    if (!el) return null;
    try { var u = new URL(el.href, location.href); return u.pathname + location.search + location.hash; } catch (e) { return null; }
  }
  try {
    var pref = localStorage.getItem(KEY);
    var fromOutside = !d.referrer || d.referrer.indexOf(location.origin) !== 0;
    if (pref && pref !== lang && /^(ar|en|fr)$/.test(pref) && fromOutside && !/^\/preview/.test(location.pathname)) {
      var to = alt(pref);
      if (to && to !== location.pathname) { location.replace(to); return; }
    }
  } catch (e) {}
  d.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-lang]");
    if (a) try { localStorage.setItem(KEY, a.getAttribute("data-lang")); } catch (err) {}
  });

  /* ---------- header glass on scroll ---------- */
  var hdr = d.getElementById("hdr"), ticking = false;
  function onScroll() {
    ticking = false;
    var y = w.scrollY || 0;
    if (hdr) hdr.classList.toggle("is-scrolled", y > 8);
    if (heroBg && y < innerHeight * 1.2) heroBg.style.translate = "0 " + (y * 0.35).toFixed(1) + "px";
  }
  var heroBg = tier !== "low" ? d.querySelector(".hero-bg") : null;
  w.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---------- mobile menu ---------- */
  var burger = d.querySelector(".burger"), menu = d.getElementById("mnav");
  if (burger && menu && typeof menu.showModal === "function") {
    var items = menu.querySelectorAll("li");
    for (var i = 0; i < items.length; i++) items[i].style.setProperty("--k", i);
    var open = function () { menu.showModal(); burger.setAttribute("aria-expanded", "true"); d.body.style.overflow = "hidden"; };
    var close = function () { if (menu.open) menu.close(); };
    burger.addEventListener("click", open);
    menu.addEventListener("close", function () { burger.setAttribute("aria-expanded", "false"); d.body.style.overflow = ""; burger.focus(); });
    menu.addEventListener("click", function (e) {
      if (e.target === menu || (e.target.closest && e.target.closest(".mnav-x"))) close();
      else if (e.target.closest && e.target.closest("a")) setTimeout(close, 0);
    });
    w.matchMedia("(min-width: 1081px)").addEventListener && w.matchMedia("(min-width: 1081px)").addEventListener("change", function (m) { if (m.matches) close(); });
  } else if (burger && menu) {
    // very old browsers without <dialog>: plain toggle
    burger.addEventListener("click", function () { var o = menu.hasAttribute("open"); if (o) menu.removeAttribute("open"); else menu.setAttribute("open", ""); burger.setAttribute("aria-expanded", String(!o)); });
  }

  /* ---------- video modal ---------- */
  d.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-modal]");
    if (b) {
      var m = d.getElementById(b.getAttribute("data-modal"));
      if (m && m.showModal) { m.showModal(); var v = m.querySelector("video"); if (v) v.play().catch(function () {}); }
      return;
    }
    var x = e.target.closest && e.target.closest(".vmod-x");
    var dlg = x ? x.closest("dialog") : (e.target.tagName === "DIALOG" && e.target.classList.contains("vmod") ? e.target : null);
    if (dlg) dlg.close();
  });
  var vms = d.querySelectorAll(".vmod");
  for (var j = 0; j < vms.length; j++) vms[j].addEventListener("close", function () { var v = this.querySelector("video"); if (v) v.pause(); });

  /* ---------- portal transition ---------- */
  var crossDocVT = !!(w.CSS && CSS.supports && CSS.supports("view-transition-name: none")) && "onpagereveal" in w;
  d.addEventListener("click", function (e) {
    if (reduced || tier === "low" || crossDocVT) return; // native cross-document view transitions take over where available
    var a = e.target.closest && e.target.closest("a[data-portal]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank") return;
    var u; try { u = new URL(a.href); } catch (err) { return; }
    if (u.origin !== location.origin || (u.pathname === location.pathname && u.hash)) return;
    e.preventDefault();
    var cs = getComputedStyle(a), p = d.createElement("div");
    p.className = "portal";
    p.setAttribute("aria-hidden", "true");
    p.style.setProperty("--px", (e.clientX || innerWidth / 2) + "px");
    p.style.setProperty("--py", (e.clientY || innerHeight / 2) + "px");
    var c1 = cs.getPropertyValue("--c1").trim(), c2 = cs.getPropertyValue("--c2").trim();
    if (c1) p.style.setProperty("--c1", c1);
    if (c2) p.style.setProperty("--c2", c2);
    d.body.appendChild(p);
    setTimeout(function () { location.href = u.href; }, 380);
  });
  w.addEventListener("pageshow", function (e) { if (e.persisted) { var p = d.querySelectorAll(".portal"); for (var k = 0; k < p.length; k++) p[k].remove(); } });

  /* ---------- pointer parallax (hero, app worlds) — high tier only ---------- */
  if (tier === "high") {
    var hero = d.querySelector(".hero, .ahero");
    if (hero) {
      var layers = hero.querySelectorAll(".aur, .stage, .ahero-visual");
      var tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
      var step = function () {
        cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
        for (var n = 0; n < layers.length; n++) {
          var depth = layers[n].classList.contains("stage") || layers[n].classList.contains("ahero-visual") ? -10 : 18 + n * 6;
          layers[n].style.translate = (cx * depth).toFixed(2) + "px " + (cy * depth).toFixed(2) + "px";
        }
        raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.001 ? requestAnimationFrame(step) : 0;
      };
      hero.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        var r = hero.getBoundingClientRect();
        tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5;
        if (!raf) raf = requestAnimationFrame(step);
      });
      hero.addEventListener("pointerleave", function () { tx = ty = 0; if (!raf) raf = requestAnimationFrame(step); });
    }
  }

  /* ---------- scroll reveal fallback (browsers without scroll-driven animations) ---------- */
  var nativeReveal = w.CSS && CSS.supports && CSS.supports("animation-timeline: view()");
  if (!nativeReveal && !reduced && "IntersectionObserver" in w) {
    var rv = d.querySelectorAll(".rv");
    if (rv.length) {
      html.classList.add("io");
      var io = new IntersectionObserver(function (es) {
        for (var q = 0; q < es.length; q++) if (es[q].isIntersecting) { es[q].target.classList.add("in"); io.unobserve(es[q].target); }
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
      for (var r = 0; r < rv.length; r++) {
        // anything already on screen shows at once (no flash of hidden content)
        if (rv[r].getBoundingClientRect().top < innerHeight) rv[r].classList.add("in");
        io.observe(rv[r]);
      }
    }
  }
})();
