import { T, V, S, Batch, clamp, road } from "./core.js";
import { emplacement } from "./coastalArt.js";
import { cloud } from "./physics.js";

export const guardSites = [30, -83, -210, -352, -467, -574];
export function setupWardens() {
  S.defenseEnabled = true;
  S.wardens = [];
  const base = new Batch();
  for (const [index, z] of guardSites.entries()) {
    const x = road(z) + 21.5,
      a = Math.atan(0.00102 * (z + 58));
    const group = new T.Group();
    group.position.set(x, 0, z);
    group.rotation.y = a;
    group.name = "海岸守军 " + (index + 1);
    S.scene.add(group);
    const { arc, rig } = emplacement(base.base(x, 0, z, a), group, index);
    group.updateMatrixWorld(true);
    S.wardens.push({
      group,
      arc: group.localToWorld(arc),
      rig,
      pulse: rig.tip.getWorldPosition(V()),
    });
  }
  restTowers();
  base.mesh(S.plain);
  S.absorbGuard = (center, r, take) => {
    for (const w of S.wardens)
      if (w.group.visible && w.group.position.distanceTo(center) < r) {
        w.group.visible = false;
        w.group.updateMatrixWorld(true);
        w.group.traverse((src) => {
          if (!src.isMesh) return;
          const mesh = new T.Mesh(src.geometry.clone(), src.material);
          src.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
          S.scene.add(mesh);
          take(mesh, "守军");
        });
      }
  };
}
const restAngle = 0.21;
export function restTowers(owner) {
  for (const w of S.wardens) {
    if (owner && w.pose?.owner !== owner) continue;
    w.pose = null;
    w.rig.pivot.rotation.y = w.rig.spin.rotation.x = 0;
    w.rig.tilt.rotation.z = restAngle;
    w.rig.tip.getWorldPosition(w.pulse);
  }
}
export function resetWardens() {
  restTowers();
  S.defenseEnabled = true;
  for (const w of S.wardens) w.group.visible = true;
}
export function changeDefense() {
  if (S.invasion || S.operations.some((ev) => ev.air))
    S.defenseEnabled = !S.defenseEnabled;
}

// Streaks are independent animation clips with their own immutable line
// segments in scene coordinates. The renderer holds no moving subjects.
export function straightStreak(origin, end, start, life) {
  const from = origin.clone(),
    to = end.clone();
  return { start, life, at: (t) => from.clone().lerp(to, clamp(t, 0, 1)) };
}
const amber = [1, 0.51, 0.18],
  hot = [1, 0.93, 0.69];
// Turn between the animation's painted keyframes. Every cutaway has a
// fixed scene position, shared by the visible pose and the flash.
function poseAt(w, paint, time, owner) {
  if (w.pose?.paint === paint) return;
  const { pivot, tilt } = w.rig;
  const local = w.group.worldToLocal(paint.clone()).sub(pivot.position);
  local.y -= tilt.position.y;
  const yaw = -Math.atan2(local.z, local.x);
  w.pose = {
    owner,
    paint,
    time,
    from: pivot.rotation.y,
    up: tilt.rotation.z,
    turn:
      T.MathUtils.euclideanModulo(
        yaw - pivot.rotation.y + Math.PI,
        2 * Math.PI,
      ) - Math.PI,
    pitch: Math.atan2(local.y, Math.hypot(local.x, local.z) - tilt.position.x),
  };
}
function animatePose(w, t) {
  const p = w.pose;
  if (!p || !w.group.visible) return;
  const k = clamp((t - p.time) / 0.16, 0, 1);
  const f = k * k * (3 - 2 * k);
  w.rig.pivot.rotation.y = p.from + p.turn * f;
  w.rig.tilt.rotation.z = p.up + (p.pitch - p.up) * f;
  w.rig.tip.getWorldPosition(w.pulse);
  if (k < 1 && w.pulse.distanceToSquared(S.cam) < 160 * 160) S.shadows = true;
}
function volley(ev, w, paint, id, flash, air = false) {
  poseAt(w, paint, ev.time, ev);
  const time = Math.max(w.pose.time + 0.16, ev.time);
  // Only one visible burst per tower. An earlier burst's airborne strokes
  // live on their own timeline even after the next keyframe starts.
  const old = ev.flares.findIndex((f) => f.w === w);
  if (old !== -1) ev.flares.splice(old, 1);
  ev.flares.push({ w, time, paint, id, air, next: 0, flash });
}
const burstLength = 0.32,
  strokes = 16;
