import { PostureEngine, EXERCISES, SITTING, THRESHOLDS } from "./engine.js";
import { scoreLine, bars } from "./charts.js";
import { demoLandmarks, DEMO_SIZE } from "./demo.js";

const MP_VERSION = "1.4.0";
const MP_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";
const STORE_KEY = "posture-analyzer.sets.v1";

const BODY = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
];
const STATUS_COLOR = { good: "#0aac23", adjust: "#fbb315", bad: "#dc3c3d", moving: "#338ced" };
const STATUS_ICON = { good: "✓", adjust: "!", bad: "✕", moving: "↕" };

const $ = (id) => document.getElementById(id);
const video = $("video"), canvas = $("overlay"), ctx = canvas.getContext("2d");

const engine = new PostureEngine();
const app = {
  mode: "GYM",
  exIdx: 0,
  source: null,          // "camera" | "file" | "demo"
  running: false,
  paused: false,
  mirror: false,
  landmarker: null,
  lastVideoTime: -1,
  reading: null,
  series: [],            // {ts, v}
  set: freshSet(),
  history: loadHistory(),
  sound: localStorage.getItem("posture-analyzer.sound") !== "off",
  fps: { frames: 0, since: performance.now(), value: 0 },
  lastUi: 0, lastChart: 0, lastSample: 0,
};
window.__pa = { app, engine };

function freshSet() {
  return { start: null, scores: [], goodMs: 0, totalMs: 0, lastTs: null, buckets: [] };
}

// ── history persistence ────────────────────────────────────────────────────
function loadHistory() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch { return []; }
}
function saveHistory() { localStorage.setItem(STORE_KEY, JSON.stringify(app.history)); }

// ── exercise selection ─────────────────────────────────────────────────────
const current = () => (app.mode === "SITTING" ? SITTING : EXERCISES[app.exIdx]);

function renderExerciseList() {
  const list = $("exerciseList");
  const today = new Date().toDateString();
  const repsToday = {};
  for (const s of app.history) if (new Date(s.ts).toDateString() === today) repsToday[s.exercise] = (repsToday[s.exercise] || 0) + (s.reps || 0);

  const items = app.mode === "SITTING" ? [SITTING] : EXERCISES;
  $("sideTitle").textContent = app.mode === "SITTING" ? "Desk mode" : "Exercises";
  list.innerHTML = items.map((ex, i) => `
    <button class="ex-item ${ex.id === current().id ? "active" : ""}" data-idx="${i}" title="${ex.tip}">
      <span class="ex-num">${String(i + 1).padStart(2, "0")}</span>
      <span class="ex-text"><div class="ex-name">${ex.name}</div><div class="ex-muscles">${ex.muscles}</div></span>
      <span class="ex-count">${repsToday[ex.id] ? repsToday[ex.id] : ""}</span>
    </button>`).join("");
}

function applyExercise() {
  const ex = current();
  engine.setExercise(ex.id);
  app.set = freshSet();
  app.reading = null;
  $("exName").textContent = ex.name;
  $("exMeta").textContent = ex.muscles;
  $("exTip").textContent = ex.tip;
  $("exView").textContent = ex.view;
  $("repChartSub").textContent = ex.id === "SITTING" ? "Avg score per 10 s"
    : ex.timed ? "Timed exercise — see hold time" : "Average score during each rep";
  $("repChart").parentElement.querySelector("h3").textContent = ex.id === "SITTING" ? "Posture over time" : "Form per rep";
  renderExerciseList();
  renderJoints(null);
  renderHero(null);
  renderRepChart();
}

function selectExercise(idx) {
  if (app.mode !== "GYM") return;
  autoLog();
  app.exIdx = (idx + EXERCISES.length) % EXERCISES.length;
  applyExercise();
}

function setMode(mode) {
  if (mode === app.mode) return;
  autoLog();
  app.mode = mode;
  document.querySelectorAll(".segmented button").forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle("active", on); b.setAttribute("aria-selected", on);
  });
  applyExercise();
}

