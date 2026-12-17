import {
  S,
  T,
  U,
  V,
  PI,
  rnd,
  clamp,
  road,
  coast,
  ground,
  openWater,
  surfaceHeight,
} from "./core.js";
import { flightPose, leaveFlight } from "./airshow.js";
import { Districts, shuffled } from "./districts.js";
import { motorPool } from "./operationArt.js";
import { followOperation } from "./operationView.js";
import { prepareLanding, landingFrame } from "./landing.js";
import { bursts, playAirScene, restTowers } from "./wardens.js";
import { strike, cloud } from "./physics.js";
import { contact } from "./intersection.js";
import { oceanRing, waterHeight } from "./weather.js";
import { Ribbons, Firelight, clearLight, localLight } from "./horizon.js";

export const operations = [
  {
    kind: "swarm",
    name: "蜂群突袭",
    key: "8",
    text: "三波无人机越过海湾，分散俯冲",
    air: true,
    count: 12,
    interval: 6.6,
    span: 8.7,
    duration: 25,
  },
  {
    kind: "rotor",
    name: "旋翼突袭",
    key: "9",
    text: "三波双旋翼机掠海低飞，在岸边拉升",
    air: true,
    count: 3,
    interval: 7.3,
    span: 12.6,
    duration: 29,
  },
  {
    kind: "landing",
    name: "两栖登陆",
    key: "0",
    text: "三艘气垫艇抢滩，坦克与装甲车在滨海大道交战",
    air: false,
    duration: 34,
  },
];
export const operationAt = (index = S.selected[0]) =>
  !S.mode && operations[index - 7];
export const running = (kind) => S.operations.find((e) => e.kind === kind);
export function featured() {
  return (
    running(operations[S.selected[0] - 7]?.kind) ||
    S.rider?.ev ||
    S.operations.at(-1)
  );
}
export function currentOp() {
  if (S.mode) return null;
  const selected = running(operationAt()?.kind);
  if (selected) return selected;
  if ((S.selected[0] === 5 && S.invasion) || (S.selected[0] === 6 && S.barrage))
    return null;
  return S.rider?.ev || (!S.invasion && !S.barrage && featured());
}
export function operationLabel(ev) {
  if (!ev.air)
    return ev.time < 6.5
      ? "抢滩"
      : ev.time < 11.6
        ? "卸载"
        : ev.time < 13
          ? "迎战"
          : ev.time < 30
            ? S.defenseEnabled
              ? "街区交火"
              : "车队推进"
            : "战后街景";
  return "第 " + (ev.wave + 1) + "/3 波";
}
const level = (n) => clamp(n, 0, 1);
const ease = (n) => {
  const t = level(n);
  return t * t * (3 - 2 * t);
};
const smoke = [0.84, 0.85, 0.84],
  fire = [1, 0.51, 0.13],
  light = [1, 0.94, 0.72];
