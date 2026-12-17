import { S, V, PI, T, road, clamp, mix, landingSites } from "./core.js";
import { burn, keepDeck } from "./wreckage.js";
import { cloud, strike } from "./physics.js";
import { roadDepth } from "./climate.js";
import { localLight } from "./horizon.js";

// Independent, staged street scenes for the fictional waterfront. Combat
// beats use the event clock so pausing, slow motion and camera cuts agree.
export function vehicle(models, ship, seat, defender) {
  const tank = seat === 0;
  const parts = models.armor(defender, tank);
  return {
    ...parts,
    ship,
    seat,
    tank,
    team: defender ? "guard" : "landing",
    hp: tank ? 3 : 2,
    pos: parts.mesh.position,
    size: V(tank ? 4.92 : 4.42, 4.18, 8.85),
    next: 0,
    pace: 0,
    onRoad: false,
    distance: 0,
    age: 0,
    recoil: 0,
    smoke: 0,
    lane: defender ? -7.02 : 10.34,
  };
}
function prepareGuard(ev, unit) {
  const { pos, ship, seat, lane } = unit;
  // Leave room for existing vehicles and for wrecks from previous events.
  let z = ship.z - 139 - seat * 19;
  for (let i = 0; i < 76; i++, z -= 3.2) {
    const busy = S.traffic.some(
      (c) => !c.disabled && Math.abs(c.x - lane) < 3.1 && Math.abs(c.z - z) < 9,
    );
    if (busy) continue;
    if (
      S.wrecks.some(
        (w) =>
          Math.abs(w.pos.z - z) < 11 &&
          Math.abs(w.pos.x - road(z) - lane) < 5.4,
      )
    )
      continue;
    if (
      ev.guards.some(
        (a) => a !== unit && a.onRoad && Math.abs(a.pos.z - z) < 14,
      )
    )
      continue;
    break;
  }
  pos.set(road(z) + lane, 0.038, z);
  unit.mesh.visible = unit.onRoad = true;
  unit.mesh.rotation.y = PI * 0.5 + Math.atan(0.00102 * (z + 58));
}
function advanceGuard(ev, unit, age) {
  if (unit.wreck || age < 2.15) return;
  if (!unit.mesh.visible) {
    if (!S.defenseEnabled) return;
    prepareGuard(ev, unit);
  }
  const { mesh, pos, ship, lane, seat } = unit;
  let room = ship.z - 73 - seat * 16 - pos.z;
  for (const a of S.roadObstacles || []) {
    if (
      a === unit ||
      a.pos.z <= pos.z ||
      Math.abs(a.pos.x - road(a.pos.z) - lane) > 3.3
    )
      continue;
    room = Math.min(room, a.pos.z - pos.z - 11.3);
  }
  for (const car of S.traffic) {
    if (!car.disabled && Math.abs(car.x - lane) < 3.04 && car.z > pos.z)
      room = Math.min(room, car.z - pos.z - 8);
  }
  const wet = clamp(roadDepth(pos.x, pos.z) / 0.29, 0, 1);
  const speed = S.defenseEnabled
    ? 12 *
      (1 - 0.47 * wet - 0.18 * S.rain) *
      T.MathUtils.smoothstep(room, 0, 11)
    : 0;
  unit.pace = mix(unit.pace, speed, 1 - Math.exp(-4.4 * S.dt));
  pos.z += clamp(unit.pace * S.dt, 0, Math.max(0, room));
  pos.x = road(pos.z) + lane;
  mesh.rotation.y = PI * 0.5 + Math.atan(0.00102 * (pos.z + 58));
  if (wet > 0.28 && unit.pace > 2 && ev.time > (unit.wash || 0)) {
    cloud(pos, 2, 2.6, 0.46, 1.46);
    unit.wash = ev.time + 0.32;
  }
}
function hit(ev, unit, damage, submerged = false) {
  if (unit.wreck || !unit.mesh.visible) return;
  unit.hp = Math.max(0, unit.hp - damage);
  const p = unit.pos.clone().add(V(0, 1.76, 0));
  if (unit.hp > 0) {
    unit.scorch = ev.time;
    cloud(p, 0, 3.7, 0.3, 1.5);
    cloud(p, 3, 3.39, 1, 3.22);
    S.playSound?.("metal", p, 0.89, false, ev);
    return;
  }
  const wreck = burn(unit);
  ev.losses.push(wreck);
  ev.recent.push({ p, time: ev.time });
  if (submerged) {
    wreck.heat = 0;
    S.playSound?.("plunge", p, 0.88, false, ev);
    return;
  }
  localLight(p, ev);
  ev.sparks.push({ p, size: 24, begin: ev.time, life: 0.47 });
  // Destruction settles the same model. A secondary effect can shake
  // street props, but must not recursively cause more vehicle deaths.
  strike(p, 7.4, 11, { raid: true, event: ev, burningVehicle: true });
  cloud(p, 0, 12, 0.89, 6.2);
  cloud(p, 3, 12, 4, 8.4);
  S.playSound?.("steel", p, 1, false, ev);
}
function blast(ev, point, r, power, opt) {
  for (const car of ev.armor) {
    if (!car.mesh.visible || car.wreck) continue;
    const local = point
      .clone()
      .sub(car.pos)
      .applyQuaternion(car.mesh.quaternion.clone().invert());
    const y = opt.column ? 0 : Math.max(0, Math.abs(local.y - 1.69) - 1.8);
    const d = Math.hypot(
      Math.max(0, Math.abs(local.x) - 4.36),
      y,
      Math.max(0, Math.abs(local.z) - 2.31),
    );
    if (d >= r) continue;
    hit(
      ev,
      car,
      Math.min(3, Math.max(1, Math.round((power / 8) * (1 - d / r)))),
    );
  }
}
function pose(ev, car, other) {
  if (!car.mesh.visible || car.wreck) return;
  const { mesh, gun, pivot } = car;
  const enabled =
    S.defenseEnabled && other.mesh.visible && !other.wreck && car.onRoad;
  let angle = 0;
  if (enabled) {
    const v = other.pos.clone().sub(car.pos);
    angle = Math.atan2(v.z, -v.x) - mesh.rotation.y;
  }
  const delta =
    T.MathUtils.euclideanModulo(angle - pivot.rotation.y + PI, 2 * PI) - PI;
  pivot.rotation.y += delta * (1 - Math.exp(-S.dt * 6));
  car.recoil *= Math.exp(-S.dt * 9);
  gun.position.x = 0.51 * car.recoil;
  gun.rotation.z = -0.026 * car.recoil;
  if (car.hp < (car.tank ? 3 : 2) && ev.time >= car.smoke) {
    cloud(
      V(1.8, 2.12, 0.55).applyQuaternion(mesh.quaternion).add(car.pos),
      3,
      2.56,
      1.41,
      2.73,
    );
    car.smoke = ev.time + 0.33;
  }
}
function paint(ev, from, to) {
  if (!S.defenseEnabled || from.wreck || to.wreck || !from.onRoad || !to.onRoad)
    return;
  const p = from.tip.getWorldPosition(V());
  const q = to.pos.clone().add(V(0, to.tank ? 2.06 : 2.23, 0));
  const guard = from.team === "guard";
  ev.flying.push({
    p,
    q,
    to,
    guard,
    tank: from.tank,
    born: ev.time,
    span: from.tank ? 0.37 : 0.26,
  });
  ev.shots[from.team]++;
  from.recoil = 1;
  ev.sparks.push({ p, size: from.tank ? 10 : 6, begin: ev.time, life: 0.18 });
  cloud(p, 1, 3.8, 0.78, 2.84);
  S.playSound?.(from.tank ? "streetBoom" : "streetBurst", p, 0.92, false, ev);
}
function trace(ev, clip) {
  const { p, q, guard, tank, born, span, to } = clip;
  const t = (ev.time - born) / span;
  if (t >= 1) {
    ev.sparks.push({ p: q, size: 8, begin: ev.time, life: 0.16 });
    if (!to.wreck && to.pos.distanceTo(q) < 6) hit(ev, to, 1);
    else cloud(q, 1, 2.8, 0.53, 1.32);
    return false;
  }
  const a = p.clone().lerp(q, t),
    b = p.clone().lerp(q, Math.max(0, t - (tank ? 0.215 : 0.14)));
  const width =
    clamp(a.distanceTo(S.cam) * 0.00139, 0.076, 0.46) * (tank ? 1.35 : 1);
  ev.light.segment(
    a,
    b,
    width * 3.1,
    width,
    guard ? [0.27, 0.76, 1] : [1, 0.36, 0.072],
    0.58,
    0,
  );
  ev.light.segment(
    a,
    b,
    width,
    width * 0.47,
    guard ? [0.82, 0.95, 1] : [1, 0.86, 0.53],
    1,
    0.44,
  );
  ev.glow.glow(a, tank ? 4 : 2.4, 0.91, 0.17);
  return true;
}
export function prepareBattle(ev, models) {
  ev.guards = ev.convoy.map((c) => vehicle(models, c.ship, c.seat, true));
  ev.armor = ev.convoy.concat(ev.guards);
  ev.flying = [];
  ev.losses = [];
  ev.shots = { landing: 0, guard: 0 };
  ev.duels = ev.convoy.map((a, i) => {
    const blue = ev.guards[i];
    const first =
      (a.ship.index +
        a.seat +
        Number(a.ship.z !== landingSites[a.ship.index][0])) %
        2 ===
      0;
    const actors = first ? [blue, a] : [a, blue];
    const start =
      a.ship.start +
      13.26 +
      a.seat * 1.56 +
      a.ship.index * (a.seat ? 2.11 : 1.15);
    return {
      actors,
      start,
      next: 0,
      interval: a.tank ? 1.42 : 1.91,
      ship: a.ship,
    };
  });
  ev.submerge = (unit) => hit(ev, unit, unit.hp, true);
  ev.blast = (p, r, power, opt) => blast(ev, p, r, power, opt);
  ev.finishBattle = () => {
    for (const boat of ev.units) keepDeck(boat);
    ev.flying.length = 0;
    if (S.groundBattle === ev) S.groundBattle = null;
  };
  S.groundBattle = ev;
}
export function battleFrame(ev) {
  for (const guard of ev.guards)
    advanceGuard(ev, guard, ev.time - guard.ship.start);
  // The two surviving crews on each block may no longer have their
  // original scene partners. Link their turrets before the last exchange.
  for (const ship of ev.units) {
    if (ship.encore || ev.time < ship.start + 15) continue;
    const i = 2 * ship.index;
    const first = ev.duels[i],
      second = ev.duels[i + 1];
    const a = first.actors.filter((c) => !c.wreck && c.onRoad),
      b = second.actors.filter((c) => !c.wreck && c.onRoad);
    if (
      a.length !== 1 ||
      b.length !== 1 ||
      a[0].team === b[0].team ||
      !first.actors.some((c) => c.wreck) ||
      !second.actors.some((c) => c.wreck)
    )
      continue;
    const actors = [a[0], b[0]];
    ev.duels.push({
      actors,
      start: ev.time + 1.28,
      next: 0,
      interval: 1.35,
      ship,
    });
    first.done = second.done = ship.encore = true;
  }
  for (const d of ev.duels) {
    if (d.done) continue;
    const [a, b] = d.actors;
    pose(ev, a, b);
    pose(ev, b, a);
    if (
      !S.defenseEnabled ||
      a.wreck ||
      b.wreck ||
      !a.onRoad ||
      !b.onRoad ||
      ev.time < d.start ||
      ev.time > 30
    )
      continue;
    if (ev.time >= d.start + d.next * d.interval) {
      const k = d.next % 2;
      paint(ev, d.actors[k], d.actors[1 - k]);
      d.next++;
      d.start = Math.max(d.start, ev.time - (d.next - 1) * d.interval - 0.16);
    }
  }
  ev.flying = ev.flying.filter((q) => trace(ev, q));
}
