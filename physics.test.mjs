import test from "node:test";
import assert from "node:assert/strict";
import { T, V, S, U, Batch, road, coast, surfaceHeight } from "./src/core.js";
import { city, geometryFor, living, dirty, rebuild } from "./src/city.js";
import { Structure, cleave, boxes } from "./src/structure.js";
import {
  physics,
  physicsFrame,
  resetPhysics,
  strike,
  attract,
} from "./src/physics.js";
import { waterHeight } from "./src/weather.js";
import fs from "node:fs";
import {
  beginInvasion,
  frameInvasion,
  endInvasion,
  invasionFrame,
  duration,
} from "./src/invasion.js";
import {
  isInvasion,
  cooldownSlot,
  fire,
  fxFrame,
  resetFX,
  tools,
} from "./src/powers.js";
S.dt = 1 / 60;
S.soft = true;
S.textures.trees = new T.Texture();
S.textures.fx = new T.Texture();
S.mat = S.plain = new T.MeshLambertMaterial({ vertexColors: true });
city();
await physics();
const tower = S.houses[0];
function advance(n) {
  for (let i = 0; i < n; i++) {
    S.time += S.dt;
    physicsFrame();
  }
}
function area(g) {
  if (!g) return 0;
  let total = 0;
  const a = V(),
    b = V(),
    c = V();
  for (let i = 0; i < g.idx.length; i += 3) {
    a.fromArray(g.p, g.idx[i] * 3);
    b.fromArray(g.p, g.idx[i + 1] * 3);
    c.fromArray(g.p, g.idx[i + 2] * 3);
    total += b.sub(a).cross(c.sub(a)).length() * 0.5;
  }
  return total;
}
function close(a, b, msg) {
  assert(
    Math.abs(a - b) < 0.000003 * Math.max(1, b),
    msg + " " + a + " ≈ " + b,
  );
}
function skinArea(b) {
  const g = new Batch();
  geometryFor(g, b, 0, b.h);
  return area(g);
}
function budget(b) {
  let cover = 0;
  const frames = new Set();
  for (const a of [...S.actors, ...S.rests])
    if (a.data?.b === b) {
      for (const p of a.data.parts) {
        if (p.frame) {
          assert(!frames.has(p.c.id));
          frames.add(p.c.id);
        }
        if (p.skin) {
          assert(!p.c.skin);
          cover += area(p.skin);
        }
      }
    }
  for (const c of b.structure.cells) {
    if (c.skin) cover += area(c.skin);
    assert.equal(
      c.frame,
      !frames.has(c.id),
      "each structural member has exactly one owner",
    );
  }
  close(cover, skinArea(b), "original facade area");
}
test("海面会随风速、风向和时间变化", () => {
  S.time = 1;
  S.windV.set(0, 0, 0);
  const still = waterHeight(99, 60);
  S.windV.set(20, 0, -10);
  const windy = waterHeight(99, 60);
  S.windV.set(-20, 0, 10);
  assert.notEqual(windy, still);
  assert.notEqual(windy, waterHeight(99, 60));
  S.time = 0;
  assert.notEqual(still, waterHeight(99, 60));
  S.windV.set(1, 0, 2);
});
test("不同建筑初始稳定，所有曲面、檐口、阳台和屋顶切分后面积守恒", () => {
  const styles = new Set(S.houses.map((b) => b.style));
  assert(styles.size >= 12);
  assert.equal(S.houses.length, 430);
  for (const style of styles) {
    const b = S.houses.find((q) => q.style === style),
      s = new Structure(b);
    const area0 = skinArea(b),
      patches = s.cells.filter((c) => c.skin);
    close(
      patches.reduce((t, c) => t + area(c.skin), 0),
      area0,
      style,
    );
    const area2 = patches
      .flatMap((c) => cleave({ c, skin: c.skin, frame: false }))
      .reduce((t, p) => t + area(p.skin), 0);
    close(area2, area0, style + " after secondary cuts");
    assert.equal(s.balance().length, 0, style + " detached");
    assert.equal(s.pending.length, 0, style + " unstable");
    const vol = boxes(s, s.cells).reduce(
      (t, q) => t + q.size.x * q.size.y * q.size.z,
      0,
    );
    close(vol, s.count * s.dx * s.dy * s.dz, style + " volume");
  }
});
test("空中、空地、近海和空旋风不会生出刚体或建筑残片", () => {
  resetPhysics();
  strike(V(-395, 271, 158), 14, 20);
  strike(V(-705, 0, 83), 18, 20);
  strike(V(87, -2, -37), 13, 24);
  strike(V(430, -2, 160), 39, 19, { column: true, silent: true, cold: true });
  attract(V(430, 0, 160), 72, true);
  advance(10);
  assert.equal(S.damage, 0);
  assert.equal(S.actors.length, 0);
  assert.equal(S.rests.length, 0);
  assert(S.boats[0].pitchV > 0);
});
test("局部命中只移交原位置的构件，塔顶及远侧保留，重复命中不复制材料", () => {
  resetPhysics();
  const b = tower,
    at = V(-124, 61, -332);
  strike(at, 13, 22);
  assert.equal(b.top, b.h);
  assert(b.loss > 0 && b.loss < 0.1);
  const st = b.structure;
  assert(st);
  const lost = st.cells.filter((c) => !c.frame);
  assert(lost.length > 0 && lost.length < 30);
  for (const c of lost) assert(st.cells.some((n) => n.j === c.j && n.frame));
  assert(st.cells.filter((c) => c.point.x < -12).every((c) => c.frame));
  assert(S.actors.some((a) => a.data?.sheet));
  for (const a of S.actors.filter((a) => a.data?.b === b)) {
    assert(a.pos.distanceTo(a.data.pivot.clone().add(st.pos)) < 1e-6);
  }
  budget(b);
  const a = S.actors.find((a) => a.data?.sheet),
    y = a.pos.y;
  advance(41);
  assert(a.pos.y < y || a.velocity.y < 0);
  strike(at, 13, 22);
  budget(b);
  assert.equal(surfaceHeight(b.x, b.z), st.heightAt(b.x, b.z));
  resetPhysics();
});
test("未断开时转移载荷，连接承受不住后分离，落下的原构件会碰撞", () => {
  const b = tower;
  const st = new Structure(b);
  const hit = st.hit(V(b.x, 57, b.z), 31, 26);
  assert(!hit.free.length);
  assert(st.pending.length > 0);
  assert(st.pending.some((m) => m.load > 1));
  let free = [];
  for (let i = 0; i < 85 && st.pending.length; i++)
    free.push(...(st.progress(0.05) || []));
  assert(free.length > st.count * 0.4);
  assert(st.cells.every((c) => !c.frame || c.grounded));
  b.top = b.h;
  b.loss = 0;
  const sounds = new Set();
  S.playSound = (type) => sounds.add(type);
  strike(V(b.x, 57, b.z), 31, 26);
  advance(40);
  const a = S.actors.find((a) => a.data?.collapse && a.data.parts.length > 3);
  assert(a);
  // Track the same frame IDs even if later contacts dislodge new pieces.
  const fallen = new Set(
    S.actors
      .filter((a) => a.data?.collapse && a.data.b === b)
      .flatMap((a) => a.data.parts.filter((p) => p.frame).map((p) => p.c.id)),
  );
  const massHeight = () => {
    let y = 0,
      count = 0;
    for (const a of [...S.actors, ...S.rests])
      if (a.data?.collapse && a.data.b === b)
        for (const p of a.data.parts) {
          if (!p.frame || !fallen.has(p.c.id)) continue;
          y += p.c.point
            .clone()
            .sub(a.data.pivot)
            .applyQuaternion(a.mesh.quaternion)
            .add(a.pos).y;
          count++;
        }
    return { y: y / count, count };
  };
  const before = massHeight();
  advance(206);
  const after = massHeight();
  assert.equal(fallen.size, before.count);
  assert.equal(before.count, after.count);
  assert(after.y < before.y - 1);
  budget(b);
  assert(S.actors.every((a) => Number.isFinite(a.pos.y)));
  assert(sounds.has("collapse"));
  assert(sounds.has("rubble") || sounds.has("tinkle") || sounds.has("drop"));
  assert(S.damage > 0);
  S.playSound = null;
  resetPhysics();
});
test("房屋完全失去连接后再次命中原址不会生成新材料", () => {
  const b = S.houses.find((b) => b.villa);
  const p = V(b.x, b.h * 0.48, b.z);
  strike(p, 28, 76);
  assert.equal(b.top, 0);
  assert.equal(b.colliders.length, 0);
  budget(b);
  advance(4);
  strike(p, 8, 16);
  advance(5);
  budget(b);
  assert.equal(surfaceHeight(b.x, b.z), 0);
  resetPhysics();
});
test("同一辆车只转换一次，树木和路灯倾倒，重建复原", () => {
  const t = S.trees.find((t) => t.x > road(t.z) + 11 && t.z > 0 && t.h > 5);
  const pole = S.poles.find((p) => p.z === 0);
  const car = S.traffic[0],
    pos = V(S.carX(car), 1, car.z);
  strike(pos, 5, 21);
  assert(car.disabled);
  const count = S.actors.filter((a) => a.car).length;
  strike(pos, 5, 21);
  assert.equal(S.actors.filter((a) => a.car).length, count);
  strike(V(t.x, 2, t.z), 5, 16);
  strike(V(pole.x, 1, pole.z), 5, 21);
  for (let i = 0; i < 96; i++) {
    living();
    advance(1);
  }
  assert(t.dead && t.tilt > 1);
  assert(pole.wrecked && pole.tilt > 1);
  assert.notDeepEqual(
    S.postMesh.geometry.attributes.position.array,
    S.postSource,
  );
  resetPhysics();
  assert(S.houses.every((b) => b.h === b.top && !b.loss && !b.structure));
  assert(S.trees.every((t) => !t.dead && !t.tilt));
  assert(S.traffic.every((c) => !c.disabled));
  assert(S.poles.every((p) => !p.wrecked && !p.tilt));
  assert.deepEqual(S.postMesh.geometry.attributes.position.array, S.postSource);
  assert(!S.actors.length && !S.rests.length && !S.damage);
});
test("事件使用完整离线录音库，已删除合成提示音和随机碎片发射器", () => {
  const sources = fs.readFileSync("src/audio.js", "utf8");
  assert(!sources.includes("createOscillator"));
  for (const f of [
    "wind",
    "rain",
    "surf",
    "glass",
    "stone",
    "fall",
    "thunder",
    "splash",
    "quake",
    "clack",
    "flyby",
    "rolling",
    "searoll",
    "distant1",
    "distant2",
    "harbor",
    "harbor2",
    "windcut",
    "surge",
  ])
    assert(fs.statSync("audio/" + f + ".mp3").size > 1000);
  for (const f of ["src/physics.js", "src/powers.js"])
    assert(
      !/\b(chips|slabs|twirl|breakSection)\b/.test(fs.readFileSync(f, "utf8")),
    );
});
function invasionScene() {
  U.rings = { value: [] };
  resetFX();
  resetPhysics();
  S.dt = 0.05;
  S.mode = 0;
  S.selected = [5, 0];
  S.cam.set(0, 30, 125);
  S.camera.rotation.x = -0.177;
  S.camera.aspect = 1.65;
  S.mat.side = T.DoubleSide;
  return S.scene.children.length;
}
test("敌军入侵从海上开始，依次完成四波，攻击接触前没有实体碎片，切换视角不打断事件", () => {
  const base = invasionScene();
  assert.equal(tools[0][5], "敌军入侵");
  assert(isInvasion());
  assert.equal(cooldownSlot(), -1);
  assert.deepEqual(
    tools[0].slice(0, 5).map((_, i) => cooldownSlot(i)),
    [0, 1, 2, 3, 4],
  );
  S.cool[5] = 0.47;
  assert(beginInvasion());
  const ev = S.invasion;
  assert.equal(ev.fleet.length, 5);
  assert.equal(ev.planes.length, 24);
  assert.equal(S.cool[5], 0.47);
  assert.equal(beginInvasion(), false);
  assert(S.invasion === ev);
  const seen = new Set(),
    shown = new Set();
  for (let n = 0; S.invasion && n < Math.ceil(duration / S.dt) + 24; n++) {
    if (n === 100) {
      S.mode = 1;
      assert(!isInvasion());
      assert.equal(cooldownSlot(), 5);
      assert.equal(beginInvasion(), false);
    }
    if (n === 285) S.mode = 0;
    S.time += S.dt;
    fxFrame();
    living();
    physicsFrame();
    seen.add(ev.phase);
    for (const {
      mesh: { position: p },
    } of ev.fleet)
      assert(p.x > coast(p.z));
    for (const p of ev.planes) if (p.mesh.visible) shown.add(p.index);
    if (!ev.landed.shell)
      assert(!S.damage && !S.actors.length && !S.rests.length);
  }
  assert.deepEqual([...seen], [0, 1, 2, 3]);
  assert.equal(shown.size, 24);
  assert(S.defenseEnabled);
  assert(ev.firstSeaReply.x > 600);
  assert(ev.firstAirReply.x > 300);
  assert.equal(ev.intercepted, 50);
  assert.equal(ev.repelled, 3);
  assert.equal(ev.replies, 74);
  assert.equal(ev.airPasses, 84);
  assert.equal(ev.airPops, 84);
  assert.equal(ev.disrupted, 21);
  assert.equal(ev.planes.filter((p) => p.shudder && p.heavy).length, 8);
  assert.equal(ev.planes.filter((p) => p.shudder && !p.heavy).length, 13);
  for (const p of ev.planes.filter((p) => p.shudder)) {
    const k = p.shudder.at + 0.32 / p.span;
    const calm = { ...p, shudder: null };
    const shake = flightPose(p, k);
    assert(Math.abs(shake.roll - flightPose(calm, k).roll) > 0.05);
    assert(shake.pos.equals(flightPose(calm, k).pos));
    const later = k + 1.6 / p.span;
    assert.equal(flightPose(p, later).roll, flightPose(calm, later).roll);
  }
  assert(ev.prevented.rocket > 0 && ev.prevented.bomb > 0);
  assert.equal(ev.planes.filter((p) => p.escapingAt).length, 3);
  for (const p of ev.planes.filter((p) => p.escapingAt)) {
    const k = p.escapingAt;
    assert(
      flightPose(p, k).pos.distanceTo(flightPose(p, k + 0.0001).pos) < 0.36,
    );
    assert(flightPose(p, 0.96).pos.x > flightPose(p, k).pos.x);
  }
  const scheduled = Object.fromEntries(
    Object.keys(ev.fired).map((k) => [k, ev.fired[k] + ev.prevented[k]]),
  );
  assert.deepEqual(scheduled, {
    shell: 30,
    rain: 150,
    bomb: 144,
    streak: 180,
    rocket: 60,
  });
  assert.deepEqual(
    { ...ev.landed, rain: ev.landed.rain + ev.intercepted },
    ev.fired,
  );
  assert.equal(ev.landed.rain, 100);
  assert.equal(ev.city.used.size, 180);
  for (const track of ["shell", "rain"]) {
    const points = ev.city.previous.filter((p) => p.track === track);
    assert.equal(points.length, ev.fired[track]);
    for (let i = 0; i < points.length; i += 10)
      assert.equal(
        new Set(points.slice(i, i + 10).map((p) => p.district)).size,
        10,
      );
  }
  assert(ev.time >= duration && ev.time < duration + 0.051);
  assert(S.damage > 0 && S.houses.some((b) => b.loss > 0));
  assert.equal(ev.root.parent, null);
  assert(!S.invasion);
  resetFX();
  resetPhysics();
  assert.equal(S.scene.children.length, base);
});
test("暂停和重新选择城区不会复启动画。提前结束、重建后都不会遗留攻击", () => {
  const base = invasionScene();
  assert(beginInvasion());
  const ev = S.invasion;
  for (let i = 0; i < 26; i++) fxFrame();
  assert(ev.shots.length > 0);
  const before = ev.time,
    initial = ev.focus.clone(),
    first = ev.shots[0].end.clone();
  S.paused = true;
  for (let i = 0; i < 200; i++) invasionFrame();
  assert.equal(ev.time, before);
  S.paused = false;
  fire(V(tower.x, tower.h, tower.z));
  assert(!initial.equals(ev.focus));
  assert.equal(ev.focus.x, tower.x);
  assert.equal(ev.focus.z, tower.z);
  assert(ev.shots[0].end.equals(first));
  assert(S.invasion === ev);
  assert.equal(ev.time, before);
  endInvasion();
  assert(!S.invasion);
  for (let i = 0; i < Math.ceil(duration / S.dt) + 24; i++) fxFrame();
  assert(!S.damage && !S.actors.length);
  assert(beginInvasion());
  for (let i = 0; i < 110; i++) fxFrame();
  assert(S.damage > 0);
  const loss = S.damage;
  endInvasion();
  assert.equal(S.damage, loss);
  assert(beginInvasion());
  resetFX();
  resetPhysics();
  for (let i = 0; i < Math.ceil(duration / S.dt) + 24; i++) fxFrame();
  assert(!S.invasion && !S.damage && !S.actors.length);
  assert.equal(S.scene.children.length, base);
});
test("相邻建筑连续受损只移出自身的三角面，重建恢复街区的原始索引", () => {
  const base = invasionScene();
  const block = [...S.blocks.values()].find(
    (b) => b.list.length >= 3 && b.list.length <= 5,
  );
  const geo = block.mesh.geometry,
    original = geo.index.array.slice();
  const pristine = [...block.list];
  let remaining = original.length;
  for (const b of pristine) {
    const { start, end } = block.ranges.find((item) => item.b === b);
    b.structure = new Structure(b);
    dirty(b);
    rebuild();
    remaining -= end - start;
    assert.equal(block.mesh.geometry, geo);
    assert.equal(geo.drawRange.count, remaining);
    assert(b.block !== block && b.block.mesh);
    const expected = block.ranges
      .filter((r) => r.b.block === block)
      .flatMap((r) => Array.from(original.subarray(r.start, r.end)));
    assert.deepEqual(
      Array.from(geo.index.array.subarray(0, remaining)),
      expected,
    );
  }
  resetPhysics();
  assert.equal(geo.drawRange.count, original.length);
  assert.deepEqual(geo.index.array, original);
  assert(pristine.every((b) => b.block === block));
  assert.equal(S.scene.children.length, base);
});
test("横竖屏全景中五艘实体舰船同时入画并各自留有间隙", () => {
  const base = invasionScene();
  const original = S.fly;
  const { aspect, fov } = S.camera;
  try {
    for (const focus of [
      null,
      V(20, 20, -690),
      V(-390, 0, -120),
      V(-91, 0, 250),
      V(0, 0, -250),
    ]) {
      beginInvasion(focus);
      for (const [w, h] of [
        [320, 720],
        [393, 852],
        [768, 1024],
        [1360, 820],
        [1920, 1080],
        [2560, 1080],
      ]) {
        S.camera.aspect = w / h;
        S.camera.fov = 52 + T.MathUtils.clamp((1.1 - w / h) * 36, 0, 24);
        const cam = S.camera.clone();
        cam.updateProjectionMatrix();
        S.fly = (v, y, p) => {
          cam.position.copy(v);
          cam.rotation.set(p, -y, 0, "YXZ");
          cam.updateMatrixWorld();
        };
        frameInvasion();
        const right = V(1, 0, 0).applyQuaternion(cam.quaternion);
        let edge = -1;
        for (const { mesh } of S.invasion.fleet) {
          const [left, rightEdge] = [-41, 41].map((sign) =>
            mesh.position
              .clone()
              .addScaledVector(right, sign * mesh.scale.x)
              .project(cam),
          );
          assert(
            left.x > edge &&
              rightEdge.x < 1 &&
              Math.abs(left.y) < 1 &&
              left.z < 1,
          );
          edge = rightEdge.x;
        }
      }
      endInvasion();
    }
  } finally {
    S.fly = original;
    Object.assign(S.camera, { aspect, fov });
    S.camera.updateProjectionMatrix();
    endInvasion();
  }
  assert.equal(S.scene.children.length, base);
});
test("军舰全程保留三维模型，三组烟带共享渲染资源，提前结束后清除海面反光、声音和局部照明", () => {
  const base = invasionScene();
  let stops = 0;
  const sounds = [];
  S.playSound = (name) => sounds.push(name);
  S.stopFlybys = () => {
    stops++;
  };
  beginInvasion();
  const ev = S.invasion;
  let maxRain = 0;
  for (let i = 0; i < 196; i++) {
    S.time += S.dt;
    fxFrame();
    living();
    physicsFrame();
    maxRain = Math.max(
      maxRain,
      ev.intercepted +
        ev.shots.filter((q) => q.kind === "rain" && q.touch === null).length,
    );
    assert(ev.trails.g.drawRange.count <= ev.trails.g.index.count);
    assert(ev.glow.g.instanceCount <= ev.glow.sizes.count);
    for (const ship of ev.fleet) {
      assert(openWater(ship.mesh.position.x, ship.mesh.position.z));
      assert(ship.mesh.visible && ship.mesh.geometry === ev.shipGeo);
      assert(ship.wake.parent === ship.mesh && !ship.haze);
    }
  }
  assert.equal(ev.phase, 1);
  assert(maxRain >= 82);
  assert.equal(ev.fired.rain, 150);
  assert.equal(ev.fired.shell, 30);
  assert.equal(U.horizons.value.length, 5);
  for (const ship of ev.fleet) {
    assert(ship.mesh.geometry.attributes.position.count > 1000);
    const same = ev.slots.filter((q) => q.id === ship.index);
    const shells = same.filter((q) => q.kind === "shell"),
      rain = same.filter((q) => q.kind === "rain");
    assert.equal(shells.length, 6);
    assert.equal(rain.length, 30);
    for (const q of shells) assert(rain.some((r) => r.when === q.when));
    for (let i = 0; i < 3; i++)
      assert.equal(
        rain.filter((r) => Math.floor(r.i / ev.waveSize) === i).length,
        10,
      );
  }
  for (const shot of ev.shots.filter((q) => q.kind === "rain"))
    assert(shot.source.x > 700 && shot.source.x < 990);
  assert(
    sounds.includes("seaRoll") &&
      sounds.includes("windcut") &&
      sounds.includes("harbor"),
  );
  assert(ev.trails.g.drawRange.count > 0);
  assert(U.horizons.value.some((v) => v.w > 0));
  assert(U.exposureShift.value > 0.95);
  const a = ev.trails.pos.array;
  assert(a.every(Number.isFinite));
  endInvasion();
  assert.equal(stops, 1);
  delete S.playSound;
  delete S.stopFlybys;
  assert.equal(U.exposureShift.value, 0);
  assert([...U.horizons.value, ...U.embers.value].every((v) => v.w === 0));
  resetPhysics();
  assert.equal(S.scene.children.length, base);
});

