import { clearWrecks } from "./wreckage.js";
import { clearSurge } from "./surge.js";
import { floodFrame } from "./surgeImpact.js";
import {
  settleMotion,
  memberShapes,
  materialMass,
  fittedBox,
  unitMass,
  fallMotion,
} from "./members.js";
import { spreadLoad } from "./bearing.js";
import { noise } from "./fracture.js";
import { gustFactor, exposure, clearRunoff, roadDepth } from "./climate.js";
import { displaced } from "./distress.js";
import { resetWardens } from "./wardens.js";
import {
  hitBridge,
  restoreBridge,
  bridgeFrame,
  takeTraffic,
} from "./crossing.js";
import R from "@dimforge/rapier3d-compat";
import {
  T,
  V,
  S,
  PI,
  Batch,
  clearMesh,
  clamp,
  rnd,
  openWater,
  ground,
  coast,
} from "./core.js";
import { dirty, rebuild, refreshShadows } from "./city.js";
import { oceanRing, waterHeight, clearSea } from "./weather.js";
import { Structure, boxes, drawPart, groups, cleave } from "./structure.js";

let world,
  queue,
  total = 0,
  debt = 0,
  litUntil = 0;
const byCollider = new Map(),
  fixed = new Map(),
  marks = [],
  dusts = [],
  unstable = new Set(),
  rubble = [];
const unitQ = new T.Quaternion(),
  step = 1 / 60;
export async function physics() {
  await R.init();
  world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = step;
  world.numSolverIterations = 4;
  world.integrationParameters.contact_natural_frequency = 13;
  queue = new R.EventQueue(true);
  world.createCollider(
    R.ColliderDesc.cuboid(2000, 1, 1600)
      .setTranslation(0, -1.035, 0)
      .setFriction(0.87)
      .setCollisionGroups(0x0002ffff),
  );
  S.afloat = [];
  S.linkSpan = (e) => {
    const { size, p, yaw } = e;
    const q = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw);
    if (e.a)
      q.multiply(
        new T.Quaternion().setFromAxisAngle(
          V(0, 0, 1),
          Math.asin((e.b.y - e.a.y) / size.x),
        ),
      );
    e.collider = world.createCollider(
      R.ColliderDesc.cuboid(size.x * 0.492, size.y * 0.49, size.z * 0.487)
        .setRotation(q)
        .setTranslation(p.x, p.y, p.z)
        .setFriction(0.81)
        .setCollisionGroups(0x0001ffff),
    );
  };
  S.unlinkSpan = (e) => {
    if (e.collider) world.removeCollider(e.collider, true);
    e.collider = null;
  };
  for (const e of S.crossing.parts) S.linkSpan(e);
  S.dropVehicle = (mesh, v) => {
    const size = V(1.91, 1.53, 4.44);
    const a = rigid(
      mesh.position,
      [{ center: V(), size }],
      v,
      V(0.41, -0.09, 0.21),
      mesh,
      null,
      mesh.quaternion,
    );
    a.size = size;
    a.car = true;
  };
  S.dropSpan = (e, mesh) => {
    // Rotate the collision volume and its mesh together without changing
    // the initial world-space position of any vertex.
    const q = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), e.yaw);
    mesh.geometry.applyQuaternion(q.clone().invert());
    const lean = e.kind === "桥塔" ? 0.29 : 0.088;
    const a = rigid(
      e.p,
      [{ center: V(), size: e.size }],
      V(0, -0.8, 0),
      V(rnd(-0.16, 0.16), rnd(-0.035, 0.035), Math.sign(rnd(-1, 1)) * lean),
      mesh,
      null,
      q,
    );
    a.size = e.size.clone();
    a.bridge = e.kind;
  };
  total = 0;
  S.rests = rubble;
  for (const b of S.houses) {
    fixedBody(b);
    total += b.w * b.h * b.d;
  }
  for (const e of S.crossing.parts) {
    e.weight = e.size.x * e.size.y * e.size.z;
    total += e.weight;
  }
  S.bridgeLoss = (loss) => {
    S.damage = clamp(S.damage + (loss * 100) / total, 0, 100);
  };
  S.flare = new T.PointLight(0xff7822, 0, 120, 1.48);
  S.scene.add(S.flare);
  S.treeContact = treeContact;
  createParticles();
}
function fixedBody(b) {
  if (b.colliders)
    for (const col of b.colliders) {
      fixed.delete(col.handle);
      world.removeCollider(col, true);
    }
  b.colliders = [];
  if (!b.top) return;
  const st = b.structure;
  if (!st && b.landmark && !b.pristineShapes) {
    const original = new Structure(b);
    b.pristineShapes = boxes(original, original.cells);
  }
  const regions = st
    ? boxes(
        st,
        st.cells.filter((c) => c.frame),
        st.bend ? 6 : Infinity,
      )
    : b.pristineShapes || [
        { size: V(b.w, b.h, b.d), center: V(0, b.h / 2, 0) },
      ];
  for (const { size, center } of regions) {
    const q = fittedBox(center, size, st?.bend).rotation || unitQ;
    const col = world.createCollider(
      R.ColliderDesc.cuboid(size.x * 0.497, size.y * 0.499, size.z * 0.497)
        .setRotation(q)
        .setTranslation(b.x + center.x, center.y, b.z + center.z)
        .setCollisionGroups(0x0001ffff)
        .setFriction(0.68),
    );
    b.colliders.push(col);
    fixed.set(col.handle, b);
  }
}
function rigid(p, shapes, v, spin, mesh, data = null, q = unitQ) {
  const sheet = data?.sheet;
  const desc = R.RigidBodyDesc.dynamic()
    .setTranslation(p.x, p.y, p.z)
    .setRotation(q)
    .setLinvel(v.x, v.y, v.z)
    .setAngvel(spin)
    .setLinearDamping(sheet ? 0.39 : 0.085)
    .setAngularDamping(sheet ? 0.54 : 0.19);
  const body = world.createRigidBody(desc);
  const a = {
    body,
    mesh,
    shapes,
    data,
    age: 0,
    velocity: v.clone(),
    pos: p.clone(),
    colliders: [],
    sleepTime: 0,
  };
  mesh.position.copy(p);
  mesh.quaternion.copy(q);
  const mass = data ? materialMass(data.parts) : 0;
  const volume = shapes.reduce((m, s) => m + s.size.x * s.size.y * s.size.z, 0);
  for (const { center, size, rotation } of shapes) {
    const scale = sheet
      ? 0.435
      : data
        ? shapes.length > 2
          ? 0.463
          : 0.478
        : 0.452;
    const desc = R.ColliderDesc.cuboid(
      Math.max(0.062, size.x * scale),
      Math.max(0.062, size.y * scale),
      Math.max(0.062, size.z * scale),
    )
      .setTranslation(center.x, center.y, center.z)
      .setRotation(rotation || unitQ)
      .setDensity(0.8)
      .setRestitution(data ? 0 : 0.046)
      .setFriction((data?.collapse ? 0.53 : 0.74) - 0.24 * S.wet)
      .setCollisionGroups(sheet ? 0x00080006 : 0x0004ffff)
      .setActiveEvents(
        R.ActiveEvents.COLLISION_EVENTS |
          (data?.collapse && !sheet && (!data.coarse || data.parts.length > 8)
            ? R.ActiveEvents.CONTACT_FORCE_EVENTS
            : 0),
      );
    if (data) desc.setRestitutionCombineRule(R.CoefficientCombineRule.Min);
    if (mass)
      desc.setMass(
        volume > 1e-8
          ? (mass * size.x * size.y * size.z) / volume
          : mass / shapes.length,
      );
    const col = world.createCollider(desc, body);
    a.colliders.push(col);
    byCollider.set(col.handle, a);
  }
  if (data) a.lowCom = body.worldCom().y;
  if (data && !data.coarse && (sheet || shapes.length <= 4))
    body.setSoftCcdPrediction(0.16);
  S.actors.push(a);
  return a;
}
function discard(a, keepMesh = false) {
  if (a.dead) return;
  a.dead = true;
  for (const c of a.colliders) byCollider.delete(c.handle);
  world.removeRigidBody(a.body);
  if (!keepMesh) {
    if (a.car) a.mesh.material.dispose();
    clearMesh(a.mesh);
  }
}
// Keep the load-bearing debris asleep in the same world. Rapier wakes up a
// pile when an object lands on it, or when support underneath is removed.
function settle(a) {
  if (
    !a.data?.sheet &&
    (!a.data?.coarse || a.data.parts.length > 4 || a.pos.y > 3)
  ) {
    a.body.sleep();
    a.velocity.setScalar(0);
    a.parked = true;
    a.contact = null;
    a.spinIn?.setScalar(0);
  } else discard(a, true);
  deposit(a);
}
function resume(a) {
  a.parked = false;
  a.sleepTime = 0;
  a.body.wakeUp();
  S.actors.push(a);
}
function removeRest(a) {
  if (a.parked) discard(a, true);
  a.parked = false;
}
function deposit(a) {
  rubble.push(a);
  if (rubble.length > (S.soft ? 235 : 390)) {
    const index = rubble.findIndex((r) => r.data?.sheet);
    const old = rubble.splice(Math.max(0, index), 1)[0];
    removeRest(old);
    if (old.car) old.mesh.material.dispose();
    clearMesh(old.mesh);
  }
}
function wakePiles() {
  for (let i = rubble.length - 1; i >= 0; i--) {
    const a = rubble[i];
    if (!a.parked || a.body.isSleeping()) continue;
    rubble.splice(i, 1);
    resume(a);
  }
}

