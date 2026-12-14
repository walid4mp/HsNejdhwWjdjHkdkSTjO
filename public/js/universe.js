/* WHSTO App Universe — upgrades the list of app worlds (fully readable without JS) into an accessible tab
   interface: one world on stage at a time with a cinematic swap, ARIA tabs pattern, arrow/Home/End keys
   (RTL-aware), deep links (#w-<id>) kept in sync, and the stage colours following the active app. */
(function () {
  "use strict";
  var uni = document.querySelector("[data-uni]");
  if (!uni) return;
  var list = uni.querySelector(".uni-nav ul"), tabs = [].slice.call(uni.querySelectorAll(".uni-tab")), worlds = [].slice.call(uni.querySelectorAll(".world"));
  if (!list || tabs.length < 2 || tabs.length !== worlds.length) return;
  var rtl = document.documentElement.dir === "rtl";

  list.setAttribute("role", "tablist");
  list.setAttribute("aria-orientation", "horizontal");
  tabs.forEach(function (t, i) {
    t.parentNode.setAttribute("role", "presentation");
    t.setAttribute("role", "tab");
    t.setAttribute("aria-controls", worlds[i].id);
    t.setAttribute("aria-selected", "false");
    t.tabIndex = -1;
    worlds[i].setAttribute("role", "tabpanel");
    worlds[i].setAttribute("aria-labelledby", t.id);
    worlds[i].tabIndex = 0;
  });
  uni.classList.add("is-live");

  var cur = -1;
  function vertical() { return getComputedStyle(list).flexDirection === "column"; }
  function select(i, opts) {
    opts = opts || {};
    if (i === cur || i < 0 || i >= tabs.length) return;
    var prev = cur; cur = i;
    tabs.forEach(function (t, k) { var on = k === i; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; });
    worlds.forEach(function (wd, k) { wd.classList.toggle("is-on", k === i); });
    // the "camera" opens the new world from the side of the tab that was chosen
    var wr = worlds[i], tr = tabs[i].getBoundingClientRect(), r = wr.getBoundingClientRect();
    if (prev >= 0 && r.width) {
      var ox = Math.max(0, Math.min(100, (tr.left + tr.width / 2 - r.left) / r.width * 100));
      var oy = Math.max(0, Math.min(100, (tr.top + tr.height / 2 - r.top) / r.height * 100));
      wr.style.setProperty("--ox", ox.toFixed(1) + "%");
      wr.style.setProperty("--oy", oy.toFixed(1) + "%");
    }
    var cs = getComputedStyle(tabs[i]);
    uni.style.setProperty("--c1", cs.getPropertyValue("--c1"));
    uni.style.setProperty("--c2", cs.getPropertyValue("--c2"));
    if (opts.focus) tabs[i].focus();
    if (!opts.silent) {
      try { history.replaceState(null, "", "#" + worlds[i].id); } catch (e) {}
      tabs[i].scrollIntoView({ block: "nearest", inline: "nearest" });
      var top = wr.getBoundingClientRect().top;
      if (!vertical() && (top < 0 || top > innerHeight * .6)) wr.scrollIntoView({ block: "start", behavior: (window.WHSTO && WHSTO.reduced) ? "auto" : "smooth" });
      if (window.WHSTO && WHSTO.track) WHSTO.track("world", { a: tabs[i].getAttribute("data-app") });
    }
  }
  function fromHash() {
    var id = decodeURIComponent((location.hash || "").slice(1));
    for (var i = 0; i < worlds.length; i++) if (worlds[i].id === id) return i;
    return -1;
  }

  list.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest(".uni-tab");
    if (!t) return;
    e.preventDefault();
    select(tabs.indexOf(t));
  });
  list.addEventListener("keydown", function (e) {
    var i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    var v = vertical(), n = tabs.length, to = -1;
    var next = v ? "ArrowDown" : (rtl ? "ArrowLeft" : "ArrowRight"), prev = v ? "ArrowUp" : (rtl ? "ArrowRight" : "ArrowLeft");
    if (e.key === next) to = (i + 1) % n;
    else if (e.key === prev) to = (i - 1 + n) % n;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = n - 1;
    if (to < 0) return;
    e.preventDefault();
    select(to, { focus: true });
  });
  window.addEventListener("hashchange", function () { var i = fromHash(); if (i >= 0) select(i, { silent: true }); });
  var mqv = window.matchMedia && window.matchMedia("(min-width: 1000px)");
  function orient() { list.setAttribute("aria-orientation", vertical() ? "vertical" : "horizontal"); }
  if (mqv && mqv.addEventListener) mqv.addEventListener("change", orient);
  orient();

  var start = fromHash();
  select(start >= 0 ? start : 0, { silent: true });
  if (start >= 0) requestAnimationFrame(function () { uni.scrollIntoView({ block: "start" }); });
})();
