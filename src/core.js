import * as T from "three";
export { T };
export const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  clamp = T.MathUtils.clamp,
  mix = T.MathUtils.lerp,
  PI = Math.PI,
  deg = PI / 180,
  rnd = (l = 0, h = 1) => l + (h - l) * Math.random();
let seed = 24;
export function rand(l = 0, h = 1) {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return l + (seed / 4294967296) * (h - l);
}
export const pick = (arr) => arr[Math.floor(rand(0, arr.length))];
export const road = (z) => -18 + 0.00051 * (z + 58) ** 2;
export const coast = (z) =>
  road(z) + 36 + 3.5 * Math.sin(0.033 * z) + 3 * Math.sin(0.071 * z);
export const landingSites = [-30, 162, -270].map((center) => [
  center,
  center - 36,
  center + 36,
]);
export const beachGaps = landingSites.flat();
export const reef = { x: 59, z: -117, r: 14 };
export const onReef = (x, z) =>
  (x - reef.x) ** 2 + (z - reef.z) ** 2 <= reef.r ** 2;
export const onIsland = (x, z) =>
  x > 965 && ((x - 1150) / 164) ** 2 + ((z + 679) / 114) ** 2 < 1;
export const openWater = (x, z) =>
  x > coast(z) && !onReef(x, z) && !onIsland(x, z);
export const ground = (x, z) =>
  onReef(x, z) || onIsland(x, z)
    ? 0
    : Math.max(
        -2.2,
        Math.min(
          0,
          (-2.2 * (x - road(z) - 21)) / Math.max(coast(z) - road(z) - 21, 3),
        ),
      );
