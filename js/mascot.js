/* WHSTO AI, the character on the home page. Everything below is an addition: without it the page shows a still picture
   and the same links. The 3D code (assets/mascot/mascot.js) loads after the page is ready.
   One character moves between places reserved for it in the layout ([data-mascot]), so it never covers content. */
(function () {
  "use strict";
  var d = document, w = window, html = d.documentElement;
  var stage = d.querySelector('[data-mascot="orbit"]');
  if (!stage || !w.IntersectionObserver || !w.ResizeObserver) return;
  html.classList.add("has-mascot");
  var slots = [].slice.call(d.querySelectorAll("[data-mascot]")), cards = [].slice.call(stage.querySelectorAll(".mcard"));
  var forced = /[?&]mascot=(3d|image)\b/.exec(location.search), mascot = null, active = stage, sleepT = 0;

  function say(slot, text) {
    var b = slot.querySelector(".mbubble"); if (!b) return;
    b.textContent = text; b.classList.remove("on"); void b.offsetWidth; b.classList.add("on");
  }
  function awake() {
    if (!mascot) return;
    if (mascot.state === "sleep") mascot.set("idle");
    clearTimeout(sleepT); sleepT = setTimeout(function () { if (mascot && mascot.state === "idle") mascot.set("sleep"); }, 45000);
  }

  function start(lib) {
    return lib.createMascot(stage, {
      assets: stage.getAttribute("data-assets"), view: "orbit", pedestal: true, cards: cards, follow: true, mode: forced ? forced[1] : "auto",
      onCard: function (i) {
        if (i === null) return say(stage, stage.querySelector(".mbubble").getAttribute("data-say"));
        say(stage, cards[i].getAttribute("data-say"));
      }
    }).then(function (m) {
      mascot = m; if (m.mode === "3d" && w.WHSTO && w.WHSTO.fxStop) w.WHSTO.fxStop();
      if (m.mode === "image") cards.forEach(function (c) {
        var tell = function () { say(stage, c.getAttribute("data-say")); m.set("present"); };
        c.addEventListener("pointerenter", tell); c.addEventListener("focus", tell);
      });
      m.set("wave"); awake(); follow();
      ["pointerdown", "keydown", "scroll", "pointermove"].forEach(function (e) { w.addEventListener(e, awake, { passive: true }); });
    });
  }

  /* ---------- from place to place ---------- */
  var seen = new Map();
  function follow() {
    var io = new IntersectionObserver(function (list) {
      list.forEach(function (e) { seen.set(e.target, e.intersectionRatio); });
      var best = null; slots.forEach(function (s) { var r = seen.get(s) || 0; if (r > 0.45 && (!best || r > (seen.get(best) || 0))) best = s; });
      if (!best || best === active || (seen.get(active) || 0) > 0.45) return;
      active = best; mascot.moveTo(best, best.getAttribute("data-mascot"));
      var b = best.querySelector(".mbubble"); if (b) say(best, b.getAttribute("data-say"));
      if (best !== stage) setTimeout(function () { if (active === best) mascot.set(best.getAttribute("data-act") || "present"); }, 1800);
    }, { threshold: [0, 0.25, 0.46, 0.7, 1] });
    slots.forEach(function (s) { io.observe(s); });
    // In the apps section it introduces each product once; pointing at a card makes it talk about that one.
    var head = d.querySelector(".mslot-apps"), tour = [].slice.call(d.querySelectorAll("[data-mascot-tour] [data-say]")), step = 0, mine = false;
    function show(c) { tour.forEach(function (o) { o.toggleAttribute("data-introduced", o === c); }); if (c) say(head, c.getAttribute("data-say")); }
    function next() {
      if (mine || active !== head || d.hidden) return;
      if (step >= tour.length) { clearInterval(timer); show(null); say(head, head.querySelector(".mbubble").getAttribute("data-say")); return; }
      show(tour[step++]); if (mascot.state === "idle") mascot.set("present");
    }
    var still = w.WHSTO && w.WHSTO.reduced, timer = head && !still ? setInterval(next, 3200) : 0;
    if (head) tour.forEach(function (c) {
      var tell = function () { mine = true; if (active === head) { show(c); if (mascot.state === "idle") mascot.set("present"); } };
      var done = function () { mine = false; show(null); };
      c.addEventListener("pointerenter", tell); c.addEventListener("focus", tell);
      c.addEventListener("pointerleave", done); c.addEventListener("blur", done);
    });
    var wait = false;
    w.addEventListener("scroll", function () {
      if (wait) return; wait = true;
      requestAnimationFrame(function () { wait = false; if (active === stage) mascot.dolly(Math.max(0, (w.scrollY || 0) / innerHeight - 0.05) * 0.9); });
    }, { passive: true });
  }

  slots.forEach(function (s) {
    var tap = s.querySelector(".mtap"), n = 0;
    if (tap) tap.addEventListener("click", function () { if (mascot && active === s) mascot.set(["thumbsUp", "excited", "wave"][n++ % 3]); });
  });

  function load() { import(stage.getAttribute("data-src")).then(start).catch(function () { html.classList.remove("has-mascot"); }); }
  function soon() { (w.requestIdleCallback || setTimeout)(load, { timeout: 1500 }); }
  if (d.readyState === "complete") soon(); else w.addEventListener("load", soon);
})();