// ── sources ────────────────────────────────────────────────────────────────
async function loadModel() {
  if (app.landmarker) return app.landmarker;
  setEngineStatus("loading", "Loading model…");
  $("loading").hidden = false;
  const { FilesetResolver, PoseLandmarker } = await import(`${MP_CDN}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${MP_CDN}/wasm`);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO", numPoses: 1,
    minPoseDetectionConfidence: 0.6, minPosePresenceConfidence: 0.6, minTrackingConfidence: 0.6,
  });
  try { app.landmarker = await PoseLandmarker.createFromOptions(fileset, opts("GPU")); }
  catch { app.landmarker = await PoseLandmarker.createFromOptions(fileset, opts("CPU")); }
  $("loading").hidden = true;
  return app.landmarker;
}

function stopSource() {
  if (video.srcObject) { video.srcObject.getTracks().forEach((t) => t.stop()); video.srcObject = null; }
  if (video.src) { URL.revokeObjectURL(video.src); video.removeAttribute("src"); video.load(); }
}

async function start(source, file) {
  $("emptyError").hidden = true;
  try {
    stopSource();
    if (source === "camera") {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser does not expose a camera API. Open the page over http://localhost or https.");
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }, audio: false });
      await loadModel();
      video.srcObject = stream;
      app.mirror = true;
    } else if (source === "file") {
      await loadModel();
      video.src = URL.createObjectURL(file);
      video.loop = true;
      app.mirror = false;
    } else {
      app.mirror = false;
      if (app.mode !== "GYM") setMode("GYM");
      if (current().id !== "SQUATS") selectExercise(0);
    }
    if (source !== "demo") { await video.play(); video.hidden = false; } else video.hidden = true;
    video.classList.toggle("mirror", app.mirror);
    app.source = source;
    app.running = true;
    app.paused = false;
    app.lastVideoTime = -1;
    app.series = [];
    engine.reset(); app.set = freshSet();
    $("emptyState").hidden = true;
    $("demoBadge").hidden = source !== "demo";
    $("fps").hidden = false;
    ["pauseBtn", "resetBtn", "finishBtn"].forEach((id) => ($(id).disabled = false));
    $("pauseBtn").textContent = "Pause";
    setEngineStatus("live", { camera: "Live · camera", file: "Live · video file", demo: "Demo" }[source]);
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    $("loading").hidden = true;
    setEngineStatus("", "Idle");
    const msg = err?.name === "NotAllowedError" ? "Camera permission was denied. Allow camera access for this page and try again."
      : err?.name === "NotFoundError" ? "No camera was found on this device."
      : err?.message || String(err);
    $("emptyError").textContent = msg;
    $("emptyError").hidden = false;
  }
}

function togglePause() {
  if (!app.running) return;
  app.paused = !app.paused;
  if (app.source !== "demo") app.paused ? video.pause() : video.play();
  $("pauseBtn").textContent = app.paused ? "Resume" : "Pause";
  setEngineStatus(app.paused ? "loading" : "live", app.paused ? "Paused" : { camera: "Live · camera", file: "Live · video file", demo: "Demo" }[app.source]);
  if (!app.paused) { app.set.lastTs = null; requestAnimationFrame(loop); }
}

function setEngineStatus(cls, text) {
  const el = $("engineStatus");
  el.className = `engine-status ${cls}`;
  el.querySelector(".txt").textContent = text;
}

