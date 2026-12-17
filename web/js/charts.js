// charts.js — tiny dependency-free SVG charts with hover tooltips.

const NS = "http://www.w3.org/2000/svg";
const tooltip = () => document.getElementById("tooltip");

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

export function showTip(evt, title, value) {
  const t = tooltip();
  t.innerHTML = `<div class="tt-title">${title}</div><div class="tt-value">${value}</div>`;
  t.hidden = false;
  const pad = 14, r = t.getBoundingClientRect();
  let x = evt.clientX + pad, y = evt.clientY - r.height - pad;
  if (x + r.width > innerWidth - 8) x = evt.clientX - r.width - pad;
  if (y < 8) y = evt.clientY + pad;
  t.style.left = `${x}px`; t.style.top = `${y}px`;
}
export const hideTip = () => { tooltip().hidden = true; };

function frame(container) {
  const w = container.clientWidth - 24, h = container.clientHeight - 20;
  container.innerHTML = "";
  const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: "none" }, container);
  return { svg, w, h };
}

/**
 * Line chart for the rolling form score.
 * points: [{t: seconds-ago (0..window), v: 0..100}] oldest first
 */
export function scoreLine(container, points, { window = 60 } = {}) {
  const { svg, w, h } = frame(container);
  const m = { l: 30, r: 8, t: 8, b: 20 };
  const iw = w - m.l - m.r, ih = h - m.t - m.b;
  const x = (t) => m.l + iw * (1 - t / window);
  const y = (v) => m.t + ih * (1 - v / 100);

  const defs = el("defs", {}, svg);
  const g = el("linearGradient", { id: "areaGrad", x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
  el("stop", { offset: "0%", "stop-color": "#338ced", "stop-opacity": 0.28 }, g);
  el("stop", { offset: "100%", "stop-color": "#338ced", "stop-opacity": 0 }, g);

  for (const v of [0, 40, 70, 100]) {
    el("line", { class: "grid-line", x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), "stroke-dasharray": v === 70 || v === 40 ? "4 4" : "" }, svg);
    el("text", { class: "axis-label", x: m.l - 6, y: y(v) + 3.5, "text-anchor": "end" }, svg).textContent = v;
  }
  el("text", { class: "ref-label", x: w - m.r, y: y(70) - 5, "text-anchor": "end" }, svg).textContent = "good ≥ 70";
  for (const t of [60, 45, 30, 15, 0]) {
    el("text", { class: "axis-label", x: x(t), y: h - 4, "text-anchor": t === 60 ? "start" : t === 0 ? "end" : "middle" }, svg)
      .textContent = t === 0 ? "now" : `-${t}s`;
  }

  if (points.length < 2) {
    el("text", { class: "empty-msg", x: m.l + iw / 2, y: m.t + ih / 2, "text-anchor": "middle" }, svg).textContent = "Score appears here once a pose is detected";
    return;
  }

  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  el("path", { class: "area", d: `${d}L${x(points.at(-1).t)},${y(0)}L${x(points[0].t)},${y(0)}Z` }, svg);
  el("path", { class: "line", d }, svg);
  const last = points.at(-1);
  el("circle", { class: "dot", cx: x(last.t), cy: y(last.v), r: 4 }, svg);

  // crosshair hover
  const cross = el("line", { class: "crosshair", y1: m.t, y2: m.t + ih, visibility: "hidden" }, svg);
  const hdot = el("circle", { class: "dot", r: 4, visibility: "hidden" }, svg);
  const hit = el("rect", { x: m.l, y: 0, width: iw, height: h, fill: "transparent" }, svg);
  hit.addEventListener("mousemove", (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * w;
    const tt = window * (1 - (px - m.l) / iw);
    let best = points[0];
    for (const p of points) if (Math.abs(p.t - tt) < Math.abs(best.t - tt)) best = p;
    cross.setAttribute("x1", x(best.t)); cross.setAttribute("x2", x(best.t));
    hdot.setAttribute("cx", x(best.t)); hdot.setAttribute("cy", y(best.v));
    cross.setAttribute("visibility", "visible"); hdot.setAttribute("visibility", "visible");
    showTip(e, best.t < 0.5 ? "now" : `${best.t.toFixed(0)}s ago`, `Form ${best.v}`);
  });
  hit.addEventListener("mouseleave", () => {
    cross.setAttribute("visibility", "hidden"); hdot.setAttribute("visibility", "hidden"); hideTip();
  });
}

/**
 * Vertical bar chart. data: [{label, value, title}] · yMax optional
 */
export function bars(container, data, { yMax, empty = "No data yet", unit = "", ticks } = {}) {
  const { svg, w, h } = frame(container);
  const m = { l: 30, r: 8, t: 8, b: 20 };
  const iw = w - m.l - m.r, ih = h - m.t - m.b;
  const max = yMax ?? Math.max(1, ...data.map((d) => d.value));
  const y = (v) => m.t + ih * (1 - v / max);
  const tickVals = ticks ?? [0, Math.round(max / 2), max];

  for (const v of tickVals) {
    el("line", { class: "grid-line", x1: m.l, x2: w - m.r, y1: y(v), y2: y(v) }, svg);
    el("text", { class: "axis-label", x: m.l - 6, y: y(v) + 3.5, "text-anchor": "end" }, svg).textContent = v;
  }
  if (!data.length || data.every((d) => !d.value)) {
    el("text", { class: "empty-msg", x: m.l + iw / 2, y: m.t + ih / 2, "text-anchor": "middle" }, svg).textContent = empty;
    if (!data.length) return;
  }

  const n = data.length;
  const slot = iw / n;
  const bw = Math.min(28, Math.max(3, slot - 2));      // 2px surface gap between bars
  const labelEvery = Math.ceil(n / Math.max(1, Math.floor(iw / 34)));
  data.forEach((d, i) => {
    const cx = m.l + slot * i + slot / 2;
    const top = y(d.value), base = y(0);
    const hgt = Math.max(0, base - top);
    if (hgt > 0) {
      const r = Math.min(4, bw / 2, hgt);
      // rounded data-end only, square at the baseline
      const x0 = cx - bw / 2, x1 = cx + bw / 2;
      el("path", {
        class: "bar",
        d: `M${x0},${base}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x1 - r}Q${x1},${top} ${x1},${top + r}V${base}Z`,
      }, svg);
    }
    if (i % labelEvery === 0 || i === n - 1) {
      el("text", { class: "axis-label", x: cx, y: h - 4, "text-anchor": "middle" }, svg).textContent = d.label;
    }
    const hit = el("rect", { x: m.l + slot * i, y: m.t, width: slot, height: ih, fill: "transparent" }, svg);
    hit.addEventListener("mousemove", (e) => showTip(e, d.title ?? d.label, `${d.value}${unit}`));
    hit.addEventListener("mouseleave", hideTip);
  });
}