import {
  beginBarrage,
  barrageDuration,
  barrageFrame,
  quietLead,
} from "./src/barrage.js";
import { startEvent, isBarrage, stopEvent } from "./src/powers.js";
import { openWater } from "./src/core.js";

test("四处地标有独立结构，可损坏和复原。灯塔礁石上的构件不计入落水", () => {
  const base = invasionScene();
  assert.deepEqual(
    S.landmarks.map((b) => b.style),
    ["clock", "hall", "pagoda", "beacon"],
  );
  const light = S.landmarks[3];
  assert(!openWater(light.x, light.z));
  assert(openWater(light.x + 20, light.z));
  for (const b of S.landmarks) {
    assert(b.landmark);
    const y = b.h * 0.58;
    assert(b.roofline(b, 0, 0) >= y);
    strike(V(b.x, y, b.z), 8, 19, { raid: true, harbor: true });
    assert(b.loss > 0, b.name);
  }
  assert(S.damage > 0);
  resetPhysics();
  for (const b of S.landmarks) assert.equal(b.loss, 0);
  assert.equal(S.scene.children.length, base);
});
test("独立炮击先传来远声，再显出短弧线，无初始爆炸或碎片。四轮 80 次接触分布在不同街区", () => {
  const base = invasionScene();
  const sounds = [];
  S.playSound = (name) => sounds.push(name);
  S.selected[0] = 6;
  assert.equal(tools[0][6], "敌军炮击");
  assert(isBarrage());
  assert.equal(cooldownSlot(), -1);
  const origin = S.cam.clone();
  assert(beginBarrage());
  const ev = S.barrage;
  assert.equal(beginBarrage(), false);
  assert.equal(ev.contacts[0].when, quietLead);
  assert.equal(ev.contacts.length, 80);
  const frame = () => {
    S.time += S.dt;
    fxFrame();
    living();
    physicsFrame();
  };
  for (let i = 0; i < 16; i++) frame();
  assert(!ev.root && !ev.landed && S.scene.children.length === base);
  assert.deepEqual(sounds, ["distant1"]);
  for (let i = 16; i < 64; i++) frame();
  assert.deepEqual(sounds, ["distant1"]);
  const cue = ev.contacts[0];
  assert(cue.progress > 0 && cue.progress < 1 && cue.pos.y > 125);
  assert(cue.arc.v0.x > 1000 && cue.pos.x < cue.arc.v0.x);
  assert(cue.pos.distanceTo(cue.arc.getPoint(cue.progress)) < 0.001);
  assert(cue.arc.isQuadraticBezierCurve3);
  const location = cue.pos.clone();
  assert(ev.root && ev.light.mesh.geometry.drawRange.count > 0);
  assert(!ev.landed && !S.actors.length && !S.damage);
  assert([...U.horizons.value, ...U.embers.value].every((v) => v.w === 0));
  assert.equal(S.scene.children.length, base + 1);
  assert(origin.equals(S.cam));
  S.paused = true;
  const time = ev.time;
  for (let i = 0; i < 128; i++) barrageFrame();
  assert(cue.pos.equals(location));
  assert.equal(ev.time, time);
  S.paused = false;
  for (let i = 0; S.barrage && i < 420; i++) frame();
  assert.equal(ev.wave, 4);
  assert.equal(ev.landed, 80);
  assert(
    ev.contacts.every((q) => q.done) &&
      ev.contacts.some((q) => q.progress < 1 && q.pos.y > 2),
  );
  assert.equal(sounds.filter((t) => t.startsWith("distant")).length, 4);
  for (let i = 0; i < 4; i++) {
    const wave = ev.contacts.filter((q) => q.wave === i);
    assert.equal(wave.length, 20);
    assert.deepEqual(
      Array.from(
        { length: 10 },
        (_, i) => wave.filter((c) => c.district === i).length,
      ),
      Array(10).fill(2),
    );
    assert(
      wave.some((t) => t.z < -200) &&
        wave.some((t) => t.z > -212) &&
        wave.some((t) => t.x < -224),
    );
  }
  assert(S.damage > 0);
  assert(!S.barrage && !ev.root.parent);
  delete S.playSound;
  resetFX();
  resetPhysics();
  assert.equal(S.scene.children.length, base);
});
test("轰炸中再点炮击，飞机、两条时间线和后续落点都保留，可分别中止", () => {
  const base = invasionScene();
  const step = (n) => {
    for (let i = 0; i < n; i++) {
      S.time += S.dt;
      fxFrame();
    }
  };
  startEvent();
  const ev = S.invasion;
  step(316);
  const flying = ev.planes.filter((p) => p.mesh.visible);
  assert.equal(flying.length, 3);
  const before = ev.time,
    count = ev.fired.bomb;
  S.selected[0] = 6;
  startEvent();
  const other = S.barrage;
  S.paused = true;
  step(5);
  S.paused = false;
  assert.equal(ev.time, before);
  assert.equal(other.time, 0);
  step(12);
  assert(
    S.invasion === ev && other === S.barrage && ev.root.parent === S.scene,
  );
  assert(flying.every((p) => p.mesh.visible && p.mesh.parent));
  assert(ev.fired.bomb > count && ev.time > before && other.time > 0.5);
  step(80);
  assert(other.landed > 0 && ev.landed.bomb > 0);
  stopEvent("barrage");
  assert(S.invasion === ev && !S.barrage && ev.root.parent);
  startEvent();
  const again = S.barrage;
  assert(again && again !== other);
  stopEvent("invasion");
  step(Math.ceil((quietLead + 1.1) / S.dt));
  assert(!S.invasion && again === S.barrage && again.landed > 0);
  resetFX();
  resetPhysics();
  assert.equal(S.scene.children.length, base);
});
test("炮击先开始也能并行，全部中止和重建会一起清理未发生的事件", () => {
  const base = invasionScene();
  for (const stop of [stopEvent, resetFX]) {
    S.selected[0] = 6;
    startEvent();
    const first = S.barrage;
    S.selected[0] = 5;
    startEvent();
    assert(first && first === S.barrage && S.invasion);
    for (let i = 0; i < 8; i++) fxFrame();
    assert(first.time > 0 && S.invasion.time > 0);
    stop();
    for (let i = 0; i < Math.ceil(barrageDuration / S.dt) + 1; i++) fxFrame();
    assert(!S.barrage && !S.invasion && !S.damage && !S.actors.length);
    assert.equal(S.scene.children.length, base);
  }
  resetPhysics();
});

