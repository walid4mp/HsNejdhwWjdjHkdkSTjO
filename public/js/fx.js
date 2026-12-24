/* WHSTO hero light field — 2D canvas: drifting particles, a soft constellation and gold/blue/purple light trails.
   Tier-aware (high: full, mid: lighter, low / reduced motion: off), pauses when off-screen or the tab is hidden,
   caps device-pixel-ratio, and never blocks content (the canvas is decorative and aria-hidden by its parent). */
(function () {
  "use strict";
  var W = window, cv = document.getElementById("fx");
  if (!cv || !cv.getContext) return;
  var tier = (W.WHSTO && W.WHSTO.tier) || "mid";
  if (tier === "low" || (W.WHSTO && W.WHSTO.reduced)) return;
  var ctx = cv.getContext("2d", { alpha: true });
  if (!ctx) return;

  var HIGH = tier === "high";
  var N = HIGH ? 90 : 42, TRAILS = HIGH ? 5 : 2, LINK = HIGH ? 120 : 0;
  var DPR = Math.min(W.devicePixelRatio || 1, HIGH ? 2 : 1.5);
  var COLORS = [[112, 41, 217], [22, 123, 250], [217, 172, 69], [160, 190, 255]];
  var w = 0, h = 0, parts = [], trails = [], mouse = { x: -1e4, y: -1e4 }, running = false, visible = true, raf = 0, last = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function resize() {
    var r = cv.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  function particle() {
    var c = COLORS[(Math.random() * (Math.random() < .15 ? 4 : 3)) | 0];
    return { x: rnd(0, w), y: rnd(0, h), z: rnd(.3, 1), vx: rnd(-.12, .12), vy: rnd(-.22, -.04), r: rnd(.6, 2.1), c: c, tw: rnd(0, 6.28) };
  }
  function trail() {
    // a light streak travelling along a gentle cubic curve across the stage
    var fromLeft = Math.random() < .5, y0 = rnd(h * .15, h * .85);
    var c = COLORS[(Math.random() * 3) | 0];
    return {
      p0: [fromLeft ? -80 : w + 80, y0], p1: [rnd(w * .2, w * .45), rnd(0, h)], p2: [rnd(w * .55, w * .8), rnd(0, h)], p3: [fromLeft ? w + 80 : -80, rnd(h * .1, h * .9)],
      t: 0, sp: rnd(.0012, .0026) * (HIGH ? 1 : .8), len: rnd(.08, .16), c: c, wdt: rnd(1, 2.4), wait: rnd(0, 240)
    };
  }
  function bez(tr, t) {
    var u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * tr.p0[0] + b * tr.p1[0] + c * tr.p2[0] + d * tr.p3[0], a * tr.p0[1] + b * tr.p1[1] + c * tr.p2[1] + d * tr.p3[1]];
  }
  function init() {
    resize();
    parts = []; trails = [];
    for (var i = 0; i < N; i++) parts.push(particle());
    for (var k = 0; k < TRAILS; k++) trails.push(trail());
  }

  function frame(ts) {
    raf = 0;
    if (!running) return;
    var dt = Math.min(48, ts - (last || ts)) / 16.67; last = ts;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";

    // particles
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
      if (d2 < 22500) { var f = (1 - d2 / 22500) * .6; p.x += dx / 150 * f * dt; p.y += dy / 150 * f * dt; }
      p.x += p.vx * p.z * dt; p.y += p.vy * p.z * dt; p.tw += .03 * dt;
      if (p.y < -10) { p.y = h + 10; p.x = rnd(0, w); }
      if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;
      var al = (.35 + .45 * Math.sin(p.tw)) * p.z;
      ctx.fillStyle = "rgba(" + p.c[0] + "," + p.c[1] + "," + p.c[2] + "," + al.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.z, 0, 6.2832); ctx.fill();
    }
    // constellation lines (high tier only)
    if (LINK) {
      ctx.lineWidth = .6;
      for (var a = 0; a < parts.length; a++) for (var b = a + 1; b < parts.length; b++) {
        var x = parts[a].x - parts[b].x, y = parts[a].y - parts[b].y, dd = x * x + y * y;
        if (dd < LINK * LINK) {
          ctx.strokeStyle = "rgba(120,150,255," + ((1 - Math.sqrt(dd) / LINK) * .14).toFixed(3) + ")";
          ctx.beginPath(); ctx.moveTo(parts[a].x, parts[a].y); ctx.lineTo(parts[b].x, parts[b].y); ctx.stroke();
        }
      }
    }
    // light trails
    ctx.lineCap = "round";
    for (var t = 0; t < trails.length; t++) {
      var tr = trails[t];
      if (tr.wait > 0) { tr.wait -= dt; continue; }
      tr.t += tr.sp * dt;
      if (tr.t > 1 + tr.len) { trails[t] = trail(); continue; }
      var seg = 14, head = Math.min(tr.t, 1), tail = Math.max(0, tr.t - tr.len), prev = bez(tr, tail);
      for (var s = 1; s <= seg; s++) {
        var tt = tail + (head - tail) * s / seg, pt = bez(tr, tt), k2 = s / seg;
        ctx.strokeStyle = "rgba(" + tr.c[0] + "," + tr.c[1] + "," + tr.c[2] + "," + (k2 * .55).toFixed(3) + ")";
        ctx.lineWidth = tr.wdt * (0.3 + k2);
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(pt[0], pt[1]); ctx.stroke();
        prev = pt;
      }
      if (tr.t <= 1) {
        var g = ctx.createRadialGradient(prev[0], prev[1], 0, prev[0], prev[1], 14);
        g.addColorStop(0, "rgba(255,255,255,.65)"); g.addColorStop(1, "rgba(" + tr.c.join(",") + ",0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(prev[0], prev[1], 14, 0, 6.2832); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = "source-over";
    raf = requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

  // The 3D character brings its own particles; two moving canvases would only cost battery.
  if (W.WHSTO) W.WHSTO.fxStop = function () { stop(); start = function () {}; cv.classList.remove("on"); };

  init();
  cv.classList.add("on");
  var rt = 0;
  W.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { var ow = w; resize(); if (Math.abs(ow - w) > 120) init(); }, 150); }, { passive: true });
  var host = cv.closest(".hero") || cv.parentNode;
  if (HIGH) {
    host.addEventListener("pointermove", function (e) { var r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; }, { passive: true });
    host.addEventListener("pointerleave", function () { mouse.x = mouse.y = -1e4; });
  }
  if ("IntersectionObserver" in W) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) start(); else stop(); }, { threshold: 0 }).observe(cv);
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });
  start();
})();
