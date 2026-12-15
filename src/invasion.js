import { guardCue, bursts, playAirScene, restTowers } from "./wardens.js";
import { contact } from "./intersection.js";
import {
  T,
  V,
  S,
  U,
  fleetSize,
  openWater,
  coast,
  ground,
  surfaceHeight,
  rnd,
  clamp,
  mix,
  PI,
} from "./core.js";
import {
  hazeFleet,
  panorama,
  SkyTrails,
  trailLifetime,
  Firelight,
  lightFrame,
  clearLight,
  localLight,
} from "./horizon.js";
import { Districts } from "./districts.js";
import { routes, flightCurve, flightPose, leaveFlight } from "./airshow.js";
import { strike, cloud } from "./physics.js";
import { waterHeight } from "./weather.js";
import {
  shipGeometry,
  aircraftGeometry,
  aircraftPaint,
  wakeMesh,
} from "./armada.js";

// A single game-time clock owns the entire scripted event. No browser
// timeouts, including for the last projectiles in flight.
export const phaseNames = ["舰队齐射", "密集弹雨", "轰炸机群", "战机扫射"];
export const cuts = [0, 4.85, 14.78, 20.1, 30.5];
export const duration = cuts[4];
const WARM = 0xff782b,
  HOT = 0xffdb73;
const unit = (v) => clamp(v, 0, 1);
const blend = (t) => {
  t = unit(t);
  return t * t * (3 - 2 * t);
};
function closestBlock(point) {
  let best = null,
    dist = Infinity;
  for (const b of S.houses) {
    if (!b.top) continue;
    const dx = Math.max(0, Math.abs(point.x - b.x) - b.w / 2),
      dz = Math.max(0, Math.abs(point.z - b.z) - b.d / 2);
    const d = dx * dx + dz * dz;
    if (d < dist) {
      best = b;
      dist = d;
    }
  }
  return best;
}
function district(point) {
  if (!point) {
    const dir = S.camera.getWorldDirection(V());
    const reach = clamp(S.cam.y / Math.max(0.18, -dir.y), 80, 324);
    point = S.cam.clone().addScaledVector(dir, reach);
  }
  const b = closestBlock(point);
  return b ? V(b.x, b.top, b.z) : V(-48, 0, -58);
}
export function frameInvasion() {
  const ev = S.invasion;
  if (!ev || S.mode || !S.fly) return;
  panorama(ev);
}