import {
  flightCurve,
  flightPose,
  routes,
  formations,
  followFlight,
  followEnd,
  spectatorFrame,
  currentFormation,
} from "./src/airshow.js";
import { Districts } from "./src/districts.js";
import { drawPart, groups } from "./src/structure.js";

test("每次从十个街区重新抽取，单次八十处不复用同一建筑", () => {
  const a = new Districts(),
    b = new Districts();
  for (let i = 0; i < 80; i++) {
    a.pick(i % 10 === 0 ? V(-129, 0, -203) : null);
    b.pick();
  }
  assert.equal(a.used.size, 80);
  assert.equal(b.used.size, 80);
  assert.notDeepEqual(a.previous, b.previous);
  for (let i = 0; i < 80; i += 10) {
    const deck = a.previous.slice(i, i + 10);
    assert.equal(new Set(deck.map((p) => p.district)).size, 10);
    const xs = deck.map((p) => p.x),
      zs = deck.map((p) => p.z);
    assert(Math.max(...xs) - Math.min(...xs) > 215);
    assert(Math.max(...zs) - Math.min(...zs) > 665);
  }
});
test("三波高空三机和三波低空五机都有独立镜头，跟拍能看完最后一波并回到原视角", () => {
  const base = invasionScene();
  const fly = S.fly,
    release = S.release,
    home = S.cam.clone();
  S.release = () => {};
  S.fly = (p, y, r) => {
    S.cam.copy(p);
    S.yaw = y;
    S.pitch = r;
  };
  try {
    beginInvasion();
    const ev = S.invasion;
    S.cam.copy(home);
    followFlight();
    assert(ev.follow && !ev.follow.active);
    assert.deepEqual(
      formations.map((f) => f.count),
      [3, 3, 3, 5, 5, 5],
    );
    assert.equal(ev.planes.length, 24);
    for (const f of formations) {
      const planes = ev.planes.filter(
        (p) => p.heavy === f.heavy && p.wave === f.wave,
      );
      assert.equal(planes.length, f.count);
      const t = f.cut + 1;
      assert.equal(currentFormation(t), f);
      ev.time = t - S.dt;
      spectatorFrame();
      assert(ev.follow.active);
      const lead = planes[0];
      const center = flightPose(lead, (t - lead.start) / lead.span).pos;
      const aim = V(0, 0, -1).applyEuler(
        new T.Euler(S.pitch, -S.yaw, 0, "YXZ"),
      );
      assert(aim.dot(center.clone().sub(S.cam).normalize()) > 0.91);
      assert(!ev.departures.has(lead.index));
      const camera = S.camera.clone();
      camera.position.copy(S.cam);
      camera.rotation.set(S.pitch, -S.yaw, 0, "YXZ");
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      for (const p of planes) {
        const point = flightPose(p, (t - p.start) / p.span).pos.project(camera);
        assert(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z < 1);

        assert(p.start < t && p.start + p.span < duration);
        const slots = ev.slots.filter(
          (q) => q.id === p.index && !["rain", "shell"].includes(q.kind),
        );
        const events = (name) => slots.filter((q) => q.kind === name).length;
        assert.equal(events("bomb"), f.heavy ? 16 : 0);
        assert.equal(events("rocket"), f.heavy ? 0 : 4);
        assert.equal(events("streak"), f.heavy ? 0 : 12);
        const samples = [0.34, 0.42, 0.5, 0.58].map(
          (u) => p.curve.getPointAt(u).y,
        );
        if (f.heavy) assert(Math.min(...samples) > 250);
        else assert(Math.max(...samples) < 250);
      }
    }
    ev.time = followEnd;
    spectatorFrame();
    assert(!ev.follow && S.cam.equals(home));
  } finally {
    endInvasion();
    S.fly = fly;
    S.release = release;
    S.cam.copy(home);
  }
  assert.equal(S.scene.children.length, base);
});
test("舰炮动画只显示飞行位置后方的一小段亮线，暂停和中止不会留下拖影", () => {
  const base = invasionScene();
  beginInvasion();
  const ev = S.invasion;
  for (let i = 0; i < 26; i++) invasionFrame();
  const shot = ev.shots.find((q) => q.kind === "shell");
  assert(shot && shot.prev.y > shot.source.y);
  const geo = ev.light.mesh.geometry;
  assert(geo.drawRange.count > 0);
  const attr = geo.attributes.position;
  const center = (i) =>
    V()
      .fromBufferAttribute(attr, i)
      .lerp(V().fromBufferAttribute(attr, i + 1), 0.5);
  const head = center(0),
    tail = V()
      .fromBufferAttribute(attr, 5 * 12 + 2)
      .lerp(V().fromBufferAttribute(attr, 5 * 12 + 5), 0.5);
  assert(head.distanceTo(shot.prev) < 0.01);
  assert(
    head.distanceTo(tail) > 0.1 &&
      head.distanceTo(tail) < shot.source.distanceTo(shot.end) * 0.11,
  );
  S.paused = true;
  invasionFrame();
  assert(center(0).equals(head));
  S.paused = false;
  endInvasion();
  assert(!ev.root.parent);
  assert.equal(S.scene.children.length, base);
});
test("飞行速度连续，机头跟随航向，航迹与现有楼顶分离", () => {
  for (let batch = 0; batch < 3; batch++) {
    const fleet = routes(V(-20, 0, -30));
    assert.equal(fleet.length, 24);
    for (const a of fleet) {
      a.curve = flightCurve(a);
      let last,
        bank = 0;
      for (let i = 0; i <= 120; i++) {
        const pose = flightPose(a, i / 120);
        const { pos, dir, q, roll } = pose;
        bank = Math.max(bank, Math.abs(roll));
        assert(V(-1, 0, 0).applyQuaternion(q).dot(dir) > 0.99999);
        if (last) {
          const ratio = (pos.distanceTo(last.pos) * 120) / a.curve.getLength();
          assert(ratio > 0.97 && ratio < 1.03);
          assert(q.angleTo(last.q) < 0.18);
        }
        for (const b of S.houses)
          if (
            Math.abs(pos.x - b.x) <= b.w / 2 + 6 &&
            Math.abs(pos.z - b.z) <= b.d / 2 + 6
          )
            assert(pos.y > b.top + 8);
        last = pose;
      }
      assert(bank > 0.048);
    }
  }
});
test("墙面有共享的斜切边，楼板断面不再是矩形，撞击分离保留每个原构件", () => {
  const b = S.houses.find((b) => b.style === "glass"),
    st = new Structure(b);
  let slanted = 0;
  for (const { skin: g } of st.cells) {
    if (!g) continue;
    for (let j = 0; j < g.idx.length; j += 3) {
      const n = g.idx[j] * 3,
        m = g.idx[j + 1] * 3;
      const dx = g.p[n] - g.p[m],
        dy = g.p[n + 1] - g.p[m + 1];
      if (Math.abs(dx) > 0.12 && Math.abs(dy) > 0.12) slanted++;
    }
  }
  assert(slanted > 20);
  const center = st.cells.find((c) => c.core),
    panel = new Batch();
  drawPart(panel, { c: center, frame: true, mode: "deck" });
  assert(new Set(panel.p.filter((v, i) => i % 3 === 0)).size > 5);
  const parts = st.cells.map((c) => ({ c, frame: true, skin: c.skin }));
  const pieces = groups(parts, 14, false, center.point);
  assert(pieces.length > 1);
  assert.equal(pieces.flat().length, parts.length);
  assert.equal(new Set(pieces.flat()).size, parts.length);
  assert.equal(
    pieces[0].some((p) => p.c === center),
    true,
  );
});

import { oceanRing, clearSea } from "./src/weather.js";
import { changeDefense } from "./src/wardens.js";
import { contact } from "./src/intersection.js";

test("波峰传播、回落和清理。船只在同一片水面上起伏", () => {
  invasionScene();
  const boat = S.boats[0],
    x = boat.m.position.x,
    z = boat.m.position.z;
  const before = waterHeight(x, z);
  oceanRing(V(x, z * 0, z), 22);
  assert(waterHeight(x, z) > before + 1);
  living();
  assert.equal(
    boat.m.position.y,
    waterHeight(boat.m.position.x, boat.m.position.z),
  );
  S.time += 1;
  const crest = waterHeight(x + 16.16, z);
  clearSea();
  assert(crest > waterHeight(x + 16.16, z) + 1);
  const off = waterHeight(x, z);
  oceanRing(V(x, 0, z), 16);
  S.time += 7;
  const calm = waterHeight(x, z);
  clearSea();
  assert.equal(calm, waterHeight(x, z));
  assert.notEqual(off, calm);
  resetPhysics();
});

test("两侧引桥连续，匝道落地。局部切断、失去桥塔、入水和重建均使用原桥段", () => {
  const base = invasionScene(),
    { parts, paths } = S.crossing;
  assert.equal(paths.length, 3);
  for (const path of paths) {
    for (let i = 1; i < path.length; i++)
      assert(path[i - 1].b.equals(path[i].a));
    assert(Math.min(path[0].a.y, path.at(-1).b.y) < 0.5);
  }
  assert(paths[0][0].a.y < 0.5 && paths[0].at(-1).b.y < 0.5);
  const deck = paths[0].find((e) => e.p.x > 348);
  const { x, z } = deck.p;
  assert(surfaceHeight(x, z) > 15);
  assert(contact(V(x, 43, z + 2), V(x, 0, z + 2)).y > 14);
  const original = deck.mesh.geometry.attributes.position.count;
  strike(deck.p.clone(), 6, 26);
  assert(!deck.intact && !deck.collider && !deck.mesh.visible);
  assert.equal(S.crossing.lost, 1);
  assert.equal(S.crossing.texture.image.data[Math.floor(x)], 0);
  assert(surfaceHeight(x, z) < 0);
  const falling = S.actors.find((a) => a.bridge === "桥面");
  assert(
    falling && falling.mesh.geometry.attributes.position.count === original,
  );
  assert(!falling.velocity.x && !falling.velocity.z);
  advance(40);
  assert(S.afloat.some((a) => a.mesh === falling.mesh));
  advance(171);
  assert(!falling.mesh.parent);
  const tower = parts.find((e) => e.kind === "桥塔" && e.p.x > 500);
  strike(tower.p.clone(), 8, 55);
  assert(!tower.intact && tower.cables.every((m) => !m.visible));
  assert(S.crossing.pending.size > 0);
  advance(31);
  assert(paths[0].filter((e) => e.tower === tower).every((e) => !e.intact));
  assert(S.crossing.vehicles.some((v) => v.gone));
  const ramp = paths[1][11];
  strike(ramp.p.clone(), 7, 26);
  assert(!ramp.intact && S.damage > 0);
  resetPhysics();
  assert(
    parts.every((e) => e.intact && e.mesh.visible && e.collider && e.hp === 1),
  );
  assert(!S.crossing.lost && !S.afloat.length);
  assert.equal(S.scene.children.length, base);
});

