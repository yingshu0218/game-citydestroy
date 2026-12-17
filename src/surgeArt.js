import { S, T, U, road, clamp, rnd, Batch, clearMesh, V } from "./core.js";
import {
  cell,
  rows,
  columns,
  edge,
  rowZ,
  gateZ,
  gateHeight,
  tidePulse,
  sector,
} from "./surge.js";

// Short panels follow the seawall's curvature; the top rail is flush
// with the promenade when retracted. Only the five lifts move.
function lift(i) {
  const g = new Batch();
  for (let k = 0; k < 8; k++) {
    const z = gateZ(i) + k * 8 - 28;
    const tangent = 0.00102 * (z + 58);
    const span = 8 * Math.sqrt(1 + tangent * tangent);
    g.base(road(z) + edge, 0, z, Math.atan(tangent));
    g.box(0, -3.31, 0, 0.62, 6.69, span, 0x216462);
    g.box(0, -0.055, 0, 0.97, 0.27, span, 0xf6b833);
    g.box(0, -0.29, 0, 0.81, 0.21, span, 0xeee7d6);
    for (let n = 0; n < 3; n++)
      g.box(0, -1.7 - n * 1.72, 0, 0.77, 0.13, span, 0x438883);
    for (const seam of [-3.88, 0, 3.88]) {
      g.box(0, -3.4, seam, 0.97, 6.71, 0.19, 0x54636b);
      for (const h of [-0.6, -5.8])
        g.box(0, h, seam, 1.04, 0.37, 0.31, 0xb6b9b8);
    }
    for (let n = 0; n < 4; n++)
      g.box(0.02, 0.09, n * 2 - 3, 0.98, 0.035, 1, 0x232e36);
  }
  return g.mesh(S.plain);
}
function wetSurface() {
  const stride = columns + 5;
  const g = new T.BufferGeometry(),
    idx = [];
  const xyz = new T.BufferAttribute(
    new Float32Array((rows + 1) * stride * 3),
    3,
  );
  const info = new T.BufferAttribute(
    new Float32Array((rows + 1) * stride * 3),
    3,
  );
  xyz.setUsage(T.DynamicDrawUsage);
  info.setUsage(T.DynamicDrawUsage);
  for (let j = 0; j <= rows; j++) {
    const z = 160 - j * cell;
    for (let i = 0; i < stride; i++) {
      const n = j * stride + i;
      const d = i < 4 ? [13, 7, 2.1, 0.38][i] : -0.38 - (i - 4) * cell;
      xyz.setXYZ(n, road(z) + edge + d, 0.05, z);
      if (j < rows && i < stride - 1)
        idx.push(n, n + stride, n + 1, n + 1, n + stride, n + stride + 1);
    }
  }
  g.setIndex(idx);
  g.setAttribute("position", xyz);
  g.setAttribute("flowCell", info);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    side: T.DoubleSide,
    uniforms: U,
    vertexShader: `
    attribute vec3 flowCell;
    varying vec3 dataFlow,pt;
    uniform float tick;
    void main(){
      dataFlow=flowCell;
      pt=position;
      pt.y+=min(.055,flowCell.x*.11)*sin(2.04*pt.x+tick*5.4+.62*pt.z);
      gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);
    }`,
    fragmentShader: `
    varying vec3 dataFlow,pt;
    uniform sampler2D grain;
    uniform float day,tick,lit,storm;
    uniform vec3 sun;
    void main(){
      vec2 uv=pt.xz*vec2(.014,.028);
      vec3 a=texture2D(grain,uv+vec2(.047*tick,.005*tick)).rgb-.5;
      vec3 b=texture2D(grain,uv*.27+a.rg*.005+vec2(.017*tick,-.002*tick)).rgb-.5;
      vec3 c=texture2D(grain,uv*2.7+.006*b.rg+vec2(.15*tick,0.)).rgb-.5;
      float depth=dataFlow.x+.027*(a.r+b.g+c.r);
      if(depth<.012)discard;
      float speed=clamp(dataFlow.y*.16,0.,1.);
      float rim=1.-smoothstep(.045,.175,depth);
      float froth=clamp(rim*.83+speed*.32+dataFlow.z*.8,0.,1.);
      float foam=smoothstep(.33,1.04,froth+.6*a.g+.67*b.r+.46*c.r);
      vec3 eye=normalize(cameraPosition-pt);
      vec2 drift=(a.rg+b.gr+.47*c.gb)*(.075+.19*speed);
      vec3 normal=normalize(vec3(drift.x,1.,drift.y));
      float fres=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
      vec3 sea=mix(vec3(.043,.245,.242),vec3(.012,.124,.159),smoothstep(.0,1.94,depth));
      // Entrained sediment increases with run-up into the street.
      float shore=-18.+.00051*(pt.z+58.)*(pt.z+58.)+20.-pt.x;
      float silt=smoothstep(11.,67.,shore)*(.37+.33*speed+.23*a.r);
      sea=mix(sea,vec3(.203,.143,.089),silt);
      sea=mix(sea,vec3(.093,.155,.184),storm*.65);
      sea+=vec3(.17,.28,.31)*(.15+fres*.82+b.g*.16);
      float spec=max(.0,dot(reflect(-eye,normal),sun));
      sea+=vec3(.93,.73,.55)*pow(spec,94.)*(1.-storm)*.87;
      sea=mix(sea,vec3(.86,.95,1.),foam*.87);
      sea*=mix(vec3(.10,.17,.22),vec3(1.),day)*(1.-storm*.5);
      sea+=lit*.42;
      gl_FragColor=vec4(sea,smoothstep(.012,.12,depth)*clamp(.24+.54*smoothstep(.0,.54,depth)+.6*foam,.0,.98));
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  S.scene.add(mesh);
  return { mesh, xyz, info, stride };
}
function makeView(s) {
  const lifts = s.played ? Array.from({ length: 5 }, (_, i) => lift(i)) : [];
  const surface = wetSurface();
  return {
    lifts,
    surface,
    destroy() {
      for (const m of lifts) clearMesh(m);
      clearMesh(surface.mesh);
      surface.mesh.material.dispose();
    },
  };
}
export function renderSurge(s) {
  const view = (s.view ??= makeView(s));
  for (let i = 0; i < view.lifts.length; i++) {
    const m = view.lifts[i],
      y = gateHeight(s, i);
    if (Math.abs(m.position.y - y) > 0.0001) S.shadows = true;
    m.position.y = y;
  }
  const { mesh, xyz, info, stride } = view.surface;
  mesh.visible = s.peakDepth > 0.01 || s.roar > 0.005;
  if (!mesh.visible || view.last === s.ticks) return;
  view.last = s.ticks;
  for (let j = 0; j <= rows; j++) {
    const r = clamp(j, 0, rows - 1),
      prev = Math.max(0, j - 1);
    const z = 160 - j * cell,
      wall = gateHeight(s, sector(r));
    for (let i = 0; i < stride; i++) {
      const k = j * stride + i;
      if (i < 4) {
        const d = Math.max(0, tidePulse(xyz.getX(k), z) + S.tide - 2.14);
        if (i === 3) {
          xyz.setY(k, d + 0.047);
          info.setXYZ(k, d, 4, Math.min(wall, d) * 0.38);
        } else {
          xyz.setY(k, d + 0.029);
          info.setXYZ(k, d * i * 0.32, 3, i * 0.08);
        }
        continue;
      }
      const col = i - 4;
      let h = 0,
        speed = 0,
        count = 0,
        blocked = 0;
      for (let y = prev; y <= r; y++)
        for (
          let c = Math.max(0, col - 1);
          c <= Math.min(columns - 1, col);
          c++
        ) {
          const n = y * columns + c;
          if (s.barrier[n]) {
            blocked++;
            continue;
          }
          count++;
          h += s.h[n];
          speed += Math.abs(s.qx[n]) + Math.abs(s.qz[n]);
        }
      const v = speed / Math.max(0.06, h);
      h /= Math.max(1, count);
      if (j === 0 || j === rows || col === columns) h = 0;
      xyz.setY(k, 0.074 + h);
      info.setXYZ(
        k,
        h,
        v,
        blocked
          ? clamp(0.31 + 0.105 * v + 0.22 * h, 0, 1)
          : col < 2
            ? clamp(s.inflow[r] * 0.077, 0, 1)
            : 0,
      );
    }
  }
  info.needsUpdate = xyz.needsUpdate = true;
}

// Water particles follow the moving lip offshore and the actual overtopping
// or reflection at each wall cell. They never enter the debris collection.
export function surfMist(s, spray) {
  // Spray originates on the same wet face as the structural damage.
  // Keep residual street impacts visible after the offshore crest is gone.
  for (const { at, depth, current } of s.spray) {
    const count = Math.min(19, 4 + Math.floor(depth * 3.5));
    for (let i = 0; i < count; i++) {
      const side = rnd(-0.58, 0.58);
      spray(
        at.x + rnd(-1, 1),
        depth + rnd(-0.1, 0.38),
        at.z + rnd(-1, 1),
        -current.x * 0.47 + current.z * side,
        rnd(2.5, 5.6) + depth * 0.65,
        -current.z * 0.47 - current.x * side,
        rnd(1.3, 3.3) + depth * 0.37,
        0.49,
        rnd(0.51, 1.19),
        true,
      );
    }
  }
  s.spray.length = 0;
  if (!s.gain) return;
  for (let j = 0; j < rows; j++) {
    const z = rowZ(j) + rnd(-2, 2),
      x = road(z) + edge;
    const impact = s.pressure[j];
    if (impact > 0.18 && Math.random() < S.dt * (3 + impact * 3.1)) {
      const stop = gateHeight(s, sector(j)) > impact;
      const lift = stop ? 1.52 : 1;
      spray(
        x + 0.59,
        impact + 0.1,
        z,
        stop ? rnd(2, 7) : rnd(-11, -4),
        lift * rnd(3, 8.6),
        rnd(-3, 3),
        rnd(1.9, 5.3) * lift,
        0.54,
        rnd(0.5, 1.25),
        true,
      );
      if (Math.random() < 0.028)
        S.playSound?.(
          "breakwater",
          V(x, impact, z),
          clamp(0.26 + 0.22 * impact, 0.2, 1.4),
        );
    }
    for (const d of s.fronts) {
      if (d < 5 || d > 248 || Math.random() > 0.19 * S.dt * 30) continue;
      const xr = x + d - 3 * Math.sin(z * 0.074);
      const h = tidePulse(xr, z) + S.tide - 2.14;
      if (h > 0.06)
        spray(
          xr,
          h,
          z,
          rnd(-18, -9),
          rnd(2.6, 6),
          rnd(-1.6, 1.6),
          rnd(2.3, 5.2),
          0.42,
          rnd(0.52, 1.17),
          true,
        );
    }
  }
}
