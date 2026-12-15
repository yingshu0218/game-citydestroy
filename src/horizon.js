import { T, V, U, S, clamp, PI } from "./core.js";

// A pair of shared dynamic ribbons handles all brief glowing trails and
// lingering vapour. No stones, glass or other solid debris are created here.
export class Ribbons {
  constructor(parent, light, capacity = 4096) {
    const geo = new T.BufferGeometry(),
      cap = capacity * 6;
    this.xyz = new T.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(
      T.DynamicDrawUsage,
    );
    this.rgba = new T.BufferAttribute(new Float32Array(cap * 4), 4).setUsage(
      T.DynamicDrawUsage,
    );
    geo.setAttribute("position", this.xyz);
    geo.setAttribute("tint", this.rgba);
    this.n = 0;
    this.mesh = new T.Mesh(
      geo,
      new T.ShaderMaterial({
        vertexShader: `attribute vec4 tint;varying vec4 col;
        void main(){col=tint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec4 col;void main(){gl_FragColor=col;}`,
        transparent: true,
        blending: light ? T.AdditiveBlending : T.NormalBlending,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = light ? 6 : 3;
    parent.add(this.mesh);
  }
  segment(a, b, w1, w2, color, opacity, tail = opacity) {
    if (this.n + 6 > this.xyz.count) return;
    const w = V().subVectors(b, a).cross(V().subVectors(S.cam, a)).normalize();
    const [r, g, blue] = color;
    const push = (p, k, alpha) => {
      this.xyz.setXYZ(this.n, p.x + k * w.x, p.y + k * w.y, p.z + k * w.z);
      this.rgba.setXYZW(this.n++, r, g, blue, alpha);
    };
    push(a, w1, opacity);
    push(a, -w1, opacity);
    push(b, w2, tail);
    push(b, w2, tail);
    push(a, -w1, opacity);
    push(b, -w2, tail);
  }
  flush() {
    this.mesh.geometry.setDrawRange(0, this.n);
    for (const a of [this.xyz, this.rgba]) {
      a.clearUpdateRanges();
      if (this.n) {
        a.addUpdateRange(0, this.n * a.itemSize);
        a.needsUpdate = true;
      }
    }
    this.n = 0;
  }
}

// A small moving brushstroke samples only the recent part of the scene
// curve. It never previews the remaining arc or creates persistent objects.
export function shellTail(light, position, progress, sample) {
  const span = Math.min(progress, 0.057);
  if (span <= 0) return;
  const width = clamp(position.distanceTo(S.cam) * 0.0009, 0.16, 1.45);
  const fade = clamp(progress * 13, 0, 1);
  let a = position;
  for (let j = 1; j <= 6; j++) {
    const f = j / 6,
      b = sample(progress - span * f),
      tail = 1 - f;
    const alpha = fade * (tail + 1 / 6) ** 1.45,
      next = fade * tail ** 1.45;
    light.segment(
      a,
      b,
      width * (0.48 + tail),
      width * (0.36 + tail),
      [1, 0.49, 0.17],
      0.29 * alpha,
      0.29 * next,
    );
    light.segment(
      a,
      b,
      width * 0.43,
      width * 0.32,
      [1, 0.89, 0.64],
      0.86 * alpha,
      0.86 * next,
    );
    a = b;
  }
}

// Look diagonally out across the city so the sea takes the right third
// and the near district stays above the cards. The ships remain at sea
// when the player aims at a different district or takes over the view.
export function panorama(ev) {
  const { focus } = ev,
    mid = ev.fleet[Math.floor(ev.fleet.length / 2)].mesh.position;
  const bearing = Math.atan2(mid.x - focus.x, focus.z - mid.z);
  const ty = Math.tan((S.camera.fov * PI) / 360);
  const span = Math.atan(ty * S.camera.aspect);
  const narrow = clamp((1.35 - S.camera.aspect) / 0.91, 0, 1);
  const original = bearing - Math.min(1.14, span * (1.65 - 0.57 * narrow));
  const distance = 233 + Math.max(0, focus.y - 22) * 0.66 + narrow * 170;
  let best;
  // The old town needs a low camera. Over a dense skyline, search nearby
  // viewpoints for one that can still see the district beneath the arcs.
  for (const back of [0, 48, 100, 167])
    for (const offset of [0, 0.115, -0.115, 0.23, -0.23, 0.38, 0.53, 0.69]) {
      const lead = original + offset,
        d = distance + back;
      const x = focus.x - d * Math.sin(lead),
        z = focus.z + d * Math.cos(lead);
      const edges = ev.fleet.map(({ mesh: { position: p } }) =>
        Math.atan2(p.x - x, z - p.z),
      );
      const far = Math.max(...edges);
      const yaw = Math.max(
        lead + span * 0.57,
        far - span * (0.87 - 0.067 * narrow),
      );
      const top = focus.y;
      const depth = d * Math.cos(yaw - lead);
      const preferred = (0.53 * ty + 0.09) * depth + 0.74 * top;
      let y = preferred,
        blocked = 0;
      for (const b of S.houses) {
        if (!b.top) continue;
        const dx = b.x - x,
          dz = z - b.z;
        const u = (dx * Math.sin(lead) + dz * Math.cos(lead)) / d;
        if (
          u < -0.11 ||
          u > 0.92 ||
          Math.abs(dx * Math.cos(lead) - dz * Math.sin(lead)) >
            Math.max(b.w, b.d) * 0.67 + 4
        )
          continue;
        const minHeight = (b.top + 6 - u * top) / (1 - u);
        y = Math.max(y, Math.min(258, minHeight));
        if (minHeight > 258) blocked += Math.min(55, (minHeight - 258) * 0.56);
      }
      const pitch = -Math.atan2(y - top, depth) + 0.42 * ty;
      const score =
        blocked +
        Math.max(0, y - preferred) * 0.88 +
        back * 0.25 +
        Math.abs(offset) * 96 +
        Math.max(0, -pitch - 0.162) * 196 +
        Math.max(0, yaw - lead - 0.7 * span) * 430 +
        Math.max(0, yaw - Math.min(...edges) + 0.19 * span) * 125;
      if (!best || score < best.score) best = { score, x, y, z, yaw, pitch };
    }
  const { x, y, z, yaw, pitch } = best;
  S.fly(V(x, y, z), yaw, clamp(pitch, -0.195, -0.036));
}

// A continuous strip follows each visible path. An age field drives the
// change from a small hot center to sunlit expanding, wind-torn smoke.
const trailDetail = 20;
export const trailLifetime = 3.55;
export class SkyTrails {
  constructor(parent, count) {
    const g = new T.BufferGeometry(),
      cap = (Math.ceil(trailDetail * trailLifetime) + 1) * count;
    const dynamic = (name, n) => {
      const data = new T.BufferAttribute(
        new Float32Array(2 * cap * n),
        n,
      ).setUsage(T.DynamicDrawUsage);
      g.setAttribute(name, data);
      return data;
    };
    this.pos = dynamic("position", 3);
    this.style = dynamic("profile", 4);
    const indices = new T.BufferAttribute(new Uint16Array(cap * 6), 1).setUsage(
      T.DynamicDrawUsage,
    );
    g.setIndex(indices);
    this.indexCount = 0;

    this.count = 0;
    // First render the vapor in normal blending, then the brighter core.
    this.g = g;
    for (const fire of [false, true]) {
      const mat = new T.ShaderMaterial({
        uniforms: U,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        blending: fire ? T.AdditiveBlending : T.NormalBlending,
        vertexShader: `
       attribute vec4 profile; varying vec4 p;
       void main(){
         p=profile;
         gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
       }`,
        fragmentShader:
          `
      uniform sampler2D grain;
      uniform float day,storm,tick;
      varying vec4 p;
      void main(){
       float age=p.y;
       float z=p.z;
       float edge=abs(p.x);
       float hot=exp(-age*3.86);
       ` +
          (fire
            ? `
       if(age>1.12)discard;
       float hotWidth=.072+hot*.12;
       float core=1.-smoothstep(.0,hotWidth,edge);
       float fringe=exp(-edge*edge*5.)*(1.-edge);
       float burst=exp(-age*7.7);
       vec3 firelight=vec3(1.,.235,.032)*fringe*1.32+mix(vec3(1.,.49,.084),vec3(1.,.996,.67),burst)*core*2.7;
       gl_FragColor=vec4(firelight,p.w*hot*(.95+.05*sin(z*226.-tick*11.)));
       `
            : `
       vec2 uv=vec2(z*1.72,p.x*.009+tick*.002);
       float n=texture2D(grain,uv).r-.5;
       n+=.49*(texture2D(grain,uv*2.81+tick*.0014).g-.5);
       n+=.24*(texture2D(grain,uv*6.92).b-.5);
       float swell=smoothstep(.03,1.9,age);
       float d=abs(p.x+n*swell*.18);
       float width=.214+.28*swell+n*(.134+.21*swell);
       float mask=1.-smoothstep(.02,max(.09,width+.29*swell),d);
       float crown=clamp(.65-.47*p.x+n*.55,.18,1.);
       vec3 soot=mix(vec3(.145,.155,.224),vec3(1.,.945,.84),crown)*(.4+.6*day)*(1.-storm*.18);
       vec3 smoke=mix(soot,vec3(1.,.52,.087),hot);
       float fade=(1.-smoothstep(.59,3.54-storm*.81,age));
       gl_FragColor=vec4(smoke,mask*p.w*fade*(.61+.15*n));
       `) +
          `
      }`,
      });
      mat.forceSinglePass = true;
      const m = new T.Mesh(g, mat);
      m.frustumCulled = false;
      m.renderOrder = fire ? 6 : 4;
      parent.add(m);
    }
  }
  draw(q, trace) {
    const elapsed = q.touch ?? q.age;
    const linger = q.age - elapsed;
    const span = Math.min(elapsed, trailLifetime - linger);
    if (span <= 0) return;
    const steps = Math.max(2, Math.ceil(span * trailDetail));
    const previous = V(),
      normal = V(),
      tangent = V(),
      offset = V();
    let lastWidth = 0;
    for (let j = 0; j <= steps; j++) {
      const ago = (j * span) / steps,
        age = ago + linger;
      const t = (elapsed - ago) / q.life;
      const p = j === 0 ? q.prev.clone() : trace(q, t);
      if (age > 0.001) {
        const seed = q.i * 12.23 + t * 129.2;
        const s = age * age * 0.19;
        p.addScaledVector(S.windV, 0.46 * age);
        p.y +=
          age * 1.39 +
          s * (Math.cos(seed * 0.41) + 0.55 * Math.cos(seed * 1.71));
        p.x += s * 0.63 * Math.sin(seed);
        p.z += s * (Math.sin(seed * 0.39) + 0.46 * Math.cos(seed * 1.43));
      }
      const dist = Math.max(78, p.distanceTo(S.cam));
      const width =
        1.32 + dist * 0.0046 + (1.22 + dist * 0.0014) * Math.sqrt(age);
      if (j === 0) {
        previous.copy(p);
        lastWidth = width;
        continue;
      }
      tangent.subVectors(p, previous);
      const dir = offset.subVectors(S.cam, previous);
      const axis = tangent.cross(dir).normalize();
      if (j === 1) normal.copy(axis);
      if (axis.dot(normal) < 0) axis.negate();
      normal.lerp(axis, 0.76).normalize();
      if (j === 1) this.pair(previous, normal, lastWidth, linger, q, elapsed);
      this.pair(p, normal, width, age, q, elapsed - ago);
      const i = 2 * this.count - 4,
        idx = this.g.index.array;
      idx[this.indexCount++] = i;
      idx[this.indexCount++] = i + 1;
      idx[this.indexCount++] = i + 2;
      idx[this.indexCount++] = i + 1;
      idx[this.indexCount++] = i + 3;
      idx[this.indexCount++] = i + 2;
      previous.copy(p);
    }
  }
  pair(point, normal, w, age, q, t) {
    const k = this.count;
    const intensity = clamp(t * 10 + 0.04, 0, 1);
    const strip = q.i * 1.418 + t * 0.086;
    for (const s of [-1, 1]) {
      const i = 2 * k + (s + 1) * 0.5;
      this.pos.setXYZ(
        i,
        point.x + w * s * normal.x,
        point.y + w * s * normal.y,
        point.z + w * s * normal.z,
      );
      this.style.setXYZW(i, s, age, strip, intensity);
    }
    this.count++;
  }
  flush() {
    const n = this.count;
    this.g.setDrawRange(0, this.indexCount);
    for (const a of [this.pos, this.style]) {
      a.clearUpdateRanges();
      if (n) {
        a.addUpdateRange(0, n * 2 * a.itemSize);
        a.needsUpdate = true;
      }
    }
    const index = this.g.index;
    index.clearUpdateRanges();
    if (n) {
      index.addUpdateRange(0, this.indexCount);
      index.needsUpdate = true;
    }
    this.indexCount = 0;
    this.count = 0;
  }
}

// Broad, warm scattering in the haze, a small hot point, and faint horizontal
// glints are batched together for the entire sky, including shoreline flashes.
export class Firelight {
  constructor(parent, capacity = 84) {
    const g = new T.InstancedBufferGeometry();
    const quad = new T.PlaneGeometry(1, 1);
    g.setIndex(quad.index);
    g.setAttribute("position", quad.attributes.position);
    this.sizes = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 4),
      4,
    ).setUsage(T.DynamicDrawUsage);
    this.settings = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 2),
      2,
    ).setUsage(T.DynamicDrawUsage);
    g.setAttribute("location", this.sizes);
    g.setAttribute("shape", this.settings);
    this.count = 0;
    this.g = g;
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `attribute vec4 location; attribute vec2 shape;
      varying vec2 coord;varying vec2 gains;
      void main(){
       coord=position.xy*2.;gains=shape;
       vec4 p=viewMatrix*vec4(location.xyz,1.);
       p.xy+=position.xy*location.w*vec2(1.48,1.);
       gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `varying vec2 coord; varying vec2 gains;
     void main(){
       vec2 p=coord*vec2(1.48,1.);
       float r=dot(p,p);
       float hot=exp(-r*315.);
       float crown=exp(-r*42.);
       float bloom=exp(-r*4.9);
       float blade=exp(-abs(p.y)*93.-p.x*p.x*2.7)*gains.y;
       vec3 warm=vec3(1.,.254,.033);
       vec3 light=vec3(1.,.94,.69)*hot*1.72 + vec3(1.,.41,.039)*crown*.92+warm*(bloom*.33+blade*.67);
       gl_FragColor=vec4(light,gains.x);
     }`,
    });
    const mesh = new T.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    parent.add(mesh);
  }
  glow(p, diameter, level, streak = 0.2) {
    if (this.count >= this.sizes.count || level < 0.004) return;
    this.sizes.setXYZW(this.count, p.x, p.y, p.z, diameter);
    this.settings.setXY(this.count++, level, streak);
  }
  flush() {
    this.g.instanceCount = this.count;
    this.sizes.needsUpdate = this.settings.needsUpdate = true;
    this.count = 0;
  }
}
export function localLight(p, owner) {
  let light = U.embers.value[0];
  for (const a of U.embers.value) if (a.w < light.w) light = a;
  light.owner = owner;
  light.set(p.x, p.y + 5, p.z, 1);
}
export function lightFrame(ev, t) {
  const expose = clamp(t / 1.76, 0, 1) * clamp((16.82 - t) / 3.3, 0, 1);
  U.exposureShift.value = expose * (0.68 + 0.32 * clamp((t - 4) / 1.94, 0, 1));
  for (const ship of ev.fleet) {
    const { position: p } = ship.mesh;
    const a = U.horizons.value[ship.index];
    a.set(p.x, p.y + 20, p.z, a.w * Math.exp(-S.dt * 2.7));
    if (a.w > 0.006) {
      ev.glow.glow(V(p.x, p.y + 15, p.z), 178, a.w, 1.08);
    }
  }
  for (const v of U.embers.value) {
    if (v.w < 0.001 || v.owner !== ev) continue;
    ev.glow.glow(v, 46, 1.34 * v.w, 0.47);
    v.w *= Math.exp(-S.dt * 3.86);
  }
}
export function clearLight(ev) {
  for (const light of U.embers.value)
    if (light.owner === ev) {
      light.w = 0;
      light.owner = null;
    }
  if (ev.kind === "invasion") {
    U.exposureShift.value = S.barrage?.landed ? 0.001 : 0;
    for (const light of U.horizons.value) light.w = 0;
  } else if (!S.invasion) U.exposureShift.value = 0;
}