test("关闭守军，全部来袭物和飞行事件恢复原有数量", () => {
  const base = invasionScene();
  assert.equal(S.wardens.length, 6);
  assert(S.defenseEnabled);
  beginInvasion();
  const ev = S.invasion;
  changeDefense();
  assert(!S.defenseEnabled);
  S.dt = 0.1;
  for (let i = 0; i < Math.ceil(duration / S.dt) + 2 && S.invasion; i++) {
    S.time += S.dt;
    invasionFrame();
    physicsFrame();
  }
  assert.deepEqual(ev.fired, {
    shell: 30,
    rain: 150,
    bomb: 144,
    streak: 180,
    rocket: 60,
  });
  assert.deepEqual(ev.fired, ev.landed);
  assert(!ev.intercepted && !ev.repelled && !ev.replies);
  assert(!ev.airPasses && !ev.airPops && !ev.disrupted);
  assert(ev.planes.every((p) => !p.shudder));
  resetPhysics();
  assert(S.defenseEnabled);
  assert.equal(S.scene.children.length, base);
});

test("大范围黑洞会移交并吞没原物体，结束后无残留，重建恢复街景和阵地", () => {
  const base = invasionScene();
  S.selected[0] = 2;
  const p = V(-39, 4, 0);
  const remote = S.houses.find(
    (b) =>
      b.villa &&
      Math.hypot(p.x - b.x, b.z) > 87 &&
      Math.hypot(p.x - b.x, b.z) < 117,
  );
  assert(remote);
  fire(p);
  const h = S.hole;
  assert(h && !h.items.length && !S.actors.length);
  const frame = () => {
    S.time += S.dt;
    fxFrame();
    living();
    physicsFrame();
  };
  let first;
  for (let i = 0; i < 152; i++) {
    frame();
    if (!first && h.items.length) first = h.items[0].mesh;
    if (i === 64) assert(h.count > 20 && h.items.length);
  }
  assert(first && !first.parent);
  assert(h.complete && !h.items.length && !S.hole);
  assert(
    h.kinds["构件"] > 3 &&
      h.kinds["车辆"] > 0 &&
      h.kinds["树木"] > 0 &&
      h.kinds["守军"] > 0,
  );
  assert.equal(remote.top, 0);
  assert(!U.sink.value.z);
  assert(S.wardens.some((w) => !w.group.visible));
  resetFX();
  resetPhysics();
  living();
  assert(S.wardens.every((w) => w.group.visible));
  assert(
    S.trees.every((t) => !t.consumed) && S.treeMesh.count === S.trees.length,
  );
  assert(!S.swallowed && S.poles.every((t) => !t.consumed));
  assert.equal(S.scene.children.length, base);
  fire(V(265, 16, -679));
  for (let i = 0; i < 26; i++) frame();
  assert(S.crossing.lost > 0 && S.hole);
  resetFX();
  resetPhysics();
  assert(!S.hole && !S.crossing.lost);
  assert.equal(S.scene.children.length, base);
});

import { straightStreak } from "./src/wardens.js";
import { displaced } from "./src/distress.js";
import { crushPortions } from "./src/physics.js";
test("六座炮塔独立转动，曳光从动画端点出发，未命中的光迹飞越原画面位置后淡出", () => {
  const base = invasionScene();
  S.dt = 1 / 60;
  const sounds = [];
  S.playSound = (name, p, level, moving, owner) => {
    if (name === "salvo") sounds.push({ p, owner });
  };
  beginInvasion();
  const ev = S.invasion;
  const initial = S.wardens.map((w) => w.pulse.clone());
  for (let n = 0; n < 157 && !ev.streaks.some((q) => q.missed); n++)
    invasionFrame();
  const w = ev.lastStation,
    q = ev.streaks.find((q) => q.missed);
  assert(w && q);
  assert.equal(new Set(S.wardens.map((w) => w.rig.pivot)).size, 6);
  assert(sounds.some((s) => s.owner === ev && s.p.equals(w.pulse)));
  assert(!w.pulse.equals(initial[S.wardens.indexOf(w)]));
  assert(w.rig.tip.getWorldPosition(V()).equals(q.at(0)));
  assert(w.rig.spin.rotation.x > 0);
  assert(S.wardens.some((s) => s.rig.spin.rotation.x === 0));
  const origin = q.at(0),
    mark = q.at(q.pass / q.life),
    end = q.at(1);
  assert(mark.distanceTo(origin) < end.distanceTo(origin));
  const t = ev.time;
  S.paused = true;
  invasionFrame();
  assert.equal(t, ev.time);
  S.paused = false;
  changeDefense();
  const count = sounds.length;
  while (ev.time < q.start + q.pass + 0.12) invasionFrame();
  assert(ev.streaks.includes(q) && !ev.flares.length);
  assert.equal(sounds.length, count);
  const continued = q.at((ev.time - q.start) / q.life);
  assert(continued.distanceTo(origin) > mark.distanceTo(origin));
  assert(
    Math.abs(
      continued.distanceTo(origin) +
        continued.distanceTo(end) -
        origin.distanceTo(end),
    ) < 1e-6,
  );
  while (ev.time < q.start + q.life + 0.1) invasionFrame();
  assert(!ev.streaks.includes(q));
  endInvasion();
  assert(
    S.wardens.every((w, i) => w.pulse.equals(initial[i]) && w.pose === null),
  );
  delete S.playSound;
  resetFX();
  resetPhysics();
  assert.equal(S.scene.children.length, base);
});
test("短曳光离开起点后固定为一条直线，移动场景对象不会改变已生成的动画", () => {
  const a = V(3, 5, 7),
    b = V(21, 27, 45);
  const original = a.clone(),
    end = b.clone(),
    clip = straightStreak(a, b, 0, 0.5);
  a.set(-39, 220, 1);
  b.set(404, 8, -200);
  for (let i = 0; i <= 40; i++) {
    const p = clip.at(i / 40);
    assert(p.distanceTo(original.clone().lerp(end, i / 40)) < 1e-8);
    assert(
      p.clone().sub(original).cross(end.clone().sub(original)).length() < 1e-7,
    );
  }
});
test("连接断开前有沉降，转交给刚体的断面保留位置和旧的变形", () => {
  const b = { ...tower },
    st = new Structure(b);
  st.hit(V(b.x, 57, b.z), 31, 26);
  assert(st.bend && st.pending.length);
  const at = V(0, 89, 0);
  const prior = displaced(at.clone(), st.bend);
  st.progress(0.04);
  const after = displaced(at.clone(), st.bend);
  assert(after.y < prior.y && prior.y < at.y);
  assert(displaced(V(0, 2, 0), st.bend).equals(V(0, 2, 0)));
  const c = st.cells.find((c) => c.frame && c.skin && c.point.y > 81);
  const left = new Batch(),
    right = new Batch();
  drawPart(left, { c, frame: true, skin: c.skin });
  const piece = st.take(c, true);
  st.progress(0.04);
  drawPart(right, piece);
  assert.deepEqual(right.p, left.p);
  assert(right.p.every(Number.isFinite));
  assert.notEqual(st.bend, piece.bend);
});
test("较大的倒塌段先从接触处破开，远端仍然成片，分裂没有复制或丢失构件", () => {
  const b = { ...tower },
    st = new Structure(b);
  const parts = st.cells.map((c) => ({ c, frame: true, skin: c.skin }));
  const portions = crushPortions(parts, parts[0].c.point, false);
  assert(portions.length >= 3);
  assert(
    portions.some(
      (p) => p.length > parts.length * 0.55 && !p.includes(parts[0]),
    ),
  );
  assert(
    portions.some(
      (p) => p.length < parts.length * 0.25 && p.includes(parts[0]),
    ),
  );
  assert.equal(portions.flat().length, parts.length);
  assert.equal(new Set(portions.flat()).size, parts.length);
});

test("首次远海演出结束后仍可开启对空交火，中断的是单次动作，飞机会继续飞行", () => {
  const base = invasionScene(),
    sounds = [];
  S.playSound = (name, at, v, moving, ev) => sounds.push({ name, ev });
  beginInvasion();
  const ev = S.invasion;
  const tick = (n) => {
    for (let i = 0; i < n; i++) {
      S.time += S.dt;
      fxFrame();
    }
  };
  changeDefense();
  tick(271);
  assert(!ev.airPops && !ev.replies && !ev.repelled);
  const plane = ev.planes[0];
  assert(plane.mesh.visible);
  changeDefense();
  tick(Math.ceil((plane.start + 0.306 * plane.span - ev.time) / S.dt));
  assert(ev.airPasses > 0 && ev.streaks.some((q) => q.air));
  assert(ev.airPops > 0);
  assert(
    sounds.some((q) => q.name === "salvo" && q.ev === ev) &&
      sounds.some((q) => q.name === "airCrack" && q.ev === ev),
  );
  tick(Math.ceil((plane.start + 0.46 * plane.span - ev.time) / S.dt));
  assert(plane.mesh.visible && plane.shudder);
  assert(ev.disrupted >= 1 && ev.prevented.bomb >= 1);
  assert.equal(ev.repelled, 0);
  const previous = plane.mesh.position.clone(),
    counter = ev.airPasses;
  changeDefense();
  tick(29);
  assert(plane.mesh.visible && !plane.mesh.position.equals(previous));
  assert.equal(ev.airPasses, counter);
  assert.equal(ev.streaks.length, 0);
  assert.equal(ev.flares.length, 0);
  delete S.playSound;
  resetFX();
  resetPhysics();
  assert.equal(S.scene.children.length, base);
});
test("海岸连发录音、低频和混响模块都随离线源码提供", () => {
  for (const name of [
    "coastA",
    "coastB",
    "snapA",
    "snapB",
    "pressureA",
    "pressureB",
    "airRush",
    "turbine",
    "rumble",
  ]) {
    assert(fs.statSync("audio/" + name + ".mp3").size > 10000);
  }
  const stage = fs.readFileSync("src/soundstage.js", "utf8");
  assert(
    stage.includes("createConvolver()") && !stage.includes("createOscillator"),
  );
  assert(stage.includes("createStereoPanner"));
});

import {
  weatherStep,
  roadDepth,
  exposure,
  clearRunoff,
} from "./src/climate.js";
import { whirlwind } from "./src/physics.js";
import { setupStorm, thunderFrame, sprayFrame } from "./src/stormFX.js";

