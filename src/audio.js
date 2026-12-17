import { landscape, obstruction } from "./acoustics.js";
import { soundstage } from "./soundstage.js";
import { S, V, clamp, rnd } from "./core.js";

// The banks are original field recordings and licensed foley, bundled for
// offline use. Each row sets sample choice, retrigger gap, range of speeds,
// relative level and low-pass ceiling. There are no pitched UI oscillators.
const banks = {
  streetBoom: ["pressureA pressureB", 0.11, 0.69, 0.8, 1.18, 7600],
  streetBurst: ["coastA coastB", 0.16, 0.9, 1.025, 0.77, 10600],
  salvo: ["coastA coastB", 0.19, 0.95, 1.055, 1.04, 10900],
  airCrack: ["pressureA pressureB", 0.172, 0.88, 1.084, 1.17, 11900],
  slip: ["airRush", 0.85, 0.94, 1.08, 0.96, 11700],
  rumble: ["rumble", 0.84, 0.87, 1.06, 0.72, 352],
  distant1: ["distant1", 0.7, 0.94, 1.01, 1.02, 630],
  distant2: ["distant2", 0.7, 0.92, 1.03, 1.02, 570],
  flyby: ["flyby", 1.58, 0.95, 1.08, 1.03, 9900],
  bomber: ["flyby", 2.5, 0.65, 0.76, 0.92, 5600],
  rolling: ["rolling", 3.9, 0.85, 0.96, 0.78, 1250],
  seaRoll: ["searoll", 0.63, 0.8, 1.09, 1.01, 1820],
  windcut: ["windcut", 0.392, 0.91, 1.21, 1.02, 10800],
  harbor: ["harbor harbor2", 0.145, 0.85, 1.098, 1.33, 8450],
  clack: ["clack", 0.078, 1.42, 1.72, 0.47, 6500],
  tap: ["crush3 stone", 0.092, 1.24, 1.72, 0.65, 7900],
  impact: ["quake", 0.104, 0.63, 0.94, 1.22, 6600],
  launch: ["crush2 crush3 stone", 0.074, 0.89, 1.17, 0.77, 5600],
  glass: ["glass pane1 pane2 flintA flintB", 0.135, 0.75, 1.04, 0.94, 10900],
  tinkle: ["shard1 shard2 flintA flintB", 0.32, 0.68, 1.03, 0.44, 7560],
  tile: ["stone crush3 crush1", 0.115, 0.72, 0.95, 0.8, 6500],
  crack: ["crush1 crush2 crush3 stone", 0.113, 0.54, 0.79, 1.29, 5700],
  strain: ["groanA groanB", 0.81, 0.81, 1.04, 0.74, 2540],
  pool: ["poolA poolB", 0.145, 0.84, 1.21, 0.88, 8100],
  wade: ["wadeA wadeB", 0.157, 0.88, 1.08, 0.94, 5150],
  tyre: ["tyreA tyreB", 0.65, 0.85, 1.06, 0.82, 7420],
  breakwater: ["breakerA breakerB", 1.58, 0.81, 1.06, 1.08, 9010],
  plunge: ["drownA drownB", 0.35, 0.76, 1.06, 1.03, 7700],
  trunk: ["trunkA trunkB", 0.48, 0.76, 1.02, 0.84, 5840],
  bough: ["bough", 0.67, 0.76, 1.07, 0.76, 6090],
  steel: ["awning metal1 metal3", 0.36, 0.71, 1, 0.86, 6430],
  tileFall: ["tileFall rattleA rattleB", 0.63, 0.69, 1.02, 0.66, 6010],
  collapse: ["breakA breakB fall", 1.14, 0.79, 1, 1.06, 5730],
  drop: ["rock1 rock2 rock3 rock4 rattleA rattleB", 0.25, 0.64, 1, 0.89, 4970],
  rubble: ["rattleA rattleB crush2 stone rock1", 0.29, 0.55, 0.88, 1.04, 3400],
  metal: ["metal1 metal3", 0.16, 0.52, 0.86, 0.65, 4250],
  wood: ["wood1 wood2", 0.17, 0.69, 0.97, 0.86, 5300],
  splash: ["splash", 0.32, 0.68, 0.92, 1.03, 8200],
  thunder: ["thunder", 2.5, 0.92, 1.05, 1.18, 9840],
  funnel: ["funnel", 0.41, 1, 1, 0.83, 6800],
  gust: ["gust", 2.5, 0.83, 1.09, 0.94, 2500],
  swell: ["gust", 1.3, 1.25, 1.48, 0.54, 1800],
};
let ctx,
  out,
  stage,
  world,
  ready = false,
  generation = 0;
