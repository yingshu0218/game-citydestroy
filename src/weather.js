import { tidePulse } from "./surge.js";
import { renderSurge } from "./surgeArt.js";
import { thunderFrame } from "./stormFX.js";
import { weatherStep } from "./climate.js";
import {
  T,
  V,
  S,
  U,
  $,
  uniform,
  clamp,
  mix,
  rnd,
  PI,
  reef,
  coast,
  surfaceHeight,
} from "./core.js";
const atmos = `
uniform float tick,storm,wet,rain,day,lit,warmth,exposureShift;
uniform vec4 horizons[${U.horizons.value.length}];
uniform vec3 sun;
uniform vec2 flow,drift,seaFlow;
uniform float seaTime,tide,squall;
uniform sampler2D skyMap,stormMap,grain;
const float PI=3.14159265;
vec3 skyColor(vec3 ray){
 float u=atan(ray.x,-ray.z)/PI+.535;
 float v=.169+asin(clamp(ray.y,-1.,1.))*1.59;
 vec2 uv=vec2(1.-abs(mod(u-drift.x*.000012*max(0.,v-.2),2.)-1.),clamp(v,.17,.995));
 vec3 c=texture2D(skyMap,uv).rgb;
 c=mix(c,texture2D(stormMap,uv).rgb,storm);
 c=mix(c,mix(vec3(.021,.162,.52),vec3(.024,.045,.073),storm),smoothstep(.85,1.08,v));
 if(storm>.22&&ray.y>-.025){
   vec2 scud=ray.xz/(max(.0,ray.y)+.135)*.029-drift*.000061;
   float banks=texture2D(grain,scud*.35).r*.52+texture2D(grain,scud*.92+scud.y*.19).g*.29+texture2D(grain,scud*2.44).b*.19;
   float veil=smoothstep(.35,.68,banks);
   c*=1.-(veil*.47+.07)*storm*storm;
   c+=vec3(.05,.074,.1)*(1.-veil)*storm*(1.-smoothstep(.0,.32,ray.y));
   c+=vec3(.38,.47,.71)*lit*veil;
 }
 float spec=max(dot(ray,sun),0.);
 float twilight=pow(1.-max(0.,ray.y),3.);
 c*=mix(vec3(.08,.14,.24),vec3(1.,1.,1.),day);
 c+=vec3(.69,.26,.06)*warmth*twilight*day*(1.-storm);
 c+=(1.-storm)*vec3(1.,.79,.52)*(pow(spec,14.)*.34+pow(spec,76.)*.44+pow(spec,2000.)*4.);
 // Below the horizon the panorama yields smoothly to marine haze.
 vec3 haze=mix(vec3(.395,.576,.7),vec3(.16,.225,.29),storm)*day;
 c=mix(c,haze,1.-smoothstep(-.012,.003+.19*storm*storm,ray.y));
 // Compress solar highlights as the eye adapts to the incoming light.
 if(exposureShift>0.){
   float energy=dot(c,vec3(.22,.69,.09));
   vec3 tint=mix(vec3(.84,.72,.95),vec3(.36,.6,.92),smoothstep(.0,.37,ray.y));
   vec3 reduced=c*tint/(.92+energy*1.14);
   reduced+=day*(1.-storm)*vec3(.24,.082,.021)*pow(spec,36.);
   c=mix(c,reduced,exposureShift);
   for(int i=0;i<${U.horizons.value.length};i++){
     vec3 sep=ray-normalize(horizons[i].xyz-cameraPosition);
     c+=vec3(1.,.29,.046)*horizons[i].w*.25*exp(-dot(sep,sep)*104.);
   }
 }
 return c+vec3(.68,.77,1.)*lit;
}`;
const waves = `
float shoreline(float z){
 return -18.+.00051*(z+58.)*(z+58.)+36.+3.5*sin(.033*z)+3.*sin(.071*z);
}
uniform vec4 rings[10],sink;
uniform sampler2D tidalLobes;
uniform vec4 tidalFront;
uniform float tidalStrength;
float bore(vec2 pt){
  if(tidalStrength<=.0||abs(pt.y)>=160.)return 0.;
  float shore=pt.x-2.-.00051*(pt.y+58.)*(pt.y+58.);
  if(shore< -2.5)return 0.;
  vec4 a=vec4(shore+3.1*sin(pt.y*.074)+1.4*sin(pt.y*.213))-tidalFront;
  vec4 wave=smoothstep(-24.,.0,a)*(1.-smoothstep(.0,93.,a))-.082*smoothstep(-77.,-51.,a)*(1.-smoothstep(-51.,-24.,a));
  return dot(wave,texture2D(tidalLobes,vec2((160.-pt.y)/320.,.5)))*9.*tidalStrength*smoothstep(-2.5,.0,shore);
}
float breaker(float shore,float z){
 float ph=shore*.60+seaTime*1.91+.49*sin(.108*z)+.27*sin(z*.201+seaTime*.59);
 float y=.64*sin(ph)+.25*sin(2.*ph-.76)+.11*sin(3.*ph-1.11);
 return (.14+.27*tide)*y*(1.-smoothstep(8.,39.,shore))*smoothstep(-18.,-3.,shore);
}
float swell(vec2 p){
 float w=length(seaFlow);
 vec2 dir=normalize(seaFlow+vec2(.01,.01));
 float a=dot(p,dir),b=dot(p,vec2(-dir.y,dir.x));
 float t=seaTime;
 float crossSea=.54*sin(.089*a+.054*b-.96*t)+.27*sin(.128*a-.071*b-1.11*t)+.19*sin(.154*b-.11*a+t*1.29);
 return (.08+.043*w)*(.48*sin(a*.25+.28*sin(.12*b)-t*1.52)+.31*sin(.32*a+.19*b-t*1.81)+.21*sin(.38*b-.21*a+t*1.74))+(.16+w*.052)*crossSea;
}
// An outgoing crest, trough and smaller secondary crest. The CPU samples
// the same profile when floating hulls and loose pieces follow the waves.
float packet(float off,float size,float age){
  float k=off/(3.7+.15*size+age*.51);
  return min(2.65,size*.088)*sin(2.99*k+1.57)*exp(-k*k*.44)*pow(max(0.,1.-age/6.4),2.);
}
float displace(vec2 p){
  float rise=0.;
  for(int i=0;i<10;i++){
    vec4 r=rings[i];float age=tick-r.z;
    if(r.w>0.&&age>=0.&&age<6.4)
      rise+=packet(length(p-r.xy)-age*(10.+r.w*.28),r.w,age);
  }
  float k=1.-smoothstep(.0,85.,length(p-sink.xy));
  return clamp(rise,-3.3,4.)+sink.z*k*k*smoothstep(.0,13.,p.x-shoreline(p.y));
}`;
const rings = Array.from({ length: 10 }, () => new T.Vector4(-900, 0, -10, 0));
U.rings = uniform(rings);
U.sink = uniform(new T.Vector4());
let ringNo = 0;
export function oceanRing(p, size) {
  rings[ringNo++ % rings.length].set(p.x, p.z, S.time, Math.min(size, 38));
}
export function clearSea() {
  for (const w of rings) w.w = 0;
  U.sink.value.setScalar(0);
}
export function setupWeather() {
  U.rings = uniform(rings);
  const sky = new T.Mesh(
    new T.SphereGeometry(2900, 48, 18),
    new T.ShaderMaterial({
      uniforms: U,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        atmos +
        `varying vec3 dir;void main(){vec3 col=skyColor(normalize(dir));gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
  }`,
    }),
  );
  S.sky = sky;
  S.scene.add(sky);
  sky.renderOrder = 7;
  let g = new T.PlaneGeometry(2, 2, S.soft ? 158 : 270, S.soft ? 142 : 254);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i),
      z = pos.getY(i);
    pos.setXYZ(
      i,
      (x * 0.15 + 0.85 * x ** 5) * 2500,
      0,
      (z * 0.14 + 0.86 * z ** 5) * 2500,
    );
  }
  const ocean = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: U,
      side: T.DoubleSide,
      vertexShader:
        atmos +
        waves +
        `
  varying vec3 p;
  void main(){
    p=position+vec3(cameraPosition.x,-2.14,cameraPosition.z);
    float band=smoothstep(-6.,15.,p.x-shoreline(p.z));
    float coastD=p.x-shoreline(p.z);
    float lifted=tide+breaker(coastD,p.z)+(swell(p.xz)+displace(p.xz))*mix(.085,1.,band);
    p.y+=mix(min(2.07,lifted),lifted,smoothstep(.0,6.,coastD))*smoothstep(-27.,-12.,coastD);
    p.y+=bore(p.xz);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`,
      fragmentShader:
        atmos +
        waves +
        `
  uniform sampler2D spanMap;uniform vec2 bridgeTowers;
  varying vec3 p;
  void main(){
    vec3 e=normalize(cameraPosition-p);
    float d=distance(cameraPosition,p);
    float w=length(seaFlow);
    vec2 dir=normalize(seaFlow+vec2(.01));
    vec2 uv=p.xz-drift*.32;
    vec2 coord=vec2(dot(dir,uv),dot(vec2(-dir.y,dir.x),uv));
    float a=dot(dir,p.xz),b=dot(vec2(-dir.y,dir.x),p.xz);
    float t=seaTime;
    vec2 n0=dir*.13*cos(a*.25+.28*sin(.12*b)-t*1.52)
       +vec2(dir.x*.1-dir.y*.06,dir.y*.1+dir.x*.06)*cos(a*.32+b*.19-t*1.81)
       +vec2(-dir.y*.078-dir.x*.044,dir.x*.078-dir.y*.044)*cos(.38*b-.21*a+t*1.74);
    vec3 coarse=texture2D(grain,coord*vec2(.0013,.00072)+tick*.0003).xyz-.5;
    vec2 mid=texture2D(grain,coord*vec2(.0048,.0021)+coarse.xy*.002).rg-.5;
    vec2 small=texture2D(grain,coord*vec2(.022,.008)+coarse.yz*.004-tick*.001).rg-.5;
    vec2 n=-(.13+.054*w)*n0+(.048+.003*w)*(coarse.yz+1.3*mid+small*1.46);
    float shore=mix(85.,p.x-shoreline(p.z),smoothstep(-1040.,-960.,p.z)*(1.-smoothstep(316.,385.,p.z)));
    float wetline=clamp(tide+breaker(shore,p.z),0.,2.08)*(15.+3.5*sin(.033*p.z)+3.*sin(.071*p.z))/2.27;
    float surf=shore+wetline+.82*sin(p.z*1.47+tick*.59)+1.2*coarse.x+small.y;
    float foam=(1.-smoothstep(.0,1.65+.08*w,abs(surf-1.6*sin(.75*t))))*.85;
    if(tidalStrength>.0&&abs(p.z)<161.){
      float tideY=bore(p.xz);
      if(tideY>.02){
        float slope=bore(p.xz-vec2(.55,0.))-bore(p.xz+vec2(.55,0.));
        n+=vec2(slope,bore(p.xz-vec2(0.,.55))-bore(p.xz+vec2(0.,.55)))*.95;
        float breakUp=clamp(.65+1.4*mid.r+.92*coarse.x+.87*small.y,.0,1.25);
        foam+=breakUp*(smoothstep(.085,.29,-slope)*.87+smoothstep(3.,6.5,tideY+mid.x*2.)*.71);
        foam+=smoothstep(.7,3.8,tideY)*(1.-smoothstep(1.,9.,abs(shore+14.)))*breakUp;
      }
    }
    float reefDist=length(p.xz-vec2(${reef.x.toFixed(1)},${reef.z.toFixed(1)}));
    float rocks=abs(reefDist-${(reef.r + 0.85).toFixed(2)}+1.4*coarse.r+mid.y+.49*sin(t));
    foam+=.66*(1.-smoothstep(.15,1.28+w*.075,rocks))*(.95+.67*coarse.z);
    foam+=.43*(1.-smoothstep(0.,.77,abs(surf-4.1-1.75*sin(t*.71))))*smoothstep(.05,.4,coarse.z+.27);
    foam+=smoothstep(.22,.48,coarse.y+mid.x*.47)*smoothstep(9.,29.,w)*.82;
    float breakH=breaker(shore,p.z);
    float breakers=smoothstep(.21,.56,breakH+coarse.x*.17+mid.y*.12)*smoothstep(-4.,2.,shore);
    foam+=breakers*(.72+coarse.r*.48);
    n.x+=(breaker(shore-.36,p.z)-breaker(shore+.36,p.z))*1.16;
    float whitecap=smoothstep(.45,1.72,p.y+2.14-tide+coarse.z*.62+mid.g*.46);
    foam+=whitecap*smoothstep(12.,38.,w)*(.38+coarse.r*.62+small.y*.4);
    vec2 side=vec2(-dir.y,dir.x);
    n-=(.16+w*.052)*(.54*(.089*dir+.054*side)*cos(.089*a+.054*b-.96*t)+.27*(.128*dir-.071*side)*cos(.128*a-.071*b-1.11*t)+.19*(.154*side-.11*dir)*cos(.154*b-.11*a+t*1.29));
    for(int i=0;i<10;i++){
      vec4 r=rings[i];float age=tick-r.z;
      if(age>=0.&&age<6.4&&r.w>.0){
        vec2 delta=p.xz-r.xy;float off=length(delta)-age*(10.+r.w*.28);
        if(abs(off)<33.){
          float crest=packet(off,r.w,age);
          float trail=1.-smoothstep(.4,3.8+r.w*.17,abs(off+3.44*mid.x+coarse.y*1.6));
          foam+=(max(0.,crest)*.33+trail*.39*(1.-age/6.4))*clamp(.65+1.23*coarse.x+mid.y*.58,.07,1.3);
          n+=normalize(delta+vec2(.01))*(packet(off-.48,r.w,age)-packet(off+.48,r.w,age))*.68;
        }
      }
    }
    if(sink.z>.01){
      vec2 delta=p.xz-sink.xy;
      float radius=length(delta),mixing=1.-smoothstep(7.,97.,radius);
      float ringsIn=sin(radius*.47+tick*6.8+1.2*mid.x+2.*atan(delta.x,delta.y));
      n+=normalize(delta+vec2(.01))*mixing*min(.66,.035*sink.z)*(.8+ringsIn*.31);
      foam+=mixing*smoothstep(.57,1.04,ringsIn+coarse.y)*min(1.,.09*sink.z);
    }
    foam+=smoothstep(.52,.98,coarse.g+mid.x+small.y*.45)*smoothstep(6.,21.,w);
    if(abs(p.z+679.)<24.){
      float dx=min(abs(p.x-268.),abs(p.x-511.));
      float dist=length(vec2(max(0.,dx-7.),max(0.,abs(p.z+679.)-10.)));
      foam+=(1.-smoothstep(0.,3.8,dist+sin(t+mid.x*5.)+coarse.x))*.8;
    }
    if(rain>.02){
      vec2 cell=p.xz*1.6;
      float time=fract(tick*2.35+texture2D(grain,floor(cell)/256.).r);
      vec2 drop=fract(cell)-.5;
      float k=1.-smoothstep(0.,.056,abs(length(drop)-time*.5));
      n+=drop*k*(1.-time)*rain*.7;
      foam+=k*.34*(1.-time)*rain*(1.-smoothstep(0.,80.,d));
    }
    vec3 normal=normalize(vec3(n.x,1.,n.y));
    vec3 ref=reflect(-e,normal);
    float fres=pow(1.-clamp(dot(e,normal),0.,1.),3.);
    vec3 water=mix(vec3(.014,.346,.308),vec3(.002,.097,.171),smoothstep(.0,46.,shore));
    water*=.92+coarse.y*.32+.27*mid.y;
    vec3 reflectSky=mix(vec3(.61,.76,.9),vec3(.13,.41,.69),clamp(ref.y*3.,0.,1.));
    reflectSky=mix(reflectSky,vec3(.19,.254,.33)+.12*coarse.x,storm);
    water=mix(water,reflectSky,.026+.34*fres);
    vec3 caustic=vec3(.04,.19,.15)*pow(max(0.,1.-abs(coarse.y+.5*mid.x)*4.),3.);
    water+=caustic*.53*(1.-smoothstep(0.,23.,shore))*(1.-storm);
    water+=vec3(.022,.11,.14)*smoothstep(.1,2.1,p.y+2.14)*(1.-storm*.47);
    water+=.08*vec3(.07,.53,.74)*smoothstep(.08,.4,mid.x+coarse.x);
    water=mix(water,water*vec3(.57,.395,.46)+vec3(.022,.035,.048),storm);
    water=mix(water,water*vec3(.54,.44,.47)+vec3(.021,.026,.031)+.051*fres,squall);
    // A one-dimensional mask changes on joint failure. A missing deck or
    // tower leaves a gap in its reflection and in the shade below the span.
    if(abs(e.z)>.065 && e.z*(p.z+679.)>0.){
      float tBridge=(679.+p.z)/e.z;
      vec2 reflected=vec2(p.x-e.x*tBridge,tBridge*e.y)+n*min(83.,tBridge);
      if(reflected.x>129.&&reflected.x<1018.){
       float edge=min(abs(reflected.x-268.)+(1.-bridgeTowers.x)*999.,abs(reflected.x-511.)+(1.-bridgeTowers.y)*999.);
       float pier=1.-smoothstep(2.2,6.,edge);
       float deck=(1.-smoothstep(1.7,5.1,abs(reflected.y-16.)))*texture2D(spanMap,vec2(reflected.x/1024.,.5)).r;
       if(reflected.y<80.)water=mix(water,vec3(.50,.52,.52),.29*max(pier,deck)*(1.-storm*.71));
      }
    }
    if(p.x>152.&&p.x<1020.){
      float shade=texture2D(spanMap,vec2((p.x+sun.x*15.)/1024.,.5)).r;
      water*=1.-.39*(1.-smoothstep(9.,14.,abs(p.z+679.+sun.z*15.)))*shade*(1.-storm*.88);
    }
    water*=mix(vec3(.07,.12,.19),vec3(1.),day);
    float spec=max(0.,dot(ref,sun));
    vec3 sparkle=vec3(1.,.74,.44)*(pow(spec,16.)*.139+pow(spec,140.)*.38+pow(spec,1250.)*5.7);
    water+=lit*vec3(.19,.28,.46)*(.51+fres);
    water+=sparkle*day*(1.-storm);
    water=mix(water,vec3(.95,.97,1.)*day*(1.-storm*.59),clamp(foam*(.95+small.x*.48+mid.y*.45),0.,1.));
    float fog=max(1.-exp(-d*(.00036+storm*.0028)),smoothstep(1050.,2440.,d));
    water=mix(water,mix(vec3(.395,.576,.7),vec3(.16,.225,.29),storm)*day,fog);
    if(exposureShift>.0001){
      // Each bank of distant light paints a broken ribbon on the waves.
      water*=mix(vec3(1.),vec3(.41,.54,.69),exposureShift);
      water/=1.+.63*dot(water,vec3(.25,.55,.2))*exposureShift;
      vec2 viewRay=normalize(p.xz-cameraPosition.xz+vec2(.0001));
      for(int i=0;i<${U.horizons.value.length};i++){
        vec4 lamp=horizons[i];
        if(lamp.w>.002){
          vec2 off=lamp.xz-cameraPosition.xz;
          vec2 bearing=normalize(off);
          float theta=abs(viewRay.x*bearing.y-viewRay.y*bearing.x+(.002+.05*e.y)*mid.y+n.x*.13);
          float horizon=dot(viewRay,bearing);
          float delta=abs(e.y-(cameraPosition.y+lamp.y)/max(10.,length(off))-.04);
          float taper=max(0.,1.-theta/(.012+.085*e.y));
          float reflection=taper*taper*exp(-delta*6.)*smoothstep(.8,1.,horizon);
          float chop=smoothstep(-.19,.25,coarse.g+mid.x*.69+small.g*.5);
          water+=vec3(1.,.312,.044)*reflection*lamp.w*(.14+chop*1.82);
        }
      }
    }
    water+=lit*vec3(.27,.42,.6);
    // The sea mesh ends inside the sky dome. Join both surfaces with the
    // same light and haze even at sunset or from a high camera position.
    float fadeSea=smoothstep(1490.,2410.,max(abs(p.x-cameraPosition.x),abs(p.z-cameraPosition.z)));
    if(fadeSea>0.)water=mix(water,skyColor(-e),fadeSea);
    gl_FragColor=vec4(water,1.);
    #include <colorspace_fragment>
  }`,
    }),
  );
  ocean.frustumCulled = false;
  S.ocean = ocean;
  S.scene.add(ocean);
  rainSetup();
}
function smooth(a, b, x) {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
}
export function waterHeight(x, z) {
  const wind = S.hasWeather ? S.oceanWind : S.windV;
  const w = wind.length(),
    dx = wind.x + 0.01,
    dz = wind.z + 0.01,
    len = Math.hypot(dx, dz) || 1;
  const a = (x * dx + z * dz) / len,
    b = (z * dx - x * dz) / len,
    t = S.hasWeather ? S.waveTime : S.time * (1 + w * 0.025);
  const crossSea =
    0.54 * Math.sin(0.089 * a + 0.054 * b - 0.96 * t) +
    0.27 * Math.sin(0.128 * a - 0.071 * b - 1.11 * t) +
    0.19 * Math.sin(0.154 * b - 0.11 * a + t * 1.29);
  const sea =
    (0.08 + 0.043 * w) *
      (0.48 * Math.sin(a * 0.25 + 0.28 * Math.sin(0.12 * b) - t * 1.52) +
        0.31 * Math.sin(0.32 * a + 0.19 * b - t * 1.81) +
        0.21 * Math.sin(0.38 * b - 0.21 * a + t * 1.74)) +
    (0.16 + w * 0.052) * crossSea;
  let rise = 0;
  for (const r of rings) {
    const age = S.time - r.z;
    if (r.w <= 0 || age < 0 || age >= 6.4) continue;
    const k =
      (Math.hypot(x - r.x, z - r.y) - age * (10 + r.w * 0.28)) /
      (3.7 + 0.15 * r.w + age * 0.51);
    rise +=
      Math.min(2.65, r.w * 0.088) *
      Math.sin(2.99 * k + 1.57) *
      Math.exp(-k * k * 0.44) *
      (1 - age / 6.4) ** 2;
  }
  const d = x - coast(z),
    sink = U.sink.value,
    draw =
      sink.z *
      (1 - smooth(0, 85, Math.hypot(x - sink.x, z - sink.y))) ** 2 *
      smooth(0, 13, d);
  const ph =
    d * 0.6 +
    t * 1.91 +
    0.49 * Math.sin(0.108 * z) +
    0.27 * Math.sin(z * 0.201 + t * 0.59);
  const runup =
    (0.14 + 0.27 * S.tide) *
    (0.64 * Math.sin(ph) +
      0.25 * Math.sin(2 * ph - 0.76) +
      0.11 * Math.sin(3 * ph - 1.11)) *
    (1 - smooth(8, 39, d)) *
    smooth(-18, -3, d);
  const raised =
    S.tide +
    runup +
    (sea + clamp(rise, -3.3, 4) + draw) * (0.085 + 0.915 * smooth(-6, 15, d));
  return (
    -2.14 +
    mix(Math.min(2.07, raised), raised, smooth(0, 6, d)) * smooth(-27, -12, d) +
    tidePulse(x, z)
  );
}
const drops = [],
  sprays = [];
