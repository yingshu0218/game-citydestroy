import { floodDepth } from "./surge.js";
import { T, S, V, U, Batch, clamp } from "./core.js";

// Detach the original surfaces, including the turret's last pose. Burning
// vehicles have one static draw call each and own no resources of the raid.
function bake(root, burnt) {
  const out = new Batch();
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const v = V(),
    color = new T.Color();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.color) return;
    const m = inv.clone().multiply(o.matrixWorld);
    const { position, color: paint } = o.geometry.attributes;
    const n = out.p.length / 3;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m);
      color.fromBufferAttribute(paint, i);
      if (burnt) {
        const grain =
          Math.sin(1.78 * v.x + 2.47 * v.z) + 0.53 * Math.sin(3 * v.y - v.z);
        const soot = clamp(0.58 + 0.2 * grain + 0.118 * v.y, 0.38, 0.99);
        color.multiplyScalar((1 - soot) * 0.47);
        const ash = 0.012 + 0.013 * (1 + grain * 0.55);
        color.r += ash * 1.18;
        color.g += ash;
        color.b += ash * 0.92;
      }
      out.p.push(v.x, v.y, v.z);
      out.c.push(color.r, color.g, color.b);
      out.t.push(-1);
      out.u.push(0, 0);
    }
    for (const index of o.geometry.index.array) out.idx.push(n + index);
  });
  const baked = new T.Mesh(
    out.geo(),
    new T.MeshPhongMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      shininess: burnt ? 8 : 19,
      specular: burnt ? 0x232123 : 0x526071,
    }),
  );
  baked.castShadow = baked.receiveShadow = true;
  baked.position.copy(root.position);
  baked.quaternion.copy(root.quaternion);
  S.scene.add(baked);
  return baked;
}
// Heat, flame and soot are drawn from the wreck itself. The layer is
// independent of the short-lived dust sprite pool used by falling houses.
function burningLayer() {
  const base = new T.PlaneGeometry(1, 1),
    g = new T.InstancedBufferGeometry();
  g.setIndex(base.index);
  g.setAttribute("position", base.attributes.position);
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { flow: U.flow, day: U.day },
    vertexShader: `
    attribute vec4 anchor;
    attribute vec4 style;
    varying vec2 xy;
    varying vec4 fx;
    uniform vec2 flow;
    void main(){
      xy=position.xy+vec2(.5);
      fx=style;
      vec3 p=anchor.xyz;
      if(style.w<0.){
        p.xz+=position.xy*anchor.w;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }else{
        vec4 a=viewMatrix*vec4(p,1.);
        a.xy+=vec2(position.x*.89,xy.y)*anchor.w;
        a.xyz+=mat3(viewMatrix)*vec3(flow.x,0.,flow.y)*min(.11*anchor.w,.94)*xy.y*xy.y*.19;
        gl_Position=projectionMatrix*a;
      }
    }`,
    fragmentShader: `
    varying vec2 xy;
    varying vec4 fx;
    uniform float day;
    float hash(vec2 v){
      vec3 q=fract(vec3(v.xyx)*vec3(.11369,.12733,.13787));
      q+=dot(q,q.yzx+19.19);
      return fract((q.x+q.y)*q.z);
    }
    float field(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                 mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
    }
    void main(){
      float clock=fx.x,seed=fx.y,heat=fx.z;
      if(fx.w<0.){
        float d=length(xy-.5)*2.;
        float scorch=(1.-smoothstep(.37,.98,d+.15*field(xy*14.)))*.87;
        float light=heat*(1.-smoothstep(.13,.96,d))*(.85+.15*sin(clock*10.));
        gl_FragColor=vec4(vec3(.064,.054,.046)*(.44+day*.56)+vec3(1.,.32,.027)*light,max(scorch,.56*light));
        return;
      }
      float y=xy.y;
      vec2 a=xy*vec2(5.1,3.75)+vec2(seed,-clock*3.27);
      float n=.56*field(a)+.32*field(a*2.26+seed)+.12*field(a*4.7);
      float sway=y*(field(a*.52)-.5)*.57;
      float d=abs(xy.x-.5+sway);
      float q=1.-y-d*2.48+n*1.32-.67;
      float w=smoothstep(.04,.31,q)*smoothstep(.0,.18,y)*(1.-smoothstep(.71,.99,y));
      float rim=exp(-d*7.7-3.1*y)*.43;
      vec3 color=mix(vec3(1.,.187,.015),vec3(1.,.709,.086),smoothstep(.18,.77,q));
      color=mix(color,vec3(1.,.99,.83),smoothstep(.79,1.22,q));
      gl_FragColor=vec4(color,min(1.,(w+rim)*heat*1.24)*(1.-smoothstep(.41,.50,abs(xy.x-.5))));
    }`,
  });
  const mesh = new T.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.name = "街面火焰与焦痕";
  S.scene.add(mesh);
  return mesh;
}
let fire;
function free(m) {
  if (!m) return;
  m.removeFromParent();
  m.geometry.dispose();
  m.material.dispose();
}
export function clearWrecks() {
  for (const w of S.wrecks) {
    free(w.mesh);
    free(w.platform);
  }
  S.wrecks.length = 0;
  free(fire);
  fire = null;
}
export function keepDeck(ship) {
  const w = ship?.pinned;
  if (!w || w.platform) return;
  w.platform = bake(ship.mesh, false);
}
export function burn(car) {
  if (car.wreck) return car.wreck;
  const original = car.mesh;
  car.gun.rotation.z = 0.206;
  car.pivot.rotation.y += 0.16 * (car.seat ? 1 : -1);
  car.pivot.position.y -= 0.21;
  const mesh = bake(original, true);
  mesh.name = original.name + "残骸";
  const w = {
    mesh,
    pos: mesh.position,
    age: 0,
    heat: 1,
    smokeAt: 0,
    team: car.team,
    tank: car.tank,
    size: car.size.clone(),
    yaw: original.rotation.y,
    seed: (S.wrecks.length + 1) * 1.716,
    pose: mesh.quaternion.clone(),
    base: mesh.position.y,
    road: car.onRoad,
  };
  car.wreck = w;
  car.hp = car.pace = 0;
  original.removeFromParent();
  car.mesh = mesh;
  car.pos = w.pos;
  if (car.team === "landing") {
    w.berth = car.ship.z;
    w.progress = car.distance + 5 - car.seat * 10;
  }
  if (car.team === "landing" && !car.unloaded) {
    car.ship.pinned ??= w;
    if (car.distance === 0) {
      w.local = car.ship.mesh.worldToLocal(w.pos.clone());
    }
  }
  S.wrecks.push(w);
  S.shadows = true;
  return w;
}
export function wreckFrame(cloud) {
  if (!S.wrecks.length || S.paused) return;
  fire ??= burningLayer();
  const n = S.wrecks.length * 4;
  if ((fire.geometry.attributes.anchor?.count || 0) < n) {
    const cap = Math.max(48, n * 2);
    if (fire.geometry.attributes.anchor) {
      const old = fire.geometry;
      fire.geometry = old.clone();
      old.dispose();
    }
    for (const key of ["anchor", "style"])
      fire.geometry.setAttribute(
        key,
        new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(
          T.DynamicDrawUsage,
        ),
      );
  }
  const { anchor, style } = fire.geometry.attributes;
  let count = 0;
  for (const w of S.wrecks) {
    const { mesh, seed, pos } = w;
    w.age += S.dt;
    const settle = T.MathUtils.smoothstep(w.age, 0, 0.63);
    if (w.age < 0.85) {
      pos.y = w.base - 0.134 * settle;
      mesh.quaternion.copy(w.pose);
      mesh.rotateX(Math.sin(seed) * 0.079 * settle);
      mesh.rotateZ(0.043 * settle);
    }
    w.heat = Math.max(
      0,
      w.heat - (S.dt * (1 + 1.85 * S.rain)) / (w.tank ? 76 : 61),
    );
    if (w.road && w.heat && S.surge) {
      const water = floodDepth(pos.x, pos.z);
      w.heat = Math.max(0, w.heat - S.dt * clamp((water - 1.19) * 1.7, 0, 3));
    }
    const h = clamp(w.heat * 1.9, 0, 1);
    const flicker = 0.83 + 0.17 * Math.sin(w.age * 11 + seed);
    mesh.material.emissive.setRGB(
      0.22 * h * flicker,
      0.028 * h * flicker,
      0.002 * h,
    );
    if (w.road) {
      anchor.setXYZW(count, pos.x, 0.091, pos.z, 13.4);
      style.setXYZW(count++, w.age, seed, h, -1);
    }
    if (!h) continue;
    const center = V(1.42, 1.69, 0.21)
      .applyQuaternion(mesh.quaternion)
      .add(pos);
    if (w.smokeAt <= w.age) {
      w.smokeAt = w.age + 0.2 + (1 - h) * 0.53;
      cloud(center.clone().add(V(0, 2.3, 0)), 3, 5.7 + 3 * h, 3.95, 6.3);
      if (w.age < 0.8) cloud(center, 0, 10, 0.88, 4);
    }
    for (let j = 0; j < 3; j++) {
      const p =
        j === 0
          ? center
          : V(
              j === 1 ? -1.52 : 0.33,
              j === 1 ? 1.57 : 1.18,
              j === 1 ? -0.77 : 1.47,
            )
              .applyQuaternion(mesh.quaternion)
              .add(pos);
      const size =
        (j === 0 ? 6.9 : j === 1 ? 4.9 : 3.66) *
        (0.61 + 0.42 * h) *
        (0.9 + 0.15 * Math.sin(w.age * 7 + seed + j)) *
        (w.age < 1 ? 1.18 : 1);
      anchor.setXYZW(count, p.x, p.y, p.z, size);
      style.setXYZW(count++, w.age, seed + j * 5.1, h, j);
    }
  }
  fire.geometry.instanceCount = count;
  for (const a of [anchor, style]) {
    a.clearUpdateRanges();
    if (count) a.addUpdateRange(0, count * 4);
    a.needsUpdate = true;
  }
}
