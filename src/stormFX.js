import { surfMist } from "./surgeArt.js";
import { T, V, S, U, rnd, clamp, coast, reef, surfaceHeight } from "./core.js";
import { waterHeight } from "./weather.js";

// One batch for headlight glints, wet-road streaks and windblown water.
// All sprayed water is transient and never enters the solid-body pool.
const capacity = 1740;
let batch,
  n = 0,
  center,
  extent,
  color;
const mist = [];
const flashes = [];
let bolt,
  boltTime = -10,
  halo,
  flashAt;
export function setupStorm() {
  const g = new T.PlaneGeometry(1, 1);
  const channel = (key) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(4 * capacity), 4);
    a.setUsage(T.DynamicDrawUsage);
    g.setAttribute(key, a);
    return a;
  };
  center = channel("origin");
  extent = channel("basis");
  color = channel("tint");
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: U,
    vertexShader: `
    attribute vec4 origin,basis,tint;
    varying vec2 vUV;
    varying vec4 vTint;
    varying float style,seed;
    void main(){
      vUV=uv; vTint=tint;style=origin.w;seed=origin.x*.015;
      vec2 xy=position.xy*basis.xy;
      vec2 offset=mat2(basis.w,-basis.z,basis.z,basis.w)*xy;
      vec4 view=viewMatrix*vec4(origin.xyz,1.);
      if(style>.5 && style<1.5)view+=viewMatrix*vec4(offset.x,0.,offset.y,0.);
      else view.xy+=offset;
      vTint.a*=1.-smoothstep(80.,style>2.5?590.:315.,-view.z);
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader: `
    uniform sampler2D grain;
    uniform float tick;
    varying vec2 vUV;
    varying vec4 vTint;
    varying float style,seed;
    void main(){
      vec2 p=vUV*2.-1.;
      float r=dot(p,p);
      float a=1.-smoothstep(.0,1.,r);
      if(style<.5){
        a=.76*exp(-19.*r)+.32*a*a+.59*exp(-55.*abs(p.y)-2.4*p.x*p.x);
      }else if(style<1.5){
        float h=texture2D(grain,vec2(p.x*.018+seed,p.y*.16-tick*.02)).r;
        a=exp(-p.x*p.x*5.-3.2*p.y*p.y)*(.24+h*1.35);
      }else{
        float f=texture2D(grain,vUV*.021+seed).r;
        float g=texture2D(grain,vUV*.127-seed+tick*.014).b;
        a=a*a*clamp(f*1.33+g*.86-.43,.0,1.);
      }
      gl_FragColor=vec4(vTint.rgb,vTint.w*a);
      #include <colorspace_fragment>
    }`,
  });
  batch = new T.InstancedMesh(g, m, capacity);
  batch.count = 0;
  batch.frustumCulled = false;
  batch.renderOrder = 10;
  S.scene.add(batch);
  const lines = new T.BufferGeometry();
  lines.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array(480 * 6), 3),
  );
  lines.setAttribute(
    "color",
    new T.BufferAttribute(new Float32Array(480 * 6), 3),
  );
  bolt = new T.LineSegments(
    lines,
    new T.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  bolt.frustumCulled = bolt.visible = false;
  bolt.renderOrder = 9;
  halo = new T.PointLight(0xb4dcff, 0, 145, 1.52);
  S.scene.add(bolt, halo);
  flashAt = V();
  S.puddleHit = (p, speed) => {
    for (let i = 0; i < 11; i++) {
      const a = (i * 6.283) / 11,
        v = rnd(1, Math.min(7, speed * 0.54));
      spray(
        p.x,
        0.17,
        p.z,
        Math.cos(a) * v,
        rnd(1.8, 4.2),
        Math.sin(a) * v,
        1.22,
        0.71,
        0.48,
      );
    }
  };
  S.clearStorm = () => {
    flashes.length = mist.length = 0;
    boltTime = -10;
    batch.count = 0;
    bolt.visible = false;
    halo.intensity = 0;
    S.thunderAt = S.time + 3;
    S.nextBreaker = 0;
  };
}
function dot(x, y, z, w, h, angle, type, r, g, b, a) {
  if (n >= capacity || a < 0.01) return;
  center.setXYZW(n, x, y, z, type);
  extent.setXYZW(n, w, h, Math.sin(angle), Math.cos(angle));
  color.setXYZW(n, r, g, b, a);
  n++;
}

function spray(x, y, z, vx, vy, vz, size, alpha, life, crest = false) {
  if (mist.length >= 680) return;
  mist.push({
    crest,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    size,
    alpha,
    life,
    age: 0,
    turn: rnd(-0.65, 0.65),
  });
}
function vehicles() {
  const visibility = clamp(1.7 * (1 - S.day) + 1.16 * S.cloud, 0, 1);
  if (visibility < 0.025 && S.wet < 0.04 && !S.surge?.peakDepth) return;
  for (const car of S.traffic) {
    if (car.disabled) continue;
    const z = car.z,
      x = S.carX(car),
      s = car.s;
    if ((z - S.cam.z) ** 2 + (x - S.cam.x) ** 2 > 295 ** 2) continue;
    const theta = Math.atan(0.00102 * (z + 58));
    const dx = Math.cos(theta),
      dz = Math.sin(theta);
    const speed = car.actualSpeed || 0;
    const depth = clamp(car.depth / 0.123, 0, 1);
    const wake = clamp((S.wet * 0.2 + depth) * speed * 0.15, 0, 1);
    for (const side of [-1, 1]) {
      const ax = x + side * 0.61 * dx,
        az = z - side * 0.61 * dz;
      for (const front of [-1, 1]) {
        const d = front * s;
        const shine =
          front < 0 ? visibility * (car.braking ? 1 : 0.64) : visibility;
        const r = front < 0 ? 1 : 1.55,
          g = front < 0 ? 0.035 : 1.29,
          b = front < 0 ? 0.009 : 0.84;
        const fx = ax - 2.27 * d * dz,
          fz = az - 2.27 * d * dx;
        const facing = clamp(
          -((S.cam.x - fx) * dz + (S.cam.z - fz) * dx) * d * 0.64 + 0.12,
          0,
          1,
        );
        if (facing > 0.01) {
          dot(fx, 0.75, fz, 1.84, 1.33, 0, 0, r, g, b, shine * facing);
          const length = front < 0 ? 2.45 : 5.7;
          dot(
            fx - d * dz * length * 0.4,
            0.043,
            fz - d * dx * length * 0.4,
            1.35,
            length,
            theta,
            1,
            r,
            g,
            b,
            shine * S.wet * 0.56 * facing,
          );
        }
      }
      if (
        wake > 0.035 &&
        Math.abs(z - S.cam.z) < 135 &&
        Math.random() < S.dt * 27 * wake
      ) {
        spray(
          x + side * dx * 1.02 + dz * s * 1.41,
          0.2,
          z - side * dz + s * dx * 1.41,
          side * dx * (0.91 + depth) - s * dz * speed * 0.22,
          1.36 + 1.6 * depth,
          -s * dx * speed * 0.22,
          0.43 + depth * 1.48,
          0.41 * wake,
          0.28 + depth * 0.21,
        );
      }
    }
  }
}
function breakers() {
  const w = clamp(S.oceanWind.length() / 45, 0, 1.25);
  for (const b of S.boats) {
    const p = b.m.position;
    if (b.consumed || p.distanceToSquared(S.cam) > 230 ** 2) continue;
    const a = b.m.rotation.y,
      dx = Math.cos(a),
      dz = -Math.sin(a);
    const x = p.x + 3.46 * dx,
      z = p.z + 3.46 * dz;
    const top = waterHeight(x, z);
    const pressure = clamp((top - p.y) * 0.87 + 0.08 * b.through, 0.0, 1.14);
    if (pressure > 0.07 && Math.random() < S.dt * 23 * pressure) {
      for (const s of [-1, 1])
        spray(
          x - s * dz,
          top + 0.05,
          z + s * dx,
          -dx - s * dz * 2,
          1.55 + 3.4 * pressure,
          -dz + s * dx * 2,
          2.1 + pressure,
          0.54,
          0.49,
        );
    }
  }
  if (w < 0.23 || S.cam.y > 146) return;
  // Crest run-up at the beach, reef and standing bridge piers.
  for (let j = 0; j < Math.ceil(S.dt * 175 * w); j++) {
    const z = clamp(S.cam.z + rnd(-150, 114), -793, 317);
    const x = coast(z) + rnd(-1.6, 6.6);
    if (Math.abs(x - S.cam.x) > 176) continue;
    const y = waterHeight(x, z);
    const crest = y + 2.14 - S.tide;
    if (crest < 0.09) continue;
    if (
      crest > 0.235 &&
      Math.hypot(S.cam.x - x, S.cam.z - z, S.cam.y - y) < 71 &&
      S.time > (S.nextBreaker || 0)
    ) {
      S.playSound?.(
        "breakwater",
        V(x, y, z),
        clamp(0.105 + crest * 0.37, 0.12, 0.48),
      );
      S.nextBreaker = S.time + rnd(2, 4.35);
    }
    spray(
      x,
      y,
      z,
      -2.6,
      1.9 + w * 2.7,
      rnd(-1, 1),
      rnd(3.9, 8.7),
      0.187 + w * 0.21,
      0.92,
    );
  }
  for (const [cx, cz, size] of [
    [reef.x, reef.z, reef.r],
    [268, -679, 10.6],
    [511, -679, 10.6],
  ]) {
    if (Math.hypot(cx - S.cam.x, cz - S.cam.z) > 235) continue;
    if (cz === -679 && !(S.bridgeHeight?.(cx, cz) > 0)) continue;
    const a = rnd(-2, 2);
    const x = cx + Math.cos(a) * size,
      z = cz + Math.sin(a) * size;
    const y = waterHeight(x, z);
    if (y + 2.14 - S.tide < 0.42 || Math.random() > S.dt * 19 * w) continue;
    for (let i = 0; i < 4; i++)
      spray(
        x,
        y,
        z,
        rnd(-2, 1),
        rnd(4.5, 9),
        rnd(-3, 3),
        rnd(3.5, 8),
        0.49,
        1.08,
      );
    if (Math.hypot(cx - S.cam.x, cz - S.cam.z) < 70 && Math.random() < 0.1)
      S.playSound?.("breakwater", V(x, y, z), 0.28);
  }
}
export function sprayFrame() {
  n = 0;
  vehicles();
  breakers();
  if (S.surge) surfMist(S.surge, spray);
  const dt = S.dt,
    light = 0.54 * S.day + 0.21;
  for (let i = mist.length - 1; i >= 0; i--) {
    const m = mist[i];
    m.age += dt;
    const f = m.age / m.life;
    if (f >= 1) {
      mist[i] = mist[mist.length - 1];
      mist.pop();
      continue;
    }
    const drag = m.life > 0.5 ? 0.47 : 0.21;
    m.vx += dt * drag * (S.windV.x - m.vx);
    m.vz += dt * drag * (S.windV.z - m.vz);
    m.vy -= dt * 8.46;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.z += m.vz * dt;
    const size = m.size * (0.6 + f * 1.17);
    dot(
      m.x,
      m.y,
      m.z,
      size * 1.55,
      size,
      m.turn,
      m.crest ? 3 : 2,
      light * 0.87,
      light * 0.95,
      light,
      m.alpha * (1 - f * f),
    );
  }
  batch.count = n;
  if (n)
    for (const a of [center, extent, color]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = true;
    }
}
function discharge() {
  const direction = S.yaw + rnd(-0.41, 0.35),
    distance = rnd(168, 428);
  const x = S.cam.x + distance * Math.sin(direction),
    z = S.cam.z - distance * Math.cos(direction);
  flashAt.set(x, Math.max(surfaceHeight(x, z), waterHeight(x, z)), z);
  halo.position.copy(flashAt).y += 19;
  const { position, color } = bolt.geometry.attributes;
  let index = 0;
  function channel(a, b, depth, energy) {
    if (depth === 0) {
      for (const q of [a, b]) {
        color.setXYZ(index, 0.79 * energy, 0.89 * energy, energy);
        position.setXYZ(index++, q.x, q.y, q.z);
      }
      return;
    }
    const mid = a.clone().lerp(b, 0.5);
    const amplitude = a.distanceTo(b) * 0.18;
    mid.add(
      V(rnd(-1, 1), rnd(-0.19, 0.19), rnd(-1, 1)).multiplyScalar(amplitude),
    );
    channel(a, mid, depth - 1, energy);
    channel(mid, b, depth - 1, energy);
    if (energy === 1 && depth >= 3 && depth <= 5 && Math.random() < 0.54) {
      const end = mid
        .clone()
        .add(
          V(rnd(-1.3, 1.3), -1.6, rnd(-1.1, 1.1)).multiplyScalar(
            amplitude * 3.1,
          ),
        );
      end.y = Math.max(end.y, flashAt.y + 5);
      channel(mid, end, 3, 0.42);
    }
  }
  channel(
    V(x + rnd(-42, 42), Math.max(S.cam.y, flashAt.y) + 245, z + rnd(-34, 34)),
    flashAt,
    7,
    1,
  );
  position.needsUpdate = color.needsUpdate = true;
  bolt.geometry.setDrawRange(0, index);
  boltTime = S.time;
  flashes.push({
    p: flashAt.clone(),
    at: S.time + flashAt.distanceTo(S.cam) / 343,
  });
}
export function thunderFrame() {
  const audible = !(S.barrage && !S.barrage.landed && !S.invasion);
  if (S.weather >= 3 && audible && S.time > (S.thunderAt ?? 0)) {
    S.thunderAt = S.time + rnd(6.6, 13.3);
    discharge();
  }
  const age = S.time - boltTime;
  bolt.visible = age < 0.39;
  const glow = bolt.visible
    ? Math.exp(-age * 10.4) + 0.47 * Math.exp(-((age - 0.138) ** 2) / 0.0011)
    : 0;
  bolt.material.opacity = glow;
  halo.intensity = glow * 619;
  S.flash = Math.max(S.flash, glow * 0.52);
  while (flashes.length && flashes[0].at <= S.time) {
    const q = flashes.shift();
    if (audible) S.playSound?.("thunder", q.p, 0.91);
  }
}
