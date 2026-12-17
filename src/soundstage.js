import { S, V, clamp } from "./core.js";

// A stereo impulse for the bay. A few discrete reflections give way to a
// diffuse, darker tail. This only filters recordings, it never plays alone.
function bayResponse(ctx) {
  const hz = ctx.sampleRate;
  const buf = ctx.createBuffer(2, Math.round(hz * 1.72), hz);
  let seed = 8127;
  const next = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1;
  for (let side = 0; side < 2; side++) {
    const a = buf.getChannelData(side);
    let soft = 0,
      deep = 0,
      energy = 0;
    for (let i = 0; i < a.length; i++) {
      const t = i / hz;
      const v = next();
      soft += (v - soft) * 0.38;
      deep += (soft - deep) * 0.113;
      const env = Math.min(1, Math.max(0, (t - 0.062) / 0.084));
      a[i] =
        env * (0.32 * soft * Math.exp(-t * 7.9) + deep * Math.exp(-t * 3.86));
      energy += a[i] * a[i];
    }
    const scale = 0.57 / Math.sqrt(energy);
    for (let i = 0; i < a.length; i++) a[i] *= scale;
    const early = side
      ? [0.052, 0.087, 0.138, 0.222, 0.385]
      : [0.037, 0.104, 0.163, 0.267, 0.339];
    early.forEach(
      (v, i) =>
        (a[Math.round(hz * v)] += [0.38, 0.22, -0.153, 0.103, 0.057][i]),
    );
  }
  return buf;
}
const returns = {
  streetBoom: 0.42,
  streetBurst: 0.31,
  salvo: 0.34,
  airCrack: 0.32,
  slip: 0.18,
  harbor: 0.22,
  impact: 0.29,
  collapse: 0.19,
  rolling: 0.16,
  seaRoll: 0.21,
  glass: 0.17,
  crack: 0.22,
  clack: 0.11,
  flyby: 0.165,
  bomber: 0.18,
  launch: 0.25,
  thunder: 0.14,
  rubble: 0.12,
  metal: 0.15,
  steel: 0.235,
  strain: 0.19,
  plunge: 0.155,
  pool: 0.091,
  tileFall: 0.19,
  trunk: 0.176,
  bough: 0.12,
  breakwater: 0.09,
  wade: 0.035,
  tinkle: 0.125,
  drop: 0.115,
};
export function soundstage(ctx, out, clips) {
  const bed = ctx.createGain(),
    send = ctx.createGain();
  bed.connect(out);
  const ir = bayResponse(ctx);
  const shade = ctx.createBiquadFilter(),
    lowcut = ctx.createBiquadFilter();
  shade.type = "lowpass";
  shade.frequency.value = 4300;
  shade.Q.value = -0.6;
  lowcut.type = "highpass";
  lowcut.frequency.value = 114;
  shade.connect(lowcut);
  const tail = ctx.createGain();
  tail.gain.value = 0.84;
  lowcut.connect(tail);
  tail.connect(out);
  // Fixed-delay early reflections. Vary their levels as a facade moves
  // into view rather than retuning a delay line during camera cuts.
  const walls = [-1, 1].map((side) => {
    const delay = ctx.createDelay(0.18),
      gain = ctx.createGain(),
      p = ctx.createStereoPanner?.(),
      lpf = ctx.createBiquadFilter();
    delay.delayTime.value = side < 0 ? 0.069 : 0.097;
    lpf.type = "lowpass";
    lpf.frequency.value = 2950;
    lpf.Q.value = -0.96;
    gain.gain.value = 0;
    send.connect(delay);
    delay.connect(lpf);
    lpf.connect(gain);
    if (p) {
      p.pan.value = side * 0.82;
      gain.connect(p);
      p.connect(out);
    } else gain.connect(out);
    return { gain, delay };
  });
  let space;
  function resetRoom() {
    if (space) {
      send.disconnect(space);
      space.disconnect();
    }
    space = ctx.createConvolver();
    space.normalize = false;
    space.buffer = ir;
    send.connect(space);
    space.connect(shade);
  }
  resetRoom();
  const engines = new Map();
  const punches = [];
  function feed(node, type, distance, start) {
    const amount = returns[type];
    if (!amount) return;
    const level = ctx.createGain();
    level.gain.value = amount * (0.84 + 0.53 * Math.min(1, distance / 370));
    node.connect(level);
    level.connect(send);
    if (
      type === "airCrack" ||
      type === "harbor" ||
      type === "impact" ||
      type === "collapse"
    ) {
      if (punches.length < 80) punches.push(start);
    }
  }
  function stopEngine(id) {
    const item = engines.get(id);
    if (!item) return;
    engines.delete(id);
    if (item.source) {
      const t = ctx.currentTime;
      item.gain.gain.setTargetAtTime(0, t, 0.07);
      item.source.stop(t + 0.36);
    }
  }
  function shutdown(owner) {
    for (const [id, item] of engines)
      if (!owner || item.ev === owner) stopEngine(id);
  }
  function startEngine(id, ev, clip = "turbine") {
    const heavy = id === true;
    const item = { ev };
    engines.set(id, item);
    clips[clip].then((buf) => {
      if (
        !buf ||
        engines.get(id) !== item ||
        (S.invasion !== ev && !S.operations.includes(ev)) ||
        S.paused ||
        !S.sound ||
        document.hidden
      )
        return;
      const source = ctx.createBufferSource(),
        gain = ctx.createGain(),
        filter = ctx.createBiquadFilter();
      const p = ctx.createStereoPanner?.();
      source.buffer = buf;
      source.loop = true;
      source.playbackRate.value =
        clip === "turbine" ? (heavy ? 0.774 : 1.142) : 1;
      gain.gain.value = 0;
      filter.type = "lowpass";
      filter.frequency.value = 1050;
      filter.Q.value = -0.7;
      source.connect(filter);
      filter.connect(gain);
      if (p) {
        gain.connect(p);
        p.connect(bed);
      } else gain.connect(bed);
      const wet = ctx.createGain();
      wet.gain.value = 0.094;
      gain.connect(wet);
      wet.connect(send);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        wet.disconnect();
        p?.disconnect();
      };
      source.start(0, (ev.time + (heavy ? 1.12 : 0.17)) % buf.duration);
      Object.assign(item, { source, gain, filter, p });
    });
    return item;
  }
  // One moving layer per event keeps a large formation from stacking dozens
  // of identical recordings. Pan and distance are mixed from visible models.
  function formationAudio(ev, right, t) {
    const id = ev.kind;
    const quiet = id === "swarm";
    const ground = id === "landing";
    let total = 0,
      pan = 0,
      near = 0,
      motion = 0;
    for (const unit of [...ev.units, ...(ev.armor || ev.convoy)]) {
      if (!unit.mesh.visible || unit.wreck) continue;
      const delta = unit.mesh.position.clone().sub(S.cam),
        d = delta.length();
      const level = 1 / Math.hypot(1, d / (quiet ? 111 : 152));
      const strength =
        level * level * (ground && !unit.onRoad && ev.time > 10 ? 0.32 : 1);
      pan += strength * delta.normalize().dot(right);
      motion +=
        strength *
        clamp(((unit.lastD ?? d) - d) / Math.max(S.dt, 0.001) / 146, -1, 1);
      total += strength;
      near = Math.max(near, level);
      unit.lastD = d;
    }
    if (!total) return stopEngine(id);
    const item =
      engines.get(id) ||
      startEngine(id, ev, quiet ? "wingHum" : ground ? "diesel" : "twinRotor");
    if (!item.source) return;
    const weight = clamp(pan / total, -0.9, 0.9);
    const speed = ground
      ? ev.time < 6.6
        ? 0.94
        : ev.time < 9
          ? 0.76
          : 1.12
      : 1;
    const mix =
      (quiet ? 0.46 : ground ? 0.54 : 0.66) *
      Math.min(1, Math.sqrt(total)) *
      ev.paint.opacity;
    item.gain.gain.setTargetAtTime(mix, t, 0.115);
    item.p?.pan.setTargetAtTime(weight, t, 0.09);
    item.filter.frequency.setTargetAtTime(
      450 + near * near * (quiet ? 9500 : 5750),
      t,
      0.145,
    );
    item.source.playbackRate.setTargetAtTime(
      speed * (1 + (0.13 * motion) / total),
      t,
      0.134,
    );
  }
  // Two continuous perspectives cover an entire pass. Mix motor noise
  // smoothly across cuts, especially when following a different aircraft.
  function frame(t, room = { left: 0, right: 0, density: 0 }) {
    let gain = 1;
    for (let i = punches.length - 1; i >= 0; i--) {
      const age = t - punches[i];
      if (age > 0.33) punches.splice(i, 1);
      else if (age > -0.034)
        gain = Math.min(gain, 0.55 + 0.45 * clamp((age - 0.066) / 0.264, 0, 1));
    }
    walls[0].gain.gain.setTargetAtTime(room.left * 0.54, t, 0.142);
    walls[1].gain.gain.setTargetAtTime(room.right * 0.54, t, 0.142);
    tail.gain.setTargetAtTime(0.68 + room.density * 0.75, t, 0.205);
    bed.gain.setTargetAtTime(gain, t, gain < 1 ? 0.028 : 0.22);
    shade.frequency.setTargetAtTime(4700 - 1480 * S.rain, t, 0.22);
    const right = V(1, 0, 0).applyQuaternion(S.camera.quaternion);
    for (const op of S.operations) formationAudio(op, right, t);
    const ev = S.invasion;
    if (!ev || ev.time < ev.planes[0].start) {
      stopEngine(false);
      stopEngine(true);
      return;
    }
    for (const heavy of [true, false]) {
      let weight = 0,
        pan = 0,
        near = 0,
        motion = 0;
      for (const plane of ev.planes) {
        if (!plane.mesh.visible || plane.heavy !== heavy) continue;
        const delta = plane.mesh.position.clone().sub(S.cam);
        const d = delta.length(),
          proximity = 1 / Math.sqrt(1 + (d / (heavy ? 194 : 149)) ** 2);
        const w = proximity ** 2 * plane.mesh.material.opacity;
        const ratio = clamp(
          ((plane.lastDistance ?? d) - d) / Math.max(0.001, S.dt) / 182,
          -1,
          1,
        );
        plane.lastDistance = d;
        pan += w * delta.normalize().dot(right);
        weight += w;
        near = Math.max(near, proximity * plane.mesh.material.opacity);
        motion += ratio * w;
      }
      if (weight <= 0.00001) {
        stopEngine(heavy);
        continue;
      }
      const item = engines.get(heavy) || startEngine(heavy, ev);
      if (!item.source) continue;
      item.gain.gain.setTargetAtTime((heavy ? 0.675 : 0.54) * near, t, 0.108);
      item.p?.pan.setTargetAtTime(clamp(pan / weight, -0.84, 0.84), t, 0.116);
      item.filter.frequency.setTargetAtTime(
        575 + (heavy ? 5780 : 9250) * near ** 1.31,
        t,
        0.133,
      );
      item.source.playbackRate.setTargetAtTime(
        (heavy ? 0.774 : 1.142) * (1 + (0.136 * motion) / weight),
        t,
        0.116,
      );
    }
  }
  return {
    bed,
    feed,
    frame,
    shutdown,
    reset() {
      shutdown();
      resetRoom();
      punches.length = 0;
      for (const { gain } of walls)
        gain.gain.setValueAtTime(0, ctx.currentTime);
      bed.gain.setValueAtTime(1, ctx.currentTime);
    },
  };
}
