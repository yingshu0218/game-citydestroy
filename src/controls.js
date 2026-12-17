import { currentOp } from "./operations.js";
import { followOperation, frameOperation } from "./operationView.js";
import { enterSurge, surgeKey } from "./surgeDesk.js";
import { toggleSlow } from "./observation.js";
import { roadDepth } from "./climate.js";
import { changeDefense } from "./wardens.js";
import { followFlight, leaveFlight, spectatorFrame } from "./airshow.js";
import {
  T,
  V,
  S,
  $,
  clamp,
  resize,
  road,
  PI,
  coast,
  surfaceHeight,
  ground,
  mix,
} from "./core.js";
import {
  choose,
  setMode,
  closePop,
  dialog,
  resume,
  toggleSound,
  visitWreck,
} from "./ui.js";
import { fire, tools, isEvent, stopEvent, cooldownSlot } from "./powers.js";
import { overviewBarrage } from "./barrage.js";
import { frameInvasion } from "./invasion.js";
import { audio } from "./audio.js";
const ray = new T.Raycaster(),
  ndc = new T.Vector2(),
  keys = new Set(),
  pointers = new Map(),
  stick = new T.Vector2();
let slide,
  held = false,
  rotating = false,
  zoom = 0,
  pinch = 0,
  orbit;