// ── main loop ──────────────────────────────────────────────────────────────
function loop() {
  if (!app.running || app.paused) return;
  const now = performance.now();
  let lms = null, w, h;

  if (app.source === "demo") {
    ({ w, h } = DEMO_SIZE);
    lms = demoLandmarks(now);
  } else {
    w = video.videoWidth; h = video.videoHeight;
    if (!w || !h) { requestAnimationFrame(loop); return; }
    if (video.currentTime === app.lastVideoTime) { requestAnimationFrame(loop); return; }
    app.lastVideoTime = video.currentTime;
    const res = app.landmarker.detectForVideo(video, now);
    lms = res.landmarks?.[0] || null;
  }

  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

  let reading = null;
  if (lms) {
    const prevReps = engine.reps;
    reading = engine.process(lms, w, h, now);
    if (engine.reps > prevReps) onRep();
    trackSet(reading, now);
  }
  app.reading = reading;
  draw(lms, reading, w, h);

  // fps
  app.fps.frames++;
  if (now - app.fps.since > 500) {
    app.fps.value = Math.round((app.fps.frames * 1000) / (now - app.fps.since));
    app.fps.frames = 0; app.fps.since = now;
    $("fps").innerHTML = `<b>${app.fps.value}</b> fps`;
  }
  if (now - app.lastSample > 250) {
    app.lastSample = now;
    if (reading && !reading.calibrating) app.series.push({ ts: now, v: reading.score });
    app.series = app.series.filter((p) => now - p.ts <= 60000);
  }
  if (now - app.lastUi > 100) { app.lastUi = now; updateUi(reading); }
  if (now - app.lastChart > 400) { app.lastChart = now; renderScoreChart(now); }

  requestAnimationFrame(loop);
}

function trackSet(r, now) {
  const s = app.set;
  if (r.calibrating) { s.lastTs = null; return; }   // calibration frames don't count
  if (s.start == null) s.start = now;
  s.scores.push(r.score);
  if (s.lastTs != null) {
    const dt = Math.min(200, now - s.lastTs);
    s.totalMs += dt;
    if (r.status === "good") s.goodMs += dt;
  }
  s.lastTs = now;
  if (engine.isSitting) {
    const b = Math.floor((now - s.start) / 10000);
    (s.buckets[b] ||= []).push(r.score);
    if (now - (s.lastBucketRender || 0) > 2000) { s.lastBucketRender = now; renderRepChart(); }
  }
}

function onRep() {
  const v = $("heroValue");
  v.classList.remove("bump"); void v.offsetWidth; v.classList.add("bump");
  if (app.sound) beep();
  renderRepChart();
}

let audioCtx;
function beep() {
  try {
    audioCtx ||= new AudioContext();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; o.type = "sine";
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, audioCtx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.12);
    o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.14);
  } catch { /* audio unavailable */ }
}

