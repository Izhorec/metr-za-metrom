/* =========================================================
   Адвент-календарь «Метр за метром»: лучший проект района
   - Данные: data/advent.json (25 окошек: 24 района + окошко 25 «Финал» 30 декабря; 31 декабря — отдельный пост, не окошко)
   - Окошко открывается в 11:00 МСК своего дня. Для проверки: ?advent_date=2026-12-10[&advent_hour=11]
   - Ссылки в Mini App: ?adv=7 · ?adv=today · ?adv=grid · Telegram startapp=adv-7 / adv-today / adv
   - В Telegram с бэкендом: отметки об открытых окошках (для розыгрыша) и подписка «Напоминать»
     хранятся на Worker (POST /api/advent). В браузере — только локально.
   ========================================================= */
window.Advent = (function () {
  "use strict";
  const CFG = window.APP_CONFIG;
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = !!(tg && tg.initData);
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const KEY = "mzm-advent";
  const params = new URLSearchParams(location.search);
  // Проверка: ?advent_date=2026-12-06 [&advent_hour=11] или одним параметром ?advent_date=2026-12-06T11:00 (московское время)
  const ovMatch = /^(\d{4}-\d{2}-\d{2})(?:T(\d{1,2})(?::\d{2})?)?$/.exec(params.get("advent_date") || "");
  const dateOverride = ovMatch ? ovMatch[1] : null;
  const hourOverride = ovMatch && ovMatch[2] != null ? +ovMatch[2] : (/^\d{1,2}$/.test(params.get("advent_hour") || "") ? +params.get("advent_hour") : null);

  let data = null, skew = 0, store = { opened: {}, remind: false };   // skew — расхождение часов клиента и сервера (мс), из serverNow ответа воркера
  try { store = Object.assign(store, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
  const track = (g, p) => { try { window.Analytics && window.Analytics.goal(g, p); } catch (e) {} };
  const toast = (m) => window.__app && window.__app.toast(m);
  const haptic = (t) => { try { inTelegram && tg.HapticFeedback.impactOccurred(t || "light"); } catch (e) {} };
  const live = () => inTelegram && !!CFG.followEndpoint;
  function openTg(url) { if (inTelegram && /^https:\/\/t\.me\//.test(url)) tg.openTelegramLink(url); else window.open(url, "_blank", "noopener"); }

  /* ---------- Московское время ---------- */
  function pad2(n) { return String(n).padStart(2, "0"); }
  function mskNow() {
    if (dateOverride) return { date: dateOverride, hour: hourOverride == null ? 12 : hourOverride };
    const o = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(Date.now() + skew)).forEach((x) => { o[x.type] = x.value; });
    return { date: `${o.year}-${o.month}-${o.day}`, hour: +o.hour };
  }
  function nowMs() {
    if (dateOverride) {
      const h = hourOverride == null ? 12 : hourOverride;
      return Date.parse(`${dateOverride}T${pad2(h)}:00:00+03:00`);
    }
    return Date.now() + skew;
  }
  function nowIso() { return new Date(nowMs()).toISOString(); }
  function openHour() { return data && data.openHourMsk != null ? data.openHourMsk : 11; }
  function windowBounds(d) {
    const h = openHour(), start = Date.parse(`${d.date}T${pad2(h)}:00:00+03:00`);
    return [start, start + 24 * 3600 * 1000];
  }
  const dayLabel = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? `${+m[3]} ${MONTHS_GEN[+m[2] - 1]}` : ""; };
  const dayShort = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? `${+m[3]} ${MONTHS_SHORT[+m[2] - 1]}` : ""; };
  function unlocked(d) {
    if (d.locked) return false;   // воркер не отдал текст: окошко ещё закрыто (даты клиента — только для отрисовки, будущее они не открывают)
    const n = mskNow(), h = openHour();
    return d.date < n.date || (d.date === n.date && n.hour >= h);
  }
  function currentDay() {
    let cur = 0;
    data.days.forEach((d) => { if (unlocked(d)) cur = d.day; });
    return cur;
  }
  const isOpened = (n) => !!store.opened[n];
  function openedAt(n) {
    const v = store.opened[n]; if (!v) return NaN;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return Date.parse(v + "T12:00:00+03:00");
    return Date.parse(v);
  }
  function isCounted(d) {
    if (!isOpened(d.day)) return false;
    const t = openedAt(d.day), b = windowBounds(d);
    return Number.isFinite(t) && t >= b[0] && t < b[1];
  }
  function windowPassed(d) { return nowMs() >= windowBounds(d)[1]; }
  function isMissed(d) { return unlocked(d) && windowPassed(d) && !isCounted(d); } // не открыто вовремя или открыто поздно
  const countedCount = () => data ? data.days.filter(isCounted).length : 0;
  const openedCount = () => Object.keys(store.opened).length;
  const total = () => data.days.length;

  /* ---------- Сервер (Worker): открытые окошки и напоминания ---------- */
  function api(body) {
    return fetch(CFG.followEndpoint.replace(/\/$/, "") + "/api/advent", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ initData: tg.initData }, body))
    }).then((r) => r.json().then((j) => { if (!r.ok || !j.ok) throw new Error(j.error || r.status); return j; }));
  }
  function syncServer() {
    if (!live()) return Promise.resolve();
    return api({ action: "state" }).then((j) => {
      (j.opened || []).forEach((n) => { if (!store.opened[n]) store.opened[n] = (j.at && j.at[n]) || "server"; });
      store.remind = !!j.remind; save(); renderPanel(); updateBadge();
    }).catch(() => {});
  }
  function markOpened(n) {
    const first = !isOpened(n);
    if (first) {
      store.opened[n] = nowIso(); save();
      if (live()) api({ action: "open", day: n }).catch(() => {});
    }
    updateBadge();
    return first;
  }

  /* ---------- Кнопка в шапке ---------- */
  function updateBadge() {
    const b = $("#advBadge"); if (!b || !data) return;
    const cur = currentDay();
    const fresh = data.days.filter((d) => unlocked(d) && !isOpened(d.day) && !windowPassed(d)).length;
    b.textContent = fresh; b.classList.toggle("hidden", !fresh);
  }
  function showButton() {
    const n = mskNow().date;
    const from = "2026-12-01", to = "2027-01-10";
    if (!dateOverride && (n < from || n > to)) return;
    $("#advBtn").classList.remove("hidden");
    $("#advBtn").addEventListener("click", () => { haptic("light"); track("advent_grid_open"); openPanel(); });
    updateBadge();
  }

  /* ---------- Сетка окошек ---------- */
  const ICO_LOCK = '<svg class="adv-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const ICO_OK = '<svg class="adv-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const ICO_MISS = '<svg class="adv-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>';
  const ICO_LATE = '<svg class="adv-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/></svg>';
  function cellHtml(d) {
    const cur = currentDay(), open = unlocked(d), done = isOpened(d.day), today = open && d.day === cur;
    const counted = isCounted(d), missed = isMissed(d), late = missed && done, skip = missed && !done;
    const st = !open ? "st-lock" : counted ? "st-open" : late ? "st-late" : skip ? "st-missed" : "st-new";
    const cls = ["adv-cell", d.final ? "adv-cell--final" : "", st, today ? "st-today" : ""].filter(Boolean).join(" ");
    const mark = !open ? ICO_LOCK : counted ? ICO_OK : late ? ICO_LATE : skip ? ICO_MISS : "";
    const tag = today && !missed ? '<em>сегодня</em>' : late ? '<em class="late">поздно</em>' : skip ? '<em class="miss">пропуск</em>' : "";
    const cap = open ? esc(d.short || "") : esc(dayShort(d.date));
    const aria = late ? ", открыто поздно, не в зачёте" : skip ? ", пропущено, не в зачёте" : counted ? ", в зачёте" : open ? "" : ", закрыто";
    return `<button class="${cls}" data-day="${d.day}" aria-label="Окошко ${d.day}, ${esc(dayLabel(d.date))}${aria}"><b>${d.final ? "★" : d.day}</b><small>${cap}</small>${mark}${tag}</button>`;
  }
  function renderPanel() {
    const p = $("#advPanel"); if (!p || !data) return;
    const cnt = countedCount(), tot = total();
    const prize = data.prize ? `Приз: ${esc(data.prize)}.` : "Приз объявим позже.";
    const remindOn = !!store.remind;
    const hasMiss = data.days.some(isMissed);
    const legend = hasMiss ? `<p class="adv-legend">Галочка — окошко в зачёте. «Пропуск» и «поздно» в розыгрыш не идут.</p>` : "";
    p.innerHTML = `<div class="adv-card" role="dialog" aria-label="Адвент-календарь">
      <div class="adv-head">
        <div><h2>🎄 Адвент «Метр за метром»</h2><p>Лучший проект района · ${esc(dayLabel(data.start))} — ${esc(dayLabel(data.end))}</p></div>
        <button class="adv-x" id="advClose" aria-label="Закрыть">×</button>
      </div>
      <div class="adv-progress"><div class="adv-bar"><i style="width:${Math.round(cnt / tot * 100)}%"></i></div><span>В зачёте ${cnt} из ${tot}</span></div>
      <div class="adv-grid">${data.days.map(cellHtml).join("")}</div>
      ${legend}
      <div class="adv-draw"><span>🎁</span><p>${esc(data.drawNote || "")} ${prize}</p></div>
      <button class="adv-remind${remindOn ? " on" : ""}" id="advRemind"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span>${remindOn ? "Напоминания включены" : "Напоминать каждый день"}</span></button>
      <p class="adv-note">${inTelegram ? "Бот напишет в 11:00 МСК, когда окошко откроется. Выключить можно здесь же." : "Напоминания и учёт окошек работают в Telegram: откроем карту в боте @" + esc(CFG.botUsername) + "."}</p>
    </div>`;
    $("#advClose").addEventListener("click", closePanel);
    $("#advRemind").addEventListener("click", toggleRemind);
    p.onclick = (e) => { if (e.target === p) closePanel(); };
    p.querySelectorAll(".adv-cell").forEach((c) => c.addEventListener("click", () => cellClick(+c.dataset.day)));
  }
  function openPanel() {
    if (!data) return;
    window.__app.closeSheet();
    renderPanel();
    const p = $("#advPanel"); p.classList.remove("hidden"); p.setAttribute("aria-hidden", "false");
    if (inTelegram) { tg.BackButton.show(); tg.BackButton.onClick(closePanel); }
  }
  function closePanel() {
    const p = $("#advPanel"); p.classList.add("hidden"); p.setAttribute("aria-hidden", "true");
    if (inTelegram) { try { tg.BackButton.offClick(closePanel); } catch (e) {} if (!window.__app.state.current) tg.BackButton.hide(); }
  }
  function cellClick(n) {
    const d = data.days[n - 1]; if (!d) return;
    if (!unlocked(d)) { haptic("light"); return toast(`Окошко откроется ${dayLabel(d.date)}${data.openHourMsk ? " в " + String(data.openHourMsk).padStart(2, "0") + ":00 МСК" : ""}`); }
    openDay(n);
  }

  /* ---------- Окошко дня ---------- */
  function findProject(id) { return (window.__app.state.all || window.__app.state.projects).find((x) => x.id === id); }
  function openDay(n, quiet) {
    const d = data.days[n - 1]; if (!d || !unlocked(d)) return;
    track("advent_window_open", { day: n, id: d.projectId || "final" });
    const first = markOpened(n); closePanel();
    if (first && isMissed(d)) toast("Окошко открыто, но в розыгрыш уже не засчитывается: нужно было успеть за 24 часа, с 11:00 до 11:00");
    if (d.final) return openFinal(d);
    const p = findProject(d.projectId);
    if (!p) return toast("Проект пока недоступен");
    const app = window.__app;
    app.setCity(app.cityOf(p));
    const pv = app.provider;
    if (pv && typeof p.lat === "number") {
      pv.setAdvent(p, n, () => openDay(n));
    }
    app.openSheet(p, { advent: d });
    if (pv && typeof p.lat === "number") {
      // метка — по центру видимой полоски карты над карточкой
      const mapEl = document.getElementById("map").getBoundingClientRect(), sheet = $("#sheet");
      const sheetH = Math.min(window.innerHeight * 0.54, sheet.scrollHeight);
      const visible = Math.max(80, window.innerHeight - sheetH - mapEl.top);
      pv.flyTo(p.lat, p.lng, 15, (visible / 2) / mapEl.height);
    }
  }
  function cardHead(d) {
    return `<div class="adv-ribbon"><span class="adv-ribbon__n">${d.day}</span><span>Окошко · ${esc(dayLabel(d.date))} · ${esc(d.district)}</span></div>`;
  }
  function cardBody(d) {
    return `<p class="adv-review">${esc(d.review)}</p>
      <div class="adv-voterow"><button class="cta adv-vote" id="advVote">🗳 Голосовать</button></div>
      <button class="link adv-back" id="advBack">← Все окошки</button>`;
  }
  function bindCard(d) {
    const v = $("#advVote"); if (v) v.addEventListener("click", () => vote(d));
    const b = $("#advBack"); if (b) b.addEventListener("click", () => { window.__app.closeSheet(); openPanel(); });
  }
  function vote(d) {
    track("advent_vote_click", { day: d.day });
    const url = d.pollUrl || d.postUrl || "";
    if (!url || /[{}]/.test(url)) {   // ссылки на пост ещё нет в advent.json — ведём в канал
      haptic("light"); toast("Опрос — в посте дня в канале");
      return setTimeout(() => openTg(data.channel || "https://t.me/Max_pro_flat"), 600);
    }
    haptic("medium"); openTg(url);
  }

  /* ---------- Финал ---------- */
  // Расписание финала из advent.json (rounds): 30 дек — 4/4 и 17:00, 31 дек — дуэль и итоги (31-е — отдельный пост, не окошко)
  function roundsHtml() {
    const r = (data.rounds || []).filter((x) => x && x.date && x.label); if (!r.length) return "";
    return `<ul class="adv-rounds">${r.map((x) => `<li><b>${esc(dayLabel(x.date))}, ${pad2(x.hourMsk)}:00</b><span>${esc(x.label)}</span></li>`).join("")}</ul>`;
  }
  function openFinal(d) {
    const app = window.__app; app.closeSheet();
    const ids = (d.finalists && d.finalists.length) ? d.finalists : data.days.filter((x) => !x.final).map((x) => x.projectId);
    const rows = ids.map((id) => {
      const day = data.days.find((x) => x.projectId === id); const p = findProject(id); if (!p || !day) return "";
      return `<button class="adv-fin__row" data-day="${day.day}"><b>${day.day}</b><span>${esc(p.name)}<small>${esc(day.district)}</small></span></button>`;
    }).join("");
    $("#sheetContent").innerHTML = `<div class="adv-fin-top"><div class="adv-fin-star">★</div></div><div class="inner">
      <div class="adv-ribbon"><span class="adv-ribbon__n">${d.day}</span><span>Окошко · ${esc(dayLabel(d.date))} · Финал начинается</span></div>
      <h2>${esc(d.title)}</h2>
      <p class="adv-review">${esc(d.review)}</p>
      ${roundsHtml()}
      <button class="cta adv-vote" id="advVote">🗳 Голосовать в финале</button>
      <h3 class="adv-fin__h">${d.finalists && d.finalists.length ? "Финалисты" : "Все проекты адвента"}</h3>
      <div class="adv-fin">${rows}</div>
      <button class="link adv-back" id="advBack">← Все окошки</button>
      <button class="ghost" id="closeBtn2">Закрыть</button></div>`;
    $("#advVote").addEventListener("click", () => vote(d));
    $("#advBack").addEventListener("click", () => { app.closeSheet(); openPanel(); });
    $("#closeBtn2").addEventListener("click", app.closeSheet);
    $("#sheetContent").querySelectorAll(".adv-fin__row").forEach((r) => r.addEventListener("click", () => { app.closeSheet(); setTimeout(() => openDay(+r.dataset.day), 0); }));
    $("#sheet").scrollTop = 0; $("#sheet").classList.add("sheet--adv", "open"); $("#sheet").setAttribute("aria-hidden", "false");
    $("#sheetBackdrop").classList.add("adv"); $("#sheetBackdrop").classList.remove("hidden");
    if (inTelegram) tg.BackButton.show();
  }

  /* ---------- «Напоминать» ---------- */
  function toggleRemind() {
    track("advent_remind_click", { on: !store.remind });
    if (!live()) {
      openTg((data.startAppLink || CFG.startAppLink).replace(/adv-?$/, "") + "adv");
      return toast("Напоминания работают в Telegram: открываю бота");
    }
    const on = !store.remind;
    const go = () => api({ action: "remind", on }).then(() => {
      store.remind = on; save(); renderPanel();
      toast(on ? "Готово: утром напишу, когда окошко откроется" : "Напоминания выключены");
    }).catch(() => toast("Не получилось, попробуйте чуть позже"));
    if (!on) return go();
    const u = tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (u && u.allows_write_to_pm) return go();
    if (tg.isVersionAtLeast && tg.isVersionAtLeast("6.9")) tg.requestWriteAccess((ok) => (ok ? go() : toast("Без разрешения бот не сможет написать")));
    else go();
  }

  /* ---------- Ссылки: ?adv=7, #adv=7, startapp=adv-7 ---------- */
  // start_param: Telegram кладёт его в initDataUnsafe.start_param и в хеш tgWebAppStartParam (прямые ссылки t.me/<бот>/<app>?startapp=…)
  function tgStartParam() {
    try {
      if (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) return String(tg.initDataUnsafe.start_param);
      const m = /(?:^#|[&?])tgWebAppStartParam=([^&]+)/.exec(location.hash || "") || /[?&]tgWebAppStartParam=([^&]+)/.exec(location.search || "");
      return m ? decodeURIComponent(m[1]) : "";
    } catch (e) { return ""; }
  }
  function deepLink() {
    let v = params.get("adv") || params.get("advent");
    if (!v && location.hash) { const m = /(?:^#|&)adv(?:ent)?=([^&]+)/i.exec(location.hash); if (m) v = m[1]; }
    if (!v) {
      const sp = tgStartParam();
      const m = sp && /^adv(?:[-_](.+))?$/i.exec(sp);
      if (m) v = m[1] || "grid";
    }
    if (!v) return false;
    v = decodeURIComponent(v).trim().toLowerCase();
    if (v === "grid") { openPanel(); return true; }
    const n = v === "today" ? currentDay() : parseInt(v, 10);
    const d = data.days[n - 1];
    if (!d) { if (v === "today") openPanel(); return true; }
    if (!unlocked(d)) { openPanel(); toast(`Окошко откроется ${dayLabel(d.date)}`); return true; }
    openDay(n); return true;
  }

  /* ---------- Старт ---------- */
  if (inTelegram) document.documentElement.classList.add("in-tg");   // в Telegram «Голосовать» — это MainButton
  // Контент адвента отдаёт воркер (GET /api/advent/public: окошки открываются по серверному времени в 11:00 МСК, будущие — locked без текста).
  // Не ответил (сеть/CORS/503) — берём статический data/advent.json (в нём все окошки locked, это безопасный запасной вариант).
  const validAdv = (j) => j && Array.isArray(j.days) && j.days.length > 0;
  function loadData() {
    const staticLoad = () => fetch("data/advent.json?v=" + Date.now(), { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    if (!CFG.followEndpoint) return staticLoad();
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), 6000);
    return fetch(CFG.followEndpoint.replace(/\/$/, "") + "/api/advent/public", { cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((j) => { if (!validAdv(j)) throw new Error("shape"); const t = Date.parse(j.serverNow); if (isFinite(t)) skew = t - Date.now(); return j; })
      .catch(() => staticLoad())
      .finally(() => { timer && clearTimeout(timer); });
  }
  loadData()
    .then((j) => { if (!validAdv(j)) throw new Error("shape"); data = j; return window.__app.ready; })
    .then(() => { showButton(); syncServer(); deepLink(); })
    .catch(() => { /* нет данных адвента — адвента нет, карта работает как раньше */ });

  return { cardHead, cardBody, bindCard, vote, openPanel, closePanel, openDay, currentDay, _store: () => store };
})();
