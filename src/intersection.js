import { T, V, S, openWater, ground } from "./core.js";
import { waterHeight } from "./weather.js";
const ray = new T.Raycaster();
export function contact(start, end) {
  const dir = end.clone().sub(start),
    distance = dir.length();
  if (distance < 0.001) return null;
  ray.set(start, dir.normalize());
  ray.near = 0.0001;
  ray.far = distance + 0.018;
  const hits = [];
  for (const block of S.blocks.values()) {
    const mesh = block.mesh;
    if (!mesh || !mesh.geometry.drawRange.count) continue;
    const geo = mesh.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const sphere = geo.boundingSphere;
    if (
      start.distanceToSquared(sphere.center) >
      (distance + sphere.radius) ** 2
    )
      continue;
    // A block can contain a whole row of houses. Cache a tighter vertical
    // bound so overhead effects skip the triangles of every roof below.
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (Math.min(start.y, end.y) > geo.boundingBox.max.y + 0.018) continue;
    ray.intersectObject(mesh, false, hits);
  }
  if (Math.min(start.z, end.z) < -520 && Math.max(start.z, end.z) > -830) {
    for (const e of S.crossing.parts)
      if (e.intact && e.p.distanceTo(start) < distance + e.size.length() + 8)
        ray.intersectObject(e.mesh, false, hits);
  }
  for (const a of S.rests) {
    if (
      !a.data?.sheet &&
      a.pos.distanceTo(start) < distance + a.size.length()
    ) {
      a.mesh.updateMatrixWorld(true);
      ray.intersectObject(a.mesh, false, hits);
    }
  }
  for (const actor of S.actors) {
    if (
      actor.dead ||
      actor.data?.sheet ||
      actor.pos.distanceToSquared(start) > (distance + actor.size.length()) ** 2
    )
      continue;
    actor.mesh.updateMatrixWorld(true);
    ray.intersectObject(actor.mesh, false, hits);
  }
  if (hits.length) return hits[0].point;
  const floor = openWater(end.x, end.z)
    ? waterHeight(end.x, end.z)
    : ground(end.x, end.z);
  if (end.y <= floor + 0.03) return V(end.x, floor, end.z);
  return null;
}