// ── canvas overlay ─────────────────────────────────────────────────────────
function draw(lms, r, w, h) {
  ctx.clearRect(0, 0, w, h);
  const s = w / 1280;
  if (app.source === "demo") {
    ctx.strokeStyle = "#2a2f37"; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.moveTo(w * 0.25, h * 0.94); ctx.lineTo(w * 0.8, h * 0.94); ctx.stroke();
  }
  if (!lms) return;
  const P = (i) => [app.mirror ? w - lms[i].x * w : lms[i].x * w, lms[i].y * h];

  // base skeleton
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(239,239,239,0.55)";
  ctx.lineWidth = 3 * s;
  for (const [a, b] of BODY) {
    if ((lms[a].visibility ?? 1) < 0.3 || (lms[b].visibility ?? 1) < 0.3) continue;
    const [x1, y1] = P(a), [x2, y2] = P(b);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  ctx.fillStyle = "rgba(239,239,239,0.85)";
  for (let i = 11; i < 33; i++) {
    if ((lms[i].visibility ?? 1) < 0.3) continue;
    const [x, y] = P(i);
    ctx.beginPath(); ctx.arc(x, y, 4 * s, 0, Math.PI * 2); ctx.fill();
  }
  const [nx, ny] = P(0);
  ctx.beginPath(); ctx.arc(nx, ny, 6 * s, 0, Math.PI * 2); ctx.fill();

  if (!r) return;
  // tracked segments in status colour
  const col = STATUS_COLOR[r.status];
  ctx.strokeStyle = col;
  ctx.lineWidth = 8 * s;
  for (const [a, b] of r.segments) {
    const [x1, y1] = P(a), [x2, y2] = P(b);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  // angle labels at each tracked joint
  ctx.font = `600 ${Math.round(17 * s)}px ui-monospace, Menlo, monospace`;
  ctx.textBaseline = "middle";
  const placed = [];
  for (const jt of r.joints) {
    const [x, y] = P(jt.at);
    ctx.fillStyle = jt.status ? STATUS_COLOR[jt.status] : "#efefef";
    ctx.beginPath(); ctx.arc(x, y, 9 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#0d0f12"; ctx.lineWidth = 2.5 * s; ctx.stroke();
    const text = `${jt.name} ${Math.round(jt.angle)}${jt.unit ?? "°"}`;
    const tw = ctx.measureText(text).width;
    const bw = tw + 16 * s, bh = 30 * s;
    let bx = x + 16 * s, by = y - 15 * s;
    if (bx + bw > w) bx = x - 16 * s - bw;                 // keep inside the frame
    // stack labels that would overlap an earlier one
    const hits = (b) => placed.some((q) => bx < q.x + q.w && bx + bw > q.x && by < q.y + q.h && by + bh > q.y);
    for (let i = 0; i < 6 && hits(); i++) by += bh + 6 * s;
    placed.push({ x: bx, y: by, w: bw, h: bh });
    ctx.fillStyle = "rgba(13,15,18,0.85)";
    roundRect(bx, by, bw, bh, 8 * s); ctx.fill();
    ctx.fillStyle = "#efefef";
    ctx.fillText(text, bx + 8 * s, by + bh / 2);
  }
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ── panels ─────────────────────────────────────────────────────────────────
function updateUi(r) {
  const pill = $("statusPill"), stage = $("stagePill");
  if (!app.running) { pill.hidden = stage.hidden = true; return; }
  pill.hidden = false;
  if (!r) {
    pill.className = "pill";
    pill.innerHTML = `<span class="ico" style="background:#6f747c">?</span>No person detected`;
    stage.hidden = true;
    $("alertBanner").hidden = true; $("visHint").hidden = true;
    return;
  }
  pill.className = `pill ${r.status}`;
  pill.innerHTML = `<span class="ico">${STATUS_ICON[r.status]}</span>${r.label}`;
  stage.hidden = !(r.view || r.stage);
  stage.innerHTML = r.view ? `View <b>${r.view}</b>` : `Stage <b>${r.stage ?? ""}</b>`;
  $("alertBanner").hidden = !r.alert;
  if (r.alert) $("alertBanner").innerHTML = `<span>⚠</span>${r.alert}`;
  $("visHint").hidden = !r.lowVisibility || !!r.alert;
  renderHero(r);
  renderJoints(r);
}

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

function renderHero(r) {
  const ex = current();
  const ringFill = $("ringFill"), C = 2 * Math.PI * 50;
  if (ex.id === "SITTING") {
    $("heroLabel").textContent = "Time upright";
    const pct = app.set.totalMs ? Math.round((app.set.goodMs / app.set.totalMs) * 100) : null;
    $("heroValue").textContent = pct == null ? "—" : `${pct}%`;
    $("heroSub").textContent = app.set.totalMs ? `of ${fmtTime(app.set.totalMs / 1000)} tracked` : "Face the camera or sit side-on";
  } else if (ex.timed) {
    $("heroLabel").textContent = "Hold time";
    $("heroValue").textContent = fmtTime(r?.hold || 0);
    $("heroSub").textContent = `Best ${fmtTime(r?.bestHold || 0)} · ${r?.stage ?? "—"}`;
  } else {
    $("heroLabel").textContent = "Reps";
    $("heroValue").textContent = engine.reps;
    $("heroSub").textContent = `Stage: ${r?.stage ?? "—"}`;
  }
  if (!r || r.calibrating) {
    $("ringValue").textContent = "—";
    ringFill.style.strokeDashoffset = C;
    ringFill.style.stroke = "";
    return;
  }
  // smooth the score for display
  app.displayScore = app.displayScore == null ? r.score : app.displayScore * 0.7 + r.score * 0.3;
  const sc = Math.round(app.displayScore);
  $("ringValue").textContent = sc;
  ringFill.style.strokeDashoffset = C * (1 - sc / 100);
  ringFill.style.stroke = sc >= 70 ? STATUS_COLOR.good : sc >= 40 ? STATUS_COLOR.adjust : STATUS_COLOR.bad;
}

function renderJoints(r) {
  const box = $("joints");
  if (!r) { box.innerHTML = `<p class="muted small">${app.running ? "Waiting for a pose…" : "Start a session to see live joint angles."}</p>`; return; }
  box.innerHTML = r.joints.map((jt) => {
    const max = jt.max ?? 180, unit = jt.unit ?? "°";
    const pct = (v) => `${(Math.max(0, Math.min(max, v)) / max) * 100}%`;
    const good = jt.good ?? (jt.key && THRESHOLDS[jt.key]?.good);
    const band = good ? `<div class="meter-band" style="left:${pct(good[0])};width:calc(${pct(Math.min(max, good[1]))} - ${pct(good[0])})"></div>` : "";
    const tag = jt.status ? `<span class="status-tag ${jt.status}">${{ good: "Good", adjust: "Adjust", bad: "Off", moving: "Moving" }[jt.status]}</span>` : "";
    const target = !good ? `ideal ${jt.ideal}${unit}`
      : good[1] >= max ? `target ≥ ${good[0]}${unit}` : good[0] <= 0 ? `target ≤ ${good[1]}${unit}` : `target ${good[0]}–${good[1]}${unit}`;
    return `<div class="joint">
      <div class="joint-top">
        <span class="joint-name">${jt.name}</span>
        <span class="joint-val">${tag}<span class="joint-ideal">${target}</span><span class="joint-angle">${Math.round(jt.angle)}${unit}</span></span>
      </div>
      <div class="meter">${band}<div class="meter-ideal" style="left:${pct(jt.ideal)}"></div><div class="meter-marker" style="left:${pct(jt.angle)}"></div></div>
      <div class="meter-scale"><span>0${unit}</span><span>${max / 2}${unit}</span><span>${max}${unit}</span></div>
    </div>`;
  }).join("");
}

function renderScoreChart(now = performance.now()) {
  scoreLine($("scoreChart"), app.series.map((p) => ({ t: (now - p.ts) / 1000, v: p.v })));
}

function renderRepChart() {
  const ex = current();
  if (ex.id === "SITTING") {
    const data = app.set.buckets.map((b, i) => ({
      label: `${i * 10}s`, title: `${i * 10}–${i * 10 + 10}s`, value: b ? Math.round(b.reduce((a, c) => a + c, 0) / b.length) : 0,
    })).slice(-30);
    bars($("repChart"), data, { yMax: 100, ticks: [0, 50, 100], empty: "Posture score builds up here" });
    return;
  }
  const data = engine.repScores.map((v, i) => ({ label: `${i + 1}`, title: `Rep ${i + 1}`, value: v }));
  bars($("repChart"), data, {
    yMax: 100, ticks: [0, 50, 100],
    empty: ex.timed ? "Plank is timed — no reps to score" : "Complete a rep to see its form score",
  });
}

// ── history ────────────────────────────────────────────────────────────────
function setIsLoggable() {
  const ex = current();
  if (ex.id === "SITTING") return app.set.totalMs > 10000;
  if (ex.timed) return (engine.state.bestHold || 0) >= 3;
  return engine.reps > 0;
}

function autoLog() { if (app.set.scores.length && setIsLoggable()) finishSet(true); }

function finishSet(silent = false) {
  const ex = current();
  const s = app.set;
  if (!s.scores.length || !setIsLoggable()) {
    if (!silent) toast(ex.id === "SITTING" ? "Track at least 10 seconds before logging." : ex.timed ? "Hold a plank for at least 3 seconds first." : "No reps yet — complete a rep to log this set.");
    return;
  }
  const avg = Math.round(s.scores.reduce((a, b) => a + b, 0) / s.scores.length);
  const entry = {
    ts: Date.now(), exercise: ex.id, name: ex.name,
    reps: ex.id === "SITTING" || ex.timed ? 0 : engine.reps,
    form: avg,
    duration: Math.round(s.totalMs / 1000),
    bestHold: ex.timed ? Math.round(engine.state.bestHold || 0) : undefined,
    upright: ex.id === "SITTING" && s.totalMs ? Math.round((s.goodMs / s.totalMs) * 100) : undefined,
  };
  app.history.push(entry);
  saveHistory();
  const what = ex.id === "SITTING" ? `${entry.upright}% upright` : ex.timed ? `${entry.bestHold}s hold` : `${entry.reps} reps`;
  toast(`Logged ${ex.name}: ${what} · form ${avg}`);
  engine.reset(); app.set = freshSet(); app.displayScore = null;
  renderHistory(); renderRepChart(); renderExerciseList(); renderHero(null);
}

function renderHistory() {
  const h = app.history;
  $("tReps").textContent = h.reduce((a, s) => a + (s.reps || 0), 0);
  $("tSets").textContent = h.length;
  $("tForm").textContent = h.length ? Math.round(h.reduce((a, s) => a + s.form, 0) / h.length) : "—";
  const mins = Math.round(h.reduce((a, s) => a + (s.duration || 0), 0) / 60);
  $("tTime").textContent = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;

  $("historyEmpty").hidden = h.length > 0;
  $("historyBody").innerHTML = [...h].reverse().slice(0, 50).map((s) => {
    const d = new Date(s.ts);
    const when = d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString([], { month: "short", day: "numeric" });
    const amount = s.upright != null ? `${s.upright}% up` : s.bestHold != null ? `${s.bestHold}s` : s.reps;
    return `<tr><td>${s.name}<span class="when">${when}</span></td><td class="num">${amount}</td><td class="num">${s.form}</td><td class="num">${fmtTime(s.duration || 0)}</td></tr>`;
  }).join("");

  // reps per day, last 7 days
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
    const key = d.toDateString();
    const value = h.filter((s) => new Date(s.ts).toDateString() === key).reduce((a, s) => a + (s.reps || 0), 0);
    days.push({ label: i === 0 ? "Today" : d.toLocaleDateString([], { weekday: "short" }), title: d.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" }), value });
  }
  const max = Math.max(10, ...days.map((d) => d.value));
  bars($("weekChart"), days, { yMax: max, ticks: [0, max], unit: " reps", empty: "No reps logged this week" });
}

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

// ── wiring ─────────────────────────────────────────────────────────────────
$("exerciseList").addEventListener("click", (e) => {
  const b = e.target.closest(".ex-item");
  if (b && app.mode === "GYM") selectExercise(+b.dataset.idx);
});
document.querySelectorAll(".segmented button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
$("camBtn").addEventListener("click", () => start("camera"));
$("demoBtn").addEventListener("click", () => start("demo"));
$("fileInput").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) start("file", f); e.target.value = ""; });
$("pauseBtn").addEventListener("click", togglePause);
$("resetBtn").addEventListener("click", () => { engine.reset(); app.set = freshSet(); app.displayScore = null; renderRepChart(); toast("Set reset"); });
$("finishBtn").addEventListener("click", () => finishSet());
$("clearHistory").addEventListener("click", () => {
  if (!app.history.length) return;
  if (confirm("Delete all logged sets from this browser? This can't be undone.")) { app.history = []; saveHistory(); renderHistory(); renderExerciseList(); }
});
const soundBtn = $("soundBtn");
soundBtn.setAttribute("aria-pressed", app.sound);
soundBtn.addEventListener("click", () => {
  app.sound = !app.sound;
  soundBtn.setAttribute("aria-pressed", app.sound);
  localStorage.setItem("posture-analyzer.sound", app.sound ? "on" : "off");
});

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches("input, textarea")) return;
  const k = e.key.toLowerCase();
  if (k === "a") selectExercise(app.exIdx - 1);
  else if (k === "d") selectExercise(app.exIdx + 1);
  else if (k === "r") $("resetBtn").click();
  else if (k === "s") setMode(app.mode === "GYM" ? "SITTING" : "GYM");
  else if (k === "enter" && app.running) finishSet();
  else if (k === " " && app.running) { e.preventDefault(); togglePause(); }
  else return;
  e.preventDefault?.();
});

let resizeT;
addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { renderScoreChart(); renderRepChart(); renderHistory(); }, 120); });

applyExercise();
renderHistory();
renderScoreChart();
if (new URLSearchParams(location.search).has("demo")) start("demo");
