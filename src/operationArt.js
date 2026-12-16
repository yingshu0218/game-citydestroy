import { T, Batch, PI } from "./core.js";
import { loft, wakeMesh } from "./armada.js";

// Local forward is -X. Each moving part has a separate pivot. A whole
// formation shares the same baked panels, paint, and rotor geometry.
const graphite = 0x202938,
  shadow = 0x111a26,
  steel = 0x516176,
  edge = 0xaab8c3,
  windowBlue = 0x19384e,
  sand = 0xb3ab8a,
  olive = 0x535f51,
  sage = 0x838f7b,
  orange = 0xf46928,
  white = 0xe5e3d7,
  sides = [-1, 1];

function body(g, stations, palette, z0 = 0) {
  loft(
    g,
    stations.map(([x, y, h, z]) => [
      [x, y + h, z0 - z * 0.59],
      [x, y + h, z0 + z * 0.59],
      [x, y + h * 0.4, z0 + z],
      [x, y - h * 0.61, z0 + z * 0.89],
      [x, y - h, z0 + z * 0.55],
      [x, y - h, z0 - z * 0.55],
      [x, y - h * 0.61, z0 - z * 0.89],
      [x, y + h * 0.4, z0 - z],
    ]),
    palette,
  );
}
function drum(g, x, y, z, rs, axis, color, cap, segments = 16) {
  const rings = rs.map(([dx, r]) =>
    Array.from({ length: segments }, (_, i) => {
      const s = Math.sin((2 * PI * i) / segments) * r,
        c = Math.cos((2 * PI * i) / segments) * r;
      return axis === 0
        ? [x + dx, y + c, z + s]
        : axis === 1
          ? [x + c, y + dx, z + s]
          : [x + c, y + s, z + dx];
    }),
  );
  for (let i = 1; i < rings.length; i++)
    for (let j = 0; j < segments; j++) {
      const a = rings[i - 1],
        b = rings[i],
        k = (j + 1) % segments;
      g.face(a[j], a[k], b[k], b[j], j % 3 === 1 ? color[1] : color[0]);
    }
  for (const line of [rings[0], rings.at(-1)])
    for (let i = 2; i < line.length; i++)
      g.face(line[0], line[i - 1], line[i], null, cap);
}
function fin(g, z, x, y, w, h, color) {
  const section = (offset) => [
    [x, y, z + offset],
    [x + w, y, z + offset],
    [x + w * 1.25, y + h, z + offset],
    [x + w * 0.91, y + h, z + offset],
  ];
  loft(g, [section(-0.076), section(0.076)], [color, steel, orange, color]);
}
function dart() {
  const g = new Batch();
  body(
    g,
    [
      [-3.88, 0.04, 0.08, 0.19],
      [-1.46, 0, 0.51, 0.85],
      [0.48, 0, 0.58, 1.06],
      [2.35, 0.12, 0.41, 0.64],
    ],
    [steel, graphite, steel, graphite, shadow, graphite, steel, graphite],
  );
  for (const s of sides) {
    const strip = (z, l, r, h) => [
      [l, h, s * z],
      [r, h + 0.046, s * z],
      [r, h - 0.082, s * z],
      [l, h - 0.15, s * z],
    ];
    loft(
      g,
      [
        strip(0.51, -3.02, 1.68, 0.32),
        strip(2.68, -0.88, 2.38, 0.19),
        strip(5.79, 2.29, 3.47, 0.37),
      ],
      [steel, edge, graphite, edge],
    );
    g.face(
      [-1.28, 0.35, s * 1.48],
      [0.04, 0.34, s * 1.46],
      [2.64, 0.415, s * 5.28],
      null,
      graphite,
    );
    g.line([1.57, 0.397, s * 4.95], [2.94, 0.402, s * 4.95], 0.138, orange);
    g.line([1.21, 0.373, s * 4.63], [2.83, 0.389, s * 4.63], 0.063, white);
    fin(g, s * 1.33, 0.55, 0.2, 1.24, 1.09, graphite);
    g.box(0.04, 0.49, s * 0.61, 1.64, 0.08, 0.11, edge);
  }
  drum(
    g,
    2.36,
    0.12,
    0,
    [
      [-0.1, 0.42],
      [0.23, 0.31],
    ],
    0,
    [graphite, steel],
    orange,
  );
  g.box(-1.42, 0.506, 0, 1.19, 0.08, 0.58, windowBlue);
  return g.geo();
}
function tiltWing() {
  const g = new Batch();
  body(
    g,
    [
      [-9, -0.37, 0.32, 0.54],
      [-7.27, -0.16, 1.46, 1.72],
      [-5.13, 0, 1.97, 1.97],
      [2.69, 0.02, 2, 2.03],
      [5.3, 0.49, 1.13, 1.41],
      [10.2, 1.52, 0.41, 0.46],
    ],
    [sage, olive, olive, graphite, graphite, graphite, olive, olive],
  );
  body(
    g,
    [
      [-8.25, 0.44, 0.12, 0.82],
      [-6.18, 1.03, 1.03, 1.91],
      [-4.1, 1.13, 0.98, 1.86],
    ],
    [
      windowBlue,
      windowBlue,
      windowBlue,
      steel,
      steel,
      steel,
      windowBlue,
      windowBlue,
    ],
  );
  g.line([-8.39, 0.58, 0], [-6.18, 2.1, 0], 0.14, olive);
  g.box(0.57, 1.8, 0, 3.2, 0.67, 17.88, sage);
  g.box(0.47, 1.47, 0, 2.65, 0.55, 16.28, olive);
  g.box(9.38, 1.71, 0, 2.15, 0.26, 8.67, sage);
  for (const s of sides) {
    g.line([-8.03, 0.62, 0.85 * s], [-6.24, 1.62, s * 1.92], 0.15, sage);
    g.line([-6.24, 1.62, s * 1.92], [-4.19, 1.74, s * 1.91], 0.13, sage);
    g.box(-5.66, 1.22, s * 1.93, 0.15, 1.43, 0.1, olive);
    g.box(-1.18, -0.13, s * 2, 4.65, 2.86, 0.1, sage);
    for (let j = 0; j < 4; j++) {
      g.box(-2.89 + j * 1.29, 0.51, s * 2.08, 0.91, 0.75, 0.095, graphite);
      g.box(-2.89 + j * 1.29, 0.55, s * 2.14, 0.8, 0.53, 0.045, windowBlue);
    }
    g.box(-1.04, -0.4, s * 2.08, 4.19, 0.22, 0.07, orange);
    g.box(2.23, 0.24, s * 2.06, 0.96, 0.13, 0.058, white);
    g.box(2.23, 0.24, s * 2.06, 0.16, 0.97, 0.058, white);
    for (const x of [-5.87, 2.38]) {
      g.line([x, -1, s * 1.27], [x + 0.21, -2.49, s * 1.94], 0.22, steel);
      drum(
        g,
        x + 0.21,
        -2.5,
        s * 1.93,
        [
          [-0.25, 0.43],
          [0.25, 0.43],
        ],
        2,
        [shadow, graphite],
        steel,
      );
    }
    fin(g, s * 3.82, 8.11, 1.77, 2.07, 2.76, olive);
    body(
      g,
      [
        [-2.72, 1.64, 0.32, 0.66],
        [-1.64, 1.63, 1.06, 1.17],
        [2.19, 1.69, 1.04, 1.23],
        [3.54, 1.84, 0.68, 0.72],
      ],
      [sage, sage, olive, olive, graphite, olive, olive, sage],
      s * 8.88,
    );
    g.box(2.82, 1.83, s * 8.9, 1.35, 1.22, 1.8, graphite);
    drum(
      g,
      0.09,
      2.79,
      s * 8.88,
      [
        [-0.41, 0.78],
        [0.12, 0.72],
        [0.63, 0.25],
      ],
      1,
      [graphite, steel],
      edge,
    );
    for (let j = 0; j < 6; j++)
      g.box(-1.48 + j * 0.4, 1.85, s * 10.061, 0.219, 0.91, 0.052, graphite);
    g.box(-1.99, 1.79, s * 9.99, 0.51, 0.66, 0.146, orange);
  }
  return g.geo();
}
function rotor() {
  const g = new Batch();
  drum(
    g,
    0,
    0,
    0,
    [
      [-0.16, 0.55],
      [0.18, 0.45],
      [0.45, 0.12],
    ],
    1,
    [graphite, steel],
    edge,
  );
  for (let j = 0; j < 4; j++) {
    g.base(0, 0, 0, j * PI * 0.5);
    g.line([0, 0, 0], [1.06, 0, 0], 0.19, steel);
    g.face(
      [0.51, 0.015, 0.12],
      [7.39, -0.21, 0.64],
      [7.35, -0.21, 0.08],
      [0.9, 0, -0.4],
      graphite,
    );
    g.face(
      [7.39, -0.21, 0.64],
      [7.82, -0.23, 0.73],
      [7.87, -0.23, 0.15],
      [7.35, -0.21, 0.08],
      sand,
    );
  }
  return g.geo();
}

