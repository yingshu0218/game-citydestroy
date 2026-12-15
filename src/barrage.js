import { contact } from "./intersection.js";
import { S, T, U, V, clamp, ground, rnd } from "./core.js";
import { Districts } from "./districts.js";
import { strike, cloud } from "./physics.js";
import {
  Firelight,
  clearLight,
  localLight,
  Ribbons,
  shellTail,
} from "./horizon.js";

// Sound leads the first brief streak. The player retains camera control.
export const quietLead = 3.25,
  interval = 3.98,
  rounds = 4,
  perRound = 20;
export const barrageDuration = quietLead + interval * (rounds - 1) + 4.62;

function streets() {
  const map = new Districts(),
    contacts = [];
  S.camera.updateMatrixWorld(true);
  const dir = S.camera.getWorldDirection(V());
  const view = S.cam
    .clone()
    .addScaledVector(dir, clamp(S.cam.y / Math.max(0.18, -dir.y), 100, 342));
  for (let wave = 0; wave < rounds; wave++) {
    const start = quietLead + interval * wave;
    let elapsed = 0;
    const gaps = Array.from(
      { length: perRound - 1 },
      (_, i) => rnd(0.05, 0.21) + (i % 5 === 4 ? 0.18 : 0),
    );
    const sum = gaps.reduce((a, b) => a + b, 0);
    for (let i = 0; i < perRound; i++) {
      const point = map.pick(i % 10 === 0 ? view : null, true);
      // Use the same scene curve for the moving accent and the contact.
      const source = V(1080 + wave * 38, 4, -390 + rnd(-315, 335));
      const end = V(point.x, ground(point.x, point.z), point.z);
      const bend = source.clone().lerp(end, 0.68);
      bend.y = rnd(480, 615);
      const arc = new T.QuadraticBezierCurve3(source, bend, end);
      contacts.push({
        ...point,
        when: start + elapsed,
        wave,
        from: wave * interval + elapsed * 0.73,
        arc,
        pos: source.clone(),
        progress: 0,
        done: false,
      });
      elapsed += (3.18 * (gaps[i] || 0)) / sum;
    }
  }
  return contacts;
}
function advanceCue(ev, cue) {
  if (cue.done || ev.time <= cue.from) return;
  // Keep the entire opening sound cue clear of even the tallest skyline.
  const k = clamp((ev.time - cue.from) / (cue.when + 0.84 - cue.from), 0, 1);
  // Sweep the short interval between frames along the authored curve.
  const next = cue.arc.getPoint(k);
  const hit = cue.progress > 0.48 || k > 0.48 ? contact(cue.pos, next) : null;
  cue.pos.copy(hit || next);
  cue.progress = k;
  if (hit || k >= 1) {
    cue.done = true;
    burst(ev, cue.pos.clone());
  } else if (k > 0.24) {
    ensureVisuals(ev);
    shellTail(ev.light, cue.pos, k, (t) => cue.arc.getPoint(t));
  }
}
function sound(ev) {
  const pos = V(S.cam.x + 1020, 4, S.cam.z - 425 + rnd(-226, 206));
  S.playSound?.(
    ev.wave % 2 ? "distant2" : "distant1",
    pos,
    ev.wave ? 0.87 : 1.08,
  );
  ev.wave++;
}
export function beginBarrage() {
  if (S.paused || S.mode || S.barrage) return false;
  const ev = (S.barrage = {
    time: 0,
    kind: "barrage",
    contacts: streets(),
    wave: 0,
    landed: 0,
    root: null,
    glow: null,
    recent: [],
  });

  sound(ev);
  return true;
}
export function overviewBarrage() {
  if (!S.barrage || S.mode) return;
  const narrow = S.camera.aspect < 1;
  S.fly(
    narrow ? V(455, 326, 76) : V(283, 223, 141),
    narrow ? -1.06 : -0.983,
    narrow ? -0.48 : -0.526,
  );
}
function ensureVisuals(ev) {
  if (!ev.root) {
    ev.root = new T.Group();
    ev.root.name = "敌军炮击";
    S.scene.add(ev.root);
    ev.glow = new Firelight(ev.root);
    ev.light = new Ribbons(ev.root, true, perRound * 2 * 12);
  }
}
function burst(ev, p) {
  ensureVisuals(ev);
  const r = rnd(13.9, 18.5);
  strike(p, r, 22, { raid: true, harbor: true, event: ev });
  localLight(p, ev);
  // All solid fragments originate in strike(). Only flame, smoke and
  // reflected light are drawn here.
  for (let i = 0; i < 3; i++) {
    const q = p.clone().add(V(rnd(-3.2, 3.2), i * 3.45 + 1, rnd(-3.2, 3.2)));
    cloud(q, 0, r * (1.24 - i * 0.16), 0.91 + i * 0.215, 9 + i * 0.5);
    cloud(q, 3, r * (1.03 + i * 0.37), rnd(4.5, 6.7), rnd(10.2, 17.2));
  }
  ev.recent.push({ p, time: ev.time });
  ev.landed++;
}
export function endBarrage() {
  const ev = S.barrage;
  if (!ev) return;
  S.barrage = null;
  if (ev.root) {
    ev.root.removeFromParent();
    ev.root.traverse((n) => {
      n.geometry?.dispose();
      n.material?.dispose();
    });
  }
  clearLight(ev);
  S.stopFlybys?.(ev);
}
export function barrageFrame() {
  const ev = S.barrage;
  if (!ev || S.paused) return;
  ev.time += S.dt;
  if (ev.wave < rounds && ev.time >= interval * ev.wave) sound(ev);
  for (const cue of ev.contacts) advanceCue(ev, cue);
  if (ev.root) {
    ev.light.flush();
    if (ev.landed)
      U.exposureShift.value = Math.max(0.001, U.exposureShift.value);
    for (const light of U.embers.value) {
      if (light.w < 0.001 || light.owner !== ev) continue;
      const k = clamp(light.w, 0, 1);
      ev.glow.glow(light, 64 + (1 - k) * 22, k * 1.58, 0.54);
      light.w *= Math.exp(-S.dt * 3.54);
    }
    ev.glow.flush();
    ev.recent = ev.recent.filter((t) => ev.time - t.time < 1.52);
  }
  if (ev.time >= barrageDuration) endBarrage();
}