function drawBurst(ev, clip) {
  const { w, time, paint, id, air } = clip;
  const t = ev.time - time;
  if (!w.group.visible || !S.defenseEnabled || w.pose?.paint !== paint)
    return false;
  if (t < 0) return true;
  const p = w.pulse;
  if (!clip.next) {
    ev.lastStation = w;
    if (air) ev.airUntil = ev.time + 1.05;
    S.playSound?.("salvo", p.clone(), air ? 0.91 : 0.84, false, ev);
    clip.flash(ev, p, 5.4, 0xffc879, 0.094);
  }
  while (clip.next < strokes && (clip.next * burstLength) / strokes <= t) {
    const i = clip.next++,
      seed = id * 2.7 + i * 19.4;
    const missed = i % 5 !== 0;
    const mark = paint.clone();
    if (missed) {
      const size = (air ? 9 : 16) * (1 + 0.49 * Math.sin(seed));
      mark.addScaledVector(
        V(Math.cos(seed * 0.97), Math.sin(seed * 1.41), Math.cos(seed * 2.37)),
        size,
      );
    }
    // Extend the animation beyond the painted accent, preserving the
    // original line and timing. No further scene events are emitted.
    const extra = missed ? 1.74 + 0.23 * Math.sin(seed * 0.63) : 1;
    const end = p.clone().lerp(mark, extra);
    const start = time + (i * burstLength) / strokes;
    const pass = air ? 0.405 : 0.52;
    ev.streaks.push({
      ...straightStreak(p, end, start, pass * extra),
      pass,
      missed,
      air,
      bright: i % 3 === 0,
    });
  }
  const weight = clamp((burstLength + 0.08 - t) / 0.08, 0, 1);
  const pulse = weight * (0.36 + 0.64 * Math.cos(t * 71) ** 4);
  w.rig.spin.rotation.x += S.dt * weight * 34;
  ev.glow.glow(
    p,
    clamp(p.distanceTo(S.cam) * 0.07, 4.3, 23) * (0.8 + 0.4 * pulse),
    1.05 * pulse,
    0.62,
  );
  if (!clip.smoked && t > 0.12) {
    cloud(p, 1, 1.84, 0.61, 1.81);
    clip.smoked = true;
  }
  return t < burstLength + 0.08;
}
function plume(ev, w, mark, id, flash, life) {
  const bend = w.arc.clone().lerp(mark, 0.45);
  bend.y += 60;
  bend.z += 39 * Math.sin(id * 4.77);
  ev.plumes.push({
    path: new T.QuadraticBezierCurve3(w.arc.clone(), bend, mark.clone()),
    start: ev.time,
    seed: id,
    duration: Math.max(0.15, life),
  });
  flash(ev, w.arc, 24, 0xffd69a, 0.24);
  cloud(w.arc, 1, 6.6, 1.64, 4.2);
  cloud(w.arc.clone().add(V(-1, -3, 0)), 1, 7.1, 1.39, 2.7);
  S.playSound?.("launch", w.arc, 0.61, false, ev);
}
// The fictional encounter is staged in the seaward portion of each
// animation. Its outcome is assigned by the scene's beat sheet.
export function guardCue(ev, obj, k, finish, now, flash, life) {
  if (obj.answered || k < 0) return false;
  const air = !!obj.mesh,
    id = air ? obj.index : obj.i;
  if (!air && id % 3 !== ev.guardBeat) return false;
  const w =
    S.wardens[(air ? id * 5 + 1 : Math.floor(id / 3)) % S.wardens.length];
  if (!S.defenseEnabled || !w.group.visible) {
    if (k >= 1) obj.answered = true;
    return false;
  }
  if (!obj.reply) {
    // Missed the beginning of this clip while the guard was turned off.
    if (k > 0.32) {
      obj.answered = true;
      return false;
    }
    obj.reply = { mark: finish.clone(), index: 0 };
    ev.replies++;
    poseAt(w, obj.reply.mark, ev.time, ev);
    plume(ev, w, finish, id, flash, life * (1 - k));
    if (air) ev.firstAirReply ??= now.clone();
    else ev.firstSeaReply ??= now.clone();
  }
  const cue = obj.reply;
  if (k >= 0.16 + cue.index * 0.35 && cue.index < 2) {
    volley(ev, w, cue.mark, id + cue.index * 7, flash, air);
    cue.index++;
  }
  if (k < 1) return false;
  obj.answered = true;
  if (air && !ev.departures.has(id)) {
    const near = now.clone().add(V(4, 8, -11));
    cloud(near, 3, 7.3, 1.48, 1.72);
    flash(ev, near, 17, 0xffbb75, 0.12);
    return false;
  }
  flash(ev, now, air ? 57 : 68, 0xffc674, 0.43);
  S.playSound?.(air ? "airCrack" : "impact", now, air ? 0.91 : 0.51, false, ev);
  ev.guardBursts.push({ at: now.clone(), time: ev.time });
  return true;
}
// Authored cutaways along the aircraft animation. A close pass can
// interrupt a scheduled action, but it never removes an aircraft.
const bomberCues = [0.284, 0.421, 0.552, 0.676];
const fighterCues = [0.314, 0.447, 0.586, 0.729];
export function playAirScene(ev, plane, k, flash) {
  if (plane.escapingAt) return;
  const { heavy, index, span } = plane;
  const beats = heavy ? bomberCues : fighterCues;
  for (let j = 0; j < beats.length; j++) {
    const beat = beats[j] + (index % 3) * 0.008;
    const clock = (k - beat) * span;
    if (clock < -0.58 || clock > 0.21) continue;
    const bit = 1 << j;
    if (!(plane.played & bit)) {
      plane.played |= bit;
      const w = S.wardens[(2 * index + 3 * j + 1) % S.wardens.length];
      if (!S.defenseEnabled || !w.group.visible || clock > -0.3) continue;
      const side = (index + j) % 2 ? 1 : -1;
      const mark = plane.curve
        .getPointAt(beat)
        .add(V(j % 2 ? -8 : 7, j % 2 ? 7 : -6, side * (heavy ? 19 : 11)));
      plane.airClip = { mark, w, j, side };
      ev.airPasses++;
      volley(ev, w, mark, index * 5 + j, flash, true);
    }
    const clip = plane.airClip;
    if (!clip || clip.j !== j || clock < 0) continue;
    plane.airClip = null;
    if (!S.defenseEnabled || !clip.w.group.visible) continue;
    const { mark, side } = clip;
    ev.airPops++;
    ev.airUntil = ev.time + 0.64;
    flash(ev, mark, heavy ? 25 : 19, 0xffc477, 0.205);
    ev.guardBursts.push({ at: mark.clone(), time: ev.time, air: true });
    for (let i = 0; i < 5; i++) {
      const d = (i + 1) * 2.399 + index;
      const p = mark
        .clone()
        .add(V(Math.cos(d) * 3, Math.sin(d) * 2.9, Math.sin(d * 0.7) * 3.3));
      const size = (heavy ? 11 : 8) + 2 * (i % 3);
      cloud(p, 3, size, 1.08 + i * 0.18, 3.8);
    }
    if (j === 1) {
      plane.shudder = { at: k, side };
      plane.skipOne = true;
    }
    S.playSound?.("airCrack", mark, j === 1 ? 0.96 : 0.74, false, ev);
    if (j === 1 && index % 2 === 1)
      S.playSound?.("slip", plane.mesh.position, 0.69, true, ev);
  }
}
export function bursts(ev) {
  if (S.defenseEnabled)
    for (const w of S.wardens)
      if (w.pose?.owner === ev) animatePose(w, ev.time);
  ev.flares = ev.flares.filter((q) => drawBurst(ev, q));
  for (const q of ev.streaks) {
    const t = (ev.time - q.start) / q.life;
    if (t <= 0 || t >= 1) continue;
    const a = q.at(t - (0.046 * q.pass) / q.life),
      b = q.at(t);
    const width = clamp(b.distanceTo(S.cam) * 0.00116, 0.067, 1.18);
    const fade =
      clamp((1 - t) / (q.missed ? 0.29 : 0.075), 0, 1) * (q.bright ? 1 : 0.74);
    ev.light.segment(
      a,
      b,
      width * 2.82,
      width * 1.6,
      [1, 0.23, 0.035],
      0.012 * fade,
      0.25 * fade,
    );
    ev.light.segment(a, b, width, width * 0.71, amber, 0.22 * fade, fade);
    ev.light.segment(a, b, width * 0.38, width * 0.36, hot, 0.55 * fade, fade);
  }
  ev.streaks = ev.streaks.filter((q) => ev.time - q.start < q.life);
  for (const puff of ev.plumes) {
    const age = ev.time - puff.start,
      f = clamp(age / puff.duration, 0, 1);
    const fade = clamp(1 - (age - puff.duration) / 1.44, 0, 1);
    if (fade <= 0) continue;
    const nose = puff.path.getPoint(f),
      width = clamp(nose.distanceTo(S.cam) * 0.0023, 0.44, 2.3);
    if (f < 1) {
      ev.glow.glow(nose, 13 * width, 0.94, 0.39);
      ev.light.segment(
        nose,
        puff.path.getPoint(Math.max(0, f - 0.064)),
        width,
        width * 0.12,
        hot,
        0.99,
        0.14,
      );
    }
    let prev = nose
      .clone()
      .addScaledVector(S.windV, 0.46 * Math.max(0, age - puff.duration));
    for (let i = 1; i <= 27; i++) {
      const left = i / 27;
      const p = puff.path.getPoint(f * (1 - left));
      const drift = age - (1 - left) * f * puff.duration;
      p.addScaledVector(S.windV, 0.46 * drift);
      p.y += Math.sin(i * 1.71 + puff.seed) * 0.45 * drift;
      const w =
        width * (0.52 + drift * 1.35) * (0.89 + 0.14 * Math.sin(i + puff.seed));
      const alpha = fade * clamp(0.5 - drift * 0.26, 0, 0.5);
      ev.smoke.segment(
        prev,
        p,
        w,
        w * 1.08,
        [0.87, 0.86, 0.81],
        alpha,
        alpha * 0.96,
      );
      prev = p;
    }
  }
  ev.plumes = ev.plumes.filter((p) => ev.time - p.start < p.duration + 1.44);
  ev.guardBursts = ev.guardBursts.filter((p) => {
    const f = (ev.time - p.time) / 0.48;
    if (f >= 1) return false;
    if (p.air) {
      ev.glow.glow(p.at, 19 + f * 35, (1 - f) ** 3 * 1.25, 0.78);
    } else ev.glow.glow(p.at, 46 + f * 62, (1 - f) ** 2, 0.66);
    return true;
  });
}