function crowded() {
  return S.actors.length > (S.soft ? 135 : 255) || unstable.size > 4;
}
function distant(st) {
  return st.pos.distanceToSquared(S.cam) > (S.soft ? 57000 : 115000);
}
function lowDetail(st) {
  return (
    (distant(st) &&
      (unstable.size > 4 || S.actors.length > (S.soft ? 262 : 410))) ||
    S.actors.length > (S.soft ? 365 : 580)
  );
}
// Build the new body around the members that actually left the static mesh.
// A later fracture partitions the same part list, preserving world transforms.
function release(parts, opts = {}) {
  const { parent, source, collapse = false, power = 0 } = opts;
  const c0 = parts[0].c,
    st = c0.grid,
    b = st.b,
    mode = parts[0].mode,
    sheet = !parts[0].frame && mode !== "post";
  const geo = new Batch();
  const coarse = lowDetail(st) && (!parent || parent.data.coarse);
  const closed =
    parts.length > 30 && !sheet ? new Set(parts.map((p) => p.c.id)) : null;
  for (const part of parts) {
    const c = part.c;
    // Internal members remain owned by the section and become visible
    // when another cut opens the interior. No rebuilding buried faces.
    const exposed =
      !closed ||
      c.links.length < 6 ||
      (c.shell && !part.skin) ||
      c.links.some((e) => {
        const n = e.a === c ? e.b : e.a;
        return !closed.has(n.id);
      });
    drawPart(geo, part, exposed);
  }
  if (!geo.idx.length) return null;
  const mesh = geo.mesh();
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  const size = bb.getSize(V()),
    pivot = bb.getCenter(V());
  mesh.geometry.translate(-pivot.x, -pivot.y, -pivot.z);
  const shapes = memberShapes(st, parts, pivot, size, sheet, mode, coarse);
  const pos = pivot.clone().add(st.pos);
  let q = unitQ,
    spin = V(),
    v = V();
  if (parent) {
    q = parent.mesh.quaternion;
    const delta = pivot.clone().sub(parent.data.pivot).applyQuaternion(q);
    pos.copy(parent.pos).add(delta);
    spin.copy(parent.body.angvel());
    v.copy(parent.body.velocityAtPoint(pos));
  } else if (collapse) {
    fallMotion(parts[0].bend, pivot, spin, v);
  } else if (opts.current) {
    // Carry a dislodged panel inland with the flow. No radial blast,
    // upward kick or arbitrary spin on water damage.
    v.copy(opts.current).multiplyScalar(sheet ? 0.84 : 0.34);
    v.y = -0.14;
    spin.set(-v.z, 0, v.x).multiplyScalar(0.13);
  } else {
    const dir = pos.clone().sub(source);
    if (sheet) {
      const normal = V(pivot.x / b.w, 0, pivot.z / b.d).normalize();
      dir.addScaledVector(normal, Math.max(3, dir.length() * 0.86));
    }
    dir.normalize();
    const scale =
      ((sheet ? 0.48 : 0.27) * power) / (1 + 0.066 * Math.sqrt(parts.length));
    v.copy(dir).multiplyScalar(scale);
    v.y = clamp(v.y, -clamp(pos.y, 0, 7), 0);
    const lever = parts[0].c.point
      .clone()
      .sub(pivot)
      .add(V(0.4, 0.1, 0.3));
    spin
      .crossVectors(lever, dir)
      .normalize()
      .multiplyScalar((sheet ? 2.36 : 0.95) / Math.sqrt(parts.length));
  }
  const actor = rigid(
    pos,
    shapes,
    v,
    spin,
    mesh,
    {
      b,
      parts,
      pivot,
      sheet,
      coarse,
      collapse: collapse || !!parent?.data.collapse,
    },
    q,
  );
  actor.size = size;
  if (parent || collapse) {
    // Rapier linvel belongs to the centre of mass, not the mesh pivot.
    const com = V().copy(actor.body.worldCom());
    if (parent) v.copy(parent.body.velocityAtPoint(com));
    else fallMotion(parts[0].bend, com.sub(st.pos), spin, v);
    actor.body.setLinvel(v, true);
    actor.velocity.copy(v);
  }
  return actor;
}

// Split the original skin and the actual interior members, all in their
// existing local coordinates. Each release inherits its parent's motion.
function fractureGroup(group, options) {
  const first = group[0],
    grid = first.c.grid;
  const room = S.actors.length < (S.soft ? 113 : 213);
  const close = grid.pos.distanceTo(S.cam) < (S.soft ? 315 : 490);
  if (group.length === 1 && room && close && !first.crush) {
    const { c } = first;
    if (!first.frame && first.skin && (!first.cut || first.cut < 2)) {
      const fragments = cleave(first);
      if (fragments.length > 1) {
        for (const patch of fragments) release([patch], options);
        return;
      }
    }
    if (first.frame && !first.mode && !grid.b.landmark && !grid.b.tower) {
      if (first.skin)
        release(
          [
            {
              c,
              bend: first.bend,
              rim: first.rim,
              frame: false,
              skin: first.skin,
            },
          ],
          options,
        );
      release(
        [{ c, bend: first.bend, frame: true, mode: "deck", skin: null }],
        options,
      );
      release(
        [{ c, bend: first.bend, frame: false, mode: "post", skin: null }],
        options,
      );
      return;
    }
  }
  release(group, options);
}
function emitGroups(list, avg, options, linked = false) {
  if (!list.length) return;
  const budget = Math.max(
    2,
    Math.floor(((S.soft ? 135 : 240) - S.actors.length) * 0.42),
  );
  const groupSize = options.collapse
    ? Infinity
    : Math.max(avg, Math.ceil(list.length / budget));
  for (const group of groups(
    list,
    groupSize,
    linked && S.actors.length < (S.soft ? 153 : 254),
  )) {
    if (!options.collapse && options.power > 10) fractureGroup(group, options);
    else release(group, options);
  }
}
// Follow a fracture front from the actual point of contact. The available
// energy scales with speed squared, the cost of crossing a joint depends
// on prior damage, local material, and the direction of compression.
export function crushPortions(parts, at, high, speed = 14, normal = null) {
  if (parts.length < 2 || speed < 4.2) return [parts];
  const index = new Map(parts.map((p) => [p.c, p]));
  let start = parts[0].c,
    best = Infinity;
  for (const p of parts) {
    const c = p.c;
    const d = at
      ? displaced(c.point.clone(), p.bend).distanceToSquared(at)
      : c.hp;
    if (d < best) {
      best = d;
      start = c;
    }
  }
  const impact = speed ** 2;
  const reach = clamp(
    Math.cbrt(impact * Math.cbrt(parts.length) * 0.043),
    0.5,
    6.1,
  );
  const energy = new Map([[start, reach]]),
    todo = [start];
  for (let i = 0; i < todo.length; i++) {
    const c = todo[i],
      left = energy.get(c);
    for (const e of c.links) {
      const o = e.a === c ? e.b : e.a;
      if (!index.has(o) || e.broken) continue;
      const along = normal
        ? Math.abs(
            normal.x * (c.i - o.i) +
              normal.z * (c.k - o.k) +
              normal.y * (c.j - o.j),
          )
        : 0;
      const resistance =
        (0.76 + 0.47 * noise(e.a.id * 7123 + e.b.id)) *
        (o.core ? 1.39 : 1) *
        (0.49 + 0.51 * o.hp) *
        (1 - 0.48 * clamp(e.fatigue, 0, 1)) *
        (e.vertical ? 1.16 : 0.91) *
        (1 - 0.31 * along);
      const next = left - resistance;
      if (next <= 0 || next <= (energy.get(o) || 0) + 0.0001) continue;
      energy.set(o, next);
      todo.push(o);
    }
  }
  const crushed = [],
    rest = [];
  for (const p of parts) (energy.has(p.c) ? crushed : rest).push(p);
  const target = high ? 3 : clamp(Math.round(1.7 + speed * 0.19), 2, 8);
  const count = Math.max(1, Math.ceil(crushed.length / target));
  return [
    ...groups(crushed, count, true, at),
    ...groups(rest, Infinity, true, at),
  ];
}
function separate(a, portions) {
  const first = S.actors.length;
  for (const portion of portions) fractureGroup(portion, { parent: a });
  // Child colliders can have slightly different centroids. Remove the
  // net impulse introduced by this approximation, retaining local spin.
  let mass = 0;
  const correction = V().copy(a.body.linvel()).multiplyScalar(a.body.mass());
  const down = Math.max(0, -correction.y);
  for (let i = first; i < S.actors.length; i++) {
    const child = S.actors[i],
      m = child.body.mass();
    mass += m;
    correction.addScaledVector(child.velocity, -m);
  }
  if (mass > 0) {
    correction.divideScalar(mass);
    // A rotating frame can have an ascending edge. Do not turn that
    // motion into a launch, or give the remaining pieces extra momentum.
    let falling = 0;
    for (let i = first; i < S.actors.length; i++) {
      const child = S.actors[i];
      child.velocity.add(correction);
      falling += Math.max(0, -child.velocity.y) * child.body.mass();
    }
    const share = falling > 0 ? Math.min(1, down / falling) : 0;
    const lift = a.data.sheet ? Math.max(0, a.body.linvel().y) : 0;
    for (let i = first; i < S.actors.length; i++) {
      const child = S.actors[i];
      child.velocity.y = lift || Math.min(0, child.velocity.y) * share;
      child.body.setLinvel(child.velocity, true);
    }
    discard(a);
  }
}
// An exposed lower post can fold under a vertical contact. Only touch
// supports whose feet are inside the compressed patch of this fragment.
// The slab stays at its current position and then falls into the freed gap.
export function buckle(parts, point, speed) {
  if (!point || parts.length > 94 || speed < 7) return false;
  const grid = parts[0].c.grid;
  const occupied = new Set(parts.map((p) => p.c.id));
  const stride = grid.nx * grid.nz;
  let changed = false;
  for (const p of parts) {
    const c = p.c;
    if (!p.frame || p.mode || p.crush || occupied.has(c.id - stride)) continue;
    const foot = displaced(c.point.clone().sub(V(0, grid.dy * 0.5, 0)), p.bend);
    const distance = Math.hypot(
      (foot.x - point.x) / grid.dx,
      (foot.z - point.z) / grid.dz,
    );
    if (
      Math.abs(foot.y - point.y) > grid.dy * 1.12 ||
      distance > 1 + speed * 0.19
    )
      continue;
    const yieldSpeed =
      (c.core ? 11.8 : 7.7) *
      (0.68 + 0.32 * c.hp) *
      (0.89 + 0.2 * noise(c.id + 259));
    if (speed < yieldSpeed) continue;
    p.crush = clamp(
      0.24 + (speed - yieldSpeed) * 0.075 - distance * 0.06,
      0.14,
      0.83,
    );
    p.strain = 1;
    changed = true;
  }
  return changed;
}
function secondary(a) {
  const parts = a.data.parts;
  const high = S.actors.length > (S.soft ? 160 : 263),
    over = S.actors.length > (S.soft ? 242 : 390);
  if (parts.length === 1) {
    if (
      a.data.sheet &&
      a.age > 0.14 &&
      a.size.length() > 2.2 &&
      S.actors.length < (S.soft ? 104 : 200) &&
      (parts[0].cut || 0) < 2
    ) {
      const cut = cleave(parts[0]);
      if (cut.length > 1) {
        separate(
          a,
          cut.map((p) => [p]),
        );
      }
    }
    return;
  }

  const at = a.breakAt
    ?.clone()
    .sub(a.pos)
    .applyQuaternion(a.mesh.quaternion.clone().invert())
    .add(a.data.pivot);
  const normal = a.normal
    ?.clone()
    .applyQuaternion(a.mesh.quaternion.clone().invert());
  const speed = a.struck || a.severity || 10;
  const compression =
    a.data.collapse && !a.struck && (!normal || Math.abs(normal.y) > 0.52);
  if (lowDetail(parts[0].c.grid) && parts.length < 100) return;
  if (parts.length < (over ? 121 : high ? 40 : 2)) {
    if (compression && a.body.mass() > 2 && buckle(parts, at, speed)) {
      separate(a, [parts]);
    }
    return;
  }
  const portions = crushPortions(parts, at, high, speed, normal);
  if (compression) for (const portion of portions) buckle(portion, at, speed);
  if (portions.length < 2) return;
  if (a.stress > 0.57) {
    S.playSound?.("crack", a.pos, 0.6);
    cloud(a.breakAt || a.pos, 1, clamp(a.size.y * 0.61, 5, 21), 2.71, 2.4);
  }
  separate(a, portions);
}