export const S = {
  camera: new T.PerspectiveCamera(52, 1, 0.28, 3800),
  scene: new T.Scene(),
  textures: {},
  time: 0,
  dt: 0,
  wind: 3.2,
  direction: 110,
  hour: 16,
  cloud: 0,
  rain: 0,
  wet: 0,
  weather: 0,
  windV: V(),
  oceanWind: V(-3, 0, -1),
  seaAngle: -2.793,
  hasWeather: false,
  waveTime: 0,
  tide: 0,
  gust: 0,
  soil: 0,
  squall: 0,
  pond: 0,
  stormLoss: { trees: 0, posts: 0, panels: 0 },
  sunVec: V(1, 0.6, -0.9).normalize(),
  mode: 0,
  selected: [0, 0],
  operations: [],
  wrecks: [],
  groundBattle: null,
  rider: null,
  paused: false,
  aimX: 0,
  aimY: 0,
  cool: [0, 0, 0, 0, 0, 0, 0, 0],
  cam: V(0, 30, 125),
  yaw: 0,
  pitch: -0.177,
  shake: 0,
  recoil: 0,
  flash: 0,
  shadows: true,
  quality: 1,
  damage: 0,
  targets: [],
  trees: [],
  actors: [],
  houses: [],
  cameraDirty: true,
  day: 1,
};
export const uniform = (value) => ({ value });
export const fleetSize = 5;
export const U = {
  tick: uniform(0),
  storm: uniform(0),
  wet: uniform(0),
  rain: uniform(0),
  flow: uniform(new T.Vector2()),
  drift: uniform(new T.Vector2()),
  sun: uniform(S.sunVec),
  day: uniform(1),
  clockHour: uniform(16),
  lit: uniform(0),
  exposureShift: uniform(0),
  horizons: uniform(
    Array.from({ length: fleetSize }, () => new T.Vector4(0, 0, 0, 0)),
  ),
  embers: uniform(Array.from({ length: 5 }, () => new T.Vector4(0, 0, 0, 0))),
  warmth: uniform(0),
};
export async function setup() {
  let renderer = (S.renderer = new T.WebGLRenderer({
    canvas: $("#world"),
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  }));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  S.soft = /swiftshader|llvmpipe/i.test(
    ((g) =>
      g.getExtension("WEBGL_debug_renderer_info")
        ? g.getParameter(
            g.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
          )
        : "")(renderer.getContext()),
  );
  S.quality = S.soft ? 0.92 : 1;
  S.scene.background = new T.Color(0xaccfe4);
  S.scene.fog = new T.FogExp2(0xc3d6e0, 0.00089);
  const light = (S.light = new T.DirectionalLight(0xffe6c6, 3.35));
  light.castShadow = true;
  light.shadow.mapSize.setScalar(S.soft ? 1536 : 3072);
  Object.assign(light.shadow.camera, {
    left: -245,
    right: 245,
    top: 245,
    bottom: -245,
    near: 1,
    far: 1320,
  });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias = 0.036;
  light.shadow.bias = -0.00006;
  light.shadow.radius = 1.12;
  S.hemi = new T.HemisphereLight(0xd0e6ff, 0xd3c0b9, 1.96);
  S.scene.add(S.camera, light, light.target, S.hemi);
  await Promise.all(
    ["sky", "storm", "trees", "fx", "walls", "villas"].map(async (name) => {
      const tex = (S.textures[name] = await new T.TextureLoader().loadAsync(
        window.ART[name],
      ));
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = name === "villas" || name === "walls" ? 4 : 1;
      U[name + "Map"] = uniform(tex);
    }),
  );
  const n = 256,
    raw = new Uint8Array(n * n * 4);
  for (let i = 0; i < raw.length; i++) raw[i] = Math.random() * 256;
  const noise = new T.DataTexture(raw, n, n);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.generateMipmaps = true;
  noise.minFilter = T.LinearMipmapLinearFilter;
  noise.magFilter = T.LinearFilter;
  noise.needsUpdate = true;
  S.noise = noise;
  U.grain = uniform(noise);
  S.mat = makeMat();
  S.plain = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  resize();
  window.addEventListener("resize", resize);
}
export function resize() {
  let w = innerWidth,
    h = innerHeight;
  S.renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 1.55, Math.sqrt(2950000 / (w * h))) *
      S.quality,
  );
  S.renderer.setSize(w, h, false);
  S.camera.aspect = w / h;
  S.camera.fov = (S.mode ? 69 : 52) + clamp((1.1 - w / h) * 36, 0, 24);
  S.camera.updateProjectionMatrix();
  S.cameraDirty = true;
}
function makeMat() {
  const m = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader =
      "attribute float tile, fracture; varying vec4 vSurface; varying vec3 vLocation;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
   vSurface=vec4(uv,tile,fracture);
   vec4 loc=vec4(transformed,1.);
   #ifdef USE_INSTANCING
   loc=instanceMatrix*loc;
   #endif
   vLocation=(modelMatrix*loc).xyz;
   #include <project_vertex>`,
      );
    shader.fragmentShader =
      `varying vec4 vSurface; varying vec3 vLocation;
   uniform sampler2D villasMap,wallsMap,grain,occlusion;
   uniform float wet,day,storm,tick,exposureShift,clockHour;
   uniform vec4 embers[5];
   uniform sampler2D roadWater;
   uniform float rain,tide;
   uniform vec2 flow;
   uniform vec3 sun;
   ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
   #include <color_fragment>
   float matId=vSurface.z;
   vec2 st=vSurface.xy;
   if(matId>-.5&&matId<7.5){
     float k=mod(floor(matId+.1),4.);
     vec2 cell=vec2(mod(k,2.),1.-floor(k*.5));
     vec2 atlas=(cell+.006+.988*fract(st))*.5;
     vec2 dx=dFdx(st)*.494,dy=dFdy(st)*.494;
     vec3 facade=matId<3.5?textureGrad(wallsMap,atlas,dx,dy).rgb:textureGrad(villasMap,atlas,dx,dy).rgb;
     diffuseColor.rgb*=facade;
     if(vSurface.w>.06){
       // Irregular fissures stay locked to the panel's original UVs.
       vec2 q=st*vec2(13.7,15.2);
       q+=.14*(texture2D(grain,q*.053).xy-.5);
       vec2 cellId=floor(q);
       float near1=9.,near2=9.;
       for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
         vec2 id=cellId+vec2(float(i),float(j));
         vec2 f=id+.08+.84*texture2D(grain,(id+.5)/256.).xy-q;
         float sq=dot(f,f);
         near2=min(near2,max(near1,sq));
         near1=min(near1,sq);
       }
       float width=.021+.062*vSurface.w;
       float crack=1.-smoothstep(.0,width,near2-near1);
       float strength=crack*smoothstep(.03,.77,vSurface.w);
       vec2 mottling=texture2D(grain,st*vec2(1.35,1.89)).xy;
       float soot=smoothstep(.35,1.,vSurface.w)*smoothstep(.20,.87,mottling.x);
       diffuseColor.rgb*=1.-strength*.83;
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.039,.032,.026),soot*.82);
       float chips=smoothstep(.68,.83,mottling.y)*vSurface.w;
       diffuseColor.rgb+=vec3(.14,.125,.11)*chips*crack;
       if(matId<.5)diffuseColor.rgb+=vec3(.11,.18,.22)*strength;
     }
   } else if(matId>10.5 && matId<11.5){
     vec2 dial=st*2.-1.;
     float dist=length(dial);
     if(dist>1.) discard;
     float ang=atan(dial.x,dial.y);
     float hands=0.;
     for(int i=0;i<2;i++){
       float rotation=clockHour*(i==0?.5235987756:6.2831853);
       float across=abs(dot(dial,vec2(cos(rotation),-sin(rotation))));
       float up=dot(dial,vec2(sin(rotation),cos(rotation)));
       if(across<(i==0?.042:.032)&&up>-.17&&up<(i==0?.49:.72))hands=1.;
     }
     float mark=step(.942,cos(ang*12.))*step(.685,dist);
     if(dist>.89)diffuseColor.rgb=vec3(.088,.045,.011);
     else if(dist>.82)diffuseColor.rgb=vec3(.89,.43,.065);
     else if(hands+mark>.5||dist<.085)diffuseColor.rgb=vec3(.008,.014,.018);
   } else if(matId>7.5&&matId<10.5){
     vec2 gUV=vLocation.xz;
     float ao=texture2D(occlusion,(gUV+vec2(768.,960.))/1536.).r;
     diffuseColor.rgb*=1.-ao*.81;
     float a=texture2D(grain,gUV*.013).r-.5;
     float b=texture2D(grain,gUV*.0015).g-.5;
     diffuseColor.rgb*=1.+.41*a+.27*b;
     if(matId>8.5&&matId<9.5){
       vec2 gap=smoothstep(vec2(.478),vec2(.5),abs(fract(gUV*.76)-.5));
       diffuseColor.rgb*=1.-.33*max(gap.x,gap.y);
     }
   }`,
        )
        .replace(
          "#include <opaque_fragment>",
          `
   vec3 look=normalize(cameraPosition-vLocation);
   if(matId>=0.&&matId<7.){
     outgoingLight*=mix(.48,1.,smoothstep(.0,7.,vLocation.y));
   }
   if(matId>-.5&&matId<.5){
     vec3 nw=inverseTransformDirection(normal,viewMatrix);
     vec3 r=reflect(-look,nw);
     float gleam=pow(max(0.,dot(normalize(vec3(sun.x,.08,sun.z)),r)),25.);
     float stripe=pow(abs(r.x),8.);
     outgoingLight+=day*(.016+.20*stripe)*vec3(.21,.6,1.)+gleam*(1.-storm)*vec3(1.,.81,.59)*1.17;
     float film=pow(1.-abs(dot(look,nw)),4.);
     outgoingLight+=day*film*vec3(.23,.48,.65);
     if(rain>.025 && abs(nw.y)<.2){
       vec2 q=vec2(dot(vLocation.xz,nw.zx)*.092,vLocation.y*.002);
       float streak=texture2D(grain,q+vec2(.0,tick*.011)).g;
       float upwind=clamp(.43-dot(nw.xz,flow)*.034,0.,1.);
       outgoingLight+=vec3(.045,.065,.09)*day*rain*upwind*smoothstep(.47,.795,streak);
     }
   }
   if(matId>=0.&&matId<7.&&day<.58){
     vec2 cell=floor(st*vec2(8.,6.));
     float w=texture2D(grain,(cell+floor(vLocation.xz*.08))*.00390625).x;
     outgoingLight+=vec3(.85,.46,.13)*step(.64,w)*step(diffuseColor.r,.11)*(.58-day);
   }
   if(matId>10.5&&matId<11.5)outgoingLight+=diffuseColor.rgb*(.82-.68*day);
   if(matId>11.5){
     vec3 normalW=inverseTransformDirection(normal,viewMatrix);
     float flash=pow(max(0.,dot(normalW.xz,vec2(sin(tick*1.67),cos(tick*1.67)))),6.);
     outgoingLight+=vec3(1.,.62,.19)*(.72+flash*3.5);
   }
   if(matId>7.5&&matId<10.5&&(wet>.002||tide>.08)){
     vec2 q=vLocation.xz;
     float lane=q.x+18.-.00051*(q.y+58.)*(q.y+58.);
     float depth=abs(lane)<12. && abs(vLocation.y)<.35 && q.y>-672. && q.y<352. ? texture2D(roadWater,vec2((lane+12.)/24.,(q.y+672.)/1024.)).r : 0.;
     float p=texture2D(grain,q*.0034).b;
     float run=texture2D(grain,q*vec2(.039,.008)+vec2(.0,tick*.014)).g-.5;
     float pools=wet*smoothstep(.31,.67,p+depth*.64+run*.12);
     float beach=step(21.,lane)*(1.-smoothstep(-2.2,-.18,vLocation.y-tide));
     float film=clamp(max(pools,beach)+depth*.25,0.,.94);
     vec2 jitter=texture2D(grain,q*.055-tick*.02-flow*.003).rg-.5;
     vec3 normalW=normalize(vec3(jitter.x*rain*.161,1.,jitter.y*rain*.17+run*.07));
     float lobe=pow(max(dot(reflect(-look,normalW),sun),0.),26.);
     float fres=pow(max(0.,1.-abs(dot(look,normalW))),3.);
     vec3 skyLight=day*mix(vec3(.29,.44,.60),vec3(.22,.297,.367),storm)+vec3(.69,.58,.41)*lobe*(1.-storm);
     outgoingLight=mix(outgoingLight*(1.-.36*max(wet,beach)),skyLight,film*(.13+fres*.75+depth*.085));
   }
   if(exposureShift>.0001){
     outgoingLight*=mix(vec3(1.),vec3(.62,.67,.76),exposureShift);
     for(int i=0;i<5;i++){
       vec3 q=embers[i].xyz-vLocation;
       float a=max(0.,1.-dot(q,q)*.00104);
       outgoingLight+=vec3(1.,.207,.034)*embers[i].w*a*a*(.24+diffuseColor.rgb)*1.98;
     }
   }
   #include <opaque_fragment>`,
        );
  };
  return m;
}
const colors = new Map();
export class Batch {
  constructor() {
    this.p = [];
    this.c = [];
    this.u = [];
    this.t = [];
    this.idx = [];
    this.fractures = [];
    this.tx = 0;
    this.ty = 0;
    this.tz = 0;
    this.cos = 1;
    this.sin = 0;
  }
  base(x = 0, y = 0, z = 0, yaw = 0) {
    this.tx = x;
    this.ty = y;
    this.tz = z;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    return this;
  }
  face(
    a,
    b,
    c,
    d,
    color = 0xffffff,
    tile = -1,
    uw = 1,
    vh = 1,
    v = 0,
    u = 0,
    uv = null,
  ) {
    let col = colors.get(color);
    if (!col) {
      col = new T.Color(color);
      colors.set(color, col);
    }
    const i = this.p.length / 3,
      vs = d ? [a, b, c, d] : [a, b, c];
    for (let j = 0; j < vs.length; j++) {
      const [x, y, z] = vs[j];
      this.p.push(
        this.tx + this.cos * x + this.sin * z,
        this.ty + y,
        this.tz + this.cos * z - this.sin * x,
      );
      this.c.push(col.r, col.g, col.b);
      this.t.push(tile);
      this.u.push(
        uv ? uv[j * 2] : u + (j === 1 || j === 2 ? uw : 0),
        uv ? uv[j * 2 + 1] : v + (j > 1 ? vh : 0),
      );
    }
    this.idx.push(i, i + 1, i + 2);
    if (d) this.idx.push(i, i + 2, i + 3);
  }
  box(x, y, z, w, h, d, col, tile = -1, vh = 1, uw = 1, tint = col, v = 0) {
    let l = x - w * 0.5,
      r = x + w * 0.5,
      b = y - h * 0.5,
      t = y + h * 0.5,
      f = z + d * 0.5,
      k = z - d * 0.5;
    this.face([l, b, f], [r, b, f], [r, t, f], [l, t, f], col, tile, uw, vh, v);
    this.face([r, b, k], [l, b, k], [l, t, k], [r, t, k], col, tile, uw, vh, v);
    this.face([l, b, k], [l, b, f], [l, t, f], [l, t, k], col, tile, uw, vh, v);
    this.face([r, b, f], [r, b, k], [r, t, k], [r, t, f], col, tile, uw, vh, v);
    this.face([l, t, f], [r, t, f], [r, t, k], [l, t, k], tint);
    this.face([l, b, k], [r, b, k], [r, b, f], [l, b, f], tint);
  }
  line(a, b, w, col) {
    const A = V(...a),
      B = V(...b),
      dir = B.clone().sub(A).normalize(),
      p = V(0, 1, 0);
    if (Math.abs(dir.y) > 0.94) p.set(1, 0, 0);
    const x = p
        .cross(dir)
        .normalize()
        .multiplyScalar(w * 0.5),
      y = dir.clone().cross(x);
    const corners = [
      x.clone().add(y),
      y.clone().sub(x),
      x.clone().add(y).negate(),
      x.clone().sub(y),
    ];
    for (let i = 0; i < 4; i++) {
      let j = (i + 1) % 4;
      this.face(
        A.clone().add(corners[i]).toArray(),
        A.clone().add(corners[j]).toArray(),
        B.clone().add(corners[j]).toArray(),
        B.clone().add(corners[i]).toArray(),
        col,
      );
    }
  }
  geo() {
    const g = new T.BufferGeometry();
    for (const [name, arr, sz] of [
      ["position", this.p, 3],
      ["color", this.c, 3],
      ["uv", this.u, 2],
      ["tile", this.t, 1],
    ])
      g.setAttribute(
        name,
        arr instanceof Float32Array
          ? new T.BufferAttribute(arr, sz)
          : new T.Float32BufferAttribute(arr, sz),
      );
    const fractures = new Float32Array(this.t.length);
    for (const [from, to, amount] of this.fractures)
      fractures.fill(amount, from, to);
    g.setAttribute("fracture", new T.BufferAttribute(fractures, 1));
    g.setIndex(
      this.idx instanceof Uint32Array
        ? new T.BufferAttribute(this.idx, 1)
        : this.idx,
    );
    g.computeVertexNormals();
    return g;
  }
  mesh(mat = S.mat, cast = true, receive = true, parent = S.scene) {
    const mesh = new T.Mesh(this.geo(), mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent?.add(mesh);
    return mesh;
  }
}
export function clearMesh(mesh) {
  if (mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
}
export function surfaceHeight(x, z) {
  let h = Math.max(ground(x, z), S.bridgeHeight?.(x, z) ?? -Infinity);
  const c = S.grid?.get((Math.floor(x / 32) + 64) * 2048 + Math.floor(z / 32));
  if (c)
    for (const b of c)
      if (
        b.top > h &&
        Math.abs(x - b.x) < b.w / 2 &&
        Math.abs(z - b.z) < b.d / 2
      )
        h = b.structure
          ? Math.max(h, b.structure.heightAt(x, z))
          : b.landmark
            ? Math.max(h, b.roofline(b, x - b.x, z - b.z))
            : b.top +
              (b.villa && b.top === b.h
                ? b.roof *
                  (1 -
                    Math.max(
                      (Math.abs(x - b.x) * 2) / b.w,
                      (Math.abs(z - b.z) * 2) / b.d,
                    ))
                : 0);
  return h;
}
