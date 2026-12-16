import { Batch, T, V, PI, U } from "./core.js";

// Original, fictional vehicles for the coastal event. Models face local -X.
// All of the painted panels of one vehicle share one indexed geometry.
const iron = 0x303d50,
  paint = 0x667587,
  edge = 0xb9c2c7,
  ink = 0x131e2c,
  red = 0xed482a;
export function loft(g, sections, palette) {
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i];
    for (let k = 0; k < a.length; k++) {
      const n = (k + 1) % a.length;
      g.face(a[k], a[n], b[n], b[k], palette[k % palette.length]);
    }
  }
  for (const a of [sections[0], sections.at(-1)])
    for (let k = 2; k < a.length; k++)
      g.face(a[0], a[k - 1], a[k], null, palette[0]);
}
function deckhouse(g, x, y, w, d, h, shrink, color) {
  const level = (e, scale) =>
    [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ].map(([u, v]) => [x + u * w * 0.5 * scale, e, v * d * 0.5 * scale]);
  loft(g, [level(y, 1), level(y + h, shrink)], [color]);
}
export function shipGeometry() {
  const g = new Batch();
  const stations = [
    [-41, 0.09, 7],
    [-34, 3.8, 5.75],
    [-22, 6.6, 5.4],
    [-8, 7.8, 5.35],
    [13, 7.45, 5.05],
    [31, 6.83, 4.7],
    [36, 5.8, 4.63],
  ];
  loft(
    g,
    stations.map(([x, w, y]) => [
      [x, y, w * 0.9],
      [x, y, -w * 0.9],
      [x, 2.1, -w],
      [x, 0.38, -w * 0.91],
      [x, -0.06, -w * 0.895],
      [x, -2.1, -w * 0.68],
      [x, -2.1, w * 0.68],
      [x, -0.06, w * 0.895],
      [x, 0.38, w * 0.91],
      [x, 2.1, w],
    ]),
    [
      0x85909b,
      0x516176,
      iron,
      red,
      0x212c3c,
      ink,
      0x212c3c,
      red,
      iron,
      0x556578,
    ],
  );
  for (let s of [-1, 1]) {
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1],
        b = stations[i];
      for (const h of [0.22, 0.88]) {
        g.line(
          [a[0], a[2] + h, s * a[1] * 0.9],
          [b[0], b[2] + h, s * b[1] * 0.9],
          0.075,
          edge,
        );
      }
      for (let j = 0; j < 4; j++) {
        const f = j / 4,
          x = a[0] + (b[0] - a[0]) * f,
          y = a[2] + (b[2] - a[2]) * f,
          z = s * 0.9 * (a[1] + (b[1] - a[1]) * f);
        g.box(x, y + 0.43, z, 0.079, 0.88, 0.079, paint);
      }
    }
    for (let i = 0; i < 21; i++) {
      const x = -19 + i * 2.15;
      const w = x < -8 ? 6.62 + (x + 22) * 0.086 : 7.8 - (x + 8) * 0.023;
      g.box(x, 3.86, s * w * 0.949, 1.19, 0.44, 0.17, ink);
    }
    g.box(-1.9, 7.75, s * 5.33, 9.12, 0.42, 1.56, edge);
    for (let k = 0; k < 4; k++)
      g.box(6 + 2.34 * k, 6.52, s * 5.3, 1.75, 2.6, 0.24, k === 0 ? red : iron);
    g.box(3.43, 11.86, s * 4.29, 5.3, 0.3, 0.44, red);
  }
  deckhouse(g, 0.2, 5.02, 27, 11.39, 3.1, 0.91, paint);
  deckhouse(g, 13.2, 5.04, 13, 10.19, 3.74, 0.79, iron);
  deckhouse(g, -3.3, 8.12, 12.78, 10.2, 4.37, 0.78, 0x8996a6);
  deckhouse(g, -3.85, 12.47, 11.04, 9.8, 1.5, 1.065, 0x16283c);
  g.box(-3.85, 14.05, 0, 12.34, 0.42, 10.68, edge);
  for (let s of [-1, 1]) {
    for (let i = 0; i < 6; i++)
      g.box(-8.57 + i * 1.89, 13.31, s * 5.09, 0.153, 1.49, 0.29, paint);
    for (let i = 0; i < 5; i++)
      g.box(-9.57, 13.28, s * (i + 0.33), 0.16, 0.65, 0.69, 0xffbb60);
  }
  deckhouse(g, -2.56, 14.16, 4.84, 5.3, 5.86, 0.52, iron);
  g.box(-2.56, 19.77, 0, 3.32, 0.37, 4.27, paint);
  g.box(-2.56, 22.69, 0, 0.26, 6.01, 0.26, edge);
  g.box(-2.56, 22.73, 0, 0.42, 0.3, 5.28, iron);
  g.box(-2.56, 25.69, 0, 0.41, 0.42, 0.41, red);
  for (let s of [-1, 1]) {
    g.line([-2.56, 22.36, 0], [-1.85, 14.32, s * 4.58], 0.097, iron);
    g.line([-2.56, 24.5, 0], [11.3, 13.6, s * 1.73], 0.053, ink);
    g.box(7.45, 10.7, s * 2.49, 5.73, 5.03, 3.65, 0x45596b);
    g.box(7.45, 13.06, s * 2.49, 5.93, 0.74, 3.8, ink);
    for (let i = 0; i < 4; i++)
      g.box(7.45, 10 + i * 0.57, s * 4.34, 4.74, 0.26, 0.18, 0x202c38);
    for (let i = 0; i < 4; i++)
      g.box(-19.1, 5.8, s * (i + 0.3), 5.58, 0.51, 0.73, iron);
    g.box(26.63, 4.965, s * 4.56, 14.3, 0.126, 0.2, edge);
  }
  deckhouse(g, -27.5, 5.5, 6.8, 6.33, 2.65, 0.76, 0x4c5c6e);
  deckhouse(g, -27.84, 8.12, 4.02, 3.2, 0.72, 0.84, 0x273342);
  for (let i = 0; i < 24; i++) {
    const a = (i / 12) * PI,
      b = ((i + 1) / 12) * PI;
    g.line(
      [26 + 3.46 * Math.cos(a), 5.06, 3.46 * Math.sin(a)],
      [26 + 3.46 * Math.cos(b), 5.06, 3.46 * Math.sin(b)],
      0.175,
      edge,
    );
  }
  g.box(26, 5.06, 0, 3, 0.13, 0.43, red);
  g.box(26, 5.06, 0, 0.48, 0.13, 2.9, red);
  return g.geo();
}
// The longitudinal rings share normals across their seams. Glass and
// brushed metal use the same local coordinates at every roll angle.
function fuselage(g, profile, z = 0, dy = 0, glass = false) {
  const count = glass ? 24 : 20;
  const start = g.t.length;
  const color = new T.Color(glass ? 0x25445c : z === 0 ? 0x95a3af : 0x71808d);
  let rows = 0;
  for (let j = 0; j < profile.length - 1; j++) {
    const b = profile[j],
      c = profile[j + 1];
    const a = profile[Math.max(j - 1, 0)],
      d = profile[Math.min(j + 2, profile.length - 1)];
    for (let f = 0; f < (j + 2 === profile.length ? 6 : 5); f++) {
      const t = f / 5;
      const [x, w, h, l] = b.map(
        (v, n) =>
          0.5 *
          (2 * v +
            (-a[n] + c[n]) * t +
            (2 * a[n] - 5 * v + 4 * c[n] - d[n]) * t * t +
            (-a[n] + 3 * v - 3 * c[n] + d[n]) * t * t * t),
      );
      for (let i = 0; i < count; i++) {
        const angle = (i * 2 * PI) / count,
          cs = Math.cos(angle),
          sn = Math.sin(angle);
        const round = (v) =>
          Math.sign(v) * Math.abs(v) ** (glass ? 0.95 : 0.78);
        g.p.push(
          x,
          (h + l) * 0.5 + dy + round(cs) * (h - l) * 0.5,
          z + round(sn) * Math.max(w, 0.018),
        );
        const tone = glass ? 1 : 0.82 + 0.15 * cs;
        g.c.push(color.r * tone, color.g * tone, color.b * tone);
        g.t.push(glass ? 13 : 14);
        g.u.push(j + t, i / count);
        if (rows > 0) {
          const u = start + (rows - 1) * count + i,
            v = start + (rows - 1) * count + ((i + 1) % count);
          g.idx.push(u, v, u + count, v, v + count, u + count);
        }
      }
      rows++;
    }
  }
  for (const base of [start, start + (rows - 1) * count]) {
    for (let i = 1; i < count - 1; i++)
      g.idx.push(base, base + i, base + i + 1);
  }
  if (glass) {
    for (const j of [5, 14]) {
      for (let i = -5; i < 5; i++) {
        const at = (k) => {
          const n = 3 * (start + j * count + ((k + count) % count));
          return [g.p[n], g.p[n + 1] + 0.019, g.p[n + 2]];
        };
        g.line(at(i), at(i + 1), 0.064, 0x26343e);
      }
    }
  }
}
function wing(g, outline, h, color) {
  const vertical =
    Math.max(...outline.map((p) => p[1])) -
      Math.min(...outline.map((p) => p[1])) >
    2;
  const bottom = outline.map(([x, y, z]) =>
    vertical
      ? [x, y, z - Math.sign(z) * h]
      : [
          x,
          y -
            h *
              Math.max(
                0.21,
                1 -
                  (0.68 * Math.abs(z)) /
                    Math.max(...outline.map((p) => Math.abs(p[2]))),
              ),
          z,
        ],
  );
  const points = outline.map(([x, y, z]) => new T.Vector2(x, vertical ? y : z));
  for (const [a, b, c] of T.ShapeUtils.triangulateShape(points, [])) {
    g.face(outline[a], outline[b], outline[c], null, color, 15);
    g.face(
      bottom[c],
      bottom[b],
      bottom[a],
      null,
      vertical ? color : 0x59646e,
      15,
    );
  }
  for (let j = 0; j < outline.length; j++) {
    const n = (j + 1) % outline.length;
    g.face(
      outline[j],
      outline[n],
      bottom[n],
      bottom[j],
      j === 0 ? 0x929eab : 0x324052,
    );
  }
}
export function aircraftPaint() {
  const m = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    shininess: 54,
    specular: 0x52667c,
    emissive: 0x090d11,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.airSun = U.sun;
    shader.uniforms.airDay = U.day;
    shader.vertexShader =
      "attribute float tile;varying vec4 vAir;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n vAir=vec4(position,tile);",
      );
    shader.fragmentShader =
      "varying vec4 vAir;uniform vec3 airSun;uniform float airDay;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
     vec3 q=vAir.xyz;
     vec3 n=inverseTransformDirection(normal,viewMatrix);
     vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
     vec3 sky=reflect(-eye,n);
     float sunDot=max(0.,dot(sky,airSun));
     float rim=pow(1.-clamp(dot(n,eye),0.,1.),3.);
     if(vAir.w>12.5&&vAir.w<13.5){
        vec3 reflection=mix(vec3(.021,.051,.089),vec3(.31,.53,.73),smoothstep(.0,.8,sky.y));
        reflection+=vec3(.77,.48,.25)*exp(-17.*abs(sky.y-.085));
        outgoingLight=outgoingLight*.34+airDay*(reflection*(.53+.47*rim)+vec3(1.,.79,.4)*pow(sunDot,116.)*2.7);
     }else if(vAir.w>13.5){
        float wing=step(14.5,vAir.w);
        vec2 st=mix(vec2(q.x*.62,atan(q.z,q.y)*.8),vec2(.78*q.x-.46*abs(q.z),abs(q.z)*.65+q.y*.38),wing);
        vec2 delta=abs(fract(st+.5)-.5);
        vec2 line=1.-smoothstep(vec2(.003),vec2(.009)+fwidth(st),delta);
        float coverage=1.-smoothstep(.18,.67,length(fwidth(st)));
        float panel=fract(sin(dot(floor(st),vec2(4.5,31.7)))*437.21);
        outgoingLight*=1.+coverage*((panel-.5)*.136-.24*max(line.x,line.y));
        outgoingLight+=airDay*(vec3(.09,.16,.22)*rim+vec3(1.,.84,.68)*pow(sunDot,84.)*.34);
     }
     #include <opaque_fragment>
   `,
      );
  };
  return m;
}
// Changfeng is a fictional long-wing aircraft. Its wing edges, windows,
// markings and nacelle silhouettes share one mesh across all three groups.
function longWing() {
  const g = new Batch(),
    slate = 0x647585,
    stripe = 0xc78d48;
  fuselage(g, [
    [-23.8, 0.15, -0.1, -0.46],
    [-22.76, 0.99, 0.63, -1.13],
    [-20.4, 1.64, 1.28, -1.59],
    [-17.2, 1.87, 1.9, -1.79],
    [-14.8, 1.99, 2.08, -1.88],
    [-9, 1.98, 1.89, -1.94],
    [2.8, 1.97, 1.88, -1.95],
    [8.9, 1.86, 1.76, -1.73],
    [15.8, 1.23, 1.48, -0.34],
    [21.3, 0.67, 1.39, 0.27],
    [23.67, 0.16, 1.16, 0.84],
  ]);
  fuselage(
    g,
    [
      [-20.3, 0.31, 1.36, 0.91],
      [-18.72, 1.19, 2.14, 0.98],
      [-16.8, 1.41, 2.47, 1.1],
      [-14.65, 1.16, 2.22, 1.02],
      [-13.2, 0.34, 1.95, 1.2],
    ],
    0,
    0,
    true,
  );
  // One high swept fin. Both faces get a narrow painted band.
  wing(
    g,
    [
      [9.7, 1.36, 0.19],
      [17.4, 9.72, 0.19],
      [20.9, 9.72, 0.19],
      [20.4, 1.13, 0.19],
    ],
    0.38,
    slate,
  );
  for (const s of [-1, 1]) {
    g.line([17.39, 9.41, s * 0.208], [20.84, 9.41, s * 0.208], 0.23, stripe);
    g.line([17.6, 8.67, s * 0.208], [20.7, 8.67, s * 0.208], 0.09, iron);
    g.line([18.93, 9.25, s * 0.204], [18.38, 1.85, s * 0.204], 0.07, iron);
    wing(
      g,
      [
        [13.34, 1.38, s * 0.28],
        [19.93, 1.43, s * 9.94],
        [21.73, 1.42, s * 10.07],
        [20.14, 1.27, s * 0.41],
      ],
      0.49,
      slate,
    );
    g.line([19.9, 1.45, s * 9.72], [21.72, 1.44, s * 9.9], 0.128, stripe);
    // Slight droop in the outer wing, with sharp inset edges and panel seams.
    const sections = [
      [-10.7, 3.72, 1.12, 1.41, 1.22],
      [-4.02, 6.95, 10.12, 1.21, 0.98],
      [2.13, 9.22, 18.8, 0.86, 0.65],
      [9.42, 12.69, 28, 0.043, 0.41],
      [12.36, 14.35, 31.78, -0.39, 0.24],
    ];
    const line = (row, t, dy = 0) => [
      row[0] + (row[1] - row[0]) * t,
      row[3] + dy,
      s * row[2],
    ];
    for (let i = 1; i < sections.length; i++) {
      const l = sections[i - 1],
        r = sections[i];
      const top = (row, t) => line(row, t),
        bottom = (row, t) => line(row, t, -row[4]);
      g.face(
        top(l, 0),
        top(r, 0),
        top(r, 1),
        top(l, 1),
        i === 4 ? 0x73828c : slate,
        15,
      );
      g.face(
        bottom(l, 1),
        bottom(r, 1),
        bottom(r, 0),
        bottom(l, 0),
        0x4c5f70,
        15,
      );
      for (const e of [0, 1])
        g.face(
          top(l, e),
          bottom(l, e),
          bottom(r, e),
          top(r, e),
          e ? iron : edge,
        );
      g.line(line(l, 0.78, 0.025), line(r, 0.78, 0.025), 0.08, iron);
      g.line(line(l, 0.1, 0.025), line(r, 0.1, 0.025), 0.067, edge);
      if (i === sections.length - 1) {
        g.face(top(r, 0), top(r, 1), bottom(r, 1), bottom(r, 0), stripe);
        g.line(line(r, 0), line(r, 1), 0.18, stripe);
      }
    }
    for (const [x, z, y] of [
      [-4.75, 9.45, -1.34],
      [1.89, 18.12, -1.33],
    ]) {
      g.face(
        [x + 0.19, y, s * z],
        [x + 0.9, 1.04, s * z],
        [x + 3.29, 1.03, s * z],
        [x + 3.54, y, s * z],
        slate,
      );
      g.box(x + 1.9, y + 0.56, s * z, 2.39, 0.47, 1.82, slate);
      for (const offset of [-0.84, 0.84]) {
        const side = s * (z + offset);
        fuselage(
          g,
          [
            [x - 1.98, 0.63, 0.63, -0.63],
            [x - 1.72, 0.741, 0.741, -0.741],
            [x + 0.6, 0.78, 0.78, -0.78],
            [x + 3.5, 0.66, 0.66, -0.66],
            [x + 4.53, 0.51, 0.51, -0.51],
          ],
          side,
          y,
        );
        for (const [dx, r] of [
          [-2, 0.628],
          [4.55, 0.507],
        ]) {
          const ring = (k, m) => [
            x + dx,
            y + r * m * Math.cos((k * PI) / 9),
            side + r * m * Math.sin((k * PI) / 9),
          ];
          for (let k = 0; k < 18; k++) {
            g.face(
              ring(k, 1),
              ring(k + 1, 1),
              ring(k + 1, 0.84),
              ring(k, 0.84),
              dx < 0 ? edge : iron,
            );
            g.face(
              ring(k, 0.84),
              ring(k + 1, 0.84),
              [x + dx, y, side],
              null,
              ink,
            );
          }
        }
      }
    }
    for (let i = 0; i < 3; i++)
      g.box(-14.5 + 0.64 * i, 1.01, s * 1.894, 0.37, 0.43, 0.078, ink);
    g.line([-12.1, 0.29, s * 1.997], [4.22, 0.29, s * 1.997], 0.086, iron);
    g.line([8.66, 0.4, s * 1.87], [13.5, 0.52, s * 1.535], 0.12, stripe);
  }
  return g.geo();
}
export function aircraftGeometry(heavy) {
  if (heavy) return longWing();
  const g = new Batch();
  const body = [
    [-11, 0.04, 0.05, -0.02],
    [-6, 0.9, 1, -0.48],
    [-2, 1.56, 1.05, -1.03],
    [3, 1.82, 0.86, -0.94],
    [8.65, 1.16, 0.51, -0.47],
  ];
  fuselage(g, body);
  const red = 0x9d4738;
  fuselage(
    g,
    [
      [-7.46, 0.12, 0.94, 0.57],
      [-5.65, 0.71, 1.67, 0.67],
      [-4.22, 0.82, 1.83, 0.78],
      [-1.85, 0.57, 1.02, 0.64],
    ],
    0,
    0,
    true,
  );
  for (const s of [-1, 1]) {
    wing(
      g,
      [
        [-4, 0.36, s * 0.66],
        [3.57, 0.14, s * 8.46],
        [5.35, 0.17, s * 8.34],
        [4.32, 0.33, s * 2.94],
        [6.59, 0.36, s * 1.17],
      ],
      0.49,
      0x8496a7,
    );
    wing(
      g,
      [
        [3.47, 0.07, 1.21 * s],
        [7.34, 0.08, 4.56 * s],
        [8.84, 0.11, 4.4 * s],
        [8.45, 0.14, 1.35 * s],
      ],
      0.27,
      0x728292,
    );
    wing(
      g,
      [
        [2.9, 0.26, s * 7.7],
        [3.57, 0.25, s * 8.46],
        [5.45, 0.23, s * 8.4],
        [5.31, 0.27, s * 7.37],
      ],
      0.31,
      red,
    );
    wing(
      g,
      [
        [1.5, 0.51, 1.19 * s],
        [6.2, 3.45, 2.98 * s],
        [7.76, 3.46, 2.98 * s],
        [7.2, 0.42, 1.29 * s],
      ],
      0.25,
      iron,
    );
    g.line([6.2, 3.46, 2.98 * s], [7.78, 3.46, 2.98 * s], 0.22, red);
    g.line([-2, 0.46, 2.28 * s], [3.33, 0.36, 7.67 * s], 0.16, edge);
    fuselage(
      g,
      [
        [-2, 0.54, 0.45, -0.58],
        [2.43, 0.95, 0.76, -1.05],
        [8, 0.66, 0.23, -0.81],
      ],
      s * 1.47,
    );
    g.line([-1.66, 0.47, s * 2.1], [4.3, 0.62, s * 2.07], 0.18, red);
  }
  for (const sign of [-1, 1]) {
    const z = sign * 1.47,
      dy = -0.25;
    const end = 8,
      w = 0.59;
    for (let j = 0; j < 20; j++) {
      const point = (k, r, d) => [
        end + d,
        dy + Math.cos((PI * k) / 10) * r,
        z + Math.sin((PI * k) / 10) * r,
      ];
      g.face(
        point(j, w, -0.55),
        point(j + 1, w, -0.55),
        point(j + 1, w * 0.86, 0.18),
        point(j, w * 0.86, 0.18),
        j % 2 ? 0x495661 : 0x354352,
        14,
      );
      g.face(
        point(j, w * 0.86, 0.18),
        point(j + 1, w * 0.86, 0.18),
        point(j + 1, w * 0.67, 0.15),
        point(j, w * 0.67, 0.15),
        0x21242a,
      );
      g.face(
        point(j, w * 0.67, 0.15),
        point(j + 1, w * 0.67, 0.15),
        [end + 0.07, dy, z],
        null,
        0x342729,
      );
    }
    const y = 0.422;
    g.line(
      [-2.2, y, sign * 2.11],
      [3.1, y - 0.16, sign * 6.66],
      0.062,
      0x394453,
    );
    for (let j = 0; j < 4; j++) {
      const x = 2.58 + j * 0.22;
      g.line([x, y, sign * 2.5], [x + 0.09, y, sign * 3.1], 0.049, 0xb7b9b6);
    }
  }
  return g.geo();
}

// A break in the foam behind each hull moves with the wind and the ship.
export function wakeMesh() {
  const geo = new T.PlaneGeometry(127, 41, 20, 6);
  geo.rotateX(-PI * 0.5);
  geo.translate(23, 0, 0);
  const mat = new T.ShaderMaterial({
    uniforms: { ...U, wakeFade: { value: 1 } },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    vertexShader: `varying vec2 v;uniform float tick;uniform vec2 flow;
      void main(){v=uv;vec3 p=position;
      p.y+=.13*sin(uv.x*21.-tick*4.)*(.6+.05*length(flow));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float tick,wakeFade;uniform sampler2D grain;uniform float day;varying vec2 v;
      void main(){
       float d=abs(v.y-.5);float width=.01+.45*pow(v.x,.73);
       float n=texture2D(grain,vec2(v.x*.18-tick*.015,v.y*.085)).g;
       float a=abs(d-width+.048*(n-.5));
       float rim=1.-smoothstep(.0,.118,a);
       float wash=.38*(1.-smoothstep(0.,.26,d)) * smoothstep(.49,.7,v.x);
       float mask=smoothstep(.0,.075,v.x)*(1.-smoothstep(.58,1.,v.x));
       gl_FragColor=vec4(vec3(.86,.95,1.)*(.43+.57*day),wakeFade*mask*(wash+rim)*n*.97);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.position.y = 0.36;
  mesh.renderOrder = 2;
  return mesh;
}
