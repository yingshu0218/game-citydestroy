import { S, V, clamp, coast, road, surfaceHeight } from "./core.js";
import { gustFactor, exposure, roadDepth } from "./climate.js";

// Probe the current skyline (including holes left when structures collapse).
// A small near-field cutout prevents a detached panel from occluding itself.
export function obstruction(source, ear = S.cam) {
  if (!source || !S.grid) return 0;
  const dx = source.x - ear.x,
    dy = source.y - ear.y,
    dz = source.z - ear.z;
  const d = Math.hypot(dx, dz);
  if (d < 9) return 0;
  const n = clamp(Math.ceil(d / 9), 3, 16);
  let absorption = 0;
  for (let i = 1; i < n; i++) {
    const q = i / n;
    if ((1 - q) * d < 4) continue;
    const delta =
      surfaceHeight(ear.x + q * dx, ear.z + q * dz) - (ear.y + q * dy);
    if (delta > 0.35) absorption += clamp(delta * 0.063 + 0.18, 0, 0.68);
    if (absorption >= 1) return 1;
  }
  return absorption;
}

export function reflections(
  ear = S.cam,
  right = V(1, 0, 0).applyQuaternion(S.camera.quaternion),
) {
  let left = 0,
    rhs = 0;
  for (let i = 0; i < 10; i++) {
    const x = Math.cos((i * Math.PI) / 5),
      z = Math.sin((i * Math.PI) / 5);
    for (const radius of [10, 23, 41, 66]) {
      const headroom =
        surfaceHeight(ear.x + x * radius, ear.z + z * radius) - ear.y;
      if (headroom <= 0.46) continue;
      const weight = clamp(headroom * 0.09, 0.28, 1) * (1 - radius * 0.009);
      const side = x * right.x + z * right.z;
      left += weight * (1 - side);
      rhs += weight * (1 + side);
      break;
    }
  }
  return {
    left: clamp(left * 0.19, 0, 1),
    right: clamp(rhs * 0.19, 0, 1),
    density: clamp((left + rhs) * 0.083, 0, 1),
  };
}

// Share one continuous fire loop across wrecks. The closest flames
// carry the high crackles. Distant ones contribute a quieter low roar.
function streetFire(cam, right) {
  let level = 0,
    pan = 0,
    presence = 0;
  for (const w of S.wrecks) {
    if (!w.heat) continue;
    const dx = w.pos.x - cam.x,
      dz = w.pos.z - cam.z;
    const d = Math.hypot(dx, w.pos.y + 2 - cam.y, dz);
    const v = Math.min(1, w.heat * 1.6) / (1 + (d / 21) ** 2);
    level += v;
    pan += (v * (dx * right.x + dz * right.z)) / Math.max(4, d);
    presence = Math.max(presence, v);
  }
  return [
    Math.min(0.36, 0.274 * level),
    (0.79 * pan) / Math.max(0.001, level),
    650 + presence * 8950,
  ];
}
export function ambience(right, room) {
  const { cam, windV } = S;
  const shade = exposure(cam.x, cam.y, cam.z);
  const air = S.gust * gustFactor(cam.x, cam.z) * shade;
  const dir = -(windV.x * right.x + windV.z * right.z) / Math.max(1, S.gust);
  const seaX = coast(cam.z) - S.tide * 5.2 - cam.x;
  const shore = Math.hypot(seaX, cam.y * 0.85);
  const offshore = clamp(-seaX / 112, 0, 1);
  const high = clamp((cam.y - 7) / 74, 0, 1);
  const wall = room.density;
  const water = roadDepth(cam.x, cam.z);
  const onRoad = 1 - clamp(Math.abs(cam.x - road(cam.z)) / 23, 0, 1);
  const rain = S.rain * (0.72 + 0.28 * shade);
  const surge = S.surge,
    wave = surge?.roar || 0;
  const sourceX = road(surge?.pan || 0) + 20 - cam.x,
    sourceZ = (surge?.pan || 0) - cam.z;
  const near =
    1 /
    Math.sqrt(
      1 + (sourceX * sourceX + sourceZ * sourceZ + cam.y * cam.y) / 62000,
    );
  const wavePan =
    (sourceX * right.x + sourceZ * right.z) /
    Math.max(28, Math.hypot(sourceX, sourceZ));
  const wash =
    (0.112 + S.oceanWind.length() * 0.0039 + S.tide * 0.042) /
    Math.sqrt(1 + (shore / 83) ** 2);
  const catchment =
    (S.rain * 0.73 + clamp(water * 9, 0, 1) * 0.52 + S.wet * 0.084) *
    (1 - high) *
    (wall * 0.94 + onRoad * 0.61);
  // gain, stereo balance and lowpass corner. Each of these beds has
  // a different loop duration. Compass rotation never restarts a loop.
  return {
    embers: streetFire(cam, right),
    landslide: fallingMass(S.actors, cam, right),
    wind: [0.037 + air * 0.0034, dir * 0.31, 2050 + clamp(air * 153, 0, 5600)],
    buffet: [
      Math.max(0, air - 12) * 0.0046 + S.squall * 0.033 * shade,
      dir * 0.48,
      1350 + air * 43,
    ],
    rain: [
      rain * (0.241 + 0.064 * (1 - high)),
      dir * 0.105,
      4200 + shade * 5150 - high * 2000,
    ],
    surf: [
      wash * (1 - 0.41 * wall) + offshore * 0.029 + wave * near * 0.47,
      clamp(seaX / 18, -1, 1) * right.x * 0.69 * (1 - Math.min(1, wave)) +
        wavePan * wave * 0.49,
      Math.max(970, 7400 / (1 + shore * 0.023 + wall * 2)) + 2400 * near * wave,
    ],
    drains: [
      catchment * 0.166,
      (room.right - room.left) * 0.48,
      3550 + 1900 * rain,
    ],
  };
}

