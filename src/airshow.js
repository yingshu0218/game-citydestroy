import { S, T, V, PI, rnd, clamp } from "./core.js";
import { shuffled } from "./districts.js";

// Choreograph long continuous passes over the fictional skyline. Pairs
// share the broad curve of their turn, with a stagger and a small offset.
export function routes(focus) {
  const zones = shuffled([rnd(-86, 137), rnd(-399, -240), rnd(-711, -572)]);
  const first = zones.reduce((a, b) =>
    Math.abs(a - focus.z) < Math.abs(b - focus.z) ? a : b,
  );
  const order = [first, ...zones.filter((v) => v !== first)];
  const list = [];
  const bend = (z, i, heavy) => ({
    z,
    x: rnd(-265, -186),
    slope: rnd(-0.36, 0.36),
    bow: (i % 2 ? -1 : 1) * rnd(heavy ? 34 : 73, heavy ? 67 : 110),
    twist: rnd(-64, 64),
    reach: rnd(1440, 1610),
    level: rnd(heavy ? 94 : 51, heavy ? 124 : 72),
  });
  for (let i = 0; i < 3; i++) {
    list.push({
      ...bend(order[i], i, true),
      heavy: true,
      span: 10.72 + 0.06 * i,
      start: 11.2 + i * 0.38,
    });
  }
  for (const [i, z] of shuffled(order).entries()) {
    const pair = bend(z, i, false);
    for (let j = 0; j < 2; j++)
      list.push({
        ...pair,
        z: z + (j ? 1 : -1) * rnd(24, 44),
        level: pair.level + j * 16,
        heavy: false,
        start: 17.45 + i * 2.35 + j * 0.21,
        span: 7.46 + j * 0.14,
      });
  }
  return list;
}
// Compute a smooth upper envelope once. The camera never sees the aircraft
// jump from one rooftop height to another or dive into a new hole.
export function flightCurve(route) {
  const { x, z, slope, reach, bow, twist, level, heavy } = route;
  const count = 140,
    sample = reach / count;
  const path = [],
    heights = [];
  const clearance = heavy ? 43 : 32;
  for (let i = 0; i <= count; i++) {
    const u = (2 * i) / count - 1;
    const point = V(
      x - u * reach * 0.5,
      0,
      z +
        slope * u * reach * 0.5 +
        bow * (1 - Math.cos(u * PI * 1.21)) +
        twist * Math.sin(PI * u),
    );
    let h =
      level +
      (heavy ? 95 : 147) * u * u +
      (heavy ? 7 : 13) * Math.sin(PI * (u + 0.3));
    for (const b of S.houses) {
      if (
        !b.top ||
        Math.abs(b.x - point.x) > b.w * 0.5 + (heavy ? 43 : 26) ||
        Math.abs(b.z - point.z) > b.d * 0.5 + (heavy ? 44 : 26)
      )
        continue;
      h = Math.max(h, b.top + clearance + (b.villa ? 4 : 9));
    }
    path.push(point);
    heights.push(h);
  }
  const limit = (heavy ? 0.18 : 0.265) * sample;
  for (let i = 1; i <= count; i++)
    heights[i] = Math.max(heights[i], heights[i - 1] - limit);
  for (let i = count - 1; i >= 0; i--)
    heights[i] = Math.max(heights[i], heights[i + 1] - limit);
  for (let i = 0; i <= count; i++) {
    let total = 0,
      sum = 0;
    for (let j = -11; j <= 11; j++) {
      const w = 1 + Math.cos((j * PI) / 12);
      total += w;
      sum += heights[clamp(i + j, 0, count)] * w;
    }
    path[i].y = sum / total;
  }
  const curve = new T.CatmullRomCurve3(path, false, "centripetal");
  curve.arcLengthDivisions = 480;
  curve.updateArcLengths();
  return curve;
}
const UP = V(0, 1, 0);
export function flightPose(plane, k) {
  const { curve, heavy, span } = plane;
  const at = (t) => {
    t = clamp(t, 0, 1);
    if (!plane.escapingAt || t <= plane.escapingAt) return curve.getPointAt(t);
    // Keep the entry tangent, then bank away into the haze over the bay.
    if (!plane.exit) {
      const start = curve.getPointAt(plane.escapingAt);
      const side = plane.index % 4 === 0 ? 1 : -1;
      const next = start
        .clone()
        .addScaledVector(
          curve.getTangentAt(plane.escapingAt),
          (curve.getLength() * (1 - plane.escapingAt)) / 3,
        );
      plane.exit = new T.CubicBezierCurve3(
        start,
        next,
        start.clone().add(V(34, 107, side * 527)),
        start.clone().add(V(810, heavy ? 209 : 296, side * 591)),
      );
    }
    return plane.exit.getPoint((t - plane.escapingAt) / (1 - plane.escapingAt));
  };
  const pos = at(k);
  const direction = (t) => {
    // At either end keep a full tangent sample. Clamping both points to
    // the same endpoint would drop the bank angle in a single frame.
    const u = clamp(t, 0.009, 0.991);
    return at(u + 0.009)
      .sub(at(u - 0.009))
      .normalize();
  };
  const dir = direction(k);
  const right = V().crossVectors(dir, UP).normalize();
  // Slightly anticipate the turn, then progressively level the wing.
  const turn = direction(k + 0.64 / span)
    .sub(direction(k - 0.38 / span))
    .dot(right);
  const max = heavy ? 0.345 : 0.73;
  let roll = max * Math.tanh(turn * (heavy ? 4.7 : 3.65));
  // A brief wing dip, followed by a damped recovery. The spectator
  // camera stays level and the aircraft keeps its original animation.
  if (plane.shudder) {
    const t = (k - plane.shudder.at) * span;
    if (t >= 0 && t < 1.38) {
      const f = t / 1.38;
      roll +=
        plane.shudder.side *
        (heavy ? 0.29 : 0.48) *
        Math.sin(f * 2 * Math.PI) *
        Math.sin(Math.PI * f) ** 0.55 *
        (1 - f);
    }
  }
  const up = V()
    .crossVectors(right, dir)
    .multiplyScalar(Math.cos(roll))
    .addScaledVector(right, Math.sin(roll))
    .normalize();
  const rear = dir.clone().negate(),
    across = V().crossVectors(rear, up).normalize();
  const q = new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(rear, up, across),
  );
  return { pos, dir, q, roll };
}