// A pair of shared dynamic ribbons handles all brief glowing trails and
// lingering vapour. No stones, glass or other solid debris are created here.
class Ribbons {
  constructor(parent, light) {
    const geo = new T.BufferGeometry(),
      cap = 4096 * 6;
    this.xyz = new T.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(
      T.DynamicDrawUsage,
    );
    this.rgba = new T.BufferAttribute(new Float32Array(cap * 4), 4).setUsage(
      T.DynamicDrawUsage,
    );
    geo.setAttribute("position", this.xyz);
    geo.setAttribute("tint", this.rgba);
    this.n = 0;
    this.mesh = new T.Mesh(
      geo,
      new T.ShaderMaterial({
        vertexShader: `attribute vec4 tint;varying vec4 col;
        void main(){col=tint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec4 col;void main(){gl_FragColor=col;}`,
        transparent: true,
        blending: light ? T.AdditiveBlending : T.NormalBlending,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = light ? 6 : 3;
    parent.add(this.mesh);
  }
  segment(a, b, w1, w2, color, opacity, tail = opacity) {
    if (this.n + 6 > this.xyz.count) return;
    const w = V().subVectors(b, a).cross(V().subVectors(S.cam, a)).normalize();
    const [r, g, blue] = color;
    const push = (p, k, alpha) => {
      this.xyz.setXYZ(this.n, p.x + k * w.x, p.y + k * w.y, p.z + k * w.z);
      this.rgba.setXYZW(this.n++, r, g, blue, alpha);
    };
    push(a, w1, opacity);
    push(a, -w1, opacity);
    push(b, w2, tail);
    push(b, w2, tail);
    push(a, -w1, opacity);
    push(b, -w2, tail);
  }
  flush() {
    this.mesh.geometry.setDrawRange(0, this.n);
    for (const a of [this.xyz, this.rgba]) {
      a.clearUpdateRanges();
      if (this.n) {
        a.addUpdateRange(0, this.n * a.itemSize);
        a.needsUpdate = true;
      }
    }
    this.n = 0;
  }
}
function flareMap() {
  const img = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const d = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32;
    const a = unit(
      0.64 * Math.pow(Math.max(0, 1 - d), 3) + 0.78 * Math.exp(-d * d * 112),
    );
    img.set([255, 255, 255, 255 * a], i * 4);
  }
  const tex = new T.DataTexture(img, 64, 64);
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
function glow(ev, parent, color, size, x = 0, y = 0, z = 0) {
  const m = new T.SpriteMaterial({
    map: ev.map,
    color,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
  });
  const sprite = new T.Sprite(m);
  sprite.position.set(x, y, z);
  sprite.scale.setScalar(size);
  sprite.renderOrder = 7;
  parent.add(sprite);
  return sprite;
}
function flash(ev, at, size, color, life) {
  const item = ev.flarePool.find((f) => f.age >= f.life);
  if (!item) return;
  item.node.position.copy(at);
  item.node.material.color.setHex(color);
  item.node.visible = true;
  item.size = size;
  item.age = 0;
  item.life = life;
}
function hull(ev, index) {
  const mesh = new T.Mesh(ev.shipGeo, ev.paint);
  mesh.name = "破晓舰队 " + (index + 1);
  mesh.castShadow = mesh.receiveShadow = true;
  const wake = wakeMesh();
  mesh.add(wake);
  mesh.scale.setScalar([1.36, 1.59, 1.41, 1.57, 1.33][index]);
  ev.root.add(mesh);
  const z =
    clamp((ev.focus.z + 42) * 0.22, -44, 75) +
    [-638, -426, -232, -35, 162][index];
  const x = [1379, 1440, 1424, 1381, 1368][index];
  const nav = glow(ev, mesh, 0xff3d1a, 4.8, -2.56, 25.9);
  return { mesh, wake, nav, x, z, index };
}
function shipFrame(ev, t) {
  const fade = blend(t / 0.93) * blend((duration - t) / 1.94);
  ev.paint.opacity = fade;
  ev.paint.transparent = fade < 1;
  ev.paint.depthWrite = fade === 1;
  for (const ship of ev.fleet) {
    const { index, mesh, nav, wake, haze } = ship;
    const s = t - 3;
    const z = ship.z - s * (1.9 + index * 0.17),
      x = Math.max(coast(z) + 49, ship.x - s * 0.83);
    mesh.position.set(x, waterHeight(x, z), z);
    const pitch =
      (waterHeight(x + 7, z + 13) - waterHeight(x - 7, z - 13)) * 0.036;
    const roll = (waterHeight(x + 4, z - 3) - waterHeight(x - 4, z + 3)) * 0.11;
    mesh.rotation.set(
      roll,
      -1.12 + 0.099 * index + 0.029 * Math.sin(0.28 * t + index),
      pitch,
      "YXZ",
    );
    nav.material.opacity = fade * (0.7 + 0.3 * Math.cos(t * 5 + index));
    const dist = mesh.position.distanceTo(S.cam);
    const far = blend((dist - 430) / 260);
    mesh.visible = far < 1;
    haze.visible = far > 0;
    haze.position.copy(mesh.position);
    haze.material.uniforms.fade.value = far * fade;
    wake.material.uniforms.wakeFade.value = fade * (1 - far);
    mesh.updateMatrixWorld(true);
  }
}
function addFlight(ev, index, route) {
  const { heavy } = route;
  const paint = aircraftPaint();
  const mesh = new T.Mesh(heavy ? ev.heavyGeo : ev.lightGeo, paint);
  mesh.name = heavy ? "夜翼编队" : "隼翼编队";
  mesh.visible = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.scale.setScalar(heavy ? 1.05 : 1.13);
  ev.root.add(mesh);
  const tips = [];
  for (const sign of [-1, 1]) {
    const x = heavy ? 8.57 : 4.65,
      z = (heavy ? 24.72 : 8.38) * sign;
    const nav = glow(
      ev,
      mesh,
      sign > 0 ? 0xff4928 : 0x7affbb,
      heavy ? 1.76 : 1.4,
      x,
      0.38,
      z,
    );
    const tail = V(
      heavy ? 10.16 : 8.16,
      heavy ? 0.03 : -0.2,
      (heavy ? 4 : 1.47) * sign,
    );
    const flame = glow(
      ev,
      mesh,
      heavy ? 0xebac72 : 0xff974a,
      heavy ? 2.45 : 2.08,
      ...tail.toArray(),
    );
    tips.push({ nav, tail, flame, sign, wing: V(x, 0.32, z), trail: [] });
  }
  ev.planes.push({
    ...route,
    index,
    mesh,
    tips,
    curve: flightCurve(route),
    roll: 0,
  });
}
function aircraftFrame(ev, t) {
  for (const plane of ev.planes) {
    const { mesh, heavy, span, index } = plane,
      k = (t - plane.start) / span;
    mesh.visible = k >= 0 && k < 1;
    if (!mesh.visible) continue;
    const { pos, dir, q, roll } = flightPose(plane, k);
    const fade = blend(k * 8) * blend((1 - k) * 8);
    mesh.position.copy(pos);
    mesh.quaternion.copy(q);
    plane.roll = roll;
    mesh.material.opacity = fade;
    mesh.material.transparent = fade < 1;
    mesh.material.depthWrite = fade === 1;
    mesh.castShadow = fade > 0.6;
    mesh.updateMatrixWorld(true);
    const beat = heavy ? 0.148 : 0.161;
    const clip = beat - 0.019;
    if (!plane.answered && k > beat - clip) {
      const finish = plane.curve.getPointAt(beat);
      if (
        guardCue(
          ev,
          plane,
          (k - beat + clip) / clip,
          finish,
          pos,
          flash,
          clip * span,
        )
      ) {
        plane.escapingAt = k;
        ev.repelled++;
        cloud(pos, 0, 14, 0.62, 3.8);
        cloud(pos, 3, 16, 2.38, 4.2);
      }
    }
    playAirScene(ev, plane, k, flash);
    if (plane.escapingAt && t > (plane.lastSmoke || 0)) {
      plane.lastSmoke = t + 0.097;
      const at = pos.clone().addScaledVector(dir, -(heavy ? 10 : 6));
      cloud(at, 3, heavy ? 11 : 7, 1.36, 2.1);
    }
    const toCamera = S.cam.clone().sub(pos);
    const distance = toCamera.length(),
      away = toCamera.normalize().dot(dir);
    if (!plane.sounded && k > 0.1 && (distance < 385 || k > 0.36)) {
      plane.sounded = true;
      S.playSound?.(
        heavy ? "bomber" : "flyby",
        mesh.position,
        heavy ? 0.85 : 1.04,
        true,
      );
    }
    const haze = 1 - blend((distance - 450) / 670);
    for (const { wing, nav, sign, flame, tail, trail } of plane.tips) {
      const blink = Math.cos(t * 6.37 + index * 1.3);
      nav.material.opacity =
        fade * haze * (0.25 + 0.75 * blend((blink - 0.83) * 9));
      const heat =
        fade *
        haze *
        (0.15 + 0.68 * blend(-away)) *
        (0.96 + 0.04 * Math.cos(21 * t + index));
      flame.material.opacity = heat;
      const jet = tail.clone().applyMatrix4(mesh.matrixWorld);
      const end = jet.clone().addScaledVector(dir, heavy ? -3.2 : -6.6);
      ev.light.segment(
        jet,
        end,
        heavy ? 0.76 : 0.52,
        0.09,
        [0.96, 0.52, 0.24],
        heat * 0.55,
        0,
      );
      // A history of wing positions makes visible vortices follow the turn.
      // Keep old samples in world space while the wind carries them away.
      const here = wing.clone().applyMatrix4(mesh.matrixWorld);
      const amount =
        (heavy ? 0.11 : 0.14) + 0.46 * Math.abs(roll) + 0.24 * S.rain;
      const lifetime = (heavy ? 0.89 : 0.57) + 0.45 * S.rain;
      if (!trail.length || t - trail.at(-1).time >= 0.026)
        trail.push({ p: here, time: t, strength: amount * fade });
      while (trail.length && t - trail[0].time > lifetime) trail.shift();
      let prev = here,
        w = 0.06,
        alpha = amount * fade * haze;
      for (let j = trail.length - 1; j >= 0; j--) {
        const sample = trail[j],
          age = t - sample.time;
        if (age < 0.001) continue;
        const f = age / lifetime,
          p = sample.p.clone().addScaledVector(S.windV, age * 0.51);
        p.y -= f * f * (2.3 + sign * 0.44);
        p.z += f * f * Math.sin(sample.time * 5.1 + sign) * 0.68;
        const width = 0.06 + f * (0.92 + S.rain * 0.73);
        const next = sample.strength * (1 - f) ** 1.55 * haze;
        ev.smoke.segment(prev, p, w, width, [0.84, 0.87, 0.9], alpha, next);
        prev = p;
        w = width;
        alpha = next;
      }
    }
  }
}

const waves = 3,
  perShip = 10;
export const waveSize = fleetSize * perShip;
const rainCount = waves * waveSize;
function schedule(planes) {
  const list = [];
  const add = (when, kind, id, i) => list.push({ when, kind, id, i });
  // Each ship shares two flashes per wave between the two animations.
  let shell = 0;
  for (let wave = 0; wave < waves; wave++)
    for (let j = 0; j < perShip; j++)
      for (let ship = 0; ship < fleetSize; ship++) {
        const when =
          1.05 + wave * 2.88 + j * 0.245 + ship * 0.028 + rnd(-0.014, 0.014);
        const i = wave * waveSize + j * fleetSize + ship;
        if (j === 0 || j === 5) add(when, "shell", ship, shell++);
        add(when, "rain", ship, i);
      }
  for (const { start, span, heavy, index } of planes) {
    const kind = heavy ? "bomb" : index % 2 ? "streak" : "rocket";
    const n = heavy ? 8 : kind === "streak" ? 18 : 6;
    for (let j = 0; j < n; j++) {
      const f =
        (heavy ? 0.278 : 0.336) + ((heavy ? 0.284 : 0.249) * j) / (n - 1);
      add(start + span * f + rnd(-0.018, 0.018), kind, index, j);
    }
  }
  return list.sort((a, b) => a.when - b.when);
}
const profiles = {
  shell: { size: 2.6, life: 1.78, radius: 16, power: 21 },
  rain: { size: 2.18, life: 4.56, radius: 13, power: 19 },
  bomb: { size: 1.34, life: 1.21, radius: 19, power: 25 },
  rocket: { size: 1.49, life: 0.86, radius: 12.15, power: 18 },
  streak: { size: 0.79, life: 0.26, radius: 4.85, power: 7.6 },
};

function destination(ev, slot) {
  const { kind, id, when } = slot;
  let at;
  if (kind === "rain" || kind === "shell") {
    const pick = ev.city.pick(null, false, kind);
    at = V(pick.x, 0, pick.z);
  } else {
    const plane = ev.planes[id];
    const k = (when - plane.start) / plane.span;
    const advance = kind === "bomb" ? 0.092 : kind === "rocket" ? 0.092 : 0.056;
    at = plane.curve.getPointAt(k + advance);
    at.x += rnd(-7, 7);
    at.z += rnd(-9, 9);
  }
  at.y = surfaceHeight(at.x, at.z);
  return at;
}
// Flight paths are hand-animated game curves with different silhouettes.
function path(shot, t) {
  const { source, end, kind, sway } = shot;
  const k = unit(t);
  const p = source.clone().lerp(end, k);
  if (kind === "shell") {
    p.y += 4 * k * (1 - k) * (152 + 19 * Math.sin(shot.i * 6.67));
  }
  if (kind === "rain") {
    p.lerpVectors(source, end, blend(k));
    const dx = source.x - end.x,
      dz = source.z - end.z;
    const d = Math.hypot(dx, dz);
    const arc = Math.sin(PI * k);
    const fan = (arc * (sway * 3.64 - 70) * (1 - 0.62 * k)) / d;
    p.x -= dz * fan;
    p.z += dx * fan;
    p.y +=
      arc *
      (234 + Math.cos(shot.i * 1.94) * 42) *
      (1.34 - 0.72 * k) *
      clamp(d / 1430, 0.89, 1.18);
  }
  if (kind === "bomb") {
    p.y = mix(source.y, end.y, k * k);
    p.x -= Math.sin(k * PI) * 3.2;
  }
  if (kind === "rocket") p.y += Math.sin(PI * k) * 4;
  return p;
}
function launch(ev, slot, elapsed) {
  const { kind, i, id } = slot;
  const sea = kind === "rain" || kind === "shell";
  if (!sea && ev.planes[id].skipOne) {
    ev.planes[id].skipOne = false;
    ev.disrupted++;
    ev.prevented[kind]++;
    return;
  }
  if (!sea && ev.planes[id].escapingAt) {
    ev.prevented[kind]++;
    return;
  }
  const vehicle = sea ? ev.fleet[id].mesh : ev.planes[id].mesh;
  const point =
    kind === "shell"
      ? V(-26, 8.9, 0)
      : kind === "rain"
        ? V(((Math.floor(i / fleetSize) % 5) - 2) * 6, 8, 0)
        : kind === "bomb"
          ? V(-1, -2, 0)
          : V(-6, -0.6, (i % 2 ? 1 : -1) * 1.61);
  const source = point.applyMatrix4(vehicle.matrixWorld);
  const end = destination(ev, slot);
  const spec = profiles[kind],
    life = spec.life * (1 + 0.06 * Math.sin(i * 11.7));
  const sh = {
    source,
    end,
    kind,
    i,
    ship: sea ? id : null,
    sway: Math.sin(i * 3.42 + 0.4) * 32,
    spec,
    life,
    age: elapsed,
    prev: source.clone(),
    touch: null,
  };
  ev.shots.push(sh);
  ev.fired[kind]++;
  if (kind !== "bomb")
    flash(
      ev,
      source,
      kind === "streak"
        ? 2.26
        : kind === "rocket"
          ? 5.2
          : kind === "shell"
            ? 92
            : 127,
      HOT,
      0.21,
    );
  if (sea) {
    U.horizons.value[id].w = kind === "rain" ? 1.24 : 0.94;
    cloud(
      source,
      kind === "shell" ? 0 : 1,
      kind === "shell" ? 8 : 4.5,
      1.05,
      3,
    );
    if (kind === "shell" || i % waveSize === 0)
      S.playSound?.("seaRoll", source, kind === "rain" ? 1.02 : 0.58);
  } else if (kind === "streak") S.playSound?.("clack", source, 0.64);
  else if (kind === "rocket") S.playSound?.("launch", source, 0.54);
}
function impact(ev, q, p) {
  const { kind, spec } = q;
  const small = kind === "streak";
  const water = openWater(p.x, p.z) && p.y < 3;
  ev.landed[kind]++;
  ev.recent.push({ p, time: ev.time, small });
  strike(p, spec.radius, spec.power, {
    silent: small,
    raid: true,
    event: ev,
    harbor: kind === "rain" || kind === "shell",
    distant: kind === "shell",
  });
  if (!water) {
    if (!small) {
      localLight(p, ev);
      for (let i = 0; i < 2; i++) {
        const loc = p.clone().add(V(rnd(-2, 2), 1 + i * 3.1, rnd(-2, 2)));
        cloud(loc, 0, spec.radius * (1.02 - 0.19 * i), 0.91 + 0.14 * i, 8);
        cloud(
          loc,
          3,
          spec.radius * (1.24 + 0.52 * i),
          rnd(4.5, 6.6),
          rnd(10, 17),
        );
      }
    }
    flash(
      ev,
      p,
      small ? 8.3 : spec.radius * 2.7,
      small ? HOT : WARM,
      small ? 0.14 : 0.51,
    );
    if (small) {
      cloud(p, 1, 3.8, 0.74, 2.9);
      S.playSound?.("tap", p, 0.38);
    }
  }
  q.touch = q.age;
}
function tracePoint(q, u) {
  const p = path(q, u);
  if (u > 1) p.y -= (u - 1) * Math.max(136, q.life * 124);
  return p;
}
function shotFrame(ev, q) {
  const { kind, spec, life } = q;
  const u = (q.touch ?? q.age) / life;
  let p = tracePoint(q, u);
  if (q.touch === null) {
    const beat = 0.373 + 0.067 * ((q.i % 5) / 4);
    if (
      kind === "rain" &&
      u > beat - 0.248 &&
      guardCue(
        ev,
        q,
        (u - beat + 0.248) / 0.248,
        path(q, beat),
        p,
        flash,
        0.248 * life,
      )
    ) {
      q.touch = q.age;
      q.intercepted = true;
      ev.intercepted++;
      cloud(p, 0, 16, 0.68, 4.3);
      cloud(p, 1, 24, 2.36, 4.4);
    }
    const hit = q.intercepted ? null : contact(q.prev, p);
    if (!q.intercepted && (hit || u > 2.2)) {
      p = hit || V(p.x, ground(p.x, p.z), p.z);
      impact(ev, q, p);
    }
    q.prev.copy(p);
  } else p.copy(q.prev);
  if (kind === "rain") {
    if (q.touch !== null && q.age - q.touch > trailLifetime) return false;
    if (
      !q.sound &&
      q.touch === null &&
      q.age > life - 0.92 &&
      (q.i % waveSize) % 4 === 0
    ) {
      q.sound = true;
      S.playSound?.("windcut", q.prev, 0.99, true);
    }
    ev.trails.draw(q, tracePoint);
    if (q.touch === null) {
      const size = clamp(7.7 + p.distanceTo(S.cam) * 0.052, 12, 100);
      ev.glow.glow(
        p,
        size * 1.09,
        1.09 + 0.13 * Math.sin(q.age * 19 + q.i),
        0.35,
      );
    }
    return true;
  }
  if (kind === "shell") return q.touch === null;
  const mist = kind === "rocket";
  const tailLife = mist ? 1.09 : 0.12;
  const fade = q.touch === null ? 1 : 1 - unit((q.age - q.touch) / tailLife);
  if (fade <= 0) return false;
  const segs = kind === "streak" ? 1 : mist ? 19 : 8;
  const trail = kind === "streak" ? 0.55 : kind === "bomb" ? 0.081 : 0.24;
  let prev = p,
    width = spec.size * 0.46;
  for (let i = 1; i <= segs; i++) {
    const a = i / segs,
      v = Math.max(0, u - trail * a);
    const next = tracePoint(q, v);
    if (mist) {
      const w = a * trail * life + (q.touch === null ? 0 : q.age - q.touch);
      next.addScaledVector(S.windV, 0.4 * w);
      next.y += w * 0.98 * Math.sin(a * 16 + q.i);
      const nw = (0.26 + 1.6 * a) * (0.55 + 0.55 * fade);
      ev.smoke.segment(
        prev,
        next,
        width,
        nw,
        [0.96, 0.955, 0.92],
        fade * 0.71 * (1 - a + 0.05),
        fade * 0.71 * (1 - a),
      );
      width = nw;
    }
    if (kind !== "bomb" && (!mist || a < 0.32)) {
      const f = unit(1.09 - a * (mist ? 3.3 : 1.04));
      const size = spec.size * (kind === "streak" ? 0.4 : 0.51);
      ev.light.segment(
        prev,
        next,
        size * (f + 0.22),
        size * f,
        [1, 0.38, 0.074],
        fade * (f + 0.12),
        fade * f,
      );
      ev.light.segment(
        prev,
        next,
        size * 0.38,
        size * 0.26,
        [1, 0.94, 0.71],
        fade * (f + 0.56),
        fade * f,
      );
    }
    prev = next;
    if (!v) break;
  }
  if (q.touch === null) {
    if (kind === "bomb") {
      const body = ev.drops[ev.dropCount++];
      if (body) {
        body.visible = true;
        body.position.copy(p);
        body.quaternion.setFromUnitVectors(
          V(0, 1, 0),
          path(q, u - 0.011)
            .sub(p)
            .normalize(),
        );
      }
    }
    const sprite = ev.heads[ev.shown++];
    if (sprite) {
      sprite.visible = true;
      sprite.position.copy(p);
      const size = spec.size * (kind === "bomb" ? 0.75 : 6.1);
      sprite.scale.setScalar(size);
    }
  }
  return true;
}
function emptyLog() {
  return { shell: 0, rain: 0, bomb: 0, streak: 0, rocket: 0 };
}
export function beginInvasion(point) {
  if (S.paused || S.mode) return false;
  if (S.invasion) {
    if (point) {
      const b = closestBlock(point);
      if (b) {
        S.invasion.focus.set(b.x, b.top, b.z);
        S.invasion.retargetAt = S.invasion.time;
        S.invasion.markerUntil = S.invasion.time + 1.32;
      }
    } else frameInvasion();
    return false;
  }
  const ev = (S.invasion = {
    kind: "invasion",
    focus: district(point),
    root: new T.Group(),
    time: 0,
    phase: 0,
    markerUntil: 2.9,
    retargetAt: -10,
    shipGeo: shipGeometry(),
    heavyGeo: aircraftGeometry(true),
    lightGeo: aircraftGeometry(false),
    paint: new T.MeshPhongMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      shininess: 35,
      specular: 0x51677e,
    }),
    map: flareMap(),
    planes: [],
    fleet: [],
    shots: [],
    recent: [],
    city: new Districts(),
    waveSize,
    rainCount,
    next: 0,
    heads: [],
    flarePool: [],
    replies: 0,
    intercepted: 0,
    repelled: 0,
    guardBursts: [],
    flares: [],
    airUntil: 0,
    airPasses: 0,
    airPops: 0,
    disrupted: 0,
    streaks: [],
    plumes: [],
    departures: new Set([
      Math.random() > 0.5 ? 1 : 2,
      4,
      Math.random() > 0.5 ? 6 : 8,
    ]),
    guardBeat: Math.floor(Math.random() * 3),
    prevented: emptyLog(),
    fired: emptyLog(),
    landed: emptyLog(),
  });
  ev.root.name = "敌军入侵";
  S.scene.add(ev.root);
  const dropShape = new T.SphereGeometry(1, 9, 7);
  dropShape.scale(0.68, 1.83, 0.68);
  const dropPaint = new T.MeshPhongMaterial({ color: 0x374458, shininess: 47 });
  ev.drops = Array.from({ length: 24 }, () => {
    const m = new T.Mesh(dropShape, dropPaint);
    m.visible = false;
    ev.root.add(m);
    return m;
  });
  ev.light = new Ribbons(ev.root, true);
  ev.smoke = new Ribbons(ev.root, false);
  ev.trails = new SkyTrails(ev.root, rainCount);
  ev.glow = new Firelight(ev.root, rainCount + 84);
  for (let i = 0; i < 36; i++) {
    const head = glow(ev, ev.root, 0xffbb4e, 0);
    head.visible = false;
    ev.heads.push(head);
    const node = glow(ev, ev.root, 0xff8a26, 0);
    node.visible = false;
    ev.flarePool.push({ node, life: 0, age: 0 });
  }
  for (let i = 0; i < fleetSize; i++) ev.fleet.push(hull(ev, i));
  hazeFleet(ev);
  shipFrame(ev, 0);
  routes(ev.focus).forEach((route, index) => addFlight(ev, index, route));
  ev.slots = schedule(ev.planes);
  S.playSound?.("rolling", ev.fleet[0].mesh.position, 0.48);
  S.shadows = true;
  if (!S.barrage) frameInvasion();
  return true;
}
export function endInvasion() {
  const ev = S.invasion;
  if (!ev) return;
  leaveFlight(true);
  restTowers();
  ev.root.removeFromParent();
  const materials = new Set(),
    geometries = new Set();
  ev.root.traverse((node) => {
    if (node.material) materials.add(node.material);
    if (node.geometry && !node.isSprite) geometries.add(node.geometry);
  });
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
  clearLight(ev);
  ev.silhouette.dispose();
  ev.map.dispose();
  S.stopFlybys?.(ev);
  S.invasion = null;
  S.shadows = true;
}
export function invasionFrame() {
  const ev = S.invasion;
  if (!ev || S.paused) return;
  const dt = S.dt,
    t = (ev.time += dt);
  if (t >= duration) {
    endInvasion();
    return;
  }
  while (ev.phase < 3 && t >= cuts[ev.phase + 1]) ev.phase++;
  ev.recent = ev.recent.filter((q) => ev.time - q.time < 1.52);
  shipFrame(ev, t);
  aircraftFrame(ev, t);
  for (const sprite of ev.heads) sprite.visible = false;
  for (const body of ev.drops) body.visible = false;
  ev.dropCount = 0;
  ev.shown = 0;
  while (ev.next < ev.slots.length && t >= ev.slots[ev.next].when) {
    const slot = ev.slots[ev.next++];
    launch(ev, slot, t - slot.when - dt);
  }
  lightFrame(ev, t);
  let n = 0;
  for (const q of ev.shots) {
    q.age += dt;
    if (shotFrame(ev, q)) ev.shots[n++] = q;
  }
  ev.shots.length = n;
  for (const f of ev.flarePool) {
    if (!f.node.visible) continue;
    const k = unit(f.age / f.life);
    f.node.material.opacity = 1 - k * k;
    f.node.scale.setScalar(f.size * (0.59 + 0.95 * Math.sqrt(k)));
    if (k >= 1) f.node.visible = false;
    f.age += dt;
  }
  bursts(ev);
  ev.glow.flush();
  ev.trails.flush();
  ev.light.flush();
  ev.smoke.flush();
  if ((t > 11.2 && t < 30.1) || Math.floor(t * 5) !== Math.floor((t - dt) * 5))
    S.shadows = true;
}
