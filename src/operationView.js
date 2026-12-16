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
