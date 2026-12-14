import { V, T, clamp } from "./core.js";
import { displaced } from "./distress.js";
import { boxes } from "./structure.js";
import { partMass } from "./bearing.js";

// One dimensionless grid weight represents the material in one floor bay.
// It does not change when a section is cut into smaller collision proxies.
export const unitMass = (st) => st.dx * st.dz * (st.b.villa ? 0.255 : 0.39);
export function materialMass(parts) {
  return parts.reduce((m, p) => m + partMass(p), 0) * unitMass(parts[0].c.grid);
}

export function fittedBox(center, size, bend, pivot) {
  const out = { size, center };
  if (bend) {
    const vector = (x, y, z) => {
      const h = V(x * 0.5, y * 0.5, z * 0.5);
      return displaced(center.clone().add(h), bend).sub(
        displaced(center.clone().sub(h), bend),
      );
    };
    const x = vector(size.x, 0, 0),
      y = vector(0, size.y, 0),
      z = vector(0, 0, size.z);
    const normal = V().crossVectors(z, x).normalize();
    if (normal.y > 0.4) {
      const vx = x.normalize(),
        vz = V().crossVectors(vx, normal).normalize();
      out.rotation = new T.Quaternion().setFromRotationMatrix(
        new T.Matrix4().makeBasis(vx, normal, vz),
      );
      size.y = clamp(normal.dot(y), size.y * 0.4, size.y * 1.04);
    }
    const low = displaced(center.clone().add(V(0, -size.y * 0.5, 0)), bend);
    const top = displaced(center.clone().add(V(0, size.y * 0.5, 0)), bend);
    displaced(center, bend);
    // Keep an inscribed vertical extent at the seam. A box spanning the
    // distorted transition must not extend across the neighbouring deck.
    if (size.y > 1.3) {
      center.y = (low.y + top.y) * 0.5;
      size.y = Math.max(0.31, Math.min(size.y, top.y - low.y));
    }
  }
  if (pivot) center.sub(pivot);
  return out;
}

// Large intact volumes are compound bodies. When their joints shear, the
// remaining deck faces and posts collide separately, leaving open space
// for broken panels and smaller members to slide and stack between them.
export function memberShapes(
  st,
  parts,
  pivot,
  size,
  sheet,
  mode,
  coarse = false,
) {
  const cells = parts.map((p) => p.c),
    bend = parts[0].bend;
  if (sheet || mode) return [{ center: V(), size }];
  const n = parts.length,
    result = [];
  const { dx, dy, dz } = st;
  if (n > 94 || (coarse && n > 1)) {
    for (const s of boxes(st, cells, bend ? 6 : Infinity))
      result.push(fittedBox(s.center, s.size, bend, pivot));
    return result;
  }
  const ids = new Set(cells.map((c) => c.id)),
    stride = st.nx * st.nz;
  for (const s of boxes(st, cells, 1)) {
    s.center.y += dy * 0.5 - 0.19;
    s.size.y = 0.34;
    result.push(fittedBox(s.center, s.size, bend, pivot));
  }
  for (const { c, crush = 0 } of parts) {
    if (n > 8 && !c.core && ids.has(c.id - stride)) continue;
    const w = c.core ? 0.83 : 0.44;
    const p = c.point.clone();
    p.y += crush * (dy - 0.3) * 0.5 - 0.13;
    const s = fittedBox(p, V(w, (dy - 0.3) * (1 - crush), w), bend, pivot);
    result.push(s);
  }
  // Trim overhanging proxies at a sloping roof or the curved tower cap.
  if (st.b.tower || st.b.landmark) {
    for (const s of result)
      for (const d of ["x", "y", "z"]) {
        const half = size[d] * 0.5;
        const lo = clamp(s.center[d] - s.size[d] * 0.5, -half, half);
        const hi = clamp(s.center[d] + s.size[d] * 0.5, -half, half);
        s.center[d] = (lo + hi) * 0.5;
        s.size[d] = Math.max(0.09, hi - lo);
      }
  }
  return result;
}

export function fallMotion(bend, point, omega, velocity) {
  if (!bend) return;
  const h = point.y - bend.y;
  const t = clamp(0.5 + h / (bend.dy * 2.7), 0, 1);
  omega.set(bend.rateZ * t, 0, -bend.rateX * t);
  velocity.crossVectors(
    omega,
    V(point.x - (bend.px || 0), Math.max(0, h), point.z - (bend.pz || 0)),
  );
  velocity.y = Math.min(0, velocity.y - bend.speed * t);
}
// Impacts are inelastic. The contact solver may have moved the body
// already, so limit both velocity and displacement at the centre of mass.
// The small contact tolerance is relative to the lowest COM, never added
// anew each tick. A tilted frame is still free to turn about its own COM.
export function settleMotion(a, dt) {
  const { body, velocity: old } = a;
  const v = body.linvel();
  // Only a loose skin can enter the step rising in a genuine updraft.
  const lift = a.data.sheet ? Math.max(0, old.y) : 0;
  const ceiling = a.lowCom + lift * dt;
  const height = body.worldCom().y;
  a.lowCom = Math.min(ceiling, height);
  if (height > ceiling + 0.008) {
    const p = body.translation();
    p.y -= height - ceiling - 0.008;
    body.setTranslation(p, false);
  }
  const maxY = Math.max(0, lift - dt * 9.81);
  let changed = v.y > maxY;
  if (changed) v.y = maxY;

  // Bound initial spin and sliding from overlapping compound proxies.
  if (
    a.spinIn &&
    a.age <= 0.36 &&
    !a.struck &&
    (!a.contact?.other?.data || a.contact.other.data.b === a.data.b)
  ) {
    const w = V().copy(body.angvel());
    const inertia = a.size.lengthSq() / 13;
    const budget =
      old.lengthSq() +
      a.spinIn.lengthSq() * inertia +
      dt * (1.2 + 19.62 * Math.max(0, -old.y + dt * 9.81));
    const next = v.x * v.x + v.y * v.y + v.z * v.z + w.lengthSq() * inertia;
    if (next > budget) {
      const keep = Math.sqrt(budget / next);
      v.x *= keep;
      v.y *= keep;
      v.z *= keep;
      body.setAngvel(w.multiplyScalar(keep), false);
      changed = true;
    }
  }
  if (changed) body.setLinvel(v, false);
}
