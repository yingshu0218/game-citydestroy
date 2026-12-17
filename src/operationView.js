import { S, V, clamp, T, surfaceHeight } from "./core.js";
import { leaveFlight } from "./airshow.js";
const blend = (v) => T.MathUtils.smoothstep(v, 0, 1);
function face(eye, aim) {
  const delta = aim.clone().sub(eye);
  return [
    eye,
    Math.atan2(delta.x, -delta.z),
    Math.atan2(delta.y, Math.hypot(delta.z, delta.x)),
  ];
}
export function frameOperation(ev) {
  if (!ev || S.mode || !S.fly) return;
  const slim = clamp((1.25 - S.camera.aspect) * 1.36, 0, 1);
  const eye = ev.air
    ? V(643 + 455 * slim, 344 + slim * 112, 275)
    : V(403 + 355 * slim, 246 + slim * 109, 228);
  const aim = ev.air ? V(-43, 86, -181) : V(54, 10, -85);
  S.fly(...face(eye, aim));
}
// The lane between the vehicles gives a clear sightline under the palms.
function besideWreck(w, slim, arc = 0) {
  const side = w.team === "guard" ? 1 : -1;
  const delta = V(9.7 + slim * 5, 5.4 + slim * 2, 11 + slim * 5.5).multiply(
    V(side, 1, -side),
  );
  delta.applyAxisAngle(V(0, 1, 0), arc);
  return [w.pos.clone().add(delta), w.pos.clone().add(V(0, 2.55, 0))];
}
let lastIndex = -1,
  previousWreck;
export function inspectWreck() {
  const total = S.wrecks.length;
  if (!total || S.paused || S.surge?.challenge) return;
  lastIndex =
    S.wrecks.at(-1).mesh.uuid !== previousWreck || lastIndex <= 0
      ? total - 1
      : lastIndex - 1;
  previousWreck = S.wrecks.at(-1).mesh.uuid;
  const [eye, aim] = besideWreck(
    S.wrecks[lastIndex],
    clamp((1.1 - S.camera.aspect) * 1.54, 0, 1),
  );
  S.fly(...face(eye, aim));
}
function tracking(ev, t) {
  const slim = clamp((1.1 - S.camera.aspect) * 1.54, 0, 1);
  let aim, eye;
  if (ev.air) {
    const swarm = ev.kind === "swarm";
    const wave = clamp(
      Math.floor((t - (swarm ? 2.22 : 2.6)) / ev.interval),
      0,
      2,
    );
    const lead = ev.units[wave * ev.count];
    const k = clamp((t - lead.start) / lead.span, 0, 1);
    const p = lead.curve.getPointAt(k),
      hand = wave % 2 ? -1 : 1;
    if (swarm) {
      const far = blend((k - 0.43) / 0.35);
      const frame = p.clone().lerp(lead.curve.getPointAt(0.988), far * 0.27);
      eye = frame
        .clone()
        .add(
          V(
            82 + 151 * far + 68 * slim,
            29 + far * 111 + slim * 23,
            hand * (49 + far * 47),
          ),
        );
      eye.y = Math.max(eye.y, 260 * far);
      aim = frame.add(V(0, -3 - far * 37, hand * 5));
    } else {
      const far = blend((k - 0.33) / 0.18) * (1 - blend((k - 0.68) / 0.24));
      eye = p
        .clone()
        .add(
          V(
            59 + 78 * far + 56 * slim,
            19 + far * 56 + slim * 17,
            hand * (46 + far * 73),
          ),
        );
      aim = p.clone().add(V(-4 - 74 * far, -3 - 10 * far, 0));
    }
  } else {
    const boat = ev.units[0].mesh.position;
    const car = ev.convoy[0].pos;
    const dock = blend((t - 4.64) / 2.22),
      drive = blend((t - 8.65) / 3.1);
    const wide = blend((t - 13.36) / 3.25);
    aim = boat
      .clone()
      .add(V(-8 * dock, 1.86, 0))
      .lerp(car.clone().add(V(-37 * wide, 3 + 7 * wide, -12 * wide)), drive);
    eye = boat
      .clone()
      .add(
        V(36 - 37 * dock + slim * 16, 19 - 8 * dock + slim * 9, 37 + slim * 11),
      );
    eye.lerp(
      car
        .clone()
        .add(
          V(
            23 + 46 * wide + slim * 33,
            11 + 29 * wide + 12 * slim,
            22 + wide * 41,
          ),
        ),
      drive,
    );
    if (t > 11.35 && ev.guards[0].onRoad && S.defenseEnabled) {
      // Begin over the first tank. Cut to the reverse angle on the
      // third street as the next pair starts exchanging fire.
      const reverse = t >= 20.65;
      const unit = reverse ? ev.guards[5] : ev.convoy[0];
      const other = reverse ? ev.convoy[5] : ev.guards[0];
      const f = reverse ? 1 : blend((t - 11.35) / 2.12);
      const push = reverse ? blend((t - 20.65) / 6) : blend((t - 13.47) / 6.5);
      const v = other.pos.clone().sub(unit.pos);
      v.y = 0;
      v.normalize();
      const angle = reverse ? 1 : -1;
      const focus = unit.pos
        .clone()
        .addScaledVector(v, 11 - 7 * push + slim * 3)
        .add(V(0, 2.61, 0));
      const along = unit.pos
        .clone()
        .add(
          V(
            angle * (6 - push * 2),
            10.7 - 4.6 * push + 3 * slim,
            -angle * (19 - 5 * push + 8 * slim),
          ),
        );
      aim.lerp(focus, f);
      eye.lerp(along, f);
    }
    if (t >= 30 && ev.losses.length) {
      const last = ev.losses.at(-1);
      [eye, aim] = besideWreck(
        last,
        slim,
        0.33 - 0.66 * blend((t - 30) / 3.95),
      );
    }
  }
  eye.y = clamp(Math.max(eye.y, surfaceHeight(eye.x, eye.z) + 6), 5, 472);
  return face(eye, aim);
}
export function followOperation(ev) {
  if (!ev || S.mode || S.paused) return;
  if (S.rider?.ev === ev) return leaveFlight(true);
  const home = S.rider ||
    S.invasion?.follow || { pos: S.cam.clone(), yaw: S.yaw, pitch: S.pitch };
  leaveFlight();
  S.fly?.(S.cam.clone(), S.yaw, S.pitch, true);
  S.rider = {
    ev,
    pos: home.pos,
    yaw: home.yaw,
    pitch: home.pitch,
    frame() {
      const [eye, yaw, pitch] = tracking(ev, ev.time);
      S.cam.copy(eye);
      S.yaw = yaw;
      S.pitch = pitch;
      S.cameraDirty = true;
    },
  };
  S.rider.frame();
}