const clips = {},
  recent = new Map(),
  last = new Map(),
  voices = new Set(),
  faders = new WeakMap();
S.sound = true;
const tracking = new Map(),
  eventVoices = new Map();
const ranges = {
  streetBoom: 239,
  streetBurst: 174,
  thunder: 592,
  tyre: 12,
  wade: 6,
  pool: 40,
  breakwater: 64,
  trunk: 79,
  bough: 73,
  steel: 106,
  tileFall: 58,
  tinkle: 62,
  collapse: 224,
  plunge: 162,
  drop: 88,
  glass: 102,
  salvo: 356,
  airCrack: 319,
  slip: 204,
  rumble: 366,
  distant1: 1410,
  distant2: 1410,
  seaRoll: 1190,
  rolling: 946,
  harbor: 277,
  windcut: 454,
};
const highPriority = new Set([
  "streetBoom",
  "streetBurst",
  "airCrack",
  "slip",
  "salvo",
  "distant1",
  "distant2",
  "seaRoll",
  "windcut",
  "harbor",
  "bomber",
  "flyby",
  "rolling",
]);
const sweeps = new Map(),
  previousTake = new Map();
const background = new Set([
  "glass",
  "crack",
  "drop",
  "rubble",
  "tinkle",
  "tile",
  "tap",
  "clack",
  "metal",
  "wood",
  "strain",
  "pool",
  "trunk",
  "bough",
  "tileFall",
  "steel",
  "tyre",
  "breakwater",
]);
function balance(pos, panAxis) {
  if (!pos) return { distance: 0, pan: 0, behind: 0 };
  const v = pos.clone().sub(S.cam);
  const distance = v.length();
  v.normalize();
  const pan = clamp(v.dot(panAxis), -0.94, 0.94);
  const behind = Math.max(
    0,
    v.dot(V(0, 0, 1).applyQuaternion(S.camera.quaternion)),
  );
  return { distance, pan, behind };
}
function spectrum(ceiling, reach, d, cover, back) {
  const air = ceiling / (1 + d / (reach * 1.52));
  return Math.max(
    249,
    air *
      (1 - 0.79 * cover) *
      (1 - 0.36 * back) *
      (1 - 0.19 * S.rain * Math.min(1, d / 142)),
  );
}
// Combine contacts of a similar material within one animation frame.
// Keep the nearest, loudest position, with a small lift for the rest.
const contacts = new Map();
const materials = {
  drop: "stone",
  rubble: "stone",
  tileFall: "ceramic",
  tinkle: "glass",
  metal: "metal",
  steel: "metal",
  bough: "crown",
  trunk: "trunk",
  pool: "water",
};
function queue(type, pos, volume = 1, moving = false, owner = null) {
  if (!materials[type] || moving || owner || !pos)
    return play(type, pos, volume, moving, owner);
  if (!S.sound || S.paused || document.hidden) return;
  const key = materials[type],
    reach = ranges[type] || 158;
  const weight =
    volume / Math.sqrt(1 + pos.distanceToSquared(S.cam) / (reach * reach));
  const old = contacts.get(key);
  if (old && old.weight >= weight) {
    old.count++;
    return;
  }
  contacts.set(key, {
    type,
    point: pos.clone(),
    volume,
    weight,
    count: (old?.count || 0) + 1,
  });
}
function drainContacts() {
  for (const { type, point, volume, count } of contacts.values()) {
    const scale = 1 + Math.min(0.3, 0.069 * Math.log2(count));
    play(type, point, Math.min(1.05, volume * scale));
  }
  contacts.clear();
}
function play(type, pos, volume = 1, moving = false, owner = null) {
  if (!ctx || !S.sound || S.paused || document.hidden || !banks[type]) return;

  const [names, gap, slow, fast, level, ceiling] = banks[type];
  const now = ctx.currentTime;
  const priority = highPriority.has(type);
  const event =
    owner ||
    (priority ? (type.startsWith("distant") ? S.barrage : S.invasion) : null);
  const reach = ranges[type] || 158;
  const front = type === "airCrack" || type === "slip" || type === "salvo";
  const {
    distance: d,
    pan: angle,
    behind,
  } = balance(pos, V(1, 0, 0).applyQuaternion(S.camera.quaternion));
  if (
    S.barrage &&
    !S.barrage.landed &&
    !S.invasion &&
    !S.operations.length &&
    !type.startsWith("distant") &&
    !owner &&
    background.has(type)
  )
    return;
  if (background.has(type) && d > reach * 3.6) return;
  const key = materials[type] || type;
  const until = now - (last.get(key) ?? -Infinity);
  // A far-off impact should not swallow a close one in the same frame.
  const closer = d + 12 < (recent.get(key) ?? 0) * 0.39;
  const limit = front
    ? 45
    : priority || type === "thunder" || type === "collapse"
      ? 38
      : type === "rumble"
        ? 35
        : d < 44
          ? 30
          : 24;
  if ((until < gap && !closer) || voices.size >= limit) return;
  last.set(key, now);
  recent.set(key, d);
  if (
    (type === "harbor" || type === "impact" || type === "collapse") &&
    volume > 0.37
  ) {
    play("rumble", pos, volume * 0.91, false, event);
  }
  const items =
    type === "thunder"
      ? d < 236
        ? ["nearThunder", "thunder"]
        : d > 345
          ? ["farThunder", "thunder"]
          : ["thunder", "farThunder", "nearThunder"]
      : names.split(" ");
  let name =
    items[
      type === "thunder" && previousTake.get(type) !== items[0]
        ? 0
        : Math.floor(rnd(0, items.length))
    ];
  if (items.length > 1 && previousTake.get(type) === name)
    name = items[(items.indexOf(name) + 1) % items.length];
  previousTake.set(type, name);
  const width = type.startsWith("distant")
    ? 0.58
    : type === "thunder"
      ? 0.52
      : type === "wade"
        ? 0.24
        : type === "funnel"
          ? 0.76
          : 1;
  const pan = angle * width;
  const point = pos && (moving ? pos : pos.clone());
  const cover =
    type.startsWith("distant") || type === "rumble" ? 0 : obstruction(point);
  const stamp = generation;
  clips[name]?.then((buffer) => {
    if (
      !buffer ||
      generation !== stamp ||
      (event &&
        event !== S.invasion &&
        event !== S.barrage &&
        !S.operations.includes(event)) ||
      !S.sound ||
      S.paused ||
      document.hidden ||
      voices.size >= limit
    )
      return;
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      filter = ctx.createBiquadFilter();
    source.buffer = buffer;
    source.playbackRate.value = rnd(slow, fast);
    const start = Math.max(
      ctx.currentTime,
      now +
        (type === "thunder" ||
        type === "windcut" ||
        type.startsWith("distant") ||
        type === "slip"
          ? 0
          : type === "seaRoll"
            ? clamp(d / 1820, 0.23, 0.78)
            : front
              ? Math.min(0.16, d / 1320)
              : Math.min(0.46, d / 605)),
    );
    const trim = background.has(type)
      ? clamp(1.06 - 0.025 * voices.size, 0.41, 1)
      : 1;
    const amplitude = level * volume * rnd(0.91, 1.055) * trim;
    const loud =
      (amplitude * (1 - 0.36 * cover)) / Math.sqrt(1 + (d / reach) ** 2);
    gain.gain.value = loud;
    if (type === "gust" || type === "swell") {
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(loud, start + 0.24);
    }
    filter.type = "lowpass";
    filter.frequency.value = spectrum(ceiling, reach, d, cover, behind);
    filter.Q.value = -0.8;
    source.connect(filter);
    filter.connect(gain);
    const bus =
      type === "bomber" || type === "flyby" || background.has(type)
        ? stage.bed
        : out;
    stage.feed(gain, type, d, start);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      // Distant sounds spread across the bay. Keep some energy in both ears.
      p.pan.value = pan;
      if (point && (moving || buffer.duration > 0.72) && type !== "wade")
        tracking.set(source, {
          p,
          pos: point,
          cover,
          width,
          type,
          nextSpatial: start + 0.117,
          activate: start + (type === "gust" || type === "swell" ? 0.25 : 0),
          gain,
          filter,
          engine:
            type === "bomber" || type === "flyby" || type === "tyre"
              ? { source, rate: source.playbackRate.value, dist: d }
              : null,
          level: amplitude,
          ceiling,
          reach,
        });
      gain.connect(p);
      p.connect(bus);
    } else gain.connect(bus);
    if (event) {
      eventVoices.set(source, event);
      if (type === "harbor" || type === "seaRoll") {
        // A quiet reflection from the far side of the bay.
        const bounce = ctx.createDelay(0.8),
          echo = ctx.createGain(),
          air = ctx.createBiquadFilter();
        bounce.delayTime.value = type === "seaRoll" ? 0.56 : rnd(0.151, 0.265);
        echo.gain.value = type === "seaRoll" ? 0.246 : 0.19;
        air.type = "lowpass";
        air.frequency.value = type === "harbor" ? 1800 : 810;
        gain.connect(bounce);
        bounce.connect(air);
        air.connect(echo);
        if (ctx.createStereoPanner) {
          const wall = ctx.createStereoPanner();
          wall.pan.value = pan * -0.72;
          echo.connect(wall);
          wall.connect(out);
        } else echo.connect(out);
      }
    }
    voices.add(source);
    faders.set(source, gain.gain);
    source.onended = () => {
      voices.delete(source);
      tracking.delete(source);
      eventVoices.delete(source);
      source.disconnect();
    };
    source.start(start);
  });
}
// Short release for both direct playback and the sends. Also safe
// for sources scheduled in the future that have not started yet.
function fadeOut(source) {
  const at = ctx.currentTime;
  const gain = faders.get(source);
  if (gain) {
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(at);
    else gain.cancelScheduledValues(at);
    gain.setTargetAtTime(0, at, 0.006);
  }
  source.stop(at + 0.038);
}
function stop() {
  generation++;
  contacts.clear();
  last.clear();
  recent.clear();
  world?.reset();
  previousTake.clear();
  for (const s of voices) fadeOut(s);
  voices.clear();
  tracking.clear();
  eventVoices.clear();
  closeSweeps();
  stage?.reset();
}
export function audio() {
  if (!S.sound || !window.AudioContext) return;
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return;
  }
  ctx = new AudioContext();
  out = ctx.createGain();
  out.gain.value = 0.57;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -15.6;
  comp.knee.value = 9;
  comp.ratio.value = 3.75;
  comp.attack.value = 0.007;
  comp.release.value = 0.285;
  const cut = ctx.createBiquadFilter();
  cut.type = "highpass";
  cut.frequency.value = 27;
  cut.Q.value = -0.9;
  const protect = ctx.createWaveShaper(),
    curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 2048 - 1;
    curve[i] =
      Math.abs(x) < 0.61
        ? x
        : Math.sign(x) *
          (0.61 + 0.232 * Math.tanh((Math.abs(x) - 0.61) / 0.232));
  }
  protect.curve = curve;
  out.connect(cut);
  cut.connect(comp);
  comp.connect(protect);
  protect.connect(ctx.destination);
  stage = soundstage(ctx, out, clips);
  S.playSound = queue;
  S.stopSounds = stop;
  S.stopFlybys = (ev) => {
    for (const [source, owner] of eventVoices) {
      if (owner !== ev) continue;
      fadeOut(source);
      voices.delete(source);
      tracking.delete(source);
      eventVoices.delete(source);
    }
    stage.shutdown(ev);
    if (ev.kind === "invasion") closeSweeps();
    for (const name of highPriority)
      if (name.startsWith("distant") === (ev.kind === "barrage"))
        last.delete(name);
  };
  for (const [key, data] of Object.entries(window.ART)) {
    if (!key.startsWith("snd_")) continue;
    const bytes = Uint8Array.from(
      atob(data.slice(data.indexOf(",") + 1)),
      (c) => c.charCodeAt(0),
    );
    clips[key.slice(4)] = ctx.decodeAudioData(bytes.buffer).catch((e) => {
      console.warn("音效解码失败", key, e);
      return null;
    });
  }
  world = landscape(ctx, stage.bed, clips, play);
  document.addEventListener("visibilitychange", audioFrame);
  ready = true;
}
export function audioFrame() {
  if (!ready) return;
  const t = ctx.currentTime;
  const on = S.sound && !S.paused && !document.hidden;
  if (!on && (contacts.size || voices.size || last.size || sweeps.size)) stop();
  if (on) {
    drainContacts();
    updateSweeps(t);
    const quiet =
      S.barrage && !S.barrage.landed && !S.invasion && !S.operations.length;
    const room = world.frame(t, quiet);
    stage.frame(t, room);
  } else stage.shutdown();
  out.gain.setTargetAtTime(on ? 0.57 : 0, t, on ? 0.042 : 0.009);
  const axis = V(1, 0, 0).applyQuaternion(S.camera.quaternion);
  for (const item of tracking.values()) {
    const { p, pos, gain, filter, engine, level, ceiling, reach, type, width } =
      item;
    if (t < item.activate) continue;
    const { distance, pan, behind } = balance(pos, axis);
    if (engine) {
      const motion = clamp(
        (engine.dist - distance) /
          Math.max(0.001, S.dt) /
          (type === "tyre" ? 24 : 180),
        -1,
        1,
      );
      engine.dist = distance;
      engine.source.playbackRate.setTargetAtTime(
        engine.rate * (1 + (type === "tyre" ? 0.068 : 0.124) * motion),
        t,
        0.133,
      );
    }
    if (t >= item.nextSpatial) {
      item.nextSpatial = t + 0.145;
      if (!type.startsWith("distant") && type !== "rumble")
        item.cover = obstruction(pos);
    }
    p.pan.setTargetAtTime(pan * width, t, 0.062);
    gain.gain.setTargetAtTime(
      (level * (1 - 0.36 * item.cover)) /
        Math.sqrt(1 + (distance / reach) ** 2),
      t,
      0.087,
    );
    filter.frequency.setTargetAtTime(
      spectrum(ceiling, reach, distance, item.cover, behind),
      t,
      0.113,
    );
  }
}

