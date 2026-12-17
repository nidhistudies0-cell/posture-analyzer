// demo.js — generates a synthetic, side-on squatting skeleton so the dashboard
// can be shown without a camera. Everything it produces is simulated; the UI
// labels it as such.

const W = 1280, H = 720;
const rad = (d) => (d * Math.PI) / 180;
const rot = ([x, y], deg) => {
  const a = rad(deg);
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];

export const DEMO_SIZE = { w: W, h: H };

export function demoLandmarks(now) {
  const T = 3200;                       // ms per rep
  const phase = (now % T) / T;
  const rep = Math.floor(now / T);
  // every 4th rep is a shallow one, so the coaching feedback is visible
  const bottom = rep % 4 === 3 ? 108 : 82;
  const K = (175 + bottom) / 2 + ((175 - bottom) / 2) * Math.cos(phase * 2 * Math.PI);
  const depth = (175 - K) / 95;         // 0 standing … 1 deep
  const Hh = K * 0.88 + 18;             // hip fold follows the knee

  const S = 1.12;                       // figure scale
  const ankle = [680, 660];
  const a = (180 - K) * 0.42;           // shin leans forward
  const knee = add(ankle, [Math.sin(rad(a)), -Math.cos(rad(a))], 150 * S);
  const u = [-Math.sin(rad(a)), Math.cos(rad(a))];
  const vA = rot(u, K), vB = rot(u, -K);
  const v = vA[0] < vB[0] ? vA : vB;    // hips travel backwards
  const hip = add(knee, v, 150 * S);
  const w2 = [-v[0], -v[1]];
  const sA = rot(w2, Hh), sB = rot(w2, -Hh);
  const s = sA[1] < sB[1] ? sA : sB;    // torso points up
  const shoulder = add(hip, s, 190 * S);
  const ear = add(add(shoulder, s, 48 * S), [14, 0]);
  const nose = add(ear, [30, 6]);
  const phi = rad(90 - 90 * depth);     // arms reach forward as you sink
  const elbow = add(shoulder, [Math.cos(phi), Math.sin(phi)], 92 * S);
  const wrist = add(elbow, [Math.cos(phi - 0.15), Math.sin(phi - 0.15)], 82 * S);
  const heel = add(ankle, [-30, 18]);
  const toe = add(ankle, [66, 20]);

  const jitter = () => (Math.random() - 0.5) * 2;
  const pt = ([x, y], off = [0, 0]) => ({
    x: (x + off[0] + jitter()) / W, y: (y + off[1] + jitter()) / H, z: 0, visibility: 0.99,
  });
  const far = [-8, -4];                 // the far (left) side, slightly offset

  const lm = new Array(33);
  lm[0] = pt(nose);
  for (const i of [1, 2, 3, 4, 5, 6]) lm[i] = pt(add(nose, [-8, -8]));
  lm[7] = pt(ear, far); lm[8] = pt(ear);
  lm[9] = pt(add(nose, [-4, 12]), far); lm[10] = pt(add(nose, [-4, 12]));
  lm[11] = pt(shoulder, far); lm[12] = pt(shoulder);
  lm[13] = pt(elbow, far); lm[14] = pt(elbow);
  lm[15] = pt(wrist, far); lm[16] = pt(wrist);
  for (const i of [17, 19, 21]) lm[i] = pt(add(wrist, [8, 4]), far);
  for (const i of [18, 20, 22]) lm[i] = pt(add(wrist, [8, 4]));
  lm[23] = pt(hip, far); lm[24] = pt(hip);
  lm[25] = pt(knee, far); lm[26] = pt(knee);
  lm[27] = pt(ankle, far); lm[28] = pt(ankle);
  lm[29] = pt(heel, far); lm[30] = pt(heel);
  lm[31] = pt(toe, far); lm[32] = pt(toe);
  return lm;
}