function commit(st, prior, changed) {
  const b = st.b;
  S.damage = clamp(
    S.damage + ((b.loss - prior) * b.w * b.h * b.d * 100) / total,
    0,
    100,
  );
  if (st.pending.length) unstable.add(st);
  else unstable.delete(st);
  if (changed) fixedBody(b);
  if (changed || prior !== b.loss) dirty(b);
}
function notify(b, level) {
  if (S.hitEnd <= S.time || !S.affected) {
    S.affected = new Set();
    S.severity = 0;
  }
  S.affected.add(b);
  S.severity = Math.max(S.severity, level);
  S.hits = S.affected.size;
  S.hitEnd = S.time + 1.6;
}
function unsupported(st, free) {
  if (!free.length) return;
  notify(st.b, free.length > 5 ? 4 : 2);
  emitGroups(free, Infinity, { collapse: true }, true);
  const p = displaced(free[0].c.point.clone(), free[0].bend).add(st.pos);
  S.playSound?.(
    free.length > 5 ? "collapse" : "crack",
    p,
    clamp(0.19 + free.length / 20, 0.23, 1),
  );
  if (free.length > 3) cloud(p, 1, Math.min(18, st.dx * 1.6), 2.3, 1.7);
}
function affect(b, p, r, power, opt = {}) {
  if (!b.top) return false;
  const dx = Math.max(0, Math.abs(b.x - p.x) - b.w / 2),
    dz = Math.max(0, Math.abs(b.z - p.z) - b.d / 2),
    dy = opt.column ? 0 : Math.max(p.y - b.top, 0, -p.y);
  if (dx * dx + dy * dy + dz * dz >= r * r) return false;
  const existing = b.structure;
  const prior = b.loss || 0,
    st = (b.structure ??= new Structure(b));
  const { touched, cladding, failed, free } = opt.water
    ? st.inundate(p, opt.contacts)
    : st.hit(p, r, power, opt);
  if (!touched) {
    if (!existing) b.structure = null;
    return false;
  }
  commit(st, prior, failed.length + free.length > 0);
  notify(
    b,
    st.pending.length ? 3 : failed.length ? 2 : cladding.length ? 1 : 0,
  );
  if (opt.water && (failed.length || free.length))
    opt.water.brokenBuildings.add(b);
  const scaled = opt.silent ? power * 0.48 : power;
  emitGroups(cladding, cladding.length > 24 ? 5 : 1, {
    source: p,
    current: opt.current,
    power: scaled,
  });
  emitGroups(
    failed,
    failed.length > 64
      ? Math.ceil(failed.length / 18)
      : failed.length > 10
        ? 4
        : 1,
    { source: p, current: opt.current, power: scaled },
  );
  unsupported(st, free);
  if (cladding.length) {
    const at = cladding[0].c.point.clone().add(st.pos);
    S.playSound?.(
      b.villa ? "tile" : "glass",
      at,
      clamp(0.29 + cladding.length * 0.043, 0.23, 0.94),
    );
  }
  if (failed.length) {
    const at = failed[0].c.point.clone().add(st.pos);
    S.playSound?.("crack", at, clamp(0.31 + failed.length * 0.061, 0.29, 1));
    if (!opt.water)
      for (
        let i = 0;
        i < failed.length;
        i += Math.max(1, Math.ceil(failed.length / 5))
      ) {
        cloud(
          failed[i].c.point.clone().add(st.pos),
          1,
          st.dx * rnd(1.5, 2.61),
          rnd(1.45, 3.8),
          4.8,
        );
      }
  }
  return true;
}
function mark(p, r) {
  const g = new T.PlaneGeometry(2 * r, 2 * r);
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { noise: UFX() },
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "uniform sampler2D noise;varying vec2 v;void main(){float n=texture2D(noise,v*vec2(.5,.5)+.1).g;float a=1.-smoothstep(.19,.5,length(v-.5)+.089*(n-.5));gl_FragColor=vec4(vec3(.073,.064,.057)*(.6+n),a*.87);}",
  });
  const o = new T.Mesh(g, m);
  o.rotation.x = -PI / 2;
  o.position.set(p.x, 0.196, p.z);
  S.scene.add(o);
  marks.push(o);
  if (marks.length > 75) {
    let a = marks.shift();
    a.material.dispose();
    clearMesh(a);
  }
}
function UFX() {
  return { value: S.noise };
}
function tipTree(t, source, power) {
  if (t.dead || t.consumed) return;
  t.dead = true;
  t.tilt = 0;
  t.bend = clamp(0.65 + power / 28, 0.68, 2.4);
  t.fall = Math.atan2(t.x - source.x, t.z - source.z);
  S.treeDirty = true;
  if (t.h > 5)
    S.playSound?.(
      "trunk",
      V(t.x, t.y + 1, t.z),
      clamp(0.19 + t.h * 0.035, 0.28, 0.69),
    );
}
// A falling trunk can catch a passing vehicle or the next post. Only
// points within its finite length count. This runs once on first contact.
function treeContact(t) {
  if (t.h < 4.2 || t.consumed) return;
  const dx = Math.sin(t.fall),
    dz = Math.cos(t.fall);
  const hits = (x, z, r) => {
    const ax = x - t.x,
      az = z - t.z;
    const along = ax * dx + az * dz;
    return along > 1.3 && along < t.h * 0.95 && Math.abs(ax * dz - az * dx) < r;
  };
  for (const p of S.poles) {
    if (!p.consumed && !p.wrecked && hits(p.x, p.z, 0.72)) {
      bendPost(p, t, 12);
      if (t.windfall) S.stormLoss.posts++;
    }
  }
  for (const car of S.traffic) {
    if (!car.disabled && hits(S.carX(car), car.z, 1.22)) {
      scatterCar(car, V(dx, -0.39, dz), 5.6);
    }
  }
}
function scatterCar(car, delta, power, silent = false, flooded = false) {
  if (car.disabled) return;
  car.disabled = true;
  if (flooded) {
    // Flood contact occurs after the traffic draw list is prepared.
    const index = S.traffic.indexOf(car);
    S.cars.setMatrixAt(index, new T.Matrix4().makeScale(0, 0, 0));
    S.cars.instanceMatrix.needsUpdate = true;
  }
  const at = V(S.carX(car), 0.829, car.z);
  const mesh = new T.Mesh(S.cars.geometry.clone(), S.plain.clone());
  mesh.geometry.translate(0, -0.8, 0);
  mesh.material.color.copy(car.paint);
  S.scene.add(mesh);
  const q = new T.Quaternion().setFromAxisAngle(
    V(0, 1, 0),
    Math.atan(0.00102 * (car.z + 58)) + (car.s === -1 ? PI : 0),
  );
  const size = V(1.91, 1.53, 4.44);
  const v = delta
    .clone()
    .normalize()
    .add(V(0, 0.61, 0))
    .multiplyScalar(power * 0.39);
  if (flooded) v.copy(delta).multiplyScalar(power * 0.78);
  v.z -= car.s * (car.actualSpeed ?? car.v) * 0.43;
  const a = rigid(
    at,
    [{ center: V(), size }],
    v,
    flooded ? V(0, 0.17 * car.s, -v.x * 0.045) : V(v.z * 0.47, 1.3, -v.x * 0.5),
    mesh,
    null,
    q,
  );
  a.car = true;
  a.size = size;
  if (!silent) S.playSound?.(flooded ? "splash" : "metal", at, 0.62);
}
function bendPost(post, p, power) {
  if (post.wrecked || post.consumed) return;
  post.fall = Math.atan2(post.x - p.x, post.z - p.z);
  post.velocity = clamp(power * 0.052, 0.54, 2.1);
  post.moving = post.wrecked = true;
}
function waveImpulse(p, r, power) {
  for (const boat of S.boats || []) {
    if (boat.consumed) continue;
    const off = boat.m.position.clone().sub(p);
    off.y = 0;
    const k = 1 - off.length() / (r * 1.6);
    if (k <= 0) continue;
    boat.drift.addScaledVector(off.normalize(), power * k * 0.48);
    boat.pitchV += k * power * 0.059;
  }
}
// Optional material test in the existing city. Only the compressive
// stiffness and bearing strength of a patch of soil change. No impulse,
// scripted transforms, predetermined failures or extra debris.
export function settlement(b = S.houses[0]) {
  if (!b?.top || b.settled) return false;
  const st = (b.structure ??= new Structure(b));
  b.settled = true;
  const prior = b.loss || 0;
  st.focus.copy(st.pos);
  for (const c of st.cells)
    if (c.base) {
      const patch = 0.56 + (1.27 * c.point.x) / b.w + (0.35 * c.point.z) / b.d;
      c.soil = 1 - clamp(0.88 * patch, 0.02, 0.985);
    }
  const free = st.balance();
  st.update();
  commit(st, prior, !!free.length);
  dirty(b);
  notify(b, 3);
  S.playSound?.("strain", st.focus, 0.68);
  unsupported(st, free);
  return true;
}
export function strike(p, r, power, opt = {}) {
  if (!opt.burningVehicle && S.groundBattle)
    S.groundBattle.blast(p, r, power, opt);
  const water = openWater(p.x, p.z) && p.y < 3;

  for (let i = rubble.length - 1; i >= 0; i--) {
    const old = rubble[i];
    if (old.pos.distanceToSquared(p) > r * r * 1.52) continue;
    if (old.parked) {
      rubble.splice(i, 1);
      resume(old);
      continue;
    }
    const a = rigid(
      old.pos,
      old.shapes,
      V(),
      V(),
      old.mesh,
      old.data,
      old.mesh.quaternion,
    );
    a.size = old.size;
    a.car = old.car;
    a.bridge = old.bridge;
    a.age = 0.2;
    rubble.splice(i, 1);
  }

  if (water) {
    oceanRing(p, r);
    waveImpulse(p, r, power);
    S.playSound?.(r > 14 ? "plunge" : "splash", p, opt.silent ? 0.24 : 0.86);
    for (let i = 0; i < 5; i++)
      cloud(
        p.clone().add(V(rnd(-0.19, 0.19) * r, 0, rnd(-0.19, 0.19) * r)),
        2,
        r * rnd(0.54, 1.1),
        rnd(1.2, 2.3),
        power * 0.55,
      );
  } else if (!opt.silent) {
    if (!openWater(p.x, p.z) && p.y < Math.min(r * 0.8, 5)) mark(p, r * 0.58);
    if (!opt.cold)
      for (let i = 0; i < 4; i++)
        cloud(
          p
            .clone()
            .add(
              V(
                rnd(-0.14, 0.14) * r,
                rnd(0.03, 0.24) * r,
                rnd(-0.14, 0.14) * r,
              ),
            ),
          0,
          r * rnd(0.42, 0.91),
          rnd(0.53, 1.21),
          power * 0.22,
        );
    if (!opt.cold || p.y < 2)
      for (let i = 0; i < 3; i++)
        cloud(p, 3, r * rnd(0.39, 0.75), rnd(1.3, 2.52), power * 0.32);
  }
  if (!opt.silent) {
    const falloff = clamp(128 / (p.distanceTo(S.cam) + 16), 0.14, 1);
    S.shake = Math.max(S.shake, Math.min(1, (r / 32) * falloff));
    S.playSound?.(
      opt.thunder ? "thunder" : opt.harbor ? "harbor" : "impact",
      p,
      clamp(0.4 + r / 60, 0.38, 1) *
        (water ? 0.42 : 1) *
        (opt.distant ? 0.69 : 1),
      false,
      opt.event,
    );
    if (!opt.cold && !water) {
      S.flash = Math.max((opt.raid ? 0.065 : 0.27) * falloff, S.flash);
      S.flare.position.copy(p);
      S.flare.position.y += r * 0.34;
      S.flare.distance = r * 2.9;
      litUntil = S.time + 1.12;
    }
  }
  for (const a of S.actors) {
    if (a.dead) continue;
    const delta = a.pos.clone().sub(p),
      force = 1 - delta.length() / (r * 1.29);
    if (force <= 0) continue;
    delta.normalize();
    delta.y = a.data ? Math.min(0, delta.y) : delta.y + 0.27;
    a.body.applyImpulse(
      delta.multiplyScalar(
        force * power * a.body.mass() * (a.data?.sheet ? 0.52 : 0.32),
      ),
      true,
    );
    if (a.data && a.age > 0.11 && force > 0.37 && !opt.silent) {
      a.struck = power * force;
      a.breakAt = p.clone();
      a.normal = null;
    }
  }
  if (p.y < r + 4 || opt.column)
    for (const car of S.traffic) {
      if (car.disabled) continue;
      const delta = V(S.carX(car), 0.82, car.z).sub(p);
      if (opt.column) delta.y *= 0.16;
      if (delta.length() < r)
        scatterCar(car, delta, power * (1 - (0.65 * delta.length()) / r));
    }
  hitBridge(p, r, power);
  for (const b of S.houses) affect(b, p, r, power, opt);
  if (p.y < r + 25 || opt.column)
    for (const t of S.trees) {
      const height = opt.column ? 0 : Math.max(p.y - t.h, 0);
      if (
        !t.dead &&
        (t.x - p.x) ** 2 + (t.z - p.z) ** 2 + height * height < r * r * 0.87
      )
        tipTree(t, p, power);
    }
  if (p.y < r + 9 || opt.column)
    for (const post of S.poles) {
      const y = opt.column ? 0 : Math.max(p.y - 8.5, 0);
      if (y * y + (post.x - p.x) ** 2 + (post.z - p.z) ** 2 < r * r * 0.87)
        bendPost(post, p, power);
    }
}
const cap = 300;
let smoke;
function createParticles() {
  const fx = new T.PlaneGeometry(1, 1);
  const attrs = ["centerSize", "style"];
  for (let key of attrs)
    fx.setAttribute(
      key,
      new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4),
    );
  let mat = new T.ShaderMaterial({
    uniforms: {
      tex: { value: S.textures.fx },
      dustGrain: { value: S.noise },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
  attribute vec4 centerSize,style;
  varying vec2 vUV;
  varying float alpha,shade,plume;
  void main(){
   float k=style.x,angle=style.y;alpha=style.z;shade=style.w;plume=mod(k,2.);
   vUV=(vec2(mod(k,2.),1.-floor(k*.5))+.012+.976*uv)*.5;
   vec4 mv=viewMatrix*vec4(centerSize.xyz,1.);
   mv.xy+=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*position.xy*centerSize.w;
   gl_Position=projectionMatrix*mv;
  }`,
    fragmentShader: `uniform sampler2D tex, dustGrain;varying vec2 vUV;varying float alpha,shade,plume;
  void main(){
    vec2 uv=fract(vUV*2.);
    float d=distance(uv,vec2(.5));
    vec4 c=texture2D(tex,vUV);
    if(plume>.5){
      vec2 grain=texture2D(dustGrain,uv*.19+vec2(.022,-.051)*alpha).xy;
      d+=.15*(grain.x-.5)+.058*(grain.y-.5);
      c.rgb*=vec3(1.,.945,.905)*(.65+.57*grain.x+uv.y*.19);
      c.a*=1.-smoothstep(.16,.56,d);
    }
    float mask=1.-smoothstep(.30,.49,d);
    gl_FragColor=vec4(c.rgb*shade,c.a*alpha*mask);
    #include <colorspace_fragment>
  }`,
  });
  smoke = new T.InstancedMesh(fx, mat, cap);
  smoke.frustumCulled = false;
  smoke.count = 0;
  smoke.renderOrder = 8;
  S.scene.add(smoke);
}
export function cloud(p, k, size, life, velocity = 1) {
  if (dusts.length >= cap) dusts.shift();
  dusts.push({
    p: p.clone(),
    k,
    size,
    life,
    age: 0,
    v: V(
      rnd(-0.39, 0.39) * velocity,
      rnd(0.45, 0.93) * velocity,
      rnd(-0.39, 0.39) * velocity,
    ),
    angle: k === 2 ? rnd(-0.2, 0.2) : rnd(0, 6.28),
    spin: rnd(-0.58, 0.58),
  });
}
// Dust expands away from the contact, loses speed and drifts with
// the wind. These are transparent sprites, never solid debris.
function impactDust(p, k, count) {
  const n = Math.min(S.soft ? 7 : 12, Math.ceil(Math.sqrt(count)) + 2);
  const a0 = rnd(0, 6.28);
  for (let i = 0; i < n; i++) {
    const angle = a0 + (6.283 * i) / n + rnd(-0.3, 0.3),
      speed = (p.y < 6 ? 5.7 : 3.3) * k * rnd(0.54, 1.2);
    cloud(p, 1, rnd(2.9, 5.25) * k, rnd(2.4, 4.7), 0);
    const a = dusts[dusts.length - 1];
    a.v.set(
      Math.cos(angle) * speed,
      rnd(0.48, 1.14) * k,
      Math.sin(angle) * speed,
    );
    a.spin = rnd(-1.32, 1.32);
  }
}
function chunksFrame() {
  const { dt, windV } = S;
  let j = 0;
  dusts.sort(
    (a, b) => b.p.distanceToSquared(S.cam) - a.p.distanceToSquared(S.cam),
  );
  const { centerSize, style } = smoke.geometry.attributes;
  for (let a of dusts) {
    a.age += dt * (a.k === 1 || a.k === 3 ? 1 + S.rain * 0.73 : 1);
    let k = a.age / a.life;
    if (k >= 1) continue;
    a.p
      .addScaledVector(a.v, dt)
      .addScaledVector(
        windV,
        dt * (a.k === 0 ? 0.18 : 0.61) * Math.min(1, k * 3),
      );
    a.v.multiplyScalar(Math.exp(-dt * 0.63));
    if (a.k === 2) a.v.y -= 15 * dt;
    centerSize.setXYZW(
      j,
      a.p.x,
      a.p.y,
      a.p.z,
      a.size * (0.27 + Math.sqrt(k) * (a.k === 1 ? 1.54 : 1.12)),
    );
    style.setXYZW(
      j,
      a.k,
      a.angle + a.spin * k,
      (1 - k * k) * [1, 0.74, 0.96, 0.78][a.k],
      a.k === 0 ? 1.8 : [1, 0.8, 1.4, 0.31][a.k] * S.day * (1 - 0.44 * S.cloud),
    );
    dusts[j++] = a;
  }
  smoke.count = j;
  dusts.length = j;
  centerSize.needsUpdate = style.needsUpdate = true;
}
// Transfers are exclusive. Once the source leaves its batch or rigid body,
// its original surfaces travel with a single intake animation.
function detachPole(post) {
  const g = new Batch();
  function cut(mesh, lo, hi) {
    const { position, color } = mesh.geometry.attributes;
    for (let i = lo; i < hi; i += 4) {
      const pts = [];
      for (let j = i; j < i + 4; j++) {
        pts.push(V().fromBufferAttribute(position, j).toArray());
        position.setXYZ(j, post.x, 0, post.z);
      }
      g.face(...pts, new T.Color().fromBufferAttribute(color, i).getHex());
    }
    position.needsUpdate = true;
  }
  cut(S.postMesh, post.base, post.end);
  if (post.flag !== undefined) cut(S.flagMesh, post.flag, post.flag + 32);
  post.consumed = true;
  post.moving = false;
  return centerMesh(g.mesh(S.plain));
}
function centerMesh(mesh) {
  mesh.geometry.computeBoundingBox();
  const pivot = mesh.geometry.boundingBox.getCenter(V());
  mesh.geometry.translate(-pivot.x, -pivot.y, -pivot.z);
  mesh.position.copy(pivot);
  return mesh;
}
function liftTree(t) {
  const id = t.type,
    scale = [1.21, 0.962, 1.017, 1.38][id],
    y0 = [0.083, 0.035, 0.05, 0.07][id];
  const geo = new T.PlaneGeometry(t.h * scale, t.h, 1, 3);
  const a = geo.attributes.uv;
  for (let i = 0; i < a.count; i++)
    a.setXY(
      i,
      ((id % 2) + 0.012 + 0.976 * a.getX(i)) * 0.5,
      (1 - Math.floor(id * 0.5) + y0 + (0.99 - y0) * a.getY(i)) * 0.5,
    );
  S.looseTrees ??= new T.MeshBasicMaterial({
    map: S.textures.trees,
    side: T.DoubleSide,
    alphaTest: 0.39,
  });
  S.looseTrees.color.copy(S.treeMesh.material.color);
  const mesh = new T.Mesh(geo, S.looseTrees);
  mesh.rotation.set(t.dead ? t.tilt : 0, t.dead ? t.fall : -S.yaw, 0, "YXZ");
  mesh.position.set(t.x, t.y, t.z);
  mesh.translateY(t.h * 0.5);
  t.consumed = true;
  S.treeDirty = true;
  S.scene.add(mesh);
  return mesh;
}
export function harvest(center, radius, reach, take) {
  const r2 = reach * reach;
  // Absorb loose material first, releasing any resting colliders exactly once.
  const accept = (a) =>
    take(a.mesh, a.car ? "车辆" : a.bridge ? "桥梁" : "构件", !!a.car);
  for (const list of [rubble, S.afloat]) {
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i];
      if (a.pos.distanceToSquared(center) > r2) continue;
      list.splice(i, 1);
      removeRest(a);
      accept(a);
    }
  }
  for (const c of S.traffic) {
    if (c.disabled || V(S.carX(c), 0.829, c.z).distanceToSquared(center) > r2)
      continue;
    scatterCar(c, V(), 0, true);
  }
  for (const a of S.actors)
    if (!a.dead && a.pos.distanceToSquared(center) <= r2) {
      discard(a, true);
      accept(a);
    }
  for (const t of S.trees)
    if (
      !t.consumed &&
      V(t.x, t.y + t.h * 0.51, t.z).distanceToSquared(center) <= r2
    )
      take(liftTree(t), "树木");
  for (const t of S.poles)
    if (!t.consumed && V(t.x, 4, t.z).distanceToSquared(center) <= r2)
      take(detachPole(t), "路灯");
  for (const b of S.boats) {
    if (b.consumed || b.m.position.distanceToSquared(center) > r2) continue;
    const mesh = new T.Mesh(b.m.geometry.clone(), b.m.material);
    mesh.position.copy(b.m.position);
    mesh.quaternion.copy(b.m.quaternion);
    b.consumed = true;
    b.m.visible = false;
    S.scene.add(mesh);
    take(mesh, "船只");
  }
  if (S.absorbGuard) S.absorbGuard(center, reach, take);
  takeTraffic(center, reach, take);
  hitBridge(center, radius, 0, take);
  for (const b of S.houses) {
    if (!b.top) continue;
    const dx = Math.max(0, Math.abs(b.x - center.x) - b.w / 2),
      dz = Math.max(0, Math.abs(b.z - center.z) - b.d / 2),
      dy = Math.max(0, center.y - b.top);
    if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
    const st = (b.structure ??= new Structure(b));
    const origin = center.clone().sub(st.pos),
      prior = b.loss,
      parts = [];
    for (const c of st.cells) {
      if (c.frame && c.point.distanceToSquared(origin) <= radius * radius)
        parts.push(st.take(c, true));
    }
    if (!parts.length) continue;
    st.focus.copy(center);
    const free = st.balance(),
      loose = [];
    for (const piece of free) {
      if (piece.c.point.distanceToSquared(origin) <= r2) parts.push(piece);
      else loose.push(piece);
    }
    st.update();
    commit(st, prior, true);
    notify(b, 2);
    unsupported(st, loose);
    for (const clump of groups(
      parts,
      Math.max(7, Math.ceil(parts.length / (S.soft ? 3 : 6))),
    )) {
      const geom = new Batch().base(b.x, 0, b.z);
      for (const part of clump) drawPart(geom, part);
      if (geom.idx.length) take(centerMesh(geom.mesh()), "构件");
    }
    if (parts.length > 6) S.playSound?.("strain", st.pos, 0.28);
  }
  S.shadows = true;
}

export function attract(p, r) {
  // Swirling updraft belongs exclusively to the tornado.
  for (const a of S.actors) {
    if (a.dead) continue;
    const offset = p.clone().sub(a.pos);
    offset.y = 0;
    const d = offset.length();
    if (d > r) continue;
    if (d < 0.05 || a.pos.y - p.y > 147) continue;
    offset.normalize();
    const sheet = a.data?.sheet;
    const radial = 1 - d / r;
    const airspeed =
      clamp(r / 62, 0.15, 1) * clamp((155 - a.pos.y + p.y) / 50, 0, 1);
    // Air drag approaches a moving flow rather than adding velocity
    // forever. A sheet entrains quickly, a dense wall only rolls.
    const tangent = 39 * clamp(d / 11, 0, 1);
    const target = V(
      offset.x * 19 - offset.z * tangent,
      27 * radial + 6,
      offset.z * 19 + offset.x * tangent,
    );
    target.multiplyScalar(airspeed).sub(a.velocity);
    const response = sheet
      ? 2.36
      : a.car
        ? 0.88
        : 0.26 / Math.sqrt(a.data?.parts.length || 1);
    const portion = 1 - Math.exp(-response * S.dt * radial);
    a.body.applyImpulse(target.multiplyScalar(a.body.mass() * portion), true);
  }
}
// Sum individual contact impulses over a short physics interval. A weight
// balanced on two roofs shares its load. A glancing scrape carries little
// vertical force. Never turn a sustained contact into repeated blasts.
const compression = new Map(),
  stressPeaks = new Map();
let compressionTime = 0;
function pressure(handle, peak, other, vertical) {
  const a = byCollider.get(handle);
  if (!a?.data?.collapse || a.data.sheet || a.dead) return;
  const st = a.data.parts[0].c.grid;
  const cap =
    unitMass(st) *
    9.81 *
    Math.max(
      3.1,
      1.32 * Math.sqrt(a.data.parts.length),
      (1.22 * a.size.y) / st.dy,
    );
  const ratio = peak / cap;
  const b = fixed.get(other);
  const onBuilding =
    b && vertical > unitMass(st) * 9.81 * (lowDetail(st) ? 5 : 0.35);
  const high =
    a.data.parts.length > 6 &&
    ratio > 1.24 &&
    a.age > 0.11 &&
    !a.fracture &&
    ratio > (stressPeaks.get(a)?.ratio || 0);
  if (!high && !onBuilding) return;
  const self = world.getCollider(handle),
    against = world.getCollider(other);
  if (!self || !against) return;
  world.contactPair(self, against, (m) => {
    const n = m.numSolverContacts();
    if (!n) return;
    const p = V();
    for (let i = 0; i < n; i++) p.add(m.solverContactPoint(i));
    p.multiplyScalar(1 / n);
    if (high) stressPeaks.set(a, { p, ratio, normal: V().copy(m.normal()) });
    if (
      !onBuilding ||
      Math.abs(m.normal().y) < 0.48 ||
      p.y > a.body.worldCom().y + 0.12
    )
      return;
    let entry = compression.get(b);
    if (!entry) compression.set(b, (entry = { points: [], prev: new Map() }));
    const impulse =
      Math.min(vertical, Math.max(a.body.mass() * 9.81 * 5, cap * 4)) * step;
    for (let i = 0; i < n; i++)
      entry.points.push({
        p: V().copy(m.solverContactPoint(i)),
        impulse: impulse / n,
      });
  });
}
function pressureStep() {
  for (const [a, peak] of stressPeaks) {
    a.stress =
      (a.stress || 0) + step * Math.min(4.5, (peak.ratio - 1.24) * 0.87);
    if (a.stress > 0.57) {
      a.breakAt = peak.p;
      a.fracture = true;
      a.normal = peak.normal;
      a.severity = clamp(7 + Math.sqrt(peak.ratio) * 2, 8, 21);
    }
  }
  stressPeaks.clear();
  compressionTime += step;
}
function supportFrame() {
  if (compressionTime < (crowded() && unstable.size > 3 ? 0.2 : 0.115)) return;
  for (const [b, r] of compression) {
    if (!b.top) {
      compression.delete(b);
      continue;
    }
    const st = (b.structure ??= new Structure(b));
    const scale = 1 / (9.81 * unitMass(st) * compressionTime);
    const loads = new Map();
    for (const entry of r.points)
      spreadLoad(st, entry.p, entry.impulse * scale, loads);
    r.points.length = 0;
    for (const [c, old] of r.prev) {
      if (!c.frame) continue;
      const f = loads.get(c) || 0;
      // Ring-down of a short impact. Do not retain a ghost weight.
      if (old > f && old > 0.38) loads.set(c, 0.46 * old + 0.54 * f);
    }
    let changed = false;
    for (const [c, old] of r.prev) {
      const f = loads.get(c) || 0;
      if (Math.abs(f - old) > 0.16 * Math.max(3, old) || !f) changed = true;
    }
    for (const [c, f] of loads) if (f > 0.36 && !r.prev.has(c)) changed = true;
    if (changed) {
      const prior = b.loss || 0;
      for (const c of r.prev.keys()) c.extra = 0;
      let most = 0;
      for (const [c, f] of loads) {
        c.extra = f;
        if (f > most) {
          most = f;
          st.focus.copy(c.point).add(st.pos);
        }
      }
      r.prev = loads;
      const free = st.balance();
      st.update();
      commit(st, prior, !!free.length);
      unsupported(st, free);
    }
    if (!loads.size) compression.delete(b);
  }
  compressionTime = 0;
}
function contact(h1, h2) {
  const a = byCollider.get(h1);
  if (!a || a.dead || a.age < 0.12) return;
  const other = byCollider.get(h2);
  const relative = a.velocity.clone();
  if (other) relative.sub(other.velocity);
  if (relative.lengthSq() < 12 && !a.data?.collapse && !other?.data?.collapse)
    return;
  const col1 = world.getCollider(h1),
    col2 = world.getCollider(h2);
  if (!col1 || !col2) return;
  world.contactPair(col1, col2, (m) => {
    if (!m.numSolverContacts()) return;
    const normal = V().copy(m.normal());
    for (let i = 0; i < m.numSolverContacts(); i++) {
      const p = V().copy(m.solverContactPoint(i));
      const v = relative.clone();
      if (a.spinIn) v.add(V().crossVectors(a.spinIn, p.clone().sub(a.comIn)));
      if (other?.spinIn)
        v.sub(V().crossVectors(other.spinIn, p.clone().sub(other.comIn)));
      const speed = Math.abs(v.dot(normal));
      if (speed > 3.7 && (!a.contact || a.contact.speed < speed))
        a.contact = { p, speed, b: fixed.get(h2), other, normal };
    }
  });
}
function collide(a, hits) {
  const { p, speed, b, other } = a.contact;
  a.normal = a.contact.normal;
  a.contact = null;
  a.breakAt = p;
  const count = a.data?.parts.length || 1;
  const sheet = a.data?.sheet;
  if (p.y < 0.46 && roadDepth(p.x, p.z) > 0.013) {
    S.puddleHit?.(p, speed);
    S.playSound?.("pool", p, clamp(speed / 36, 0.085, 0.42));
  }
  // Once loose cladding has landed, its tiny bounces are part of
  // the first recorded sound. Only a harder new impact can ring again.
  if (
    !a.lastRing ||
    S.time - a.lastRing > 0.78 ||
    speed > (a.lastSpeed || 0) * 1.6
  ) {
    a.lastRing = S.time;
    a.lastSpeed = speed;
    S.playSound?.(
      a.car || a.bridge
        ? "steel"
        : sheet
          ? a.data.b?.villa
            ? "tileFall"
            : "tinkle"
          : count > 5
            ? "rubble"
            : "drop",
      p,
      clamp((speed - 2) / 18, 0.14, 1),
    );
  }
  if (!sheet && !a.car && speed > 6.1) {
    const k = clamp((Math.cbrt(count) * speed) / 13, 0.34, 4);
    cloud(p, 1, 4.4 * k, rnd(1.5, 2.75), 3.7 + k);
    if (count >= 4 && a.data?.collapse && !a.dusted) {
      a.dusted = true;
      impactDust(p, k, count);
    }
    S.shake = Math.max(
      S.shake,
      clamp((k * 11) / (p.distanceTo(S.cam) + 20), 0, 0.38),
    );
    if (count > 8) S.playSound?.("collapse", p, clamp(k * 0.34, 0.13, 0.86));
    if (
      b &&
      speed > 7.5 &&
      (b !== a.data?.b || count > 3 || speed > 21) &&
      (!other || other.data?.b !== b)
    ) {
      const radius = clamp(3.2 + k * 2.14, 3, 14);
      if (!hits.has(b) || hits.get(b).speed < speed)
        hits.set(b, { p, speed, radius });
    }
    if (p.y < 7) {
      const extent = Math.min(9, 1.9 + k);
      for (const t of S.trees)
        if (
          !t.dead &&
          Math.abs(t.z - p.z) < extent &&
          Math.abs(t.x - p.x) < extent
        )
          tipTree(t, p, speed);
      for (const pole of S.poles)
        if (!pole.wrecked && Math.hypot(pole.x - p.x, pole.z - p.z) < extent)
          bendPost(pole, p, speed);
      for (const car of S.traffic)
        if (
          !car.disabled &&
          Math.abs(car.z - p.z) < extent &&
          Math.abs(S.carX(car) - p.x) < extent
        )
          scatterCar(car, V(S.carX(car), 0.25, car.z).sub(p), speed * 0.72);
    }
  }
  if (speed > (sheet ? 6.8 : 8.25) && (count > 1 || sheet)) {
    a.fracture = true;
    a.severity = speed;
  }
}
// Exchange a rigid body for a waterborne copy of its state, retaining
// the very same render mesh, entry direction, momentum and spin.
function wetDepth(a) {
  const q = a.mesh.quaternion;
  const vertical = V(0, 1, 0).applyQuaternion(q.clone().invert());
  return (
    0.49 *
    (Math.abs(vertical.x) * a.size.x +
      Math.abs(vertical.y) * a.size.y +
      Math.abs(vertical.z) * a.size.z)
  );
}
function removeFloat(a) {
  if (a.car) a.mesh.material.dispose();
  clearMesh(a.mesh);
}
function enterWater(a, y) {
  const speed = Math.max(0, -a.velocity.y);
  const p = V(a.pos.x, y, a.pos.z),
    r = clamp(a.size.length() * (0.56 + 0.042 * speed), 1.2, 32);
  a.spin = V().copy(a.body.angvel()).multiplyScalar(0.68);
  discard(a, true);
  a.submerged = 0;
  a.floating = !!a.data?.sheet;
  a.velocity.multiplyScalar(0.52);
  a.velocity.y = clamp(a.velocity.y, -11, 0);
  S.afloat.push(a);
  oceanRing(p, r);
  waveImpulse(p, r, r * 0.79);
  S.playSound?.(r > 4.5 ? "plunge" : "splash", p, clamp(r / 12, 0.23, 0.93));
  const n = Math.ceil(r / 4.5);
  for (let i = 0; i < n; i++) {
    const angle = (Math.PI * 2 * i) / n,
      off = r * 0.31;
    cloud(
      V(p.x + off * Math.cos(angle), y, p.z + off * Math.sin(angle)),
      2,
      r * rnd(0.47, 0.81),
      rnd(1.13, 2.4),
      rnd(5, 9) + speed * 0.31,
    );
  }
  if (S.afloat.length > 112) removeFloat(S.afloat.shift());
}
function floatFrame() {
  const dt = S.dt,
    arr = S.afloat;
  for (let i = arr.length - 1; i >= 0; i--) {
    const a = arr[i],
      p = a.pos,
      v = a.velocity,
      mesh = a.mesh;
    const t = (a.submerged += dt),
      y = waterHeight(p.x, p.z);
    const slopeX =
      (waterHeight(p.x + 2, p.z) - waterHeight(p.x - 2, p.z)) * 0.25;
    const slopeZ =
      (waterHeight(p.x, p.z + 2) - waterHeight(p.x, p.z - 2)) * 0.25;
    const light = a.floating || (a.car && t < 1.46);
    const h = wetDepth(a),
      depth = clamp((y + h - p.y) / Math.max(0.36, 2 * h), 0, 1);
    const drag = light ? 2.36 : 1.04;
    const lift = light ? 16.8 : 5.82;
    v.y += dt * (-9.81 + lift * depth - clamp(v.y, -7, 7) * depth * drag);
    v.x +=
      dt *
      depth *
      (S.windV.x * (light ? 0.18 : 0.025) - slopeX * 6.4 - v.x * 0.83);
    v.z +=
      dt *
      depth *
      (S.windV.z * (light ? 0.18 : 0.025) - slopeZ * 6.4 - v.z * 0.83);
    p.addScaledVector(v, dt);
    mesh.position.copy(p);
    a.spin.multiplyScalar(Math.exp(-dt * depth * 1.1));
    mesh.rotateX(dt * (a.spin.x - slopeZ * 0.37));
    mesh.rotateY(dt * a.spin.y);
    mesh.rotateZ(dt * (a.spin.z + slopeX * 0.37));
    if (!openWater(p.x, p.z)) {
      const bed = ground(p.x, p.z);
      if (bed >= y - 0.07) {
        p.y = bed + wetDepth(a) * 0.87;
        mesh.position.copy(p);
        v.setScalar(0);
        a.spin.setScalar(0);
        deposit(a);
        arr.splice(i, 1);
        continue;
      }
    }
    if (p.y + h < y - 3 || t > 23) {
      removeFloat(a);
      arr.splice(i, 1);
    }
  }
}
// Trees and posts respond to the local bending moment. Sample unsteady
// wind in bands. Recovery between peaks makes gust duration significant.
let windDebt = 0;
function loadObject(o, pressure, dt) {
  const elapsed = Math.max(dt, S.time - (o.sampledAt ?? S.time));
  o.sampledAt = S.time;
  o.stress =
    (o.stress || 0) * Math.exp(-elapsed * 0.189) +
    dt * Math.max(0, pressure - 1);
  return o.stress > 1;
}
function galeFrame() {
  if (!S.hasWeather || S.gust < 27) {
    windDebt = 0;
    return;
  }
  windDebt += S.dt;
  if (windDebt < 0.2) return;
  const dt = windDebt;
  windDebt = 0;
  const dir = S.windV.clone().normalize();
  const local = (o, y) => S.gust * gustFactor(o.x, o.z) * exposure(o.x, y, o.z);
  const source = (o) => V(o.x - dir.x, 0, o.z - dir.z);
  for (const t of S.trees) {
    if (t.dead || t.consumed || t.h < 4.2) continue;
    const strength = 51 + noise(Math.round(t.x * 128 + t.z * 491)) * 59;
    const resistance = strength * (1 - 0.188 * S.soil);
    const stress =
      (local(t, t.h * 0.69) / resistance) ** 2 * clamp(t.h / 9, 0.6, 1.31);
    if (loadObject(t, stress, dt)) {
      tipTree(t, source(t), 11);
      t.windfall = true;
      S.stormLoss.trees++;
    }
  }
  for (const p of S.poles) {
    if (p.wrecked || p.consumed) continue;
    const resistance = 43.9 + noise(Math.round(p.x * 117 + p.z * 373)) * 38;
    if (loadObject(p, (local(p, 8.1) / resistance) ** 2, dt)) {
      bendPost(p, source(p), 12);
      S.stormLoss.posts++;
      S.playSound?.("metal", V(p.x, 2, p.z), 0.27);
    }
  }
  if (S.actors.length > 139) return;
  let next,
    level = 0;
  for (const b of S.houses) {
    if (!b.top || b.removed || b.shed >= 5 || b.structure?.pending.length)
      continue;
    const damage = Math.min(1, (b.loss || 0) * 6);
    const capacity =
      (b.villa ? 38.5 : b.h > 55 ? 42.7 : 45) + noise(781 * b.index + 227) * 44;
    const relative =
      (local(b, b.top * 0.94) * (1 + 0.44 * damage)) /
      (capacity + 2.7 * (b.shed || 0));
    if (!loadObject(b, relative ** 2, dt)) continue;
    // Limit expensive mesh changes per update. Keep pressure on the
    // other buildings so the storm front moves through them over time.
    if (b.stress > level) {
      level = b.stress;
      next = b;
    }
  }
  if (next) {
    next.stress = 0;
    peel(next, S.windV);
  }
}
function peel(b, wind) {
  const prior = b.loss || 0;
  const st = (b.structure ??= new Structure(b));
  const d = wind.clone().normalize();
  let selected,
    highest = -Infinity,
    weak;
  for (const c of st.cells) {
    if (!c.frame) continue;
    if (
      !c.core &&
      c.shell &&
      c.hp < 0.43 &&
      !c.skin &&
      (!weak || weak.hp > c.hp)
    )
      weak = c;
    if (!c.skin) continue;
    const edge = ((c.point.x * d.x) / b.w + (c.point.z * d.z) / b.d) * 2;
    const top = c.point.y / b.h;
    const damaged = 1 - c.finish + 0.41 * (1 - c.hp);
    const loosened = c.links.some((e) => {
      const n = e.a === c ? e.b : e.a;
      return e.broken || (!n.skin && n.shell);
    });
    const score =
      top * (b.villa ? 1.9 : 1.04) +
      Math.abs(edge) * 0.65 +
      damaged * 2.6 +
      (loosened ? 0.39 : 0) +
      noise(c.id + 351 * b.index) * 0.35;
    if (score > highest) {
      selected = c;
      highest = score;
    }
  }
  if (weak && wind.length() > 38) {
    // Wind fatigue can finish a cracked exposed member. Only the support
    // graph can release the rest of the building.
    affect(
      b,
      weak.point.clone().add(st.pos),
      Math.min(st.dx, st.dz, st.dy) * 0.65,
      2.1,
      { cold: true, silent: true },
    );
    return;
  }
  if (!selected) return;
  // Transfer ownership of the exact skin triangles, with their original
  // texture coordinates. Never create solids to dress up a gust.
  const part = st.take(selected, false);
  st.focus.copy(selected.point).add(st.pos);
  const free = st.balance();
  st.update();
  commit(st, prior, !!free.length);
  unsupported(st, free);
  const a = release([part], { source: st.pos });
  b.shed = (b.shed || 0) + 1;
  S.stormLoss.panels++;
  if (!a) return;
  const normal = V(
    selected.point.x / b.w,
    0,
    selected.point.z / b.d,
  ).normalize();
  const lift = selected.point.y / b.h;
  const air = wind
    .clone()
    .multiplyScalar(0.13 + 0.09 * lift)
    .addScaledVector(normal, 4.7);
  air.y = 2.2 + 5.9 * lift;
  a.body.setLinvel(air, true);
  a.body.setAngvel(V(-d.z * 1.7, 0.46, d.x * 1.7), true);
  S.playSound?.(b.villa ? "tile" : "glass", a.pos, 0.32);
}

// A migrating vortex first catches loose surfaces at the perimeter,
// then loads the nearest exposed bay and lifts detached objects.
export function whirlwind(p, scale) {
  const radius = 39 * scale;
  if (radius < 1) return;
  const source = (o) => {
    const dx = o.x - p.x,
      dz = o.z - p.z;
    return V(o.x + dx * 0.53 - dz, 0, o.z + dz * 0.53 + dx);
  };
  const dist = (o) => Math.hypot(o.x - p.x, o.z - p.z);
  for (const t of S.trees)
    if (
      !t.dead &&
      !t.consumed &&
      dist(t) < radius * (0.54 + 0.03 * Math.min(11, t.h))
    ) {
      tipTree(t, source(t), 23);
      t.windfall = true;
      if (t.h >= 4.2) S.stormLoss.trees++;
    }
  for (const a of S.poles)
    if (!a.wrecked && !a.consumed && dist(a) < radius * 0.63) {
      bendPost(a, source(a), 19);
      S.stormLoss.posts++;
    }
  for (const c of S.traffic) {
    const x = S.carX(c),
      z = c.z;
    if (!c.disabled && dist({ x, z }) < radius * 0.42)
      scatterCar(c, V(x, 5, z).sub(source({ x, z })), 18, true);
  }
  for (const b of S.houses) {
    if (!b.top) continue;
    const x = clamp(p.x, b.x - b.w * 0.47, b.x + b.w * 0.47);
    const z = clamp(p.z, b.z - b.d * 0.47, b.z + b.d * 0.47);
    const gap = dist({ x, z });
    if (gap > radius) continue;
    if (gap < radius * 0.48) {
      const load = 1 - gap / radius;
      affect(b, V(x, b.top * 0.68, z), Math.min(17, radius * 0.54), 21 * load, {
        column: true,
        cold: true,
        silent: true,
      });
    } else if (
      !b.structure?.pending.length &&
      S.actors.length < 130 &&
      !(b.shed >= 5)
    ) {
      const air = V(x, 0, z)
        .sub(source({ x, z }))
        .normalize()
        .multiplyScalar(59 * scale);
      peel(b, air);
    }
  }
  for (const b of S.boats) {
    if (b.consumed) continue;
    const q = b.m.position,
      k = 1 - dist(q) / (radius * 1.65);
    if (k > 0) {
      b.drift.addScaledVector(V(q.x, 0, q.z).sub(source(q)).normalize(), 6 * k);
      b.pitchV += k * 0.38;
    }
  }
}

// Dust escapes at newly ruptured exterior joints. No solid or particles
// are emitted from intact bays, and rain quickly suppresses fine dust.
function ventJoints(st) {
  if (
    !st.fractures?.length ||
    (st.puff !== undefined && S.time - st.puff < 0.14) ||
    distant(st)
  )
    return;
  const count = Math.min(
    S.soft ? 3 : 6,
    Math.ceil(Math.sqrt(st.fractures.length)),
  );
  let emitted = 0,
    last = null;
  for (const joint of st.fractures) {
    const c = joint.b || joint;
    if (!c.shell && !joint.a?.shell) continue;
    const point = c.point.clone();
    if (joint.a) point.lerp(joint.a.point, 0.5);
    else point.y = 0.28;
    const normal = V(point.x / st.b.w, 0, point.z / st.b.d).normalize();
    point.addScaledVector(normal, Math.min(st.dx, st.dz) * 0.48);
    displaced(point, st.bend).add(st.pos);
    if (last && point.distanceToSquared(last) < st.dx * st.dx * 1.6) continue;
    last = point;
    const vigor =
      clamp(0.65 + 0.16 * joint.load, 0.7, 1.45) * (1 - 0.5 * S.rain);
    cloud(point, 1, st.dx * 0.98 * vigor, 1.38 + vigor * 0.34, 0);
    const dust = dusts.at(-1);
    dust.v
      .copy(normal)
      .multiplyScalar((2.1 + Math.min(3, st.bend?.speed || 0)) * vigor);
    dust.v.y = point.y < 1 ? 0.85 : -0.58;
    if (++emitted === count) break;
  }
  if (emitted) st.puff = S.time;
}
export function physicsFrame() {
  bridgeFrame();
  galeFrame();
  if (S.surge) floodFrame(S.surge, tipTree, bendPost, scatterCar, affect);
  floatFrame();
  S.flare.intensity =
    litUntil > S.time ? Math.pow(litUntil - S.time, 2.1) * 1240 : 0;
  for (const st of unstable) {
    const prior = st.b.loss;
    st.elapsed = (st.elapsed || 0) + S.dt;
    const coarse = lowDetail(st);
    if (st.elapsed < (coarse ? 0.134 : 0.03)) continue;
    const free = st.progress(st.elapsed);
    st.elapsed = 0;
    const near = !distant(st);
    if (
      st.poseChanged &&
      (free?.length ||
        !st.pending.length ||
        !st.poseTime ||
        S.time - st.poseTime > (coarse ? 0.49 : near ? 0.078 : 0.22))
    ) {
      st.poseChanged = false;
      st.poseTime = S.time;
      if (!free?.length && !st.poseOnly()) dirty(st.b);
      if (!st.pending.length && !free?.length) fixedBody(st.b);
    }
    if (!free && !st.pending.length) unstable.delete(st);
    if (free) {
      commit(st, prior, free.length > 0);
      ventJoints(st);
      if (!free.length) S.playSound?.("strain", st.focus, 0.47);
      unsupported(st, free);
    }
  }
  wakePiles();
  if (S.actors.length) {
    debt += S.dt;
    while (debt + 1e-8 >= step) {
      for (const a of S.actors) {
        if (a.dead || a.parked || a.body.isSleeping()) continue;
        a.velocity.copy(a.body.linvel());
        if (a.data?.collapse && a.data.parts.length > 6) {
          (a.spinIn ??= V()).copy(a.body.angvel());
          (a.comIn ??= V()).copy(a.body.worldCom());
          a.stress = Math.max(0, (a.stress || 0) - step * 0.47);
        }
        const here = a.body.translation(),
          wet = openWater(here.x, here.z);
        // After clearing its parent, a sheet also collides with adjacent roofs.
        const b = a.data?.b;
        const separated =
          a.data?.sheet &&
          !a.clear &&
          b &&
          (Math.abs(here.x - b.x) > b.w * 0.5 + a.size.length() * 0.5 ||
            Math.abs(here.z - b.z) > b.d * 0.5 + a.size.length() * 0.5 ||
            here.y > b.top + a.size.length() * 0.5);
        if (separated) a.clear = true;
        if (wet !== !!a.atSea || separated) {
          a.atSea = wet;
          for (const collider of a.colliders)
            collider.setCollisionGroups(
              a.data?.sheet
                ? wet
                  ? a.clear
                    ? 0x00080005
                    : 0x00080004
                  : a.clear
                    ? 0x00080007
                    : 0x00080006
                : wet
                  ? 0x0004fffd
                  : 0x0004ffff,
            );
        }
        if (a.data?.sheet && a.pos.y > 1.3) {
          const wind = S.windV.clone().sub(a.velocity);
          wind.y = 0;
          a.body.applyImpulse(
            wind.multiplyScalar(0.23 * step * a.body.mass()),
            false,
          );
        }
      }
      world.step(queue);
      debt -= step;
      queue.drainContactForceEvents((ev) => {
        const force = ev.maxForceMagnitude(),
          weight = Math.abs(ev.totalForce().y);
        pressure(ev.collider1(), force, ev.collider2(), weight);
        pressure(ev.collider2(), force, ev.collider1(), weight);
      });
      pressureStep();
      queue.drainCollisionEvents((h1, h2, start) => {
        if (start) {
          contact(h1, h2);
          contact(h2, h1);
        }
      });
      wakePiles();
      for (const a of S.actors)
        if (!a.dead && !a.parked && a.data && !a.body.isSleeping())
          settleMotion(a, step);
    }
  } else debt = 0;
  supportFrame();
  const hits = new Map();
  const current = S.actors.length;
  for (let i = 0; i < current; i++) {
    const a = S.actors[i];
    if (a.dead || a.parked) continue;
    a.age += S.dt;
    const { mesh, body } = a;
    a.pos.copy(body.translation());
    mesh.position.copy(a.pos);
    mesh.quaternion.copy(body.rotation());
    const pool = roadDepth(a.pos.x, a.pos.z);
    const slickness = S.wet * 0.2 + Math.min(0.13, pool);
    if (Math.abs((a.slickness ?? -1) - slickness) > 0.024) {
      a.slickness = slickness;
      for (const col of a.colliders)
        col.setFriction((a.data?.collapse ? 0.53 : 0.74) - slickness);
    }
    if (openWater(a.pos.x, a.pos.z)) {
      const sea = waterHeight(a.pos.x, a.pos.z);
      if (a.pos.y - wetDepth(a) <= sea + 0.08) {
        enterWater(a, sea);
        continue;
      }
    }
    if (a.contact) collide(a, hits);
    if (a.fracture || a.struck) {
      secondary(a);
      a.struck = a.fracture = false;
      if (a.dead || a.parked) continue;
    }
    if (a.age < 2.8 && a.pos.distanceToSquared(S.cam) < 170000)
      S.shadows = true;
    const spin = body.angvel();
    const moving =
      a.velocity.lengthSq() +
      a.size.lengthSq() * 0.1 * (spin.x ** 2 + spin.y ** 2 + spin.z ** 2);
    if (
      body.isSleeping() ||
      (a.age > 1.1 && moving < (current > 220 ? 0.19 : 0.025))
    )
      a.sleepTime += S.dt;
    else a.sleepTime = 0;
    if (a.pos.y < -6 || a.pos.lengthSq() > 3000 ** 2) discard(a);
    else if (
      a.sleepTime > (body.isSleeping() ? 0.04 : current > 210 ? 0.59 : 2.6)
    )
      settle(a);
  }
  for (const [b, h] of hits)
    affect(b, h.p, h.radius, clamp(0.86 * h.speed, 5, 21));
  S.actors = S.actors.filter((a) => !a.dead && !a.parked);
  rebuild();
  chunksFrame();
}
export function resetPhysics() {
  clearWrecks();
  clearSurge();
  clearRunoff();
  windDebt = 0;
  S.soil = 0;
  S.stormLoss = { trees: 0, posts: 0, panels: 0 };
  S.clearStorm?.();
  for (const list of [S.houses, S.trees, S.poles])
    for (const o of list) {
      o.stress = o.shed = 0;
      o.sampledAt = S.time;
    }
  for (const car of S.traffic) {
    car.depth = 0;
    car.braking = false;
  }
  for (const boat of S.boats || []) boat.heel = 0;
  clearSea();
  restoreBridge();
  resetWardens();
  for (const a of S.afloat) removeFloat(a);
  S.afloat.length = 0;
  for (const a of S.actors) discard(a);
  for (const a of rubble) {
    removeRest(a);
    if (a.car) a.mesh.material.dispose();
    clearMesh(a.mesh);
  }
  S.actors.length = rubble.length = dusts.length = 0;
  unstable.clear();
  compression.clear();
  stressPeaks.clear();
  compressionTime = 0;
  debt = 0;
  for (const b of S.houses)
    if (b.structure) {
      b.structure = null;
      b.settled = false;
      b.top = b.h;
      b.loss = 0;
      dirty(b);
      fixedBody(b);
    }
  for (const m of marks) {
    m.material.dispose();
    clearMesh(m);
  }
  marks.length = 0;
  for (const t of S.trees) {
    t.consumed = false;
    t.dead = false;
    t.windfall = false;
    t.tilt = 0;
    t.bend = 0;
  }
  for (const c of S.traffic) {
    c.disabled = false;
    c.brake = 1;
  }
  for (const p of S.poles) {
    p.consumed = false;
    p.tilt = p.velocity = 0;
    p.moving = p.wrecked = false;
  }
  for (const [mesh, source] of [
    [S.postMesh, S.postSource],
    [S.flagMesh, S.flagSource],
  ]) {
    const attr = mesh.geometry.attributes.position;
    attr.array.set(source);
    attr.needsUpdate = true;
  }
  S.roadObstacles = [];
  for (const boat of S.boats || []) {
    boat.m.visible = true;
    boat.consumed = false;
    boat.drift.setScalar(0);
    boat.seaPitch = boat.seaRoll = boat.pitch = boat.pitchV = 0;
  }
  litUntil = debt = 0;
  S.damage = 0;
  S.hits = 0;
  S.affected = null;
  S.hitEnd = 0;
  S.severity = 0;
  S.treeDirty = true;
  S.shadows = true;
  S.flash = 0;
  S.shake = 0;
  S.cool.fill(0);
  S.stopSounds?.();
  refreshShadows();
  rebuild();
  chunksFrame();
}