function beginWeather(preset, wind) {
  resetFX();
  resetPhysics();
  Object.assign(S, {
    time: 0,
    dt: 0.05,
    rain: 0,
    cloud: 0,
    wet: 0,
    tide: 0,
    wind,
    weather: preset,
    direction: 110,
    squall: 0,
    waveTime: 0,
    seaAngle: -2.793,
    hasWeather: false,
  });
  S.windV.set(0, 0, 0);
  S.oceanWind.set(-3, 0, -1);
  S.cam.set(0, 30, 125);
  S.playSound = null;
}
function simulateWeather(seconds, play = false) {
  for (let i = 0; i < Math.round(seconds / S.dt); i++) {
    S.time += S.dt;
    weatherStep();
    if (play) {
      living();
      physicsFrame();
    }
  }
}
test("台风海浪在长时间运行和风向突变时保持连续，风停后增水与涌浪缓慢回落", () => {
  beginWeather(4, 39.6);
  S.time = 8700;
  simulateWeather(20);
  assert(S.tide > 1 && S.oceanWind.length() > 32);
  const old = waterHeight(119, 87),
    t = S.waveTime;
  S.direction = 289;
  S.time += 0.001;
  weatherStep(0.001);
  assert(Math.abs(old - waterHeight(119, 87)) < 0.08);
  assert(S.waveTime > t && S.waveTime < t + 0.004);
  S.weather = 0;
  S.wind = 0;
  simulateWeather(2);
  assert(S.gust < 3 && S.oceanWind.length() > 25 && S.tide > 0.9);
  simulateWeather(65);
  assert(S.oceanWind.length() < 0.1 && S.tide < 0.02);
  assert.equal(S.pond, 0);
});
test("道路积水分侧排走，落物减慢本侧排水，晴天退水，街道外没有路面积水", () => {
  beginWeather(2, 9.7);
  const z = 5,
    x = road(z);
  S.roadObstacles = [{ pos: V(x - 11, 0, z), size: V(4, 1, 6) }];
  simulateWeather(11);
  const wet = roadDepth(x - 10, z);
  assert(wet > roadDepth(x + 10, z) + 0.02);
  assert.equal(roadDepth(x + 18, z), 0);
  S.roadObstacles = [];
  S.weather = 0;
  simulateWeather(35);
  assert.equal(roadDepth(x - 10, z), 0);
  clearRunoff();
  assert.equal(S.pond, 0);
  assert(!U.roadWater.value.image.data.some((x) => x > 0));
});
test("普通降雨只使车辆减速，遮挡区风压小于海岸，风雨不会凭空生成碎片", () => {
  beginWeather(2, 9.7);
  simulateWeather(9, true);
  assert(
    S.traffic.some(
      (c) => !c.braking && c.depth > 0.005 && c.actualSpeed < c.v * 0.84,
    ),
  );
  assert.equal(S.damage, 0);
  assert.equal(S.actors.length + S.rests.length, 0);
  assert(S.trees.every((t) => !t.dead) && S.poles.every((p) => !p.wrecked));
  S.windV.set(-35, 0, 0);
  assert(exposure(tower.x - tower.w * 0.5 - 5, 4, tower.z) < 0.7);
  assert.equal(exposure(185, 4, 50), 1);
  whirlwind(V(492, 0, 192), 1);
  assert.equal(S.actors.length, 0);
});
test("台风按持续受力倒树折杆，表皮脱落保持原面积，只有破坏过的部位失去表层", () => {
  beginWeather(4, 39.6);
  simulateWeather(2, true);
  assert.equal(S.stormLoss.trees + S.stormLoss.panels, 0);
  simulateWeather(18, true);
  const { trees, posts, panels } = S.stormLoss;
  assert(trees > 8 && trees < S.trees.length * 0.15 && panels > 0 && posts > 0);
  assert(
    S.trees
      .filter((t) => t.windfall)
      .every((t) => t.dead && Math.sin(t.fall) < 0),
  );
  assert(S.roadObstacles.length > 0 && S.traffic.some((c) => c.braking));
  assert(S.soil > 0.5 && S.pond > 0.08);
  assert.equal(
    S.houses.reduce((s, b) => s + b.shed, 0),
    panels,
  );
  for (const b of S.houses) if (b.structure) budget(b);
  resetPhysics();
  assert.deepEqual(S.stormLoss, { trees: 0, posts: 0, panels: 0 });
  assert.equal(
    S.damage +
      S.soil +
      S.pond +
      S.actors.length +
      S.afloat.length +
      S.rests.length,
    0,
  );
  assert(
    S.trees.every((t) => !t.dead && !t.stress) &&
      S.poles.every((p) => !p.wrecked && !p.stress),
  );
  assert(S.houses.every((b) => !b.structure && !b.shed));
});
test("台风中的断树只会碰到树干覆盖的近车，重复接触不复制车辆", () => {
  beginWeather(4, 39.6);
  const car = S.traffic[0],
    x = S.carX(car),
    z = car.z;
  const trunk = { x: x + 4, z, fall: -Math.PI * 0.5, h: 7 };
  S.treeContact(trunk);
  const n = S.actors.filter((a) => a.car).length;
  assert(car.disabled && n >= 1);
  S.treeContact(trunk);
  assert.equal(S.actors.filter((a) => a.car).length, n);
  resetPhysics();
  assert(!car.disabled);
});
test("天气闪电先亮后响，延迟按距离计算，暂停时不推进，重建清除待播雷声和水雾", () => {
  beginWeather(3, 28.6);
  setupStorm();
  const sounds = [];
  S.playSound = (type, pos) => {
    if (type === "thunder") sounds.push(pos);
  };
  S.thunderAt = 0.01;
  S.time = 0.05;
  thunderFrame();
  assert(S.flash > 0.48);
  for (let i = 0; i < 12; i++) thunderFrame();
  assert.equal(sounds.length, 0);
  for (let i = 0; i < 38 && !sounds.length; i++) {
    S.time += 0.05;
    thunderFrame();
  }
  assert.equal(sounds.length, 1);
  assert(Math.abs(S.time - 0.05 - sounds[0].distanceTo(S.cam) / 343) < 0.051);
  S.time += 12;
  thunderFrame();
  resetPhysics();
  S.time += 2;
  thunderFrame();
  sprayFrame();
  assert.equal(sounds.length, 1);
  assert.equal(S.flash, 0);
  S.playSound = null;
});
test("龙卷风移入镇区时破坏集中于路径附近，离开后构件受重力下落", () => {
  beginWeather(0, 3.2);
  const b = S.houses.find((o) => o.villa && o.h >= 7);
  const at = V(b.x, 0, b.z);
  whirlwind(at, 1);
  assert(b.structure && b.loss > 0);
  assert(
    S.houses.some(
      (h) => Math.hypot(h.x - b.x, h.z - b.z) > 154 && !h.structure,
    ),
  );
  for (const h of S.houses) if (h.structure) budget(h);
  for (let i = 0; i < 6; i++) {
    attract(at, 72);
    advance(1);
  }
  for (const a of S.actors)
    assert(Number.isFinite(a.pos.y) && a.velocity.length() < 130);
  const old = S.actors.find((a) => !a.dead && a.pos.y > 5 && a.velocity.y > 0);
  if (old) {
    const vy = old.velocity.y;
    advance(2);
    if (!old.dead) assert(old.velocity.y < vy);
  }
  resetPhysics();
  assert.equal(S.actors.length + S.rests.length, 0);
});

import {
  ambience,
  reflections,
  obstruction,
  fallingMass,
} from "./src/acoustics.js";

