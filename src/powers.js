import {
  singularity,
  cancelHole,
  duration as holeTime,
} from "./singularity.js";
import {
  T,
  V,
  S,
  $,
  U,
  clamp,
  mix,
  rnd,
  PI,
  ground,
  openWater,
  coast,
  surfaceHeight,
} from "./core.js";
import { wreckFrame } from "./wreckage.js";
import { cloud, strike, attract, whirlwind } from "./physics.js";
import { beginInvasion, endInvasion, invasionFrame } from "./invasion.js";
import { beginBarrage, endBarrage, barrageFrame } from "./barrage.js";
import { oceanRing, waterHeight } from "./weather.js";
import {
  operations,
  beginOperation,
  endOperation,
  operationFrame,
  operationAt,
} from "./operations.js";
export const tools = [
  [
    "陨石",
    "光束",
    "黑洞",
    "闪电",
    "龙卷风",
    "敌军入侵",
    "敌军炮击",
    ...operations.map((e) => e.name),
  ],
  ["火箭筒", "坦克", "火箭炮"],
];
export const times = [1.28, 1.55, holeTime + 0.18, 1.24, 4.2, 0.51, 0.89, 1.44];
export const invasionIndex = 5;
export function isInvasion(index = S.selected[S.mode]) {
  return !S.mode && index === invasionIndex;
}
export function isBarrage(index = S.selected[S.mode]) {
  return !S.mode && index === 6;
}
export function isEvent(index = S.selected[S.mode]) {
  return isInvasion(index) || isBarrage(index) || !!operationAt(index);
}
export function startEvent(point) {
  if (S.paused || S.mode) return;
  if (isInvasion()) return beginInvasion(point);
  if (isBarrage()) return beginBarrage();
  if (operationAt()) return beginOperation(operationAt().kind);
}
// The event rows each own one cancellation. The explicit X shortcut and
// city reset stop all timelines.
export function stopEvent(only) {
  if (!only || only === "barrage") endBarrage();
  if (!only || only === "invasion") endInvasion();
  for (const ev of [...S.operations])
    if (!only || ev.kind === only) endOperation(ev);
}
export function cooldownSlot(index = S.selected[S.mode]) {
  return isEvent(index) ? -1 : S.mode * 5 + index;
}
const effects = [];
let glowTex,
  gun = null;
const basic = (c, transparent = false) =>
  new T.MeshBasicMaterial({
    color: c,
    transparent,
    blending: transparent ? T.AdditiveBlending : T.NormalBlending,
    depthWrite: !transparent,
    side: T.DoubleSide,
  });
const metal = (color) =>
  new T.MeshPhongMaterial({
    color,
    shininess: 54,
    specular: 0x778698,
    side: T.DoubleSide,
  });