function ferry() {
  const g = new Batch();
  body(
    g,
    [
      [-13, 0.48, 1.1, 5.9],
      [-11, 0.32, 1.35, 7.18],
      [9, 0.34, 1.35, 7.17],
      [13, 0.37, 1.12, 6.11],
    ],
    [steel, graphite, shadow, graphite, shadow, graphite, shadow, graphite],
  );
  g.box(0, 1.57, 0, 26, 0.39, 11.53, steel);
  for (const s of sides) {
    const z = s * 5.32;
    g.box(1, 2.56, z, 23, 1.78, 1.36, sage);
    g.box(-0.74, 3.41, z, 19, 0.14, 1.43, edge);
    for (let j = 0; j < 14; j++) {
      const x = -10.83 + j * 1.57;
      g.box(x, 0.76, 6.97 * s, 1.29, 1.44, 0.59, graphite);
      g.box(x, 2.6, s * 6, 0.15, 1.59, 0.21, steel);
      if (j % 2 === 0) g.box(x, 1.79, s * 3.25, 1.61, 0.058, 0.169, white);
    }
    g.box(4.06, 4.71, z, 4.91, 2.65, 2.48, olive);
    g.box(3.94, 5.62, z, 5.06, 0.82, 2.64, windowBlue);
    g.box(3.99, 6.19, z, 5.36, 0.3, 2.97, sage);
    for (let j = 0; j < 5; j++)
      g.box(1.71 + j * 1.09, 5.64, z + s * 1.32, 0.13, 1, 0.18, olive);
    g.box(5.12, 6.69, z, 1.16, 0.71, 1.2, steel);
    g.line([5, 6.29, z], [5, 9.1, z], 0.124, graphite);
    g.box(4.98, 9.1, z, 0.29, 0.22, 0.29, orange);
    for (let i = 0; i < 24; i++) {
      const a = (i * PI) / 12,
        b = a + PI / 12;
      const rim = (u, r) => [
        10,
        4.91 + r * Math.cos(u),
        s * 3.69 + r * Math.sin(u),
      ];
      g.line(rim(a, 2.86), rim(b, 2.86), 0.48, steel);
      g.face(
        rim(a, 2.72),
        rim(b, 2.72),
        rim(b, 0.16),
        rim(a, 0.16),
        i % 2 ? graphite : shadow,
      );
    }
    drum(
      g,
      10,
      4.91,
      s * 3.69,
      [
        [-0.61, 0.49],
        [0.62, 0.49],
      ],
      0,
      [graphite, steel],
      orange,
    );
  }
  return g.geo();
}
function door() {
  const g = new Batch();
  g.box(-4.15, 0, 0, 8.3, 0.35, 7.43, steel);
  for (let i = 0; i < 20; i++)
    g.box(-0.21 - i * 0.409, 0.19, 0, 0.081, 0.124, 6.93, graphite);
  for (const s of sides)
    for (let i = 0; i < 12; i++)
      g.box(
        -0.34 - i * 0.68,
        0.21,
        s * 3.55,
        0.68,
        0.25,
        0.38,
        i % 2 ? sand : graphite,
      );
  return g.geo();
}
function carrier() {
  const g = new Batch();
  body(
    g,
    [
      [-4.25, 0.89, 0.41, 1.52],
      [-2.86, 1.45, 0.82, 1.95],
      [2.11, 1.49, 0.85, 1.95],
      [3.98, 1.28, 0.78, 1.81],
    ],
    [sage, olive, olive, graphite, shadow, graphite, olive, olive],
  );
  body(
    g,
    [
      [-2.5, 2, 0.24, 1.37],
      [-1.39, 2.46, 0.58, 1.21],
      [1.75, 2.41, 0.55, 1.3],
      [2.72, 2.24, 0.21, 1.52],
    ],
    [olive, steel, olive, olive, olive, olive, olive, steel],
  );
  for (const side of sides) {
    g.face(
      [-2.45, 2.36, side * 0.06],
      [-1.51, 3.01, side * 0.06],
      [-1.51, 3.01, side * 0.73],
      [-2.45, 2.36, side * 0.79],
      windowBlue,
    );
    g.line([-2.45, 2.36, side * 0.81], [-1.51, 3.01, side * 0.75], 0.083, sage);
    g.box(-0.24, 2.64, side * 1.24, 1.47, 0.42, 0.19, windowBlue);
    g.box(1.11, 2.64, side * 1.24, 0.89, 0.42, 0.19, windowBlue);
    g.box(0.1, 1.95, side * 1.995, 3.13, 0.12, 0.075, sand);
    g.line([-2.91, 2.07, side * 1.48], [-3.97, 1.31, side * 1.38], 0.07, steel);
    for (const x of [-2.78, -0.95, 0.95, 2.78]) {
      drum(
        g,
        x,
        0.72,
        2.176 * side,
        [
          [-0.046, 0.18],
          [0.046, 0.18],
        ],
        2,
        [steel, graphite],
        graphite,
        8,
      );
      for (let i = 0; i < 6; i++) {
        const d = (PI * i) / 3;
        g.box(
          x + 0.28 * Math.cos(d),
          0.72 + 0.28 * Math.sin(d),
          side * 2.187,
          0.083,
          0.083,
          0.043,
          edge,
        );
      }
    }
  }
  g.box(0.36, 3.12, 0, 1.86, 0.38, 1.7, olive);
  g.box(-0.38, 3.25, 0, 0.51, 0.27, 1.51, orange);
  for (const s of sides) {
    for (const x of [-2.78, -0.95, 0.95, 2.78]) {
      const z = 1.78 * s;
      drum(
        g,
        x,
        0.72,
        z,
        [
          [-0.34, 0.62],
          [-0.25, 0.72],
          [0.25, 0.72],
          [0.34, 0.62],
        ],
        2,
        [shadow, graphite],
        graphite,
      );
      drum(
        g,
        x,
        0.72,
        2.13 * s,
        [
          [-0.04, 0.4],
          [0.04, 0.4],
        ],
        2,
        [sage, steel],
        olive,
        10,
      );
      g.box(x, 1.65, z, 1.69, 0.26, 0.86, sage);
      g.box(x, 1.96, z, 1.5, 0.32, 0.39, olive);
    }
    g.line([1.93, 2.66, s * 1.04], [2.62, 4.19, s * 1.04], 0.07, graphite);
    g.box(-3.97, 1.23, s * 1.22, 0.38, 0.31, 0.53, white);
    g.box(3.95, 1.55, 1.21 * s, 0.13, 0.23, 0.5, orange);
  }
  return g.geo();
}
export function motorPool(ev) {
  const geometry = new Map();
  const material = new T.MeshPhongMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    shininess: 25,
    specular: 0x435364,
  });
  ev.paint = material;
  function part(build, parent, x = 0, y = 0, z = 0) {
    if (!geometry.has(build)) geometry.set(build, build());
    const mesh = new T.Mesh(geometry.get(build), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function make(build, name) {
    const mesh = part(build, ev.root);
    mesh.visible = false;
    mesh.name = name;
    return mesh;
  }
  return {
    dart: () => make(dart, "灰燕 · 无人机"),
    rotor: () => {
      const mesh = make(tiltWing, "鹗 · 双旋翼机");
      mesh.blades = sides.map((s) => part(rotor, mesh, 0.09, 3.36, 8.88 * s));
      return mesh;
    },
    landing: () => {
      const mesh = make(ferry, "潮行 · 气垫艇");
      mesh.door = part(door, mesh, -13, 1.62);
      mesh.wake = wakeMesh();
      mesh.wake.scale.set(0.445, 0.57, 0.6);
      mesh.add(mesh.wake);
      return mesh;
    },
    rover: () => make(carrier, "岩甲 · 无人车"),
  };
}