test("建筑遮声随现存楼体变化，跨过屋顶可恢复直达声", () => {
  beginWeather(0, 3.2);
  const old = S.grid;
  const wall = { x: 22, z: 0, w: 12, d: 6, h: 36, top: 36 };
  S.grid = new Map([[64 * 2048, [wall]]]);
  try {
    const ear = V(0, 3, 0),
      right = V(1, 0, 0),
      source = V(46, 3, 0);
    assert(obstruction(source, ear) > 0.55);
    assert.equal(obstruction(V(46, 60, 0), V(0, 60, 0)), 0);
    const reflectionsA = reflections(ear, right);
    assert(reflectionsA.right > reflectionsA.left);
    const turned = reflections(ear, right.clone().negate());
    close(turned.left, reflectionsA.right, "turning swaps reflection channels");
    wall.top = wall.h = 0;
    assert.equal(obstruction(source, ear), 0);
    assert.equal(reflections(ear, right).density, 0);
  } finally {
    S.grid = old;
  }
});
test("浪声和排水声跟随站位、朝向、雨量和高度变化", () => {
  beginWeather(4, 39.6);
  simulateWeather(8);
  const room = { left: 0.42, right: 0.06, density: 0.39 },
    right = V(1, 0, 0);
  S.cam.set(road(22) + 4, 2, 22);
  const street = ambience(right, room);
  const opposite = ambience(right.clone().negate(), room);
  assert(street.surf[1] > 0 && opposite.surf[1] < 0 && street.wind[1] > 0);
  S.cam.set(road(22) + 4, 136, 22);
  const high = ambience(right, room);
  assert.equal(high.drains[0], 0);
  assert(street.surf[0] > high.surf[0] && street.drains[0] > 0.05);
  S.cam.set(coast(22), 2, 22);
  const beach = ambience(right, room);
  assert(beach.surf[0] > street.surf[0]);
  assert(beach.drains[0] < street.drains[0]);
});
test("坍塌低频只来自运动中的结构，跟随速度、规模、距离与方位", () => {
  const slab = {
    pos: V(32, 10, 0),
    velocity: V(0, -8, 0),
    data: { collapse: true, parts: new Array(15) },
  };
  const signal = (a) => fallingMass(a, V(), V(1, 0, 0));
  const [level, pan, frequency] = signal([slab]);
  assert(level > 0 && pan > 0);
  assert(signal([slab, slab])[0] > level);
  assert.equal(
    signal([
      { ...slab, dead: true },
      { ...slab, velocity: V() },
      { ...slab, data: { ...slab.data, sheet: true } },
    ])[0],
    0,
  );
  slab.pos.x = -244;
  assert(signal([slab])[0] < level && signal([slab])[1] < 0);
  assert(signal([{ ...slab, velocity: V(0, -12, 0) }])[2] > frequency);
  assert(
    signal([{ ...slab, bridge: "桥面", size: V(20, 1, 7), data: null }])[0] > 0,
  );
});
test("声音包覆盖天气、脚步、树木、不同材质和结构低频，无外部音源依赖", () => {
  const files = fs.readdirSync("audio").filter((f) => f.endsWith(".mp3"));
  assert(files.length >= 73);
  for (const key of [
    "landslide",
    "breakA",
    "breakB",
    "trunkA",
    "trunkB",
    "bough",
    "tyreA",
    "tyreB",
    "breakerA",
    "breakerB",
    "flintA",
    "flintB",
    "wadeA",
    "wadeB",
    "poolA",
    "poolB",
    "funnel",
    "thunder",
    "nearThunder",
    "farThunder",
    "drains",
    "buffet",
  ])
    assert(fs.statSync("audio/" + key + ".mp3").size > 3500);
  for (const name of ["acoustics", "audio", "soundstage"])
    assert(
      !/\b(fetch|createOscillator)\s*\(/.test(
        fs.readFileSync("src/" + name + ".js", "utf8"),
      ),
    );
});

import { buckle, settlement } from "./src/physics.js";
import { attachedMass, partMass, spreadLoad } from "./src/bearing.js";
import { materialMass, memberShapes } from "./src/members.js";
import { simulationTime, observationCamera } from "./src/observation.js";
const testBlock = () =>
  new Structure({
    ...S.houses.find((b) => b.style === "glass"),
    w: 25,
    d: 25,
    h: 56,
    shellH: 56,
    tower: false,
    landmark: false,
    structure: null,
  });

test("偏心载荷跟随剩余支撑。镜像受损时偏转相反，对称下沉时不附加横向初速", () => {
  const slopes = [];
  for (const sign of [-1, 0, 1]) {
    const st = testBlock();
    for (const c of st.cells)
      if (c.base)
        c.soil =
          sign === 0
            ? 0.34
            : Math.max(0.03, 0.38 - (sign * c.point.x) / st.b.w);
    assert(!st.balance().length);
    assert(st.pending.length > 0 && st.hinge);
    const q = st.hinge;
    const body = st.cells.filter((c) => c.base);
    if (sign !== 0) {
      assert(q.tx * sign > 0);
      assert(body.some((c) => Math.abs(c.moment) > 0.1));
      close(
        body.reduce((v, c) => v + c.moment, 0),
        0,
        "moment correction conserves weight",
      );
    }
    st.progress(0.04);
    assert(st.bend.sink > 0);
    slopes.push(st.bend.tiltX);
  }
  assert(slopes[0] < 0 && slopes[2] > 0);
  assert(Math.abs(slopes[1]) < 1e-8);
  close(-slopes[0], slopes[2], "mirrored rotations");
});

test("重物只向仍在的相邻支承传力，移走后超载消除", () => {
  const st = testBlock();
  const top = st.cells.find((c) => c.j === st.ny - 1 && c.i === 1 && c.k === 1);
  const p = top.point.clone().add(st.pos);
  p.y += st.dy * 0.5;
  st.take(top, true);
  st.balance();
  assert(!st.pending.length);
  const loads = new Map();
  spreadLoad(st, p, 160, loads);
  assert(!loads.has(top) && loads.size > 1);
  close(
    [...loads.values()].reduce((v, x) => v + x, 0),
    160,
    "force transfer",
  );
  for (const [c, f] of loads) c.extra = f;
  st.balance();
  assert(st.pending.length > 0 && st.hinge);
  for (const c of loads.keys()) c.extra = 0;
  st.balance();
  assert(!st.pending.length);
});

test("外墙二次切开、楼板和立柱拆分后质量守恒", () => {
  const st = testBlock(),
    c = st.cells.find((c) => c.skin && area(c.skin) > 4);
  const before = attachedMass(c);
  const patch = st.take(c, false);
  const panes = cleave(patch).flatMap((p) => cleave(p));
  assert(panes.length >= 2);
  close(
    attachedMass(c) + panes.reduce((s, p) => s + partMass(p), 0),
    before,
    "pane mass",
  );
  const frame = st.take(c, true);
  const deck = { ...frame, mode: "deck" },
    post = { ...frame, mode: "post", frame: false };
  close(
    materialMass([patch, frame]),
    materialMass([...panes, post, deck]),
    "partition mass",
  );
  assert(partMass(post) > 0 && partMass(post) < partMass(deck));
});

test("同一断口重摔比轻碰破坏范围大，裂纹不会隔空越过已经断开的连接", () => {
  const st = testBlock(),
    parts = st.cells.map((c) => ({ c, frame: true, skin: c.skin }));
  const at = parts[0].c.point;
  const largest = (speed) =>
    Math.max(
      ...crushPortions(parts, at, false, speed, V(0, 1, 0)).map(
        (g) => g.length,
      ),
    );
  assert.equal(largest(2), parts.length);
  assert(largest(9) > largest(18));
  for (const edge of parts[0].c.links) edge.broken = true;
  const p = crushPortions(parts, at, false, 22);
  assert.equal(p[0].length, 1);
  assert.equal(p[1].length, parts.length - 1);
  assert.equal(new Set(p.flat()).size, parts.length);
});

test("受压后的柱脚折弯并缩短碰撞范围。远处构件、楼板和总质量保留", () => {
  const st = testBlock(),
    floor = st.cells.filter((c) => c.j === 0);
  const parts = floor.map((c) => ({ c, frame: true, skin: c.skin }));
  const origin = floor[0].point.clone();
  origin.y = 0;
  const mass = materialMass(parts);
  const height = () =>
    memberShapes(st, parts, V(), V(st.b.w, st.dy, st.b.d), false).at(1).size.y;
  const h0 = height();
  assert.equal(buckle(parts, origin, 3), false);
  assert.equal(buckle(parts, origin, 16), true);
  assert(parts[0].crush > 0.2 && !parts.at(-1).crush);
  close(mass, materialMass(parts), "folded mass");
  assert(height() < h0 * 0.8);
  const g = new Batch();
  drawPart(g, parts[0]);
  assert(g.p.every(Number.isFinite));
  assert.equal(buckle(parts, origin, 16), false);
});

test("缓存表皮与原网格一致，连续沉降只更新顶点，断裂后更新拓扑", () => {
  const st = testBlock();
  const b = st.b;
  for (const c of st.cells) if (c.base) c.soil = 0.29;
  st.balance();
  st.progress(0.0333);
  const expected = new Batch().base(b.x, 0, b.z);
  st.draw(expected);
  const packet = new Batch().base(b.x, 0, b.z);
  st.draw(packet, true);
  assert.equal(expected.idx.length, packet.idx.length);
  assert.equal(expected.t.length, packet.t.length);
  assert(Math.abs(area(packet) / area(expected) - 1) < 1e-4);
  const geo = packet.geo();
  b.block = st.cachedBlock = { list: [b], mesh: { geometry: geo } };
  const base = geo.attributes.position.array.slice();
  st.progress(0.0333);
  assert(st.poseOnly());
  assert(
    geo.attributes.position.array.some((p, i) => Math.abs(p - base[i]) > 0.001),
  );
  assert.equal(geo.index.count, packet.idx.length);
  assert(geo.attributes.position.array.every(Number.isFinite));
  const c = st.cells.find((c) => c.skin);
  st.take(c, true);
  st.balance();
  const cut = new Batch().base(b.x, 0, b.z);
  st.draw(cut, true);
  assert.notEqual(cut.idx.length, packet.idx.length);
  geo.dispose();
});

test("演示镜头横竖屏均能看到主塔，慢放只改变累计时间", () => {
  for (const aspect of [16 / 9, 1, 9 / 19.5]) {
    const [eye, yaw, pitch] = observationCamera(tower, aspect);
    const cam = new T.PerspectiveCamera(
      52 + Math.min(24, Math.max(0, (1.1 - aspect) * 36)),
      aspect,
      0.28,
      3800,
    );
    cam.position.copy(eye);
    cam.rotation.set(pitch, -yaw, 0, "YXZ");
    cam.updateMatrixWorld();
    for (const y of [2, tower.h * 0.54, tower.h]) {
      const p = V(tower.x, y, tower.z).project(cam);
      assert(
        Math.abs(p.x) < 0.85 && Math.abs(p.y) < 0.91 && p.z >= 0 && p.z < 1,
      );
    }
  }
  close(
    simulationTime(0.04, true) * 4,
    simulationTime(0.04, false),
    "time scale",
  );
});

test("地基沉降由受力触发。楼体先变形再脱离、压折和碰撞，重建后清空全部残骸", () => {
  beginWeather(0, 0);
  const b = tower;
  S.cam.copy(observationCamera(b, 16 / 9)[0]);
  assert(settlement());
  assert(!settlement());
  const st = b.structure;
  assert(
    st.pending.length && !S.actors.length && st.cells.every((c) => c.frame),
  );
  advance(4);
  assert(st.bend?.sink > 0 && st.bend.tiltX > 0);
  assert(b.top === b.h);
  let arm = 0,
    folded = false,
    impulse = false;
  for (let i = 0; i < 320; i++) {
    advance(1);
    for (const a of S.actors) {
      if (a.data?.b !== b) continue;
      if (a.data.parts.length > 100) arm = Math.max(arm, a.pos.x - b.x);
      if (!folded) folded = a.data.parts.some((p) => p.crush > 0);
      if (a.age < 0.14 && a.data.parts.length > 300 && a.velocity.y > 2)
        impulse = true;
      assert(Number.isFinite(a.pos.y));
    }
    if (i === 41) budget(b);
  }
  assert(arm > 25 && folded && !impulse);
  assert(S.houses.some((h) => h !== b && h.loss > 0));
  const sleeping = S.rests.filter((a) => a.parked);
  assert(sleeping.length > 0 && sleeping.every((a) => a.body.isValid()));
  resetPhysics();
  assert(sleeping.every((a) => !a.body.isValid()));
  assert(!b.structure && !b.settled && S.actors.length + S.rests.length === 0);
  assert(settlement());
  resetPhysics();
});

function trackDescent(b) {
  const lowest = new Map();
  return () => {
    for (const a of S.actors) {
      if (a.data?.b !== b || a.dead) continue;
      const y = a.body.worldCom().y;
      const limit = lowest.get(a) ?? y;
      assert(y <= limit + 0.0081, "构件重心不应持续向上回弹");
      assert(a.body.linvel().y <= 1e-5, "碰撞或分离给了构件向上的速度");
      lowest.set(a, Math.min(limit, y));
    }
    return lowest.size;
  };
}

test("住宅的框架和外墙脱落、落地和再次受损时保持下落或静止，允许侧向滑动", () => {
  beginWeather(0, 0);
  S.dt = 1 / 60;
  const b = S.houses.find((o) => o.villa);
  S.cam.set(b.x + 41, b.h * 0.37, b.z + 75);
  const at = V(b.x, 1.3, b.z);
  const sample = trackDescent(b);
  strike(at, 25, 48);
  const members = S.actors.filter((a) => a.data?.b === b);
  assert(members.some((a) => a.data.sheet));
  assert(members.some((a) => !a.data.sheet && a.data.parts.length >= 7));
  assert(members.some((a) => Math.abs(a.body.linvel().x) > 0.3));
  assert(sample() > 0);
  let falling = false;
  for (let i = 0; i < 240; i++) {
    if (i === 46 || i === 188) {
      strike(at, 25, 33);
      sample();
    }
    advance(1);
    sample();
    if (
      S.actors.some(
        (a) => a.data?.b === b && !a.data.sheet && a.body.linvel().y < -1,
      )
    )
      falling = true;
  }
  assert(falling);
  resetPhysics();
});

test("高楼倾覆、碰撞及二次断裂时每块构件的重心不反弹，低帧率下仍然下沉", () => {
  beginWeather(0, 0);
  const b = tower;
  S.cam.copy(observationCamera(b, 16 / 9)[0]);
  const sample = trackDescent(b);
  assert(settlement());
  // Follow the original roof, including transfers to newly split bodies.
  // The COM of the largest remaining body changes when it sheds its base.
  let roof,
    startY,
    height,
    transfers = 0,
    previous;
  for (let i = 0; i < 150; i++) {
    advance(1);
    sample();
    for (const a of S.actors) {
      if (a.data?.b !== b || a.data.sheet) continue;
      if (!roof && a.data.parts.length > 300) {
        const members = a.data.parts.filter((p) => p.frame);
        const top = Math.max(...members.map((p) => p.c.point.y));
        roof = members
          .filter((p) => p.c.point.y === top)
          .sort((l, r) => l.c.point.lengthSq() - r.c.point.lengthSq())[0].c;
      }
      const part = roof && a.data.parts.find((p) => p.c === roof && p.frame);
      if (!part) continue;
      height = displaced(part.c.point.clone(), part.bend)
        .sub(a.data.pivot)
        .applyQuaternion(a.mesh.quaternion)
        .add(a.pos).y;
      startY ??= height;
      if (previous && previous !== a) transfers++;
      previous = a;
      break;
    }
  }
  assert(
    transfers > 1 && height < startY - 1,
    JSON.stringify({ transfers, startY, height }),
  );
  assert(sample() > 15);
  resetPhysics();
});

test("风暴仍可卷起轻质外墙，主体框架不会随之弹起", () => {
  beginWeather(0, 3.2);
  const b = S.houses.find((o) => o.villa && o.h >= 7);
  const at = V(b.x, 0, b.z);
  S.cam.set(b.x, 20, b.z + 41);
  strike(V(b.x, 1.3, b.z), 25, 48);
  whirlwind(at, 1);
  let raised = false,
    heavy = false;
  for (let i = 0; i < 8; i++) {
    attract(at, 72);
    advance(1);
    for (const a of S.actors) {
      if (!a.data) continue;
      if (a.data.sheet) {
        if (a.body.linvel().y > 0.2) raised = true;
      } else {
        heavy = true;
        assert(a.body.linvel().y <= 1e-5);
      }
    }
  }
  assert(raised && heavy);
  resetPhysics();
});

import {
  gateZ,
  gateHeight,
  stepSurge,
  startSurge,
  toggleGate,
  newSurge,
  tidePulse,
  clearSurge,
  floodDepth,
  goal,
  clockStep,
  rows,
  columns,
  surgeCell,
} from "./src/surge.js";
import { watchCoast } from "./src/surgeDesk.js";
import { renderSurge } from "./src/surgeArt.js";

test("准备期间可调闸，计时和海面不动，第三段自动换下最早选中的一段", () => {
  beginWeather(0, 0);
  const s = newSurge(true, () => 0.314);
  assert(!toggleGate(-1) && !toggleGate(5));
  toggleGate(3);
  toggleGate(1);
  stepSurge(0.9);
  assert(s.gates[3] > 0.3 && s.gates[3] < 0.65);
  stepSurge(2);
  assert.equal(gateHeight(s, 1), 6.65);
  assert.equal(s.time, 0);
  assert.equal(s.injected, 0);
  assert.equal(U.tidalStrength.value, 0);
  assert.equal(S.actors.length, 0);
  assert(startSurge() && !startSurge());
  toggleGate(4);
  assert.deepEqual(s.selected, [1, 4]);
  for (let i = 0; i < 61; i++) {
    stepSurge(clockStep);
    assert(s.gates.reduce((a, b) => a + b, 0) <= 2.00001);
  }
  assert(s.gates[4] === 1 && s.gates[3] === 0);
  assert.equal(s.injected, 0);
  clearSurge();
});

test("外海波峰随时间靠岸，船只跟随同一高度，水浪抵达前道路保持干燥", () => {
  beginWeather(0, 0);
  const s = newSurge(false);
  const z = gateZ(1),
    x = road(z) + 20;
  const prior = waterHeight(x + 63, z);
  stepSurge(4);
  assert(waterHeight(x + 63, z) > prior + 5);
  assert(tidePulse(x, z) <= 0 && roadDepth(x - 15, z) === 0);
  assert.equal(floodDepth(x - 15, z), 0);
  assert.equal(s.washed + s.bent + s.facades, 0);
  stepSurge(3);
  assert(tidePulse(x + 63, z) < tidePulse(x, z));
  assert(tidePulse(x, z) > 6);
  assert(s.injected > 0);
  assert.equal(surgeCell(-900, z), -1);
  assert.equal(tidePulse(x, 300), 0);
  living();
  for (const b of S.boats)
    if (!b.consumed) {
      const p = b.m.position;
      close(p.y, waterHeight(p.x, p.z), "same water for hulls and crests");
    }
  clearSurge();
});

function surgeRun(policy, dt = 1 / 30, tide = 0.1) {
  S.tide = tide;
  const s = newSurge(true, () => 0.21);
  startSurge();
  const reacted = new Set();
  for (let frame = 0; frame < Math.round(s.duration / dt); frame++) {
    if (!reacted.has(s.round) && policy(s)) {
      const sorted = [0, 1, 2, 3, 4].sort(
        (a, b) => s.forecasts[b] - s.forecasts[a],
      );
      const pair = sorted.slice(0, 2);
      for (const i of s.selected.slice()) if (!pair.includes(i)) toggleGate(i);
      for (const i of pair) if (!s.selected.includes(i)) toggleGate(i);
      reacted.add(s.round);
    }
    stepSurge(dt);
  }
  assert.equal(s.phase, "result");
  assert.equal(s.round, 3);
  assert(!toggleGate(0));
  return s;
}

test("通行分来自实测水深和积水时间，及时挡浪优于迟开或始终不换闸", () => {
  beginWeather(0, 0);
  const open = surgeRun(() => false);
  const stationary = surgeRun((s) => s.round === 0);
  const late = surgeRun((s) => s.timing[s.round] - s.time < 0.38);
  const early = surgeRun(() => true);
  assert(
    early.score > late.score &&
      late.score > stationary.score &&
      stationary.score > open.score,
  );
  assert(open.score < goal && early.score >= goal);
  assert(open.injected > early.injected * 8 && open.maxRoad > early.maxRoad);
  const storm = surgeRun(() => true, 1 / 30, 1.68);
  assert(storm.score >= goal && storm.injected > early.injected);
  clearSurge();
});

test("街区水量守恒，楼体占地阻流，低帧率下相同时间的失分一致，退水后释放网格", () => {
  beginWeather(0, 0);
  const slow = surgeRun(() => false, 1 / 20),
    fast = surgeRun(() => false, 1 / 60);
  assert.equal(slow.ticks, fast.ticks);
  assert.equal(slow.score, fast.score);
  assert.deepEqual(slow.h, fast.h);
  assert(fast.barrier.some(Boolean));
  assert(
    fast.h.every(
      (v, i) => v >= 0 && Number.isFinite(v) && (!fast.barrier[i] || v === 0),
    ),
  );
  const pool = fast.h.reduce((a, b) => a + b, 0) * 16;
  close(fast.drained + pool, fast.injected, "volume after internal transfers");
  const score = fast.score;
  stepSurge(10);
  assert.equal(fast.score, score);
  fast.challenge = false;
  stepSurge(90);
  assert(!S.surge);
  assert.equal(U.tidalStrength.value, 0);
  assert.equal(floodDepth(0, 0), 0);
});

test("水能从相邻路段绕到闸后，水量不会凭空增加", () => {
  beginWeather(0, 0);
  const s = newSurge(false);
  // A finite water parcel next to the boundary between two districts.
  const source = columns * 16 + 3,
    dry = columns * 15 + 3;
  s.h[source] = 1.25;
  stepSurge(0.2);
  assert(s.h[dry] > 0 && s.h[source] < 1.25);
  assert(s.inflow.every((v) => v === 0));
  assert.equal(s.h[(rows - 1) * columns + 3], 0);
  close(s.h.reduce((a, b) => a + b, 0) * 16 + s.drained, 20, "lateral volume");
  clearSurge();
});

test("自由巨浪会冲走车辆、冲倒树木或灯杆，受淹外墙只掉落原有材料，重建后复原", () => {
  beginWeather(0, 3.2);
  const s = newSurge(false);
  S.cam.set(117, 57, 154);
  renderSurge(s);
  const mesh = s.view.surface.mesh;
  simulateWeather(5, true);
  assert.equal(s.washed + s.bent + s.facades, 0);
  assert(!S.damage);
  let falling = 0;
  for (let i = 0; i < 215; i++) {
    simulateWeather(0.05, true);
    for (const a of S.actors)
      if (a.data) {
        falling++;
        assert(a.body.linvel().y <= 1e-5);
      }
    if (i === 90) {
      renderSurge(s);
      assert(mesh.visible);
      assert(mesh.geometry.attributes.position.array.every(Number.isFinite));
    }
  }
  assert(s.washed > 0 && s.bent > 0 && s.facades > 0 && falling > 0);
  assert(S.houses.some((h) => h.loss > 0));
  for (const b of S.houses) if (b.structure) budget(b);
  resetPhysics();
  assert(!mesh.parent && !S.surge);
  assert(S.traffic.every((c) => !c.disabled));
  assert(S.actors.length + S.rests.length + S.damage === 0);
});

test("海堤全景在宽屏、竖屏和横屏中按从左到右的顺序显示全部五个闸位", () => {
  for (const aspect of [320 / 720, 390 / 844, 768 / 1024, 1360 / 820, 21 / 9]) {
    const fov = 52 + Math.min(24, Math.max(0, (1.1 - aspect) * 36));
    const camera = new T.PerspectiveCamera(fov, aspect, 0.28, 3800);
    const [eye, yaw, pitch] = watchCoast(aspect);
    camera.position.copy(eye);
    camera.rotation.set(pitch, -yaw, 0, "YXZ");
    camera.updateMatrixWorld();
    let prev = -1;
    for (let i = 0; i < 5; i++) {
      const z = gateZ(i);
      const screen = V(road(z) + 20, 2, z).project(camera);
      assert(
        screen.x > prev + 0.1 &&
          Math.abs(screen.x) < 0.91 &&
          Math.abs(screen.y) < 0.2,
      );
      prev = screen.x;
    }
  }
});

import {
  operations,
  beginOperation,
  operationFrame,
  running,
  currentOp,
} from "./src/operations.js";
import { followOperation, frameOperation } from "./src/operationView.js";
import { leaveFlight } from "./src/airshow.js";
import { landingFrame } from "./src/landing.js";

test("增援行动可以和原有两场事件并行，切换视角、暂停、单独中止与清空相互独立", () => {
  const base = invasionScene();
  const old = S.fly;
  S.fly = (p, yaw, pitch) => {
    leaveFlight();
    S.cam.copy(p);
    S.yaw = yaw;
    S.pitch = pitch;
  };
  try {
    assert.deepEqual(
      tools[0].slice(7),
      operations.map((item) => item.name),
    );
    assert(beginBarrage());
    assert(beginInvasion());
    const fleet = S.invasion,
      sea = S.barrage;
    for (const [index, spec] of operations.entries()) {
      S.selected[0] = index + 7;
      assert.equal(cooldownSlot(), -1);
      assert(startEvent());
      assert.equal(currentOp().kind, spec.kind);
    }
    assert(!S.rider);
    const [swarm, rotor, landing] = S.operations;
    assert.equal(swarm.units.length, 36);
    assert.equal(rotor.units.length, 9);
    assert.equal(landing.units.length, 3);
    assert.equal(landing.convoy.length, 6);
    assert(!startEvent());
    assert(S.rider.ev === landing && !S.invasion.follow);
    for (let i = 0; i < 20; i++) {
      S.time += S.dt;
      fxFrame();
    }
    assert(!S.damage && !S.actors.length && !S.rests.length);
    assert(
      S.operations.every(
        (ev) =>
          ev.time === sea.time &&
          ev.time === fleet.time &&
          ev.root.parent === S.scene,
      ),
    );
    const before = rotor.time,
      spin = rotor.units[0].mesh.blades[0].rotation.y;
    S.paused = true;
    operationFrame();
    assert(
      !beginOperation("rotor") &&
        rotor.time === before &&
        rotor.units[0].mesh.blades[0].rotation.y === spin,
    );
    S.paused = false;
    S.mode = 1;
    assert(!beginOperation("swarm"));
    fxFrame();
    assert(rotor.time > before);
    S.mode = 0;
    stopEvent("rotor");
    assert(
      !rotor.root.parent && !running("rotor") && S.operations.length === 2,
    );
    assert(
      S.rider.ev === landing &&
        S.invasion === fleet &&
        S.barrage === sea &&
        swarm.root.parent,
    );
    stopEvent("invasion");
    assert(S.rider?.ev === landing && S.barrage === sea && !S.invasion);
    stopEvent("landing");
    assert(!S.rider && !landing.root.parent && swarm.root.parent);
    assert(beginOperation("rotor"));
    resetFX();
    assert(
      !S.operations.length &&
        !S.invasion &&
        !S.barrage &&
        !S.wardens.some((w) => w.pose),
    );
    assert.equal(S.scene.children.length, base);
  } finally {
    S.paused = false;
    S.mode = 0;
    resetFX();
    resetPhysics();
    S.fly = old;
  }
});

test("增援行动横竖屏跟拍可见，关停守军后没有拦截，气垫艇随水面起伏且装甲车沿坡道并入车道", () => {
  invasionScene();
  const old = S.fly;
  S.fly = (p, yaw, pitch) => {
    leaveFlight();
    S.cam.copy(p);
    S.yaw = yaw;
    S.pitch = pitch;
  };
  try {
    for (const op of operations) {
      const before = S.cam.clone();
      assert(beginOperation(op.kind));
      const ev = running(op.kind);
      assert(S.rider.ev === ev);
      if (op.kind === "swarm") changeDefense();
      for (const aspect of [0.44, 0.75, 1.66, 2.34]) {
        const camera = new T.PerspectiveCamera(
          52 + Math.min(24, Math.max(0, (1.1 - aspect) * 36)),
          aspect,
          0.28,
          3800,
        );
        S.camera.aspect = aspect;
        S.rider.frame();
        camera.position.copy(S.cam);
        camera.rotation.set(S.pitch, -S.yaw, 0, "YXZ");
        camera.updateMatrixWorld();
        const middle = ev.units[0].mesh.position.clone().project(camera);
        assert(
          middle.z < 1 &&
            middle.z > 0 &&
            Math.abs(middle.x) < 0.86 &&
            Math.abs(middle.y) < 0.86,
        );
      }
      followOperation(ev);
      assert(before.distanceTo(S.cam) < 0.001 && !S.rider);
      frameOperation(ev);
      if (ev.air) {
        for (let j = 0; j < 53; j++) {
          S.dt = 0.1;
          S.time += S.dt;
          operationFrame();
        }
        assert(!ev.blocked && !ev.airPasses && !ev.streaks.length);
      } else {
        const boat = ev.units[0].mesh;
        const angle = boat.door.rotation.z;
        // A vehicle parked in the exit lane would make the second carrier
        // queue on the sidewalk. Advance the traffic with the ferry.
        const passing = S.traffic.find((c) => c.x > 9);
        passing.z = ev.units[0].z - 10;
        let closest = Infinity;
        for (let j = 0; j < 337; j++) {
          S.dt = 0.05;
          S.time += S.dt;
          ev.time += S.dt;
          landingFrame(ev, () => {});
          living();
          if (ev.time < 4.8)
            assert(
              Math.abs(
                boat.position.y -
                  waterHeight(boat.position.x, boat.position.z) -
                  0.25,
              ) < 0.13,
            );
          if (j === 150) assert(boat.door.rotation.z > angle + 1.35);
          for (const car of ev.convoy) {
            if (car.seat === 1 && car.mesh.visible)
              closest = Math.min(
                closest,
                car.pos.distanceTo(ev.convoy[car.ship.index * 2].pos),
              );
            if (car.distance > 39)
              assert(Math.abs(car.pos.x - road(car.pos.z) - car.lane) < 0.05);
          }
        }
        assert(closest > 8.5);
        assert(
          ev.convoy.every((c) => c.unloaded && c.onRoad && c.pos.y < 0.18),
        );
      }
      resetFX();
      resetPhysics();
      if (op.kind === "swarm") S.defenseEnabled = false;
    }
  } finally {
    S.fly = old;
    resetFX();
    resetPhysics();
  }
});

test("增援行动三种模式完整共演，守军反击，结束后只保留街道残骸和城市损伤", () => {
  const base = invasionScene();
  S.dt = 0.1;
  for (const op of operations) assert(beginOperation(op.kind));
  const [swarm, rotor, landing] = S.operations;
  const signals = new Set();
  const prior = S.playSound;
  S.playSound = (name, p, v, m, owner) => {
    if (owner) signals.add(owner.kind + "/" + name);
  };
  let sawTraffic = false;
  try {
    for (let j = 0; j < 360 && S.operations.length; j++) {
      S.time += S.dt;
      fxFrame();
      living();
      physicsFrame();
      if (!swarm.landed && !rotor.landed && !landing.landed)
        assert.equal(S.damage, 0);
      if (S.roadObstacles.some((o) => landing.convoy.includes(o)))
        sawTraffic = true;
    }
    assert(
      sawTraffic && !S.roadObstacles.some((o) => landing.convoy.includes(o)),
    );
    assert(S.damage > 0 && S.houses.some((b) => b.loss > 0));
    assert.deepEqual(
      [swarm.landed, swarm.blocked, rotor.landed, rotor.blocked],
      [24, 12, 27, 9],
    );
    assert(
      landing.used.size === landing.landed &&
        landing.landed > 0 &&
        landing.landed <= 24 &&
        landing.landed === landing.convoy.reduce((n, c) => n + c.next, 0) &&
        swarm.map.used.size === 36 &&
        rotor.map.used.size === 27,
    );
    assert(landing.shots.guard > 0 && landing.shots.landing > 0);
    assert(
      landing.losses.length > 0 && landing.losses.length === S.wrecks.length,
    );
    assert(S.wrecks.every((w) => w.mesh.parent === S.scene && w.heat > 0));
    assert(!S.groundBattle);
    assert.equal(swarm.wave, 2);
    assert.equal(rotor.wave, 2);
    assert(swarm.airPops && rotor.airPops);
    assert(
      signals.has("swarm/salvo") &&
        signals.has("rotor/salvo") &&
        signals.has("landing/steel"),
    );
    assert.equal(S.operations.length, 0);
    for (const ev of [swarm, rotor, landing]) {
      assert(!ev.root.parent && !ev.accents.length);
      assert(!U.embers.value.some((l) => l.owner === ev));
    }
    assert(!S.wardens.some((w) => w.pose));
  } finally {
    S.playSound = prior;
    resetFX();
    resetPhysics();
  }
  assert.equal(S.scene.children.length, base);
});

import { wreckFrame } from "./src/wreckage.js";

function driveStreet(ev, until, check) {
  while (ev.time + 1e-6 < until) {
    S.dt = 0.05;
    S.time += S.dt;
    ev.time += S.dt;
    landingFrame(ev, () => {});
    wreckFrame(() => {});
    living();
    check?.();
    ev.light.flush();
    ev.glow.flush();
  }
}

test("街战双方各有三辆坦克和三辆装甲车，交替开火，受损的车冒烟并留下可持续燃烧的车壳", () => {
  const base = invasionScene();
  const old = S.playSound;
  const heard = new Set();
  S.playSound = (type) => heard.add(type);
  try {
    assert(beginOperation("landing"));
    const ev = S.groundBattle;
    for (const team of [ev.convoy, ev.guards]) {
      assert.equal(team.length, 6);
      assert.equal(team.filter((c) => c.tank).length, 3);
      assert.equal(new Set(team.map((c) => c.pivot)).size, 6);
    }
    driveStreet(ev, 13.6);
    assert(ev.guards.every((c) => c.onRoad && c.pos.y < 0.08));
    assert(ev.armor.some((c) => Math.abs(c.pivot.rotation.y) > 0.08));
    assert(ev.flying.some((f) => f.guard && f.p.distanceTo(f.q) > 9));
    driveStreet(ev, 17.2);
    assert(ev.armor.some((c) => c.hp && c.smoke));
    assert(ev.shots.guard && ev.shots.landing);
    driveStreet(ev, 30.7);
    assert(heard.has("streetBoom") && heard.has("streetBurst"));
    assert(ev.units.every((boat) => !boat.pinned));
    for (const side of [ev.guards, ev.convoy]) {
      assert(side.some((c) => c.hp > 0));
      assert(side.some((c) => c.wreck && c.tank));
      assert(side.some((c) => c.wreck && !c.tank));
    }
    const ruins = [...S.wrecks];
    assert(ruins.length >= 6);
    for (const w of ruins) {
      assert(w.mesh.parent === S.scene && w.heat > 0 && w.pos.y <= w.base);
      assert(w.road && S.roadObstacles.includes(w));
      assert(w.mesh.geometry.attributes.position.count > 200);
    }
    const layer = S.scene.getObjectByName("街面火焰与焦痕");
    assert.equal(layer.geometry.instanceCount, ruins.length * 4);
    const positions = ruins.map((w) => w.pos.clone());
    stopEvent();
    living();
    assert(!ev.root.parent && !S.groundBattle);
    assert(
      ruins.every(
        (w, i) =>
          w.pos.equals(positions[i]) &&
          S.roadObstacles.includes(w) &&
          w.mesh.parent === S.scene,
      ),
    );
    const w = ruins[0],
      now = w.age;
    S.paused = true;
    wreckFrame(() => {});
    assert.equal(w.age, now);
    S.paused = false;
    const weather = S.rain;
    try {
      S.rain = 0;
      const init = w.heat;
      wreckFrame(() => {});
      const dry = w.heat;
      S.rain = 1;
      wreckFrame(() => {});
      assert(dry - w.heat > (init - dry) * 2);
      for (let n = 0; n < 600; n++) wreckFrame(() => {});
      assert(ruins.every((w) => w.heat === 0 && w.mesh.parent === S.scene));
      assert.equal(layer.geometry.instanceCount, ruins.length);
    } finally {
      S.rain = weather;
    }
    assert(beginOperation("landing"));
    driveStreet(S.groundBattle, 7);
    assert(
      ruins.every(
        (w, i) => w.pos.equals(positions[i]) && S.roadObstacles.includes(w),
      ),
    );
    resetFX();
    resetPhysics();
    assert(
      !S.wrecks.length && !layer.parent && ruins.every((w) => !w.mesh.parent),
    );
    assert.equal(S.scene.children.length, base);
  } finally {
    S.paused = false;
    S.playSound = old;
    resetFX();
    resetPhysics();
  }
});
test("街战中场景爆炸能分别击毁双方车辆，重复打击不会复制残骸，起火后不再行驶或开火", () => {
  invasionScene();
  try {
    assert(beginOperation("landing"));
    const ev = S.groundBattle;
    driveStreet(ev, 12.85);
    const units = [ev.guards[1], ev.convoy[0]];
    const spots = units.map((c) => c.pos.clone().add(V(0, 1.88, 0)));
    for (const [i, p] of spots.entries()) {
      const c = units[i],
        hp = c.hp;
      strike(p, 2.2, 8);
      assert.equal(c.hp, hp - 1);
      strike(p, 2.2, 34);
      strike(p, 2.2, 34);
      assert(c.wreck && !c.hp && c.mesh === c.wreck.mesh);
      assert.equal(S.wrecks.length, i + 1);
    }
    driveStreet(ev, 20);
    for (const [i, c] of units.entries()) {
      assert(
        c.pos.x === spots[i].x &&
          c.pos.z === spots[i].z &&
          !c.pace &&
          !c.recoil,
      );
      assert(!ev.flying.some((f) => f.to === c));
    }
    assert(ev.units.every((b) => !b.pinned));
    stopEvent("landing");
    assert(units.every((c) => c.mesh.parent === S.scene));
  } finally {
    resetFX();
    resetPhysics();
  }
});
test("街战守军可中途加入或停火，重新打开不会让登陆车辆瞬移倒退", () => {
  invasionScene();
  try {
    assert(beginOperation("landing"));
    const ev = S.groundBattle;
    changeDefense();
    driveStreet(ev, 14.3);
    assert(!ev.guards.some((c) => c.mesh.visible) && !ev.shots.guard);
    const far = ev.convoy[0].distance;
    assert(far > 52);
    changeDefense();
    driveStreet(ev, 17.8, () => assert(ev.convoy[0].distance >= far));
    assert(ev.shots.guard && ev.shots.landing);
    const before = { ...ev.shots };
    changeDefense();
    driveStreet(ev, 21.6);
    assert.deepEqual(ev.shots, before);
    assert(ev.guards.every((c) => c.mesh.visible));
  } finally {
    resetFX();
    resetPhysics();
  }
});
test("街战前在甲板上被击毁的坦克随艇移动，结束时保留承载残骸的甲板，重建统一清除", () => {
  const base = invasionScene();
  try {
    assert(beginOperation("landing"));
    const ev = S.groundBattle,
      c = ev.convoy[0];
    driveStreet(ev, 2);
    const p = c.pos.clone();
    strike(p.clone().add(V(0, 2, 0)), 2.2, 38);
    const w = c.wreck;
    assert(w && c.ship.pinned === w);
    driveStreet(ev, 11);
    assert(w.pos.distanceTo(p) > 10 && !w.road);
    stopEvent();
    assert(w.platform.parent === S.scene && w.mesh.parent === S.scene);
    resetFX();
    resetPhysics();
    assert(!w.platform.parent && !w.mesh.parent);
    assert.equal(S.scene.children.length, base);
  } finally {
    resetFX();
    resetPhysics();
  }
});

test("街战后靠近燃烧残骸能听到爆裂声，转身时声像反向，火灭后静音", () => {
  invasionScene();
  try {
    const room = { density: 0, left: 0, right: 0 },
      right = V(1, 0, 0);
    const mix = (direction) => ambience(direction, room).embers;
    assert(fs.statSync("audio/embers.mp3").size > 30000);
    assert.equal(mix(right)[0], 0);
    assert(beginOperation("landing"));
    const ev = S.groundBattle;
    driveStreet(ev, 6);
    const c = ev.guards[0];
    strike(c.pos.clone().add(V(0, 2, 0)), 2, 32);
    stopEvent();
    S.cam.copy(c.pos).add(V(-7, 2, 0));
    const near = mix(right);
    assert(near[0] > 0 && near[1] > 0 && mix(V(-1, 0, 0))[1] < 0);
    S.cam.y += 140;
    assert(mix(right)[0] < near[0] * 0.06);
    c.wreck.heat = 0;
    assert.equal(mix(right)[0], 0);
  } finally {
    resetFX();
    resetPhysics();
  }
});
test("街战重复登陆会改选通畅路口，先前的残骸仍阻塞车道，多批火焰能同时保留", () => {
  invasionScene();
  try {
    let originals;
    for (let n = 0; n < 3; n++) {
      const before = S.wrecks.slice();
      assert(beginOperation("landing"));
      const ev = S.groundBattle;
      if (n === 0) originals = ev.units.map((b) => b.z);
      if (n === 1) assert(ev.units.every((b, i) => b.z !== originals[i]));
      driveStreet(ev, 31, () => {
        for (const car of ev.convoy) {
          if (!car.onRoad || car.wreck) continue;
          for (const w of before)
            if (w.road) assert(car.pos.distanceTo(w.pos) > 7);
        }
      });
      stopEvent();
      assert(before.every((w) => w.mesh.parent === S.scene));
    }
    assert(S.wrecks.length > 12);
    const layer = S.scene.getObjectByName("街面火焰与焦痕");
    assert(
      layer.geometry.instanceCount <= layer.geometry.attributes.anchor.count,
    );
    assert(layer.geometry.instanceCount > S.wrecks.length);
  } finally {
    resetFX();
    resetPhysics();
  }
});

import { surfMist } from "./src/surgeArt.js";
import { floodFrame } from "./src/surgeImpact.js";
test("巨浪先越堤再伤楼，承重失效会打开进水口，后排街区延迟受损且退水后不复原", () => {
  beginWeather(0, 3.2);
  try {
    const s = newSurge(false);
    S.cam.set(117, 65, 154);
    const high = new Set();
    let first = Infinity,
      back = Infinity,
      panels = 0,
      splash = 0;
    simulateWeather(8.5, true);
    assert(s.maxRoad > 1 && !s.facades && !S.damage);
    for (let i = 0; i < 370; i++) {
      simulateWeather(0.05, true);
      if (s.facades) first = Math.min(first, s.time);
      for (const b of s.wetBuildings) {
        if (b.x + b.w * 0.5 < road(b.z) - 38) back = Math.min(back, s.time);
        if (b.structure.pending.length) high.add(b);
      }
      if (s.spray.length) {
        surfMist(s, (x, y, z, vx, vy, vz, size) => {
          if (x < road(z) - 14) {
            assert(y > 0 && size > 0 && Number.isFinite(vx + vy + vz));
            splash++;
          }
        });
        assert.equal(s.spray.length, 0);
      }
      for (const a of S.actors)
        if (a.data) {
          if (a.data.sheet) panels++;
          assert(a.body.linvel().y <= 1e-5);
        }
    }
    assert(first > 9 && back > first + 1 && back < 27);
    assert(panels && splash && high.size);
    assert(
      s.brokenBuildings.size >= 4 &&
        s.facades > s.collapsed &&
        s.collapsed >= 3,
    );
    assert(
      [...s.wetBuildings].some((b) => b.loss > 0 && b.loss < 0.5 && b.top > 0),
    );
    assert(
      s.openings > 0 && s.walls.some((w) => !s.barrier[w.n] && s.h[w.n] > 0.03),
    );
    assert(s.walls.every((w) => !s.barrier[w.n] || s.h[w.n] === 0));
    assert(
      S.damage > 0.08 &&
        S.houses.filter((b) => b.z < -220).every((b) => !b.loss),
    );
    const lost = [...s.wetBuildings].filter((b) => b.top < b.h * 0.5);
    const mass = s.h.reduce((sum, h) => sum + h, 0) * 16;
    close(mass + s.drained, s.injected, "volume through newly opened bays");
    stepSurge(105);
    assert(!S.surge && lost.every((b) => b.top < b.h * 0.5));
    assert(S.damage > 0.08);
  } finally {
    resetPhysics();
  }
  assert(
    !S.damage && !S.surge && S.houses.every((b) => !b.loss && b.top === b.h),
  );
});
test("巨浪水压从实际接水面累积，浅水不打穿干燥楼层，冲刷不会修复已经沉降的地基", () => {
  beginWeather(0, 0);
  try {
    const s = newSurge(false);
    const wall = s.walls.find(
      (w) => w.b.villa && !s.barrier[w.n - 1] && w.b.z > 0,
    );
    assert(wall);
    const n = wall.n - 1;
    function apply(speed) {
      s.h[n] = s.h[n - 1] = 0.95;
      s.qx[n - 1] = speed;
      stepSurge(1 / 30);
      return wall.load;
    }
    const calm = apply(0);
    wall.load = 0;
    const moving = apply(6);
    assert(calm > 0 && moving > calm * 1.6);
    const st = new Structure(wall.b);
    const at = V(wall.x, wall.depth, wall.z);
    const cfg = { ...wall, load: 0.45 };
    st.inundate(at, [cfg]);
    const marked = st.cells.filter((c) => c.hp < 1);
    assert.equal(marked.length, 1);
    const column = marked[0],
      hp = column.hp;
    assert(column.base && hp > 0 && column.soil < 1);
    column.soil = 0.02;
    st.inundate(at, [cfg]);
    assert(column.soil <= 0.02);
    assert(column.hp < hp && st.cells.every((c) => c.j === 0 || c.hp === 1));
    assert(!st.cells.some((c) => !c.frame));
  } finally {
    resetPhysics();
  }
});
test("巨浪实测及时换闸能够减少建筑受损及车辆损失", () => {
  function run(protect) {
    beginWeather(0, 3.2);
    const s = newSurge(true, () => 0.21);
    startSurge();
    let round = -1;
    while (s.phase === "active") {
      if (protect && round !== s.round) {
        round = s.round;
        const pair = [0, 1, 2, 3, 4]
          .sort((a, b) => s.forecasts[b] - s.forecasts[a])
          .slice(0, 2);
        for (const a of [...s.selected]) if (!pair.includes(a)) toggleGate(a);
        for (const a of pair) if (!s.selected.includes(a)) toggleGate(a);
      }
      simulateWeather(0.05, true);
    }
    return {
      loss: S.damage,
      facades: s.facades,
      washed: s.washed,
      score: s.score,
    };
  }
  try {
    const open = run(false),
      protectedCity = run(true);
    assert(
      open.facades > protectedCity.facades &&
        open.washed > protectedCity.washed,
    );
    assert(open.loss > protectedCity.loss && protectedCity.score > open.score);
  } finally {
    resetPhysics();
  }
});
test("巨浪淹没路上装甲车辆时留下熄火残骸，浸水可扑灭已经燃烧的车体", () => {
  invasionScene();
  try {
    assert(beginOperation("landing"));
    const ev = S.groundBattle;
    driveStreet(ev, 12.8);
    const a = ev.convoy[0],
      b = ev.guards[0];
    strike(a.pos.clone().add(V(0, 2, 0)), 2.3, 38);
    assert(a.wreck?.heat === 1 && !b.wreck);
    const s = newSurge(false);
    const dry = ev.guards[4];
    for (const car of [a, b]) {
      const k = surgeCell(car.pos.x, car.pos.z);
      assert(k >= 0);
      s.h[k] = s.peakDepth = 5;
      s.qx[k] = 34;
    }
    S.dt = 0.05;
    for (let i = 0; i < 28; i++) {
      floodFrame(
        s,
        () => {},
        () => {},
        () => {},
        () => {},
      );
      wreckFrame(() => {});
    }
    assert(!a.wreck.heat && b.wreck?.heat === 0 && !dry.wreck);
    assert(s.floodedVehicles === 1 && S.wrecks.length === 2);
    stopEvent();
    assert(S.wrecks.every((w) => w.mesh.parent === S.scene));
  } finally {
    resetFX();
    resetPhysics();
  }
});