function add(parent, g, m, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
function cylinder(parent, r, R, h, m, x = 0, y = 0, z = 0, n = 28) {
  return add(parent, new T.CylinderGeometry(r, R, h, n), m, x, y, z);
}
function sphere(parent, r, m, x = 0, y = 0, z = 0) {
  return add(parent, new T.SphereGeometry(r, 28, 20), m, x, y, z);
}
function halo(parent, c, w) {
  if (!glowTex) {
    let buf = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 4096; i++) {
      let d = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32;
      buf.set(
        [255, 255, 255, Math.round(255 * Math.pow(clamp(1 - d, 0, 1), 2.6))],
        4 * i,
      );
    }
    glowTex = new T.DataTexture(buf, 64, 64);
    glowTex.magFilter = T.LinearFilter;
    glowTex.needsUpdate = true;
  }
  let a = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTex,
      color: c,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
    }),
  );
  a.scale.set(w, w, 1);
  a.renderOrder = 10;
  parent.add(a);
  return a;
}
function remove(obj) {
  obj.removeFromParent();
  obj.traverse((o) => {
    if (!o.isSprite) o.geometry?.dispose();
    o.material?.dispose();
  });
}
function fx(life, fn, at) {
  let node = new T.Group();
  S.scene.add(node);
  if (at) node.position.copy(at);
  effects.push({ node, life, fn, t: 0 });
  return node;
}
function ring(p, color, r, life = 0.74) {
  const group = fx(
    life,
    (o, k) => {
      const sc = r * (1 - (1 - k) ** 2);
      o.scale.setScalar(sc);
      o.children[0].material.opacity = 1 - k;
    },
    p,
  );
  let ring = add(group, new T.RingGeometry(0.96, 1, 80), basic(color, true));
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.08;
}
function flash(p, c, r) {
  const o = fx(
    0.52,
    (node, k) => {
      node.scale.setScalar(1 + k * 0.8);
      node.children[0].material.opacity = (1 - k) ** 2;
    },
    p,
  );
  halo(o, c, r * 3.1);
}
function project(start, end, r, c, speed, action, meteor = false) {
  const v = end.clone().sub(start),
    d = v.length();
  let tail = 0;
  const node = fx(
    clamp(d / speed, 0.078, 2),
    (o, k, t) => {
      o.position.lerpVectors(start, end, k);
      o.children[0].rotation.x += S.dt * 6;
      if (t > tail) {
        tail = t + 0.023;
        cloud(
          o.position,
          meteor ? 0 : 3,
          r * (meteor ? 3.5 : 2.1),
          meteor ? 0.78 : 0.4,
          3,
        );
      }
      if (k === 1) {
        action();
        flash(end, c, meteor ? 51 : 15);
      }
    },
    start,
  );
  node.quaternion.setFromUnitVectors(V(0, -1, 0), v.normalize());
  if (meteor) {
    add(
      node,
      new T.DodecahedronGeometry(r, 1),
      new T.MeshPhongMaterial({
        color: 0x4c1704,
        emissive: 0xd43a00,
        flatShading: true,
      }),
    );
    add(
      node,
      new T.IcosahedronGeometry(r * 1.03, 1),
      new T.MeshBasicMaterial({ color: 0xffbe1e, wireframe: true }),
    );
  } else sphere(node, r, basic(0xfffcf4));
  cylinder(node, 0, r * 0.94, 7.9 * r, basic(c, true), 0, 3.95 * r);
  cylinder(node, 0, r * 0.49, 5 * r, basic(0xfff7ce, true), 0, 2.5 * r);
  halo(node, c, r * 13);
}
function beam(p) {
  const h = 130,
    end = p.clone();
  end.y = Math.max(surfaceHeight(p.x, p.z), 0, p.y);
  let fired = false;
  const node = fx(
    1.47,
    (o, k, t) => {
      o.children[0].rotation.y += S.dt * 0.94;
      o.children[0].scale.setScalar(Math.min(1, 7 * k, 6 * (1 - k)));
      for (let a of o.children.slice(1))
        a.scale.x = a.scale.z =
          (k < 0.24 ? 0.08 : 1 + Math.sin(t * 37) * 0.18) *
          Math.min(1, (1 - k) * 6);
      if (!fired && k > 0.24) {
        fired = true;
        strike(p, 41, 38, { column: true, cold: true });
        ring(p, 0x44eaff, 76);
        flash(p, 0x00caff, 65);
      }
      if (fired && k < 0.85) cloud(p, 2, 27, 0.56, 22);
    },
    end,
  );
  let ship = new T.Group();
  node.add(ship);
  ship.position.y = h + 4;
  cylinder(ship, 12, 32, 5, metal(0x697f99), 0, 2);
  cylinder(ship, 32, 11, 6, metal(0x22263b), 0, -3);
  cylinder(ship, 32.4, 32.4, 0.74, basic(0x3bf4ff));
  sphere(ship, 12, metal(0x102144)).scale.y = 0.77;
  for (let i = 0; i < 22; i++)
    sphere(
      ship,
      0.71,
      basic(0x8cfcff),
      25 * Math.cos(i * 0.286),
      -2.67,
      25 * Math.sin(i * 0.286),
    );
  halo(ship, 0x0dcfff, 94);
  const bottom = Math.min(p.y, 0) - end.y - 0.22,
    span = h - bottom;
  for (let i = 0; i < 4; i++) {
    let c = cylinder(
      node,
      [2.8, 4.2, 6, 13][i],
      [3.3, 4.8, 8, 15][i],
      span,
      basic([0xffffff, 0x60edff, 0x009dff, 0x0777ff][i], i > 0),
      0,
      h - span * 0.5,
    );
    c.material.opacity = [1, 0.98, 0.46, 0.17][i];
  }
}
function bolt(p) {
  const root = fx(
    0.34,
    (o, k) => {
      for (let a of o.children) a.material.opacity = Math.min(1, (1 - k) * 2);
    },
    p,
  );
  const paths = [];
  function branch(start, n, width, dy) {
    let a = start;
    for (let i = 0; i < n; i++) {
      let b = a.clone().add(V(rnd(-width, width), dy, rnd(-width, width)));
      paths.push(...a.toArray(), ...b.toArray());
      if (n > 11 && i % 5 === 3) branch(b, 7, 10, -4);
      a = b;
    }
  }
  branch(V(), 34, 9, 7.2);
  for (let c of [0xffffff, 0xc782ff]) {
    let geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(paths, 3));
    const obj = new T.LineSegments(
      geo,
      new T.LineBasicMaterial({
        color: c,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    if (c !== 0xffffff) obj.position.x = 0.42;
    root.add(obj);
  }
  halo(root, 0xc5acff, 56);
}
function thunder(p) {
  let seq = 0;
  fx(1.36, (o, k, t) => {
    if (t > seq * 0.23 && seq < 6) {
      let a =
        seq === 0 ? p.clone() : p.clone().add(V(rnd(-55, 55), 0, rnd(-55, 55)));
      if (seq > 0) a.y = surfaceHeight(a.x, a.z);
      bolt(a);
      S.flash = 0.51;
      strike(a, seq ? 22 : 31, 26, { cold: true, column: true, thunder: true });
      flash(a, 0xae6aff, 35);
      seq++;
    }
  });
}
function cyclone(p) {
  let next = 0;
  const sea = { value: 0 },
    shear = { value: new T.Vector2() };
  const root = fx(
    7.7,
    (o, k, t) => {
      const sc = clamp(Math.min(k * 5, (1 - k) * 4), 0.01, 1);
      o.position.x += S.dt * (S.windV.x * 0.38 - 5.8);
      o.position.z += S.dt * (S.windV.z * 0.38 - 8.5);
      o.scale.setScalar(sc);
      const x = o.position.x,
        z = o.position.z;
      const level = waterHeight(x, z);
      const onSea = openWater(x, z) && surfaceHeight(x, z) < 0.06;
      sea.value = mix(sea.value, onSea ? 1 : 0, 1 - Math.exp(-S.dt * 3.2));
      shear.value.x = mix(
        shear.value.x,
        S.windV.x * 0.52,
        1 - Math.exp(-S.dt * 1.1),
      );
      shear.value.y = mix(
        shear.value.y,
        S.windV.z * 0.52,
        1 - Math.exp(-S.dt * 1.1),
      );
      o.position.y = onSea ? level - 1.42 : -0.65;
      if (t > next && k < 0.91) {
        next = t + 0.34;
        const at = o.position.clone();
        whirlwind(at, sc);
        if (onSea) oceanRing(at, 22 * sc);
        for (let j = 0; j < 3; j++) {
          const a = t * 3.2 + j * 2.0944;
          const radius = (8 + j * 4) * sc;
          const q = at
            .clone()
            .add(V(Math.cos(a) * radius, 2, Math.sin(a) * radius));
          const water = openWater(q.x, q.z);
          if (water || surfaceHeight(q.x, q.z) < 1.1)
            cloud(q, water ? 2 : 1, sc * (18 + 4 * j), 1.2, 9 + j);
        }
      }
      attract(o.position, 72 * sc);
    },
    V(p.x, 0, p.z),
  );
  S.playSound?.("funnel", root.position, 1, true);
  // Offset layers rotate at different speeds. Sample along a closed
  // circle to keep the noise continuous across the seam.
  for (let layer = 0; layer < 3; layer++) {
    const geo = new T.CylinderGeometry(1, 1, 1, 48, 38, true);
    geo.translate(0, 0.5, 0);
    const mat = new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      uniforms: {
        tick: U.tick,
        day: U.day,
        grain: U.grain,
        wet: U.wet,
        layer: { value: layer },
        sea,
        shear,
      },
      vertexShader: `
       uniform float tick,layer;
       uniform vec2 shear;
       varying vec3 v;
       void main(){
         float h=position.y;
         vec2 dir=position.xz;
         float radius=5.+4.8*h+41.*pow(h,2.38);
         float pulse=sin(5.*atan(dir.x,dir.y)+14.*h+tick*3.);
         radius*=1.+layer*.43+.056*pulse;
         radius+=layer*7.*pow(1.-h,14.);
         vec2 sway=vec2(7.4*sin(6.6*h+tick*.81),4.8*cos(9.*h-tick*.55))*smoothstep(.0,.32,h);
         vec2 q=radius*dir+sway+shear*h;
         v=vec3(dir,h);
         gl_Position=projectionMatrix*modelViewMatrix*vec4(q.x,149.*h,q.y,1.);
       }`,
      fragmentShader: `
       uniform float tick,day,sea,wet,layer;
       uniform sampler2D grain;
       varying vec3 v;
       void main(){
         float y=v.z;
         float a=tick*(2.85-layer*.48)-y*7.7+.25*sin(23.*y-tick*1.6);
         vec2 arc=mat2(cos(a),sin(a),-sin(a),cos(a))*v.xy;
         vec2 p=arc*.015+vec2(y*.043,layer*.38-tick*.006);
         vec3 base=texture2D(grain,p).rgb;
         float n=base.r*.55+texture2D(grain,p*2.65+base.g*.007).g*.29+texture2D(grain,p*7.1).b*.16;
         float veil=smoothstep(.04+layer*.161,.77+layer*.067,n);
         float lit=.47-.24*v.x+.16*v.y+.39*n;
         vec3 low=mix(vec3(.48,.376,.277)*(1.-wet*.34),vec3(.69,.85,.96),sea);
         vec3 color=mix(low,vec3(.43,.48,.54),smoothstep(.015,.26,y+.049*base.b));
         float alpha=veil*(1.-smoothstep(.55+.2*n,1.,y))*(.91-layer*.175);
         gl_FragColor=vec4(color*lit*mix(.36,1.,day),alpha);
       }`,
    });
    const m = add(root, geo, mat);
    m.frustumCulled = false;
  }
}
export function fire(target) {
  if (isEvent()) {
    startEvent(target);
    return;
  }
  const id = cooldownSlot();
  if (S.cool[id] > 0.01 || S.paused) return;
  S.cool[id] = times[id];
  if (id === 0 || id === 2) S.playSound?.("swell", target, 0.79);
  if (id === 0) {
    const start = target.clone().add(V(131, 220, -49));
    project(
      start,
      target,
      7,
      0xff5b0d,
      294,
      () => {
        strike(target, 57, 51);
        ring(target, 0xffdda7, 102, 1);
      },
      true,
    );
  } else if (id === 1) beam(target);
  else if (id === 2) singularity(target, fx);
  else if (id === 3) thunder(target);
  else if (id === 4) cyclone(target);
  else {
    S.recoil = 1;
    let seq = 0;
    const source = S.camera.position.clone(),
      q = S.camera.quaternion.clone();
    fx(id === 7 ? 0.64 : 0.05, (node, k, t) => {
      if (seq >= (id === 7 ? 7 : 1) || t < seq * 0.079) return;
      const pos = V(
        id === 6 ? 0 : id === 7 ? ((seq % 2) - 0.5) * 0.8 : 0.36,
        -0.18,
        -0.78,
      )
        .applyQuaternion(q)
        .add(source);
      S.playSound?.("launch", pos, id === 7 ? 0.44 : 0.75);
      let at = target.clone();
      if (seq) {
        const offset = V(
          Math.sin(seq * 2.4) * rnd(5, 14),
          Math.cos(seq * 2.4) * 7,
          0,
        ).applyQuaternion(q);
        at.add(offset);
        at.y = Math.max(ground(at.x, at.z), at.y);
      }
      const c = [0xff8a15, 0x28d9ff, 0xc34cff][id - 5];
      seq++;
      project(pos, at, id === 6 ? 0.69 : 0.345, c, id === 6 ? 350 : 214, () => {
        let radius = [11, 19, 9][id - 5];
        strike(at, radius, id === 6 ? 28 : 20);
        ring(at, c, radius * 1.28, 0.51);
      });
    });
  }
}
export function resetFX() {
  stopEvent();
  cancelHole();
  for (let f of effects) remove(f.node);
  effects.length = 0;
  for (let r of U.rings.value) r.w = 0;
}
export function fxFrame() {
  invasionFrame();
  barrageFrame();
  operationFrame();
  wreckFrame(cloud);
  const dt = S.dt;
  for (let i = effects.length - 1; i >= 0; i--) {
    const f = effects[i];
    f.t += dt;
    f.fn(f.node, Math.min(1, f.t / f.life), f.t);
    if (f.t >= f.life) {
      remove(f.node);
      effects.splice(i, 1);
    }
  }
  for (let i = 0; i < S.cool.length; i++)
    S.cool[i] = Math.max(0, S.cool[i] - dt);
  S.recoil *= Math.exp(-dt * 9);
  if (gun) {
    const k = S.selected[1];
    gun.position.set(
      0,
      Math.sin(S.walk || 0) * 0.009 - 0.034 * S.recoil,
      S.recoil * 0.19,
    );
    gun.rotation.set(S.recoil * 0.077, Math.sin(S.time * 0.86) * 0.006, 0);
    gun.scale.setScalar(S.camera.aspect < 1 ? 0.83 : 1);
    if (k === 1) gun.position.y -= 0.03;
  }
}
export function device() {
  if (gun) {
    remove(gun);
    gun = null;
  }
  if (!S.mode) return;
  gun = new T.Group();
  S.camera.add(gun);
  const k = S.selected[1],
    tint = [0xff9800, 0x00dbff, 0xc24aff][k];
  const white = metal(0xeee9d9),
    steel = metal(0x252c39),
    inlay = metal(0x626e80),
    stripe = metal(0xff9618),
    energy = basic(tint);
  function piece(x, y, z, w, h, d, m, node = gun) {
    let o = add(node, new T.BoxGeometry(w, h, d), m, x, y, z);
    return o;
  }
  if (k === 1) {
    for (let side of [-1, 1]) {
      let c = piece(side * 0.78, -0.51, -0.85, 0.88, 0.25, 0.82, steel);
      c.rotation.z = side * 0.16;
      piece(side * 0.86, -0.38, -0.88, 0.5, 0.1, 0.76, white);
      piece(side * 0.56, -0.386, -0.82, 0.028, 0.095, 0.64, energy);
    }
  }
  for (let side of k === 2 ? [-1, 1] : [1]) {
    const group = new T.Group();
    gun.add(group);
    group.position.set(
      k === 1 ? 0 : side * (k === 2 ? 0.39 : 0.35),
      k === 1 ? -0.33 : -0.211,
      -0.64,
    );
    group.rotation.y = k === 1 ? 0 : side * 0.142;
    group.rotation.x = 0.066;
    const w = k === 2 ? 0.099 : k === 1 ? 0.146 : 0.135;
    const module = (r, r2, len, z, m) => {
      let a = cylinder(group, r * w, r2 * w, len, m, 0, 0, z, 12);
      a.rotation.x = PI * 0.5;
      return a;
    };
    module(0.95, 0.86, 0.54, 0.11, steel);
    module(0.7, 0.74, 0.36, -0.31, inlay);
    module(0.84, 0.9, 0.13, -0.39, white);
    module(0.97, 0.97, 0.032, -0.28, energy);
    module(1.01, 1.05, 0.18, 0.061, white);
    module(1.17, 1.16, 0.045, 0.18, stripe);
    module(1.23, 1.23, 0.084, 0.257, white);
    for (let i = 0; i < 10; i++)
      module(
        1.02,
        1.027,
        0.007,
        -0.14 + i * 0.017,
        i % 3 === 0 ? energy : inlay,
      );
    for (let j = 0; j < 6; j++) {
      const ring = new T.Group();
      ring.rotation.z = (j * PI) / 3;
      group.add(ring);
      piece(0, w * 1.09, 0.051, w * 0.42, 0.023, 0.34, steel, ring);
      piece(0, w * 1.17, 0.102, w * 0.18, 0.018, 0.125, energy, ring);
      piece(0, w * 0.96, -0.24, w * 0.39, 0.039, 0.19, white, ring);
    }
    if (k === 2) {
      let a = add(
        group,
        new T.OctahedronGeometry(0.106, 0),
        metal(0xb875ff),
        0,
        0,
        -0.52,
      );
      a.scale.z = 2.4;
      a.material.emissive.set(0x5c11a8);
    }
    const shine = halo(group, tint, 0.42);
    shine.position.y = w;
    shine.position.z = -0.31;
  }
  gun.traverse((o) => {
    o.frustumCulled = false;
  });
}