function streaks(count, alpha) {
  const g = new T.BufferGeometry(),
    a = new T.BufferAttribute(new Float32Array(count * 6), 3);
  g.setAttribute("position", a);
  a.setUsage(T.DynamicDrawUsage);
  const m = new T.LineSegments(
    g,
    new T.LineBasicMaterial({
      color: 0xd9ecff,
      transparent: true,
      opacity: alpha,
      depthWrite: false,
    }),
  );
  m.frustumCulled = false;
  S.scene.add(m);
  return m;
}
function rainSetup() {
  S.drops = streaks(3300, 0.355);
  S.splashes = streaks(3000, 0.34);
  for (let i = 0; i < 3300; i++)
    drops.push({ p: V(900, 0, 0), v: rnd(23, 36) });
}
function rainfall() {
  const { rain, cam, dt, windV } = S,
    a = S.drops.geometry.attributes.position,
    f = S.splashes.geometry.attributes.position;
  S.drops.visible = S.splashes.visible = rain > 0.02;
  if (!S.drops.visible) return;
  const count = Math.floor(3300 * rain),
    R = cam.y < 9 ? 24 : 49;
  for (let i = 0; i < count; i++) {
    const { p, v } = drops[i];
    p.y -= v * dt;
    p.addScaledVector(windV, dt * 0.73);
    if (
      p.y < cam.y - R ||
      p.y > cam.y + R ||
      Math.abs(p.x - cam.x) > R ||
      Math.abs(p.z - cam.z) > R
    )
      p.set(cam.x + rnd(-R, R), cam.y + rnd(-R * 0.49, R), cam.z + rnd(-R, R));
    const ground = surfaceHeight(p.x, p.z);
    const sea =
      p.x > coast(p.z) - 21 && ground < 1 ? waterHeight(p.x, p.z) : -Infinity;
    const top = Math.max(ground, sea);
    if (p.y <= top) {
      if (top - p.y < v * dt + 1 && sprays.length < 510)
        sprays.push({ p: V(p.x, top + 0.035, p.z), age: 0, sea: sea > ground });
      p.set(cam.x + rnd(-R, R), cam.y + R, cam.z + rnd(-R, R));
    }
    a.setXYZ(2 * i, p.x, p.y, p.z);
    a.setXYZ(
      2 * i + 1,
      p.x - windV.x * 0.017,
      p.y + v * 0.025,
      p.z - windV.z * 0.017,
    );
  }
  let n = 0;
  for (let i = sprays.length - 1; i >= 0; i--) {
    const s = sprays[i],
      p = s.p,
      t = (s.age += dt);
    if (t > 0.32) {
      sprays.splice(i, 1);
      continue;
    }
    if (s.sea) p.y = waterHeight(p.x, p.z) + 0.036;
    const size = t * (cam.y > 10 ? 1.13 : 0.54);
    for (let j = 0; j < 5; j++) {
      let k = j * PI * 0.4,
        r = size + 0.03;
      f.setXYZ(n++, p.x + Math.cos(k) * r, p.y, p.z + Math.sin(k) * r);
      f.setXYZ(
        n++,
        p.x + Math.cos(k + 1.256) * r,
        p.y + Math.max(0, 0.15 - t * 0.76),
        p.z + Math.sin(k + 1.256) * r,
      );
    }
  }
  S.drops.geometry.setDrawRange(0, count * 2);
  S.splashes.geometry.setDrawRange(0, n);
  a.needsUpdate = f.needsUpdate = true;
}
let shadowTime = -1;
export function weatherFrame() {
  const { time, dt, hour, scene, light, hemi, sunVec, cam } = S;
  weatherStep(dt);
  const altitude = Math.sin(((hour - 6) / 13) * PI),
    day = (S.day = clamp(altitude * 1.83, 0.085, 1)),
    warmth = 1 - clamp((altitude - 0.06) * 1.6, 0, 1);
  U.clockHour.value = hour;
  U.day.value = day;
  U.warmth.value = warmth;
  const c = S.cloud;
  sunVec
    .set(Math.sin((hour - 12.5) * 0.216), altitude * 0.56, -0.819)
    .normalize();
  light.color.set(0xffe6c6).lerp(new T.Color(0xff883a), warmth);
  light.intensity = 4.32 * day * (1 - c * 0.95);
  hemi.color.set(0xd0e6ff).lerp(new T.Color(0x9ebfde), c);
  hemi.intensity = (1.53 + c * 0.49) * (0.16 + 0.84 * day) + S.flash * 3;
  scene.fog.color
    .set(0xc3d6e0)
    .lerp(new T.Color(0xffb67d), warmth)
    .lerp(new T.Color(0x75889a), c)
    .multiplyScalar(day);
  scene.fog.density =
    0.00068 + c * c * 0.00146 + S.squall * (0.00019 + 0.00041 * S.rain);
  S.sky.position.copy(S.camera.position);
  if (
    S.shadows ||
    S.cameraDirty ||
    (time - shadowTime > 0.5 && S.actors.length)
  ) {
    light.target.position.set(
      cam.x + Math.sin(S.yaw) * 120,
      0,
      cam.z - Math.cos(S.yaw) * 120,
    );
    light.position.copy(light.target.position).addScaledVector(sunVec, 640);
    S.renderer.shadowMap.needsUpdate = true;
    shadowTime = time;
    S.shadows = S.cameraDirty = false;
  }
  thunderFrame();
  U.lit.value = S.flash;
  S.flash *= Math.exp(-dt * 6.4);
  $("#flash").style.opacity = Math.min(0.57, S.flash * 0.43);
  rainfall();
  if (S.surge) renderSurge(S.surge);
}