// One continuous spatial recording per visible group. Motion and filtering
// follow the live positions, even while the player turns or changes modes.
function startSweep(id, ev) {
  const item = {};
  sweeps.set(id, item);
  clips.surge?.then((buf) => {
    if (
      !buf ||
      sweeps.get(id) !== item ||
      S.invasion !== ev ||
      S.paused ||
      !S.sound ||
      document.hidden
    )
      return;
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      filter = ctx.createBiquadFilter();
    source.buffer = buf;
    source.loop = true;
    source.playbackRate.value = 0.74 + 0.08 * id;
    filter.type = "lowpass";
    filter.frequency.value = 620;
    filter.Q.value = -0.96;
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    const p = ctx.createStereoPanner?.();
    if (p) {
      gain.connect(p);
      p.connect(out);
    } else gain.connect(out);
    Object.assign(item, { source, gain, filter, p });
    source.onended = () => source.disconnect();
    source.start(0, (ev.time + id * 1.09) % buf.duration);
  });
  return item;
}
function releaseSweep(id) {
  const item = sweeps.get(id);
  if (!item) return;
  sweeps.delete(id);
  if (item.source) {
    const t = ctx.currentTime;
    item.gain.gain.setTargetAtTime(0, t, 0.038);
    item.source.stop(t + 0.21);
  }
}
function closeSweeps() {
  for (const id of sweeps.keys()) releaseSweep(id);
}
function updateSweeps(t) {
  const ev = S.invasion;
  if (!ev || !ev.fired.rain || ev.time > 15) {
    if (sweeps.size) closeSweeps();
    return;
  }
  const right = V(1, 0, 0).applyQuaternion(S.camera.quaternion);
  for (let id = 0; id < 3; id++) {
    const center = V();
    let n = 0,
      k = 0;
    for (const q of ev.shots) {
      if (
        q.kind !== "rain" ||
        q.touch !== null ||
        Math.floor(q.i / ev.waveSize) !== id
      )
        continue;
      center.add(q.prev);
      k += q.age / q.life;
      n++;
    }
    if (!n) {
      releaseSweep(id);
      continue;
    }
    const item = sweeps.get(id) || startSweep(id, ev);
    if (!item.source) continue;
    center.multiplyScalar(1 / n).sub(S.cam);
    const d = center.length(),
      pan = center.normalize().dot(right);
    const progress = clamp(k / n, 0, 1);
    const near = 1 / Math.sqrt(1 + (d / 456) ** 2);
    const strength =
      Math.sqrt(n / ev.waveSize) * (0.33 + 0.69 * progress) * near;
    item.p?.pan.setTargetAtTime(clamp(pan * 1.2, -0.91, 0.91), t, 0.064);
    item.source.playbackRate.setTargetAtTime(
      0.72 + 0.072 * id + 0.47 * progress - 0.34 * Math.pow(progress, 11),
      t,
      0.119,
    );
    item.filter.frequency.setTargetAtTime(466 + 8420 * near * near, t, 0.096);
    item.gain.gain.setTargetAtTime(strength, t, 0.084);
  }
}
