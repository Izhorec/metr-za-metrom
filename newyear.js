/* Новый год «Метр за метром»: тема с 1 декабря по 14 января (по Москве). Принудительно: ?ny=1 / ?ny=0, без снега: ?snow=0 */
(function () {
  "use strict";
  var root = document.documentElement, params, on = false;
  try {
    params = new URLSearchParams(location.search);
    var q = params.get("ny");
    if (q === "1") on = true;
    else if (q !== "0") {
      var m = "", d = 0;
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", month: "2-digit", day: "2-digit" }).formatToParts(new Date())
        .forEach(function (p) { if (p.type === "month") m = p.value; if (p.type === "day") d = +p.value; });
      on = m === "12" || (m === "01" && d <= 14);
    }
  } catch (e) { on = false; }
  if (!on || root.classList.contains("halloween")) return;   // на Хеллоуин (halloween.js) тема не включается
  root.classList.add("newyear");
  var css = document.createElement("link");
  css.rel = "stylesheet"; css.href = "newyear.css?v=20261205a";
  document.head.appendChild(css);

  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (reduce) root.classList.add("ny-still");

  var CAP = '<svg class="ny-cap" viewBox="0 18 702 218" aria-hidden="true" focusable="false"><path d="M 100 22 C 104 22 109 26 114 33 C 121 42 129 47 137 51 C 141 53 140 57 136 56 C 133 55 131 58 128 58 C 125 58 123 61 120 60 C 116 59 115 63 111 62 C 108 61 106 63 104 62 L 100 64.5 L 96 62 C 94 63 92 61 89 62 C 85 63 84 59 80 60 C 77 61 75 58 72 58 C 69 58 67 55 64 56 C 60 57 59 53 63 51 C 71 47 79 42 86 33 C 91 26 96 22 100 22 Z" fill="#fff" stroke="#BCD3E0" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  function decorate() {
    var top = document.querySelector(".top");
    if (top && !top.querySelector(".ny-garland")) {
      var g = document.createElement("div");
      g.className = "ny-garland"; g.setAttribute("aria-hidden", "true");
      g.innerHTML = "<i></i><i></i>";
      top.insertBefore(g, top.firstChild);
    }
    var brand = document.querySelector(".top .brand");
    if (brand && !brand.querySelector(".ny-cap")) brand.insertAdjacentHTML("beforeend", CAP);
    var ic = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
    if (ic) ic.href = "logo/newyear/metr-za-metrom-newyear-icon.svg";
    if (!reduce && !(params && params.get("snow") === "0")) snow();
  }

  /* Лёгкий снегопад: один canvas поверх карты, pointer-events:none, ~30 к/с, пауза в фоне, сам снижает нагрузку на слабых устройствах */
  function snow() {
    var cv = document.createElement("canvas");
    cv.className = "ny-snow"; cv.setAttribute("aria-hidden", "true");
    document.body.appendChild(cv);
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    var W = 0, H = 0, dpr = 1, flakes = [], raf = 0, last = 0, acc = 0, slow = 0, frames = 0, stopped = false;
    function target() { return Math.round(Math.min(70, Math.max(24, (W * H) / 16000))); }
    function mk(initial) {
      var r = 1 + Math.random() * 2.3;
      return { x: Math.random() * W, y: initial ? Math.random() * H : -6, r: r, vy: 16 + r * 9 + Math.random() * 10, ph: Math.random() * 6.28, sw: 8 + Math.random() * 14, a: 0.55 + Math.random() * 0.4 };
    }
    function resize() {
      W = window.innerWidth; H = window.innerHeight; dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = target(); while (flakes.length < n) flakes.push(mk(true)); flakes.length = Math.min(flakes.length, n);
    }
    function frame(t) {
      raf = requestAnimationFrame(frame);
      var dt = t - last; last = t;
      if (dt > 250) dt = 33;
      acc += dt; if (acc < 30) return;              // ~30 к/с
      var s = acc / 1000; acc = 0;
      // адаптация: если кадр стабильно тяжёлый — вдвое меньше снежинок, потом выключаем
      frames++; if (s > 0.045) slow++;
      if (frames >= 90) {
        if (slow > 45) { if (flakes.length > 14) { flakes.length = Math.round(flakes.length / 2); } else { stop(); return; } }
        frames = 0; slow = 0;
      }
      ctx.clearRect(0, 0, W, H);
      var dark = root.classList.contains("dark");
      ctx.lineWidth = 1;
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.vy * s; f.ph += s * 0.9;
        var x = f.x + Math.sin(f.ph) * f.sw;
        if (f.y > H + 6) { flakes[i] = f = mk(false); x = f.x; }
        ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.2832);
        ctx.fillStyle = "rgba(255,255,255," + f.a + ")"; ctx.fill();
        if (!dark) { ctx.strokeStyle = "rgba(96,130,150,.38)"; ctx.stroke(); }
      }
    }
    function start() { if (stopped || raf) return; last = performance.now(); raf = requestAnimationFrame(frame); }
    function pause() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    function stop() { stopped = true; pause(); cv.parentNode && cv.parentNode.removeChild(cv); }
    document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); else start(); });
    var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(resize, 150); });
    resize(); start();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", decorate); else decorate();
})();
