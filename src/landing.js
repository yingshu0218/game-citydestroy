import { S, V, T, PI, mix, clamp, road, beachGaps, coast } from "./core.js";
import { oceanRing, waterHeight } from "./weather.js";
import { cloud } from "./physics.js";
import { roadDepth } from "./climate.js";
const smooth = (x) => T.MathUtils.smoothstep(x, 0, 1);
const dock = 39.5;
export function prepareLanding(ev, models) {
  for (const [index, z] of beachGaps.entries()) {
    const mesh = models.landing(),
      start = 1.45 * index;
    const ship = { mesh, index, z, start, spray: 0 };
    ev.units.push(ship);
    for (const seat of [0, 1]) {
      const car = models.rover();
      ev.convoy.push({
        mesh: car,
        ship,
        seat,
        next: 0,
        distance: 0,
        pos: car.position,
        size: V(4.4, 4.3, 8.6),
        lane: 10.34,
        pace: 0,
        onRoad: false,
      });
    }
  }
}
function navigate(ev, boat) {
  const { mesh, z, start } = boat;
  const t = ev.time - start;
  if (t < 0) return;
  const k = clamp(t / 6.55, 0, 1);
  const leave = smooth((t - 14.5) / 8);
  const pad = smooth((k - 0.8) / 0.2) * (1 - smooth(leave * 4));
  const x = road(z) + dock + 365 * (1 - k) ** 1.5 + 389 * leave;
  const y = waterHeight(x, z);
  const p = mesh.position;
  p.set(x, mix(y + 0.25, -0.07, pad), z);
  mesh.visible = true;
  const pitch = clamp(
    (waterHeight(x + 6, z) - waterHeight(x - 6, z)) * 0.056,
    -0.14,
    0.14,
  );
  const roll = clamp(
    (waterHeight(x, z - 4) - waterHeight(x, z + 4)) * 0.071,
    -0.18,
    0.18,
  );
  mesh.rotation.set((1 - pad) * roll, 0, (1 - pad) * pitch, "YXZ");
  const ramp = smooth((t - 6.54) / 0.98) * (1 - smooth((t - 13.05) / 0.96));
  mesh.door.rotation.z = mix(-1.36, 0.204, ramp);
  const wake = mesh.wake;
  wake.position.y = 0.16;
  wake.material.uniforms.wakeFade.value =
    (1 - pad) * (1 - smooth((ev.time - 24) / 1.9));
  wake.rotation.y = leave > 0 ? PI : 0;
  if (!boat.arrived && t >= 6.54) {
    boat.arrived = true;
    S.playSound?.("steel", p.clone(), 0.92, false, ev);
    S.playSound?.("breakwater", p.clone(), 0.87, false, ev);
  }
  if (!boat.started) {
    boat.started = true;
    S.playSound?.("plunge", p, 0.77, true, ev);
  }
  if (boat.spray < t && x > coast(z) + 14 && ev.time < 25) {
    const at = V(x - 8, y + 0.18, z);
    oceanRing(at, 11);
    boat.spray = t + 0.37;
    for (const s of [-1, 1])
      cloud(at.clone().add(V(0, 0, s * 6)), 2, 9.7, 1.12, 4.2);
  }
}
// One continuous track runs from each berth over the hinged ramp, around
// the corner and down the waterfront. Distances are measured along the
// vehicle animation so rain and traffic can slow the street section.
function path(car, d) {
  const { ship, seat } = car,
    z = ship.z;
  const front = d + 5 - seat * 10;
  if (front <= 13)
    return V(-front, 1.79, 0)
      .applyQuaternion(ship.mesh.quaternion)
      .add(ship.mesh.position);
  const x0 = road(z) + dock;
  if (front < 21.5)
    return V(x0 - front, mix(1.77, 0.17, (front - 13) / 8.5), z);
  const f = clamp((front - 21.5) / 12, 0, 1);
  const street =
    z - 8 * (1 - Math.cos(f * PI * 0.5)) - Math.max(0, front - 33.5);
  const x = mix(18, car.lane, Math.sin(f * PI * 0.5));
  return V(road(street) + x, 0.167 - 0.135 * smooth(f * 2), street);
}
function traffic(car) {
  const p = car.pos;
  let space = 30;
  const gap = (x, z, r) => {
    const dz = p.z - z;
    if (dz > 0 && Math.abs(x - road(z) - car.lane) < 3.16)
      space = Math.min(space, dz - r);
  };
  for (const c of S.traffic) if (!c.disabled) gap(S.carX(c), c.z, 2.36);
  for (const a of S.roadObstacles || [])
    if (a !== car) gap(a.pos.x, a.pos.z, Math.min(6, a.size.z * 0.5));
  const depth = clamp(roadDepth(p.x, p.z) / 0.3, 0, 1);
  const pace =
    16.2 * (1 - 0.19 * S.rain - 0.49 * depth) * smooth((space - 4.6) / 8);
  car.pace = mix(
    car.pace,
    pace,
    1 - Math.exp(-S.dt * (pace < car.pace ? 8 : 3)),
  );
  return Math.min(car.pace * S.dt, Math.max(0, space - 4.45));
}
function move(ev, car, sweep) {
  const { mesh, ship, seat, pos } = car;
  const age = ev.time - ship.start;
  if (age < 0) return;
  mesh.visible = true;
  const d = car.distance;
  if (age < 7.56) {
    pos.copy(path(car, 0));
    mesh.quaternion.copy(ship.mesh.quaternion);
    return;
  }
  const turn = d + 5 - seat * 10;
  car.onRoad = turn > 24;
  if (turn < 33.5) {
    car.pace = 7.85;
    car.distance += car.pace * S.dt;
  } else car.distance += traffic(car);
  // Both vehicles share the same centreline. Preserve one vehicle length
  // through the bend even when the leading vehicle has to stop just past it.
  if (seat === 1) {
    const front = ev.convoy[ship.index * 2];
    car.distance = Math.min(car.distance, front.distance);
  }
  pos.copy(path(car, car.distance));
  const dir = path(car, car.distance + 1.9)
    .sub(path(car, car.distance - 1.9))
    .normalize();
  mesh.rotation.set(0, Math.atan2(dir.z, -dir.x), -Math.asin(dir.y), "YXZ");
  if (!car.unloaded && turn >= 21.5) {
    car.unloaded = true;
    S.playSound?.("tyre", pos, 0.77, true, ev);
    if (!S.wet) cloud(pos, 1, 4, 0.71, 0.9);
  }
  if (
    car.onRoad &&
    S.wet > 0.1 &&
    (!car.spray || car.spray < age) &&
    car.pace > 3
  ) {
    car.spray = age + 0.34;
    cloud(pos, 2, 2.2, 0.45, 1.4);
  }
  if (car.next < 4 && age >= 12.1 + seat * 1.28 + car.next * 2.23) {
    car.next++;
    sweep(ev, car);
  }
}
export function landingFrame(ev, sweep) {
  for (const boat of ev.units) navigate(ev, boat);
  for (const car of ev.convoy) move(ev, car, sweep);
}