function center() {
  S.aimX = S.aimY = 0;
  $("#sight").style.left = "50%";
  $("#sight").style.top = "50%";
}
function point(x, y) {
  S.aimX = (x / innerWidth) * 2 - 1;
  S.aimY = 1 - (y / innerHeight) * 2;
  $("#sight").style.left = x + "px";
  $("#sight").style.top = y + "px";
}
function target() {
  S.camera.updateMatrixWorld();
  ndc.set(S.aimX, S.aimY);
  ray.setFromCamera(ndc, S.camera);
  const dir = ray.ray.direction,
    origin = ray.ray.origin;
  let best = null;
  const hit = [];
  for (const a of S.blocks.values())
    if (a.mesh) ray.intersectObject(a.mesh, false, hit);
  for (const boat of S.boats)
    if (!boat.consumed) ray.intersectObject(boat.m, false, hit);
  for (const e of S.crossing.parts)
    if (e.intact) {
      ray.intersectObject(e.mesh, false, hit);
      if (e.kind === "桥面")
        for (const cable of e.cables)
          if (cable.visible) ray.intersectObject(cable, false, hit);
    }
  for (const a of S.afloat || []) ray.intersectObject(a.mesh, false, hit);
  for (const vehicle of [...(S.groundBattle?.armor || []), ...S.wrecks]) {
    if (vehicle.wreck || !vehicle.mesh.visible) continue;
    vehicle.mesh.updateWorldMatrix(true, true);
    ray.intersectObject(vehicle.mesh, true, hit);
  }
  ray.intersectObject(S.cars, false, hit);
  ray.intersectObject(S.crossing.cars, false, hit);
  ray.intersectObject(S.postMesh, false, hit);
  for (const a of S.rests) ray.intersectObject(a.mesh, false, hit);
  for (const a of S.actors)
    if (a.mesh && !a.dead) ray.intersectObject(a.mesh, false, hit);
  if (hit.length) best = hit[0].point;
  if (dir.y < -0.001) {
    let len = -origin.y / dir.y,
      plane = ray.ray.at(len, V());
    if (plane.x > road(plane.z) + 21) {
      for (let i = 0; i < 3; i++) {
        len = (ground(plane.x, plane.z) - origin.y) / dir.y;
        ray.ray.at(len, plane);
      }
    }
    if (len > 0 && len < 1700 && (!best || origin.distanceTo(best) > len))
      best = plane;
  }
  if (!best) {
    let pos = ray.ray.at(S.mode ? 176 : 410, V());
    pos.y = surfaceHeight(pos.x, pos.z);
    best = pos;
  }
  return best;
}
function shoot() {
  if (
    !S.surge?.challenge &&
    !S.paused &&
    (isEvent() || S.cool[cooldownSlot()] <= 0.01)
  )
    fire(target());
}
function release() {
  held = rotating = false;
  keys.clear();
  pointers.clear();
  stick.set(0, 0);
  $("#stick div").style.transform = "none";
  center();
}
function fly(dest, yaw, pitch, now = false) {
  leaveFlight();
  zoom = 0;
  release();
  if (now) {
    slide = null;
    S.cam.copy(dest);
    S.yaw = yaw;
    S.pitch = pitch;
    S.cameraDirty = true;
    return;
  }
  const angle = T.MathUtils.euclideanModulo(yaw - S.yaw + PI, PI * 2) - PI;
  slide = {
    from: S.cam.clone(),
    dest,
    yaw: S.yaw,
    angle,
    p0: S.pitch,
    pitch,
    t: 0,
  };
}
function switchCamera(mode) {
  leaveFlight();
  slide = null;
  zoom = 0;
  release();
  S.walk = 0;
  S.recoil = 0;
  if (mode) {
    orbit = { pos: S.cam.clone(), pitch: S.pitch, yaw: S.yaw };
    let z = clamp(S.cam.z - 25, -542, 251);
    S.cam.set(road(z) - 12.21, 2.1, z);
    S.yaw = -0.65;
    S.pitch = 0.094;
  } else if (orbit) {
    S.cam.copy(orbit.pos);
    S.yaw = orbit.yaw;
    S.pitch = orbit.pitch;
  }
  S.cameraDirty = true;
}
function rotate(dx, dy) {
  leaveFlight();
  slide = null;
  S.yaw += dx * 0.0041;
  S.pitch = clamp(S.pitch - dy * 0.0037, -1.54, 1.3);
  S.cameraDirty = true;
}
export function controls() {
  const canvas = $("#world");
  S.keys = keys;
  S.fly = fly;
  S.release = release;
  S.setCameraMode = switchCamera;
  window.addEventListener("keydown", (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (
      e.target.matches("input") &&
      !$("#climate").hidden &&
      e.code.startsWith("Arrow")
    )
      return;
    if (e.code === "Escape") {
      if (!$("#climate").hidden || !$("#locationList").hidden) closePop();
      else dialog("pause");
      return;
    }
    if (e.code === "KeyP" && !e.repeat) {
      dialog("pause");
      return;
    }
    if (S.paused) return;
    if (
      ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
        e.code,
      )
    )
      e.preventDefault();
    audio();
    if (S.surge?.challenge) {
      keys.add(e.code);
      if (!e.repeat) surgeKey(e.code);
      return;
    }
    if (!e.repeat && (e.code === "KeyJ" || e.code === "KeyY")) {
      enterSurge(e.code === "KeyJ");
      return;
    }
    keys.add(e.code);
    if (e.repeat) return;
    if (/^Digit[0-9]$/.test(e.code)) choose((Number(e.code[5]) + 9) % 10, true);
    if (e.code === "KeyG")
      currentOp() ? followOperation(currentOp()) : followFlight();
    if (e.code === "KeyK") visitWreck();
    if (e.code === "KeyB") changeDefense();
    if (e.code === "KeyX") stopEvent();
    if (e.code === "KeyV") {
      if (currentOp()) frameOperation(currentOp());
      else if (S.barrage && (!S.invasion || (!S.mode && S.selected[0] === 6)))
        overviewBarrage();
      else if (S.invasion) frameInvasion();
    }
    if (e.code === "KeyF") setMode(1 - S.mode);
    if (e.code === "KeyR") dialog("reset");
    if (e.code === "KeyM") toggleSound();
    if (e.code === "KeyT") toggleSlow();
    if (e.code === "KeyH") dialog("guide");
    if (e.code === "Space") {
      center();
      shoot();
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) release();
    S.last = performance.now();
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (S.paused) return;
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === "touch") {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: false });
      if (pointers.size > 1) {
        let [a, b] = pointers.values();
        a.moved = b.moved = true;
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      return;
    }
    if (e.button === 2 || e.button === 1 || S.surge?.challenge) {
      rotating = true;
      center();
      held = false;
    } else if (e.button === 0) {
      held = true;
      if (!rotating) point(e.clientX, e.clientY);
      shoot();
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (S.paused) return;
    if (e.pointerType === "touch") {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      let dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      if (Math.hypot(dx, dy) < 3 && !p.moved) return;
      p.moved = true;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size > 1) {
        let [a, b] = pointers.values(),
          d = Math.hypot(a.x - b.x, a.y - b.y);
        if (!S.mode) zoom += (d - pinch) * 0.28;
        pinch = d;
      } else rotate(-dx * 1.22, -dy * 1.28);
      center();
      return;
    }
    if (rotating) {
      rotate(e.movementX, e.movementY);
      center();
    } else point(e.clientX, e.clientY);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType === "touch") {
      let p = pointers.get(e.pointerId);
      if (p && !p.moved && !S.paused) {
        point(e.clientX, e.clientY);
        shoot();
        setTimeout(center, 470);
      }
      pointers.delete(e.pointerId);
    }
    if (e.button === 0) held = false;
    else rotating = false;
  });
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => {
    if (!held && !rotating) center();
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (S.paused) return;
      leaveFlight();
      slide = null;
      if (S.mode) {
        choose((S.selected[1] + (e.deltaY > 0 ? 1 : 2)) % 3);
      } else
        zoom -=
          Math.sign(e.deltaY) *
          Math.min(50, Math.abs(e.deltaY) * 0.18) *
          clamp(S.cam.y / 58, 0.53, 2.8);
    },
    { passive: false },
  );
  const pad = $("#stick");
  pad.onpointerdown = (e) => {
    pad.setPointerCapture(e.pointerId);
    pad.onpointermove(e);
  };
  pad.onpointermove = (e) => {
    if (!pad.hasPointerCapture(e.pointerId)) return;
    let b = pad.getBoundingClientRect();
    stick
      .set(
        ((e.clientX - b.left) / b.width) * 2 - 1,
        ((e.clientY - b.top) / b.height) * 2 - 1,
      )
      .clampLength(0, 1);
    $("#stick div").style.transform =
      "translate(" + stick.x * 68 + "%," + stick.y * 68 + "%)";
  };
  pad.onpointerup = pad.onpointercancel = () => {
    stick.set(0, 0);
    $("#stick div").style.transform = "none";
  };
}
function walkable(x, z) {
  if (x > road(z) + 20 || z < -601 || z > 310 || x < -567) return false;
  const s = S.selected[1] === 1 ? 1.39 : 0.45;
  for (let a of [-s, s])
    for (let b of [-s, s]) {
      const ax = x + a,
        az = z + b;
      const list = S.grid.get(
        (Math.floor(ax / 32) + 64) * 2048 + Math.floor(az / 32),
      );
      if (!list) continue;
      for (const obj of list) {
        if (
          !obj.top ||
          Math.abs(ax - obj.x) > obj.w / 2 ||
          Math.abs(az - obj.z) > obj.d / 2
        )
          continue;
        if (!obj.structure || obj.structure.occupiedAt(ax, az)) return false;
      }
    }
  for (const a of S.roadObstacles || []) {
    const radius = clamp(Math.min(a.size.x, a.size.z) * 0.36, 0.3, 2.5) + s;
    if ((a.pos.x - x) ** 2 + (a.pos.z - z) ** 2 < radius ** 2) return false;
  }
  return true;
}
export function cameraFrame() {
  const dt = S.mode ? S.dt : (S.viewDt ?? S.dt),
    cam = S.cam;
  if (!S.surge?.challenge && !isEvent() && (held || keys.has("Space"))) shoot();
  let key = (a, b) => +keys.has(a) - +keys.has(b);
  let mx = key("KeyD", "KeyA") + stick.x,
    mz = key("KeyW", "KeyS") - stick.y,
    my = S.mode ? 0 : key("KeyZ", "KeyC");
  const turn =
      +(keys.has("KeyE") || keys.has("ArrowRight")) -
      +(keys.has("KeyQ") || keys.has("ArrowLeft")),
    rise = key("ArrowUp", "ArrowDown");
  if (turn || rise) rotate(turn * dt * 386, -rise * dt * 339);
  if (mx || mz || my || Math.abs(zoom) > 0.025) {
    leaveFlight();
    slide = null;
    let v = V(mx, 0, -mz)
      .clampLength(0, 1)
      .applyAxisAngle(V(0, 1, 0), -S.yaw);
    const shift = keys.has("ShiftLeft") || keys.has("ShiftRight");
    let speed =
      dt *
      (S.mode
        ? S.selected[1] === 1
          ? 12
          : 7
        : clamp(cam.y * 0.59 + 27, 36, 137)) *
      (shift ? 2.54 : 1);
    if (S.mode) {
      const water = roadDepth(cam.x, cam.z);
      const drag = clamp(water * 1.78, 0, 0.37);
      speed *= 1 - drag;
      const previousWalk = S.walk,
        oldX = cam.x,
        oldZ = cam.z;
      let x = cam.x + v.x * speed,
        z = cam.z + v.z * speed;
      if (walkable(x, cam.z)) cam.x = x;
      if (walkable(cam.x, z)) cam.z = z;
      const stride = Math.hypot(cam.x - oldX, cam.z - oldZ);
      if (stride > 0.001) S.walk += dt * 9 * (1 - drag) * (shift ? 1.39 : 1);
      if (
        S.selected[1] !== 1 &&
        water > 0.01 &&
        (mx || mz) &&
        Math.floor(previousWalk / 3.49) !== Math.floor(S.walk / 3.49)
      ) {
        const side = Math.floor(S.walk / 3.49) % 2 === 0 ? 0.37 : -0.37;
        const foot = V(
          cam.x + side * Math.cos(S.yaw),
          0.065,
          cam.z + side * Math.sin(S.yaw),
        );
        S.playSound?.(
          "wade",
          foot,
          (shift ? 0.268 : 0.188) + clamp(water * 1.11, 0, 0.24),
        );
        S.puddleHit?.(V(cam.x, 0.05, cam.z), 3);
      }
    } else {
      v.y = my;
      const lastZ = cam.z;
      cam.addScaledVector(v, speed);
      if (zoom !== 0) {
        let move = zoom * (1 - Math.exp(-dt * 12));
        zoom -= move;
        cam.addScaledVector(S.camera.getWorldDirection(V()), move);
      }
      cam.x = clamp(cam.x, -630, 1240);
      cam.z = clamp(cam.z, Math.min(lastZ, -870), Math.max(lastZ, 334));
      cam.y = clamp(cam.y, 3.8, 473);
      const top = surfaceHeight(cam.x, cam.z);
      if (cam.y < top + 2.7) cam.y = top + 2.7;
    }
    S.cameraDirty = true;
  }
  if (slide) {
    const f = slide;
    f.t = Math.min(1, f.t + dt * 1.16);
    let k = f.t * f.t * (3 - 2 * f.t);
    cam.lerpVectors(f.from, f.dest, k);
    cam.y += 48 * Math.sin(k * PI);
    S.yaw = f.yaw + f.angle * k;
    S.pitch = mix(f.p0, f.pitch, k);
    S.cameraDirty = true;
    if (k === 1) slide = null;
  }
  if (S.mode) {
    cam.y =
      (S.selected[1] === 1 ? 2.81 : 1.93) + Math.sin(S.walk * 1.8) * 0.038;
  }
  spectatorFrame();
  S.shake *= Math.exp(-dt * 4.3);
  const shake = (Math.random() - 0.5) * S.shake;
  S.camera.position.copy(cam);
  S.camera.position.y += shake * 0.45;
  S.camera.rotation.set(
    S.pitch + shake * 0.046 + S.recoil * 0.021,
    -S.yaw + shake * 0.019,
    shake * 0.013,
    "YXZ",
  );
  S.camera.updateMatrixWorld();
}