// A spectator camera, never part of the aircraft animation. Manual input
// releases it immediately. Exiting with G returns to the saved viewpoint.
export function leaveFlight(restore = false) {
  const ev = S.invasion,
    home = ev?.follow;
  if (!home) return;
  ev.follow = null;
  if (restore && home.active) S.fly(home.pos, home.yaw, home.pitch, true);
}
export function followFlight() {
  const ev = S.invasion;
  if (!ev || S.mode || S.paused) return;
  if (ev.follow) return leaveFlight(true);
  if (ev.time > 29.3) return;
  S.release();
  ev.follow = { pos: S.cam.clone(), yaw: S.yaw, pitch: S.pitch, active: false };
}
export function spectatorFrame() {
  const ev = S.invasion,
    home = ev?.follow;
  if (!home || S.mode) return;
  const t = ev.time + S.dt;
  if (t < 12.62) return;
  if (t > 29.33) return leaveFlight(true);
  if (!home.active) {
    home.pos.copy(S.cam);
    home.yaw = S.yaw;
    home.pitch = S.pitch;
    home.active = true;
  }
  const i = t < 20.02 ? 0 : t < 22.49 ? 3 : t < 24.99 ? 5 : 7;
  const plane = ev.planes[i],
    k = (t - plane.start) / plane.span;
  const { pos, dir } = flightPose(plane, k),
    right = V().crossVectors(dir, UP).normalize();
  const back = plane.heavy ? 24 + 64 * (k - 0.5) : 32;
  const lateral = plane.heavy ? 63 : 36;
  S.cam
    .copy(pos)
    .addScaledVector(dir, -back)
    .addScaledVector(right, (i === 5 ? 1 : -1) * lateral);
  S.cam.y += plane.heavy ? 28 : 20;
  const aim = pos
    .clone()
    .addScaledVector(dir, plane.heavy ? 8 : 5)
    .sub(S.cam);
  S.yaw = Math.atan2(aim.x, -aim.z);
  S.pitch = Math.atan2(aim.y, Math.hypot(aim.x, aim.z));
  S.cameraDirty = true;
}