function flash(ev, at, size, color, life) {
  ev.sparks.push({ p: at.clone(), size, begin: ev.time, life });
}
// The shot list is purely a game animation. Districts are shuffled afresh
// for each run. Solid pieces can only be released by the city simulation.
function prepareAir(ev, models) {
  const swarm = ev.kind === "swarm",
    zones = shuffled([96, -166, -378]);
  ev.map = new Districts();
  for (let wave = 0; wave < 3; wave++) {
    const z = zones[wave] + rnd(-13, 13),
      hand = wave % 2 ? -1 : 1;
    for (let seat = 0; seat < ev.count; seat++) {
      const index = ev.units.length,
        row = swarm ? Math.floor(seat / 4) : +(seat > 0);
      const side = swarm
        ? ((seat % 4) - 1.5) * 27 + 8 * (row % 2)
        : [0, 1, -1][seat] * 56;
      const band = z + side,
        y = row * 11 + (seat % 2) * 4;
      const offset =
        seat === 0 ? 0 : row * (swarm ? 0.51 : 0.43) + rnd(0.031, 0.29);
      let points;
      if (swarm) {
        const q = ev.map.pick(
          seat === 0 ? { x: -96, z } : null,
          false,
          ev.kind,
        );
        const h = Math.max(227, surfaceHeight(q.x, q.z) + 65);
        points = [
          V(690 + 18 * row, 133 + y, band),
          V(444 + 25 * row, 151 + y, band + hand * 26),
          V(198 + 24 * row, 194 + y, band + hand * 49),
          V(80 + q.x * 0.34, h + y, band * 0.55 + q.z * 0.45),
          V(q.x + 55, h * 0.83 + y * 0.4, q.z + side * 0.28),
          V(q.x, ground(q.x, q.z) - 1, q.z),
        ];
      } else {
        const x = Math.max(77, coast(band) + 61) + 45 * row;
        points = [
          V(627, 64 + y, band - 63 * hand),
          V(368, 26 + y * 0.56, band - 15 * hand),
          V(187 + 40 * row, 17 + y * 0.94, band + 14 * hand),
          V(x + 11, 48 + y, band + hand * 41),
          V(x + 7, 54 + y, band + hand * 75),
          V(x + 81, 62 + y, band + hand * 146),
          V(422, 97 + y, band + hand * 222),
          V(824, 156 + y, band + hand * 253),
        ];
      }
      const path = new T.CatmullRomCurve3(points, false, "centripetal");
      // All seats cross the same animation beats even as their paths diverge.
      const curve = { getPointAt: (t) => path.getPoint(level(t)) };
      const mesh = swarm ? models.dart() : models.rotor(),
        start = wave * ev.interval + offset;
      ev.units.push({
        index,
        wave,
        seat,
        mesh,
        curve,
        start,
        span: ev.span,
        heavy: !swarm,
        prev: points[0].clone(),
        next: 0,
        played: 0,
        done: false,
        spray: 0,
        smoke: [],
      });
    }
  }
}
function puff(ev, unit, t) {
  const p = unit.mesh.position;
  if (unit.spray > ev.time || p.y > 32 || !openWater(p.x, p.z)) return;
  unit.spray = ev.time + 0.23;
  const base = V(p.x, waterHeight(p.x, p.z), p.z);
  if (unit.seat === 0) oceanRing(base, 7);
  for (const sign of [-1, 1]) {
    const q = base.clone().add(V(1, 0.12, sign * 9));
    cloud(q, 2, 8 + 6 * t, 0.66, 2.7);
  }
}
function trail(ev, unit) {
  const items = unit.smoke,
    now = ev.time,
    p = unit.mesh.position;
  if (!items.length || now >= items.at(-1).born + 0.042)
    items.push({ p: p.clone(), born: now });
  while (items.length && now - items[0].born > 0.79) items.shift();
  let prev = p;
  for (let j = items.length - 1; j >= 0; j--) {
    const a = items[j],
      age = now - a.born,
      k = 1 - age / 0.79;
    const q = a.p.clone().addScaledVector(S.windV, 0.59 * age);
    ev.smoke.segment(
      prev,
      q,
      0.33 + age * 1.3,
      0.46 + age * 1.51,
      smoke,
      0.48 * k,
      0.41 * k,
    );
    prev = q;
  }
}
function impact(ev, p) {
  const size = ev.kind === "rotor" ? 13.1 : ev.air ? 16.4 : 17.3;
  strike(p, size, ev.air ? 19 : 23, { raid: true, harbor: !ev.air, event: ev });
  localLight(p, ev);
  flash(ev, p, 46, 0, 0.51);
  ev.landed++;
  ev.recent.push({ p, time: ev.time });
  if (openWater(p.x, p.z) && p.y < 3) return;
  for (let i = 0; i < 2; i++) {
    const at = p.clone().add(V(rnd(-1.9, 1.9), 1 + i * 2, rnd(-1.9, 1.9)));
    cloud(at, 0, size * (1.13 - i * 0.25), 0.86 + i * 0.21, 9);
    cloud(at, 3, size * 1.46, 3.7 + i, 9 + i * 4);
  }
}
function sweep(ev, item) {
  const origin = item.mesh.position.clone();
  origin.y += ev.air ? -1.9 : 3.17;
  const point = ev.air
    ? ev.map.pick(item.next === 1 ? origin : null, false, ev.kind)
    : street(ev, origin);
  const end = V(point.x, ground(point.x, point.z) - 0.65, point.z);
  const bend = origin.clone().lerp(end, 0.47);
  bend.y += ev.air ? rnd(26, 72) : rnd(7, 20);
  const path = new T.QuadraticBezierCurve3(origin, bend, end);
  ev.accents.push({
    path,
    prev: origin,
    born: ev.time,
    life: ev.air ? rnd(0.86, 1.33) : 0.66,
  });
  flash(ev, origin, ev.air ? 12 : 17, 0, 0.16);
  S.playSound?.(
    ev.air ? "launch" : "seaRoll",
    origin,
    ev.air ? 0.53 : 0.78,
    false,
    ev,
  );
}
// Choose different pieces of the streetscape on successive passes.
function street(ev, p) {
  const deck = ev.blocks.filter((b) => b.top && !ev.used.has(b));
  const choices = deck.filter((b) => Math.abs(p.z - b.z) < 158);
  const b = choices[0] ?? deck[0] ?? ev.blocks[0];
  ev.used.add(b);
  return b;
}
function paintAccent(ev, shot) {
  const t = level((ev.time - shot.born) / shot.life);
  const pos = shot.path.getPoint(t);
  const hit = contact(shot.prev, pos);
  if (hit || t === 1) {
    impact(ev, hit || pos);
    return false;
  }
  const rear = shot.path.getPoint(Math.max(0, t - 0.115));
  const width = clamp(S.cam.distanceTo(pos) * 0.0019, 0.29, 1.48);
  ev.light.segment(pos, rear, width * 2.6, width * 0.58, fire, 0.79, 0);
  ev.light.segment(pos, rear, width * 0.68, width * 0.28, light, 0.97, 0.13);
  ev.glow.glow(pos, 14 * width, 1.07, 0.33);
  if (ev.air) {
    let prev = pos;
    for (let i = 1; i <= 9; i++) {
      const f = i / 9;
      const q = shot.path
        .getPoint(Math.max(0, t - f * 0.48))
        .addScaledVector(S.windV, 0.23 * f);
      ev.smoke.segment(
        prev,
        q,
        0.49 + f * 1.39,
        0.62 + f * 1.53,
        smoke,
        0.49 * (1 - f),
        0.43 * (1 - f),
      );
      prev = q;
    }
  }
  shot.prev.copy(pos);
  return true;
}

