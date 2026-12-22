(function () {
  const KEY = "abs30.done"; // JSON array of completed day numbers
  const TOTAL = 30;
  const app = document.getElementById("app");
  let selected = null;
  let PLAN = {};
  const REST_SECONDS = 10;
  let workout = null; // active guided workout state

  const store = {
    get() { try { return new Set(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch (e) { return new Set(); } },
    save(set) { try { localStorage.setItem(KEY, JSON.stringify([...set].sort((a, b) => a - b))); } catch (e) {} },
    mark(day, on = true) { const s = store.get(); on ? s.add(day) : s.delete(day); store.save(s); },
    clear() { try { localStorage.removeItem(KEY); } catch (e) {} },
  };

  const isRest = (day) => day % 4 === 0;
  // The current day is the first day not yet completed. It only moves on when a workout is finished
  // (or a rest day is marked done), never by the calendar.
  function currentDay(done) { for (let d = 1; d <= TOTAL; d++) if (!done.has(d)) return d; return TOTAL + 1; }
  const clock = (ms) => { const t = Math.max(0, Math.round(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`; };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function dayDetail(day, done) {
    const isDone = done.has(day);
    const doneBadge = isDone ? ` <span class="badge done">Done</span>` : "";
    const toggle = `<button class="btn ghost" id="toggleDone" data-day="${day}">${isDone ? "Mark as not done" : "Mark as done"}</button>`;
    if (isRest(day)) {
      return `<div class="card"><h2 style="margin:0">Day ${day} · Rest${doneBadge}</h2><p>Recovery day. Stretch, walk, hydrate.</p>${toggle}</div>`;
    }
    const list = (PLAN[day] || []).map((e) => `
      <div class="ex">
        ${e.image ? `<img class="thumb" src="${esc(e.image)}" alt="" loading="lazy" width="64" height="64" onerror="this.outerHTML='<div class=&quot;thumb ph&quot; aria-hidden=&quot;true&quot;>?</div>'">` : `<div class="thumb ph" aria-hidden="true">?</div>`}
        <div class="name">${esc(e.name)}</div>
        <div class="amt">${e.reps != null ? "x" + e.reps : e.seconds + " s"}</div>
      </div>`).join("");
    return `<div class="card"><h2 style="margin:0">Day ${day}${doneBadge}</h2><button class="btn" id="startDay" data-day="${day}">${isDone ? "Do Day " + day + " again" : "Start Day " + day}</button><p class="muted" style="margin:14px 0 4px">${(PLAN[day] || []).length} exercises</p>${list || '<p class="muted">No exercises listed.</p>'}${toggle}</div>`;
  }

  function renderPlan() {
    const done = store.get();
    const today = currentDay(done);
    const show = selected ?? Math.min(today, TOTAL);
    let hero;
    if (today > TOTAL) hero = `<div class="big">Done</div><div class="muted">You finished all 30 days</div>`;
    else hero = `<div class="big">${today}<small> / ${TOTAL}</small></div><span class="badge ${isRest(today) ? "rest" : ""}">${isRest(today) ? "Rest day" : "Workout day"}</span><div class="muted" style="margin-top:8px">${done.size} of ${TOTAL} days done</div>`;

    let grid = "";
    for (let d = 1; d <= TOTAL; d++) {
      const cls = [isRest(d) && "rest", done.has(d) && "past", d === today && "today", d === show && d !== today && "sel"].filter(Boolean).join(" ");
      grid += `<button class="${cls}" data-day="${d}">${isRest(d) ? "R" : d}</button>`;
    }

    app.innerHTML = `
      <h1>30 Day Abs</h1>
      <p class="muted" style="margin:0">3 workout days, then a rest day. Your day moves on when you finish a workout.</p>
      <div class="card hero">${hero}</div>
      <div id="dayCard">${dayDetail(show, done)}</div>
      <div class="card"><div class="grid">${grid}</div></div>
      <button class="btn ghost" id="reset">Reset progress</button>`;

    app.querySelectorAll(".grid button").forEach((b) => b.onclick = () => {
      selected = Number(b.dataset.day); renderPlan();
      const card = document.getElementById("dayCard"); if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    const sb = document.getElementById("startDay"); if (sb) sb.onclick = () => startWorkout(Number(sb.dataset.day));
    const tg = document.getElementById("toggleDone");
    if (tg) tg.onclick = () => { const d = Number(tg.dataset.day); store.mark(d, !done.has(d)); selected = null; renderPlan(); };
    document.getElementById("reset").onclick = () => { if (confirm("Clear all completed days and start over from Day 1?")) { store.clear(); selected = null; render(); } };
  }

  // ---------- Guided workout ----------
  const amountText = (e) => (e.reps != null ? "x" + e.reps : e.seconds + " s");
  const photo = (e, cls) => e.image
    ? `<img class="${cls}" src="${esc(e.image)}" alt="" onerror="this.outerHTML='<div class=&quot;${cls} ph&quot;>?</div>'">`
    : `<div class="${cls} ph">?</div>`;

  let audioCtx = null;
  function tone(freq, ms, delayMs = 0) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const t0 = audioCtx.currentTime + delayMs / 1000, t1 = t0 + ms / 1000;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.2, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t1);
      o.connect(g); g.connect(audioCtx.destination); o.start(t0); o.stop(t1 + 0.02);
    } catch (e) {}
  }
  const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  function beep(freq = 880, ms = 150) { tone(freq, ms); vibrate(200); }
  // Rising three-note chime played whenever an exercise is finished.
  function doneSound() { tone(784, 140); tone(988, 140, 130); tone(1319, 320, 260); vibrate([120, 60, 200]); }

  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && "wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
      else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) {}
  }

  // Timer based on wall-clock end time, so it stays right if the phone sleeps.
  function stopTimer() { if (workout && workout.tick) { clearInterval(workout.tick); workout.tick = null; } }
  function runTimer(seconds, onTick, onDone) {
    stopTimer();
    workout.endAt = Date.now() + seconds * 1000;
    workout.paused = false;
    const step = () => {
      const left = Math.max(0, Math.ceil((workout.endAt - Date.now()) / 1000));
      workout.left = left;
      // Only react when the shown second changes, so each of the last 3 seconds beeps once.
      if (left !== workout.lastLeft) { workout.lastLeft = left; onTick(left); }
      if (left <= 0) { stopTimer(); onDone(); }
    };
    step(); workout.tick = setInterval(step, 250);
  }

  function startWorkout(day) {
    const list = PLAN[day] || [];
    if (!list.length) return;
    workout = { day, list, i: 0, tick: null, startedAt: Date.now() };
    tone(0, 1); // unlock audio on the user's tap
    keepAwake(true);
    showExercise();
  }

  function exitWorkout() {
    stopTimer(); keepAwake(false); workout = null; selected = null; render(); window.scrollTo(0, 0);
  }

  function header() {
    const { i, list, day } = workout;
    return `<div class="wo-top">
        <button class="icon-btn" id="woExit" aria-label="Exit workout">✕</button>
        <div class="wo-progress">Day ${day} · ${i + 1} / ${list.length}</div>
        <span style="width:40px"></span>
      </div>
      <div class="bar"><div style="width:${(i / list.length) * 100}%"></div></div>`;
  }

  function bindCommon() {
    document.getElementById("woExit").onclick = () => { if (confirm("Stop this workout?")) exitWorkout(); };
  }

  function showExercise() {
    stopTimer();
    workout.lastLeft = null;
    const { i, list } = workout;
    const e = list[i];
    const timed = e.reps == null;
    app.innerHTML = `<div class="wo">
      ${header()}
      <div class="wo-media">${photo(e, "wo-photo")}</div>
      <h2 class="wo-name">${esc(e.name)}</h2>
      ${timed
        ? `<div class="wo-big" id="woTime">${e.seconds}</div><div class="muted">seconds</div>`
        : `<div class="wo-big">x${e.reps}</div><div class="muted">reps</div>`}
      <div class="wo-actions">
        <button class="btn ghost" id="woPrev" ${i === 0 ? "disabled" : ""}>Back</button>
        ${timed ? `<button class="btn ghost" id="woPause">Pause</button>` : ""}
        <button class="btn" id="woNext">${timed ? "Skip" : "Done"}</button>
      </div>
    </div>`;
    bindCommon();
    document.getElementById("woPrev").onclick = () => { if (workout.i > 0) { workout.i--; showExercise(); } };
    document.getElementById("woNext").onclick = () => nextFromExercise(!timed); // Done plays the sound, Skip doesn't
    if (timed) {
      const el = document.getElementById("woTime");
      const pauseBtn = document.getElementById("woPause");
      const tick = (left) => { el.textContent = left; if (left > 0 && left <= 3) beep(660, 80); };
      runTimer(e.seconds, tick, () => nextFromExercise(true));
      pauseBtn.onclick = () => {
        if (workout.paused) { pauseBtn.textContent = "Pause"; runTimer(workout.left, tick, () => nextFromExercise(true)); }
        else { stopTimer(); workout.paused = true; pauseBtn.textContent = "Resume"; }
      };
    }
  }

  function nextFromExercise(finished) {
    stopTimer();
    if (finished) doneSound();
    if (workout.i >= workout.list.length - 1) return showDone();
    workout.i++;
    showRest();
  }

  function showRest() {
    workout.lastLeft = null;
    const e = workout.list[workout.i];
    app.innerHTML = `<div class="wo rest">
      ${header()}
      <div class="wo-label">Rest</div>
      <div class="wo-big" id="woTime">${REST_SECONDS}</div>
      <div class="wo-actions"><button class="btn ghost" id="woAdd">+10 s</button><button class="btn" id="woSkip">Skip rest</button></div>
      <div class="wo-next">
        <div class="muted">Up next</div>
        <div class="ex">${photo(e, "thumb")}<div class="name">${esc(e.name)}</div><div class="amt">${amountText(e)}</div></div>
      </div>
    </div>`;
    bindCommon();
    const el = document.getElementById("woTime");
    runTimer(REST_SECONDS, (left) => { el.textContent = left; if (left > 0 && left <= 3) beep(660, 80); }, () => { beep(990, 300); showExercise(); });
    document.getElementById("woSkip").onclick = () => showExercise();
    document.getElementById("woAdd").onclick = () => { workout.endAt += 10000; };
  }

  function showDone() {
    stopTimer(); keepAwake(false);
    const { day, list, startedAt } = workout;
    store.mark(day);
    app.innerHTML = `<div class="wo done">
      <div class="wo-big">🎉</div>
      <h2>Day ${day} done</h2>
      <div class="muted">Time</div>
      <div class="wo-time">${clock(Date.now() - startedAt)}</div>
      <p class="muted">${list.length} exercises finished.</p>
      <button class="btn" id="woBack">Back to plan</button>
    </div>`;
    document.getElementById("woBack").onclick = exitWorkout;
  }

  function render() { renderPlan(); }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (workout) { keepAwake(true); return; } // don't interrupt an active workout
    render();
  });
  fetch("exercises.json")
    .then((r) => r.json())
    .then((d) => { PLAN = d.days; render(); })
    .catch(() => { app.innerHTML = '<p class="muted">Could not load the exercises. Refresh to try again.</p>'; });
})();