export function landscape(ctx, bed, clips, play) {
  const layers = new Map();
  for (const name of [
    "wind",
    "rain",
    "surf",
    "drains",
    "buffet",
    "landslide",
    "embers",
  ]) {
    const src = ctx.createBufferSource(),
      gain = ctx.createGain(),
      cutoff = ctx.createBiquadFilter(),
      pan = ctx.createStereoPanner?.();
    cutoff.type = "lowpass";
    cutoff.Q.value = -0.9;
    gain.gain.value = 0;
    src.loop = true;
    src.connect(cutoff);
    cutoff.connect(gain);
    if (pan) {
      gain.connect(pan);
      pan.connect(bed);
    } else gain.connect(bed);
    layers.set(name, { gain, pan, cutoff });
    clips[name]?.then((buf) => {
      if (!buf) return;
      src.buffer = buf;
      src.start(
        0,
        name === "landslide" ? 1.3 : Math.random() * buf.duration * 0.92,
      );
    });
  }
  const moving = new Map();
  let next = 0,
    room = { left: 0, right: 0, density: 0 };
  function roadPass(t) {
    for (const [car, voice] of moving) {
      if (car.disabled || t > voice.end || Math.abs(car.z - voice.pos.z) > 20) {
        moving.delete(car);
        voice.pos.y = 1e4;
      } else voice.pos.set(S.carX(car), 0.34, car.z);
    }
    if (!S.traffic || S.cam.y > 13 || S.wet < 0.08 || moving.size >= 2) return;
    for (const c of S.traffic) {
      if (c.disabled || c.actualSpeed < 1.6 || moving.has(c)) continue;
      const dx = S.carX(c) - S.cam.x;
      const along = (c.z - S.cam.z) * c.s;
      if (Math.abs(dx) > 13 || along < 0 || along > c.actualSpeed * 1.35)
        continue;
      const pos = V(S.carX(c), 0.34, c.z);
      moving.set(c, { pos, end: t + 3.99 });
      const wet = clamp(0.24 * S.wet + c.depth * 8, 0, 1);
      play(
        "tyre",
        pos,
        (0.085 + 0.26 * wet) * clamp(c.actualSpeed * 0.17, 0.32, 1),
        true,
      );
      break;
    }
  }
  function frame(t, quiet) {
    const right = V(1, 0, 0).applyQuaternion(S.camera.quaternion);
    if (t >= next) {
      room = reflections(S.cam, right);
      next = t + 0.135;
    }
    if (!quiet) roadPass(t);
    const mix = ambience(right, room);
    for (const [name, layer] of layers) {
      const [v, pan, hz] = mix[name];
      const rolling = name === "landslide";
      const inertia = rolling
        ? v > layer.gain.gain.value
          ? 0.068
          : 0.39
        : 0.169;
      layer.gain.gain.setTargetAtTime(
        v * (quiet ? 0.034 : 1),
        t,
        quiet ? 0.023 : inertia,
      );
      layer.pan?.pan.setTargetAtTime(pan, t, 0.11);
      layer.cutoff.frequency.setTargetAtTime(hz, t, 0.16);
    }
    return room;
  }
  return {
    frame,
    reset() {
      moving.clear();
      next = 0;
      layers.get("landslide").gain.gain.setValueAtTime(0, ctx.currentTime);
    },
  };
}

// Sum moving structural mass, ignoring loose facade sheets, parked cars
// and sleeping rubble. A heavy span and several falling bays can feed the
// same bed without playing a new thunder sound for every contact.
export function fallingMass(actors, ear, right) {
  let total = 0,
    bearing = 0,
    hot = 0;
  for (const a of actors) {
    if (a.dead || a.data?.sheet || !(a.bridge || a.data?.collapse)) continue;
    const velocity = a.velocity.length();
    if (velocity < 0.95) continue;
    const delta = a.pos.clone().sub(ear);
    const d2 = delta.lengthSq();
    if (d2 > 520 * 520) continue;
    const mass = a.bridge
      ? Math.min(30, a.size.length() * 0.47)
      : Math.min(120, a.data.parts.length);
    const drive = clamp((velocity - 0.95) / 11, 0, 1.48);
    const amount = (mass * drive) / (1 + d2 / 16500);
    total += amount;
    bearing += amount * delta.normalize().dot(right);
    hot += amount * drive;
  }
  const normalized = 1 / Math.max(0.0001, total);
  return [
    1 - Math.exp(-total / 17),
    clamp(bearing * normalized, -0.83, 0.83),
    330 + 780 * hot * normalized,
  ];
}
