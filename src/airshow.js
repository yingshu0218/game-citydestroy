import { S, T, V, PI, rnd, clamp } from "./core.js";
import { shuffled } from "./districts.js";

// Six cinematic cuts share one game-time clock. Staggered entries keep
// the outgoing group visible while the next one crosses the bay.
export const formations = [];
for (const heavy of [true, false]) {
  for (let wave = 0; wave < 3; wave++) {
    const start = heavy ? 11.2 + wave * 6.1 : 30.3 + wave * 4.7;
    const span = heavy ? 13.25 : 8.3;
    const count = heavy ? 3 : 5;
    const stagger = heavy ? 0.49 : 0.2;
    formations.push({
      heavy,
      wave,
      start,
      count,
      span,
      stagger,
      cut: start + (heavy ? 1.55 : 1.12),
      end: start + span + Math.ceil((count - 1) / 2) * stagger + 0.064,
    });
  }
}
export const followEnd =
  formations.at(-1).start + formations.at(-1).span - 0.65;
export const showEnd = Math.ceil(formations.at(-1).end + 0.5);
export function currentFormation(t) {
  let result = null;
  for (const f of formations) if (t >= f.cut) result = f;
  return result;
}
export function routes(focus) {
  const zones = shuffled([rnd(-86, 115), rnd(-399, -240), rnd(-674, -546)]);
  const first = zones.reduce((a, b) =>
    Math.abs(a - focus.z) < Math.abs(b - focus.z) ? a : b,
  );
  const order = [first, ...zones.filter((v) => v !== first)];
  const low = shuffled(order);
  const list = [];
  for (const formation of formations) {
    const { heavy, wave, count, start, stagger, span } = formation;
    const z = (heavy ? order : low)[wave];
    const bend = {
      x: rnd(-258, -192),
      slope: rnd(-0.29, 0.29),
      bow: (wave % 2 ? -1 : 1) * rnd(heavy ? 55 : 73, heavy ? 84 : 110),
      twist: rnd(-54, 54),
      reach: rnd(1490, 1610),
    };
    const level = heavy ? rnd(278, 310) : rnd(46, 59);
    for (let seat = 0; seat < count; seat++) {
      const row = Math.ceil(seat / 2),
        side = seat % 2 ? -1 : 1;
      list.push({
        ...bend,
        heavy,
        wave,
        seat,
        span,
        start: start + row * stagger + (seat % 2) * 0.064,
        z: z + row * side * (heavy ? 88 : 45),
        level: level + row * (heavy ? 12 : 6) + side * (heavy ? 5 : 3),
      });
    }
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
      (heavy ? 34 : 147) * u * u +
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
  if (S.rider) {
    const home = S.rider;
    S.rider = null;
    if (restore) S.fly?.(home.pos, home.yaw, home.pitch, true);
    return;
  }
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
  if (ev.time >= followEnd) return;
  leaveFlight();
  S.release();
  ev.follow = { pos: S.cam.clone(), yaw: S.yaw, pitch: S.pitch, active: false };
}
export function spectatorFrame() {
  if (S.rider && !S.mode) return S.rider.frame();
  const ev = S.invasion,
    home = ev?.follow;
  if (!home || S.mode) return;
  const t = ev.time + S.dt;
  const f = currentFormation(t);
  if (!f) return;
  if (t >= followEnd) return leaveFlight(true);
  if (!home.active) {
    home.pos.copy(S.cam);
    home.yaw = S.yaw;
    home.pitch = S.pitch;
    home.active = true;
  }
  const plane = ev.planes.find(
    (p) => p.wave === f.wave && p.heavy === f.heavy && p.seat === 0,
  );
  const k = (t - plane.start) / plane.span;
  const { pos, dir } = flightPose(plane, k),
    right = V().crossVectors(dir, UP).normalize();
  // The camera starts above the group, then eases into a closer view.
  const u = clamp((t - f.cut - 1.36) / (f.heavy ? 3.6 : 2.96), 0, 1);
  const fade = u * u * (3 - 2 * u);
  const narrow = clamp((1.1 - S.camera.aspect) * 1.6, 0, 1);
  const sign = f.wave === 1 ? 1 : -1;
  const wide = f.wave === 1 ? 1 : 1 - fade;
  const back =
    (f.heavy ? 60 + 212 * wide : 34 + 216 * wide) * (1 + narrow * 0.68);
  const side = f.heavy ? 62 - 46 * wide : 30 - 20 * wide;
  S.cam
    .copy(pos)
    .addScaledVector(dir, -back)
    .addScaledVector(right, sign * side);
  S.cam.y +=
    (f.heavy ? 56 + 102 * wide : 35 + 112 * wide) +
    narrow * (f.heavy ? 33 : 18);
  const aim = pos
    .clone()
    .addScaledVector(dir, f.heavy ? 6 - 40 * wide : 4 - 42 * wide);
  aim.y -= f.heavy ? 13 : 3;
  aim.sub(S.cam);
  S.yaw = Math.atan2(aim.x, -aim.z);
  S.pitch = Math.atan2(aim.y, Math.hypot(aim.x, aim.z));
  S.cameraDirty = true;
}