function airFrame(ev) {
  const swarm = ev.kind === "swarm";
  ev.wave = clamp(Math.floor(ev.time / ev.interval), 0, 2);
  for (const unit of ev.units) {
    const { mesh, span, start, seat, index } = unit;
    const k = level((ev.time - start) / span);
    if (unit.done || ev.time < start) continue;
    if (!mesh.visible) {
      mesh.position.copy(unit.prev);
      mesh.visible = true;
      if (!seat)
        S.playSound?.(swarm ? "slip" : "flyby", mesh.position, 0.87, true, ev);
    }
    const pose = flightPose(unit, k);
    mesh.position.copy(pose.pos);
    mesh.quaternion.copy(pose.q);
    const p = mesh.position;
    if (!swarm || seat % 3 === 1) playAirScene(ev, unit, k, flash);
    if (unit.skipOne && swarm) {
      ev.blocked++;
      mesh.visible = false;
      unit.done = true;
      flash(ev, p, 39, 0, 0.4);
      cloud(p, 0, 18, 0.68, 3);
      cloud(p, 3, 19, 2.1, 4);
      continue;
    }
    if (swarm) {
      const hit = k > 0.41 && contact(unit.prev, p);
      if (hit || k >= 1) {
        impact(ev, hit || V(p.x, ground(p.x, p.z), p.z));
        unit.done = true;
        mesh.visible = false;
        continue;
      }
      trail(ev, unit);
      const glow = V(2.65, 0.12, 0).applyQuaternion(pose.q).add(p);
      ev.glow.glow(
        glow,
        clamp(p.distanceTo(S.cam) * 0.042, 4, 24),
        0.82 + 0.17 * Math.cos(index + ev.time * 36),
        0.16,
      );
      if (k > 0.79 && !unit.whistle) {
        unit.whistle = true;
        if (seat % 3 === 0) S.playSound?.("windcut", p, 0.79, true, ev);
      }
    } else {
      mesh.blades.forEach(
        (part, j) => (part.rotation.y = (j ? 1 : -1) * (ev.time * 28 + index)),
      );
      mesh.rotateX(
        0.011 * Math.sin(4.1 * ev.time + index) * clamp(S.gust / 14, 0, 1.6),
      );
      puff(ev, unit, Math.sin(PI * k));
      if ((ev.time * 1.3 + index * 0.7) % 1 < 0.17)
        ev.glow.glow(
          V(9.3, 3, 3.7).applyQuaternion(pose.q).add(p),
          8,
          0.86,
          0.23,
        );
      while (unit.next < 4 && k >= 0.379 + unit.next * 0.078) {
        unit.next++;
        if (unit.skipOne) {
          unit.skipOne = false;
          ev.blocked++;
        } else sweep(ev, unit);
      }
      if (k >= 1) {
        unit.done = true;
        mesh.visible = false;
      }
    }
    unit.prev.copy(p);
  }
}
export function beginOperation(kind) {
  const spec = operations.find((o) => o.kind === kind);
  if (!spec || S.mode || S.paused || S.surge?.challenge) return false;
  const current = running(kind);
  if (current) {
    followOperation(current);
    return false;
  }
  const move = !S.operations.length && !S.invasion && !S.barrage;
  const root = new T.Group();
  root.name = spec.name;
  S.scene.add(root);
  const ev = {
    ...spec,
    root,
    time: 0,
    wave: 0,
    landed: 0,
    blocked: 0,
    recent: [],
    sparks: [],
    accents: [],
    convoy: [],
    units: [],
    flares: [],
    streaks: [],
    plumes: [],
    guardBursts: [],
    airPasses: 0,
    airPops: 0,
    glow: new Firelight(root, 124),
    light: new Ribbons(root, true, 1200),
    smoke: new Ribbons(root, false, 760),
  };
  const models = motorPool(ev);
  if (ev.air) prepareAir(ev, models);
  else {
    ev.blocks = shuffled(
      S.houses.filter((b) => b.style !== "beacon" && b.x > road(b.z) - 233),
    );
    ev.used = new Set();
    prepareLanding(ev, models);
  }
  S.operations.push(ev);
  if (ev.air) airFrame(ev);
  else landingFrame(ev, sweep);
  if (move && S.fly) followOperation(ev);
  S.shadows = true;
  return true;
}
export function endOperation(ev) {
  const index = S.operations.indexOf(ev);
  if (index < 0) return;
  if (S.rider?.ev === ev)
    leaveFlight(ev.air || ev.time < ev.duration || !ev.losses?.length);
  S.operations.splice(index, 1);
  if (ev.air) restTowers(ev);
  else {
    ev.finishBattle();
    if (S.roadObstacles)
      S.roadObstacles = S.roadObstacles.filter((o) => !ev.armor.includes(o));
  }
  S.stopFlybys?.(ev);
  clearLight(ev);
  ev.root.removeFromParent();
  const buffers = new Set(ev.stock.values());
  ev.root.traverse((o) => {
    if (o.material) buffers.add(o.material);
    if (o.geometry) buffers.add(o.geometry);
  });
  for (const b of buffers) b.dispose();
  S.shadows = true;
}
export function operationFrame() {
  if (S.paused || !S.operations.length) return;
  for (let i = S.operations.length - 1; i >= 0; i--) {
    const ev = S.operations[i];
    ev.time += S.dt;
    if (ev.time >= ev.duration) {
      endOperation(ev);
      continue;
    }
    ev.recent = ev.recent.filter((a) => ev.time - a.time < 1.52);
    if (ev.air) airFrame(ev);
    else landingFrame(ev, sweep);
    ev.accents = ev.accents.filter((q) => paintAccent(ev, q));
    if (ev.air) bursts(ev);
    ev.sparks = ev.sparks.filter((f) => {
      const t = (ev.time - f.begin) / f.life;
      if (t >= 1) return false;
      ev.glow.glow(
        f.p,
        (0.74 + Math.sqrt(t)) * f.size,
        (1 - t) ** 2 * 1.6,
        0.65,
      );
      return true;
    });
    if (ev.landed)
      U.exposureShift.value = Math.max(0.001, U.exposureShift.value);
    for (const l of U.embers.value)
      if (l.owner === ev && l.w > 0.001) {
        ev.glow.glow(l, 48, l.w * 1.42, 0.49);
        l.w *= Math.exp(-3.6 * S.dt);
      }
    const opacity = ease((ev.duration - ev.time) / 1.35);
    ev.paint.opacity = opacity;
    ev.paint.depthWrite = opacity >= 1;
    ev.paint.transparent = opacity < 1;
    ev.glow.flush();
    ev.light.flush();
    ev.smoke.flush();
  }
  if (S.operations.length) S.shadows = true;
}
