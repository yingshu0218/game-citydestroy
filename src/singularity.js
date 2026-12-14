import { T, V, S, U, rnd, clamp, clearMesh } from "./core.js";
import { harvest } from "./physics.js";
import { refreshShadows } from "./city.js";
export const duration = 7.2;
const up = V(0.17, 1, -0.12).normalize();
const vertexShader = `
varying vec2 coord;
void main(){
 coord=uv*2.-1.;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader = `
uniform sampler2D grain;
uniform float tick;
varying vec2 coord;
void main(){
 vec2 q=coord*3.55;
 float r=length(q);
 float angle=atan(q.y,q.x);
 vec2 p=mat2(.983,.182,-.182,.983)*q;
 float lens=.34/(.23+r*r);
 p.y+=(p.y>0.?-.47:.59)*lens;
 float disc=length(p*vec2(.93,4.76));
 float th=atan(p.y*4.76,p.x);
 float k=1.-smoothstep(.85,3.38,disc);
 float n=texture2D(grain,vec2(th*.012+tick*.019+disc*.033,disc*.053+tick*.028)).r;
 float grain2=texture2D(grain,vec2(cos(angle+tick)*.012,r*.095+tick*.049)).b;
 float lamp=exp(-abs(r-1.)*5.7);
 float arc=exp(-abs(r-1.026)*72.);
 float edge=exp(-abs(r-1.103)*36.)*(.22+.42*grain2);
 float front=k*(.4+1.6*n)*smoothstep(.9,1.17,disc);
 front*=mix(.45,1.24,smoothstep(-1.,1.,p.x));
 float curl=(.5+.5*sin(r*32.+th*4.+tick*9.))*smoothstep(1.,1.4,r)*(1.-smoothstep(1.3,2.1,r));
 vec3 base=vec3(.39,.059,.94)*(.69*lamp+.12*curl);
 base+=vec3(.34,.11,.73)*(.72+grain2)*exp(-abs(r-1.)*1.72);
 base+=vec3(1.,.51,.21)*front*front+vec3(.49,.12,1.)*front;
 base+=vec3(1.,.70,.96)*(arc*2.7+edge*1.19);
 base*=smoothstep(.985,1.015,r);
 float alpha=1.-smoothstep(2.94,3.5,r);
 gl_FragColor=vec4(base,alpha);
}`;
function disposeItem(item) {
  if (item.ownMaterial) item.mesh.material.dispose();
  clearMesh(item.mesh);
}
export function cancelHole() {
  const h = S.hole;
  if (h) for (const item of h.items) disposeItem(item);
  S.hole = S.swallowed = null;
  U.sink.value.setScalar(0);
}
export function singularity(point, fx) {
  if (S.hole) return;
  const center = point.clone();
  center.y = Math.max(point.y + 19, 30);
  const h = (S.hole = {
    center,
    items: [],
    count: 0,
    kinds: {},
    next: 0.19,
    complete: false,
  });
  S.swallowed = h;
  const hole = fx(
    duration,
    (group, k, time) => {
      // The intake finishes before the horizon shrinks. Every captured
      // object is gone by then, even when the last frame skips over a beat.
      const size = Math.min(1, time * 1.48, (1 - k) * 6.32);
      group.scale.setScalar(size);
      group.quaternion.copy(S.camera.quaternion);
      U.sink.value.set(
        center.x,
        center.z,
        size * clamp(31 - center.y * 0.14, 0, 24),
        0,
      );
      const take = (mesh, type, ownMaterial = false) => {
        const offset = mesh.position.clone().sub(center);
        const distance = offset.length();
        h.items.push({
          mesh,
          type,
          offset,
          ownMaterial,
          start: time,
          scale: mesh.scale.clone(),
          tumble: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(),
          angle: rnd(0.44, 1.53),
          duration: clamp(
            0.65 + 0.0051 * distance + rnd(-0.07, 0.23),
            0.53,
            1.82,
          ),
        });
      };
      if (h.next <= time && !h.complete) {
        const stage = clamp((time - 0.12) / 4.55, 0, 1);
        const radius = 11 + 125 * stage,
          reach = 21 + 155 * stage;
        harvest(center, radius, reach, take);
        if (stage >= 1) {
          h.complete = true;
          refreshShadows();
        }
        h.next = time + 0.237;
      }
      for (let i = h.items.length - 1; i >= 0; i--) {
        const a = h.items[i],
          mesh = a.mesh;
        const t = clamp((time - a.start) / a.duration, 0, 1);
        // Radius is strictly decreasing. A lifted object arcs above the
        // ground, drops through the visible edge and can never orbit again.
        const u = 0.18 * t + 0.82 * t * t;
        mesh.position
          .copy(a.offset)
          .applyAxisAngle(up, a.angle * u * u)
          .multiplyScalar(1 - u)
          .add(center);
        mesh.position.y +=
          Math.min(11, a.offset.length() * 0.1) * Math.sin(Math.PI * t);
        const d = mesh.position.distanceTo(center);
        const factor = clamp(
          (d - 13 * size) / Math.max(1, 21 * size),
          0.014,
          1,
        );
        mesh.scale.copy(a.scale).multiplyScalar(factor);
        mesh.rotateOnAxis(a.tumble, S.dt * (0.39 + u * 3.6));
        if (t >= 1 || d <= 14 * size || k >= 1) {
          disposeItem(a);
          h.items.splice(i, 1);
          h.count++;
          h.kinds[a.type] = (h.kinds[a.type] || 0) + 1;
        }
      }
      if (k >= 1) {
        S.hole = null;
        U.sink.value.setScalar(0);
        h.until = S.time + 2.25;
        S.shadows = true;
      }
    },
    center,
  );
  hole.name = "潮汐黑洞";
  const core = new T.Mesh(
    new T.SphereGeometry(23, 54, 32),
    new T.MeshBasicMaterial({ color: 0x010008, fog: false }),
  );
  const disc = new T.Mesh(
    new T.PlaneGeometry(163.3, 163.3),
    new T.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader,
      fragmentShader,
    }),
  );
  disc.renderOrder = 10;
  hole.add(core, disc);
}
