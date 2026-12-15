// Fictional shoreline set. The tower silhouette has separate animation layers.
import { Batch, PI, S, V, T } from "./core.js";
const olive = 0x5c6544,
  light = 0x808560,
  mat = 0x474e39,
  shadow = 0x272d24,
  edge = 0x999780,
  charcoal = 0x2d302f,
  sand = 0xad996e;
const up = V(0, 1, 0);
function tube(g, a, b, r, c, facets = 10, r2 = r) {
  const A = V(...a),
    B = V(...b),
    dir = B.clone().sub(A).normalize();
  const x = dir
      .clone()
      .cross(Math.abs(dir.y) > 0.97 ? V(1, 0, 0) : up)
      .normalize(),
    y = dir.clone().cross(x);
  function circle(i) {
    const angle = (i * 2 * PI) / facets;
    return x
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(y, Math.sin(angle));
  }
  for (let i = 0; i < facets; i++) {
    const u = circle(i),
      v = circle(i + 1);
    const a0 = A.clone().addScaledVector(u, r).toArray(),
      a1 = A.clone().addScaledVector(v, r).toArray();
    const b0 = B.clone().addScaledVector(u, r2).toArray(),
      b1 = B.clone().addScaledVector(v, r2).toArray();
    g.face(a0, a1, b1, b0, c);
    g.face(a1, a0, a, null, c);
    g.face(b0, b1, b, null, c);
  }
}
function column(g, x, y, z, w, h, col, top = w, n = 12) {
  tube(g, [x, y, z], [x, y + h, z], w, col, n, top);
}
function along(g, a, b, r, c) {
  tube(g, a, b, r, c, 8);
}
function block(g, x, y, z, w, h, d, c, bevel = 0.12) {
  const p = [
    [w, -d + bevel],
    [w, d - bevel],
    [w - bevel, d],
    [-w + bevel, d],
    [-w, d - bevel],
    [-w, -d + bevel],
    [-w + bevel, -d],
    [w - bevel, -d],
  ];
  for (let j = 0; j < 8; j++) {
    const at = (i, t) => [
      x + p[i % 8][0] * (1 - 0.075 * t),
      y + t * h,
      z + p[i % 8][1] * (1 - 0.075 * t),
    ];
    g.face(at(j, 0), at(j, 1), at(j + 1, 1), at(j + 1, 0), c);
    g.face(at(j, 1), [x, y + h, z], at(j + 1, 1), null, c);
  }
}
function crew(g, x, z, a, pose) {
  g.base(x, 0.4, z, a);
  for (const s of [-1, 1]) {
    const f = s * 0.155;
    g.box(f, 0.092, f, 0.34, 0.16, 0.18, charcoal);
    tube(g, [0, 0.86, f * 0.74], [f, 0.13, f], 0.131, mat, 6, 0.086);
    g.box(f * 0.77, 0.45, f, 0.207, 0.22, 0.21, olive);
    const elbow = [0.14, 1.08 + pose * 0.2, s * 0.32];
    along(g, [0, 1.36, s * 0.227], elbow, 0.103, olive);
    const hand = [0.32, 1.19 + pose * 0.4, s * 0.106];
    along(g, elbow, hand, 0.082, mat);
    along(g, hand, [0.36, hand[1] + 0.05, s * 0.085], 0.063, 0xa58265);
  }
  block(g, 0, 0.81, 0, 0.17, 0.61, 0.244, olive, 0.07);
  block(g, 0, 1, 0, 0.205, 0.41, 0.26, mat, 0.058);
  g.box(-0.25, 1.16, 0, 0.146, 0.41, 0.39, 0x64654c);
  g.box(0.2, 1.17, 0, 0.048, 0.095, 0.113, 0xc0ad7b);
  column(g, 0.036, 1.396, 0, 0.127, 0.259, 0xa58569, 0.15, 9);
  column(g, 0.021, 1.59, 0, 0.189, 0.144, olive, 0.132, 10);
  column(g, 0.021, 1.58, 0, 0.196, 0.035, mat, 0.199);
  g.box(0.178, 1.545, 0, 0.036, 0.058, 0.191, 0x232a2c);
  g.base();
}
function truck(g) {
  // Faded utility truck with a raised box-pack silhouette.
  g.box(0, 1.02, 0, 9.33, 0.43, 2.46, shadow);
  g.box(-0.2, 1.29, 0, 9.05, 0.26, 2.73, mat);
  for (const s of [-1, 1]) {
    for (const x of [-3.35, -1.82, 1.61, 3.21]) {
      tube(g, [x, 0.704, s * 0.864], [x, 0.704, s * 1.41], 0.672, 0x242526, 14);
      tube(g, [x, 0.704, s * 1.4], [x, 0.704, s * 1.452], 0.433, charcoal);
      tube(g, [x, 0.704, s * 1.448], [x, 0.704, s * 1.49], 0.302, mat);
      tube(g, [x, 0.704, s * 1.49], [x, 0.704, s * 1.516], 0.118, light, 8);
      g.box(x, 1.437, s * 1.305, 1.43, 0.107, 0.416, olive);
    }
    block(g, -0.16, 0.65, s * 1.19, 0.71, 0.65, 0.225, olive, 0.05);
    for (const x of [-0.61, 0.3])
      g.box(x, 0.95, s * 1.42, 0.053, 0.59, 0.056, shadow);
    for (const x of [-1.12, 3.95]) {
      g.line([x, 1.19, s * 1.15], [x, 0.93, s * 1.95], 0.26, mat);
      column(g, x, 0.17, s * 1.95, 0.104, 1.07, 0x77756b);
      column(g, x, 0.02, s * 1.95, 0.29, 0.145, shadow);
    }
  }
  block(g, -3.35, 1.456, 0, 1.26, 1.459, 1.38, olive, 0.19);
  g.box(-3.39, 2.947, 0, 2.42, 0.115, 2.686, light);
  block(g, -1.49, 1.445, 0, 0.512, 1.061, 1.32, mat, 0.13);
  for (let i = 0; i < 6; i++)
    g.box(-1.85 + i * 0.144, 2.51, 0.1, 0.078, 0.03, 1.91, charcoal);
  for (const s of [-1, 1]) {
    g.face(
      [-4.63, 2.14, s * 0.045],
      [-4.63, 2.14, s * 1.116],
      [-4.53, 2.786, s * 1.033],
      [-4.53, 2.786, s * 0.045],
      0x293d41,
    );
    g.box(-3.48, 2.435, s * 1.323, 1.294, 0.631, 0.048, 0x283b40);
    g.box(-3.5, 1.876, s * 1.366, 1.24, 0.386, 0.033, mat);
    g.box(-3.11, 2.026, s * 1.412, 0.226, 0.036, 0.035, edge);
    g.box(-4.42, 2.44, s * 1.557, 0.109, 0.33, 0.23, shadow);
    g.line([-4.12, 2.6, s * 1.308], [-4.42, 2.55, s * 1.557], 0.04, mat);
    g.box(-4.74, 1.299, s * 0.99, 0.054, 0.225, 0.327, 0xdac99b);
  }
  g.box(-4.674, 1.14, 0, 0.138, 0.416, 2.74, mat);
  for (let i = 0; i < 6; i++)
    g.box(-4.634, 1.57 + i * 0.074, 0, 0.054, 0.042, 1.43, charcoal);
  block(g, 2, 1.45, 0, 1.54, 0.59, 1.28, olive);
  for (const s of [-1, 1]) {
    g.line([1.98, 1.754, s * 0.957], [0.94, 3.49, s * 0.957], 0.32, mat);
    g.line([2.62, 1.72, s * 0.94], [1.11, 3.51, s * 0.94], 0.14, edge);
  }
  const along = V(0.593, 0.805, 0),
    across = V(-0.805, 0.593, 0);
  for (const side of [-1, 1])
    for (const tier of [-1, 1]) {
      const origin = V(0.034, 2.677, side * 0.555).addScaledVector(
        across,
        tier * 0.533,
      );
      const pt = (t) => origin.clone().addScaledVector(along, t).toArray();
      tube(g, pt(0), pt(6.39), 0.483, tier > 0 ? olive : mat, 12);
      for (const t of [0.04, 1.31, 4.59, 6.21])
        tube(g, pt(t), pt(t + 0.117), 0.517, shadow, 12);
      tube(g, pt(6.39), pt(6.418), 0.452, 0x343a2e, 12);
      tube(g, pt(6.419), pt(6.44), 0.339, 0x474c39, 12);
      tube(g, pt(5.93), pt(6.001), 0.488, 0xb6a37a, 12);
    }
}
function turret(scene, group, index) {
  const ivory = 0xe4e2d5,
    pearl = 0xbac3c0,
    blue = 0x485561,
    iron = 0x26303a,
    brass = 0xe4a44a,
    ink = 0x161e27;
  const pivot = new T.Group(),
    tilt = new T.Group(),
    spin = new T.Group();
  const tip = new T.Object3D();
  pivot.name = "海隼 · 独立炮塔 " + (index + 1);
  pivot.position.set(0, 0.41, 5.23);
  tilt.position.set(0.08, 2.56, 0);
  tip.position.x = 4.16;
  group.add(pivot);
  pivot.add(tilt);
  tilt.add(spin, tip);

  // Weathered fixed plinth and inset amber paint around the rim.
  const z = pivot.position.z;
  column(scene, 0, 0.4, z, 2.23, 0.28, blue, 2.12, 24);
  column(scene, 0, 0.68, z, 1.95, 0.43, pearl, 1.71, 24);
  column(scene, 0, 1.11, z, 1.75, 0.094, brass, 1.75, 24);
  column(scene, 0, 1.2, z, 1.69, 0.21, iron, 1.69, 24);
  for (let i = 0; i < 12; i++) {
    const a = (PI * i) / 6;
    column(
      scene,
      2.04 * Math.cos(a),
      0.67,
      z + 2.04 * Math.sin(a),
      0.06,
      0.07,
      iron,
      0.06,
      6,
    );
  }
  const body = new Batch();
  column(body, 0, 1, 0, 1.74, 0.2, blue, 1.74, 24);
  block(body, -0.24, 1.2, 0, 1.49, 0.58, 1.32, pearl, 0.3);
  block(body, -0.83, 1.71, 0, 0.88, 1.68, 0.94, ivory, 0.22);
  for (const side of [-1, 1]) {
    const at = side * 1.03;
    block(body, 0.03, 1.7, at, 0.86, 1.21, 0.28, blue, 0.18);
    tube(body, [0.08, 2.56, at], [0.08, 2.56, side * 1.36], 0.49, pearl, 16);
    tube(
      body,
      [0.08, 2.56, side * 1.36],
      [0.08, 2.56, side * 1.41],
      0.31,
      iron,
      16,
    );
    tube(
      body,
      [0.08, 2.56, side * 1.41],
      [0.08, 2.56, side * 1.43],
      0.15,
      brass,
      12,
    );
    body.box(-1.24, 2.5, side * 0.93, 0.55, 1.03, 0.12, pearl);
    for (let i = 0; i < 5; i++)
      body.box(-1.24, 2.27 + i * 0.11, side, 0.4, 0.045, 0.035, blue);
  }
  column(body, -0.75, 3.34, 0, 1.05, 0.19, iron, 1.05, 24);
  column(body, -0.75, 3.53, 0, 1.03, 1.22, ivory, 1.03, 24);
  column(body, -0.75, 3.77, 0, 1.041, 0.064, pearl, 1.041, 24);
  column(body, -0.75, 4.56, 0, 1.041, 0.052, pearl, 1.041, 24);
  for (let i = 0; i < 7; i++) {
    const a = (i * PI) / 14,
      b = ((i + 1) * PI) / 14;
    column(
      body,
      -0.75,
      4.75 + Math.sin(a),
      0,
      1.03 * Math.cos(a),
      Math.sin(b) - Math.sin(a),
      ivory,
      1.03 * Math.cos(b),
      24,
    );
  }
  body.mesh(S.plain, true, true, pivot).name = "象牙白穹顶";

  const shroud = new Batch(),
    accent = new Batch();
  block(shroud, 0.25, -0.48, 0, 0.82, 0.96, 0.68, iron, 0.15);
  tube(shroud, [0.85, 0, 0], [1.44, 0, 0], 0.5, blue, 16, 0.35);
  tube(shroud, [1.29, 0, 0], [1.37, 0, 0], 0.4, brass, 16);
  shroud.mesh(S.plain, true, true, tilt).name = "俯仰外壳";
  for (let i = 0; i < 6; i++) {
    const y = 0.19 * Math.sin((i * PI) / 3),
      z = 0.19 * Math.cos((i * PI) / 3);
    tube(accent, [1.37, y, z], [4.13, y, z], 0.074, i % 2 ? iron : ink, 7);
  }
  for (const x of [1.62, 3.16, 3.94])
    tube(accent, [x, 0, 0], [x + 0.14, 0, 0], 0.29, blue, 14);
  accent.box(3.98, 0.28, 0, 0.09, 0.04, 0.12, brass);
  accent.mesh(S.plain, true, true, spin).name = "旋转剪影";
  return { pivot, tilt, spin, tip };
}
export function emplacement(base, group, index) {
  base.box(0, -0.7, 0, 13, 2.16, 24, 0x8c877c);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 6; j++) {
      base.box(
        -4.83 + 3.22 * i,
        0.31,
        -10 + 4 * j,
        3.19,
        0.18,
        3.97,
        [0x948e80, 0xa69e8c, 0x9c988c, 0xa9a397][(i + j * 3) % 4],
      );
    }
  const scene = new Batch();
  const rack = new Batch().base(0, 0.41, -5.64);
  truck(rack);
  rack.mesh(S.plain, true, true, group).name = "岸防车组";
  const rig = turret(scene, group, index);
  crew(scene, -2.63, 2.45, 0.28, 1);
  crew(scene, -2.22, 5.97, 0.26, 0);
  crew(scene, -4.24, -3.53, -0.19, 0);
  crew(scene, 2.76, -1.09, -0.42, 1);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const d = (i - 3.5) * 1.47;
      for (let j = 0; j < 3; j++) {
        const color = [sand, 0x938562, 0x968b6d, 0xb4a279][(i + j + index) % 4];
        block(
          scene,
          d + 0.22 * (j % 2),
          0.398 + j * 0.298,
          side * 11.37,
          0.742,
          0.299,
          0.382,
          color,
          0.124,
        );
      }
    }
  }
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      block(
        scene,
        -5.63,
        0.399,
        side * (3.92 + i * 1.47),
        0.39,
        0.86,
        0.687,
        0x97907e,
        0.1,
      );
      scene.box(
        -5.63,
        1.27,
        side * (3.92 + i * 1.47),
        0.56,
        0.04,
        0.74,
        0xcac1ab,
      );
    }
  for (const z of [8.81, 9.89, -9.6]) {
    block(scene, -3.6, 0.419, z, 1.014, 0.747, 0.461, mat, 0.06);
    for (const s of [-1, 1])
      scene.box(-3.6 + s * 0.691, 0.808, z, 0.077, 0.79, 0.96, olive);
  }
  for (const s of [-1, 1]) {
    column(scene, 5.82, 0.399, s * 9.92, 0.1, 0.94, 0x534e45);
    column(scene, 5.82, 1.34, s * 9.92, 0.103, 0.288, 0xc28432);
  }
  column(scene, -5.319, 0.399, 1.71, 0.067, 6.71, 0x5a5a51);
  for (let i = 0; i < 8; i++) {
    const q = (j, h) => [
      -5.319 + 0.19 * Math.sin(j * 0.92),
      6.868 - h - (0.143 * j) / 8,
      1.71 - j * 0.31,
    ];
    scene.face(
      q(i, 0),
      q(i + 1, 0),
      q(i + 1, 1.41),
      q(i, 1.41),
      i === 0 ? 0xc2b68f : 0x355261,
    );
    if (i > 1 && i < 7)
      scene.face(
        q(i, 0.61),
        q(i + 1, 0.61),
        q(i + 1, 0.84),
        q(i, 0.84),
        0xebe4ce,
      );
  }
  scene.mesh(S.plain, true, true, group).name = "海岸值守区";
  return { arc: V(3.84, 8.29, -5.64), rig };
}
