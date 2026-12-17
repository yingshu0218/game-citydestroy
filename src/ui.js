import {
  setupOperations,
  operationsHUD,
  operationTray,
} from "./operationDesk.js";
import { inspectWreck } from "./operationView.js";
import { running, operationAt } from "./operations.js";
import { rows, columns, rowZ, cell, edge } from "./surge.js";
import { initDesk, tideUI, exitSurge } from "./surgeDesk.js";
import {
  displayObservation,
  observeTower,
  endObservation,
} from "./observation.js";
import { changeDefense } from "./wardens.js";
import { followFlight, followEnd, currentFormation } from "./airshow.js";
import {
  overviewBarrage,
  quietLead,
  interval,
  barrageDuration,
} from "./barrage.js";
import { landmarks } from "./landmarks.js";
import { S, T, V, $, $$, road, coast, clamp, resize, PI, deg } from "./core.js";
import {
  device,
  times,
  tools,
  resetFX,
  isInvasion,
  isBarrage,
  isEvent,
  startEvent,
  stopEvent,
  cooldownSlot,
} from "./powers.js";
import { frameInvasion, phaseNames, cuts, duration } from "./invasion.js";
import { resetPhysics } from "./physics.js";
import { audio, audioFrame } from "./audio.js";
const paths = {
  surge:
    '<path d="M2 14c3 0 3-10 12-10 5 0 7 3 8 7-3-3-8-3-8 0 0 2 2 3 4 3M2 16q2 2 5 0t5 0 5 0 5 0M2 20q2 2 5 0t5 0 5 0 5 0"/>',
  pin: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 23C10 20 3 14 3 9.5a9 9 0 0 1 18 0C21 14 14 20 12 23Zm0-9.2A4.45 4.45 0 1 0 12 4.9a4.45 4.45 0 1 0 0 8.9"/><circle cx="12" cy="9.4" r="2" fill="currentColor" stroke="none"/>',
  down: '<path stroke-width="2.6" d="m5 9 7 7 7-7"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  wind: '<path d="M3 8h10a3 3 0 1 0-3-3M1 12h18a3 3 0 1 0-3-3M4 16h10a3 3 0 1 1-3 3"/>',
  volume:
    '<path d="M2 9v6h4l6 5V4L6 9zM15 8a6 6 0 0 1 0 8m3-12a11 11 0 0 1 0 16"/>',
  mute: '<path d="M2 9v6h4l6 5V4L6 9zM16 9l6 6m0-6-6 6"/>',
  restart: '<path d="M4.6 7A9 9 0 1 1 3 13m1-10v5h5"/>',
  pause:
    '<rect x="4" y="2.5" width="5.6" height="19" rx="1.8" fill="currentColor" stroke="none"/><rect x="14.4" y="2.5" width="5.6" height="19" rx="1.8" fill="currentColor" stroke="none"/>',
  aim: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  keyboard:
    '<rect x="1" y="4" width="22" height="16" rx="2.5"/><path d="M5 8h.1M8.5 8h.1M12 8h.1M15.5 8h.1M19 8h.1M5 12h.1M8.5 12h.1M12 12h.1M15.5 12h.1M19 12h.1M8 16h8"/>',
  x: '<path d="m5 5 14 14M5 19 19 5"/>',
  rain: '<path d="M5 14a5 5 0 1 1 1-10 6 6 0 0 1 11 3 4 4 0 1 1 2 7M9 13l-2 5m7-5-3 9m7-6-2 5"/>',
  storm:
    '<path d="M6 15a5 5 0 0 1 0-10 6 6 0 0 1 11 2 4 4 0 0 1 1 8m-5-6-5 7h6l-4 6"/>',
  typhoon:
    '<circle cx="12" cy="12" r="2.8"/><path d="M20 2C7 3 2 11 7 16a7 7 0 0 0 12-4M4 22c13-1 18-9 13-14a7 7 0 0 0-12 4"/>',
  city: '<path d="M2 21h20M4 21V8h7v13m0-16 9-3v19M7 12v1m0 3v1m8-9h1m-1 4h1m-1 4h1"/>',
  home: '<path d="m2 11 10-9 10 9M5 9v12h14V9M10 21v-7h4v7"/>',
  sea: '<path d="M3 12c3-5 6 5 10 0s6 4 9 0M3 18c3-5 6 5 10 0s6 4 9 0M6 7a6 6 0 0 1 12 0"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6"/>',
  full: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
};
for (let s of ["L", "R"])
  paths["mouse" + s] =
    '<rect x="4.3" y="1" width="15.4" height="22" rx="7.7" stroke-width="1.56"/><path d="M12 1v9M4.3 10h15.4" stroke-width="1.4"/><path d="' +
    (s === "L" ? "M12 2Q5 2 5 9h7Z" : "M12 2Q19 2 19 9h-7Z") +
    '" fill="currentColor" stroke="none"/>';
const svg = (k) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24">' + paths[k] + "</svg>",
  icon = (k) => "<i>" + svg(k) + "</i>";
const weatherNames = ["晴天", "大风", "降雨", "雷暴", "台风"],
  skyIcons = ["sun", "wind", "rain", "storm", "typhoon"];
const places = [
  ["滨海大道", "sea", 0, 30, 125, 0, -0.177],
  ["双塔商圈", "city", -10, 74, -192, -0.59, -0.116],
  ["红瓦小镇", "home", -6, 43, 51, -1.13, -0.41],
  ["海湾大桥", "sea", 339, 110, -390, 0.046, -0.313],
  ["城市全景", "layers", 156, 265, 87, -0.86, -0.57],
  ["海岸观潮", "sea", 36, 6.4, 97, 0.195, -0.105],
  ["雨中街景", "city", -4.1, 3.18, 53, -0.078, -0.093],
  ...landmarks.map((site) => [site.name, "pin", ...site.view]),
  ["海滨立交", "layers", 403, 167, -546, -0.944, -0.585],
  ["海岸守军", "pin", 29.46, 14, 54, -0.74, -0.285],
];
export function closePop() {
  $("#locationList").hidden = $("#climate").hidden = true;
  $("#places").setAttribute("aria-expanded", "false");
  $("#weather").setAttribute("aria-expanded", "false");
}
function pop(id, btn) {
  let open = $(id).hidden;
  closePop();
  if (open) {
    $(id).hidden = false;
    $(btn).setAttribute("aria-expanded", "true");
  }
}
export function choose(index, trigger = false) {
  if (index < 0 || index >= tools[S.mode].length) return;
  S.selected[S.mode] = index;
  $$(".card").forEach((a, i) =>
    a.setAttribute("aria-pressed", String(i === index)),
  );
  $$(".opLaunch").forEach((a, i) =>
    a.setAttribute("aria-pressed", String(index === 7 + i)),
  );
  device();
  if (trigger && isEvent(index)) startEvent();
}
function cards() {
  const arr = tools[S.mode].slice(0, 7);
  $("#hud").classList.toggle("onFoot", !!S.mode);
  $("#actions").classList.toggle("fps", !!S.mode);
  $("#actions").innerHTML = arr
    .map(
      (name, i) =>
        '<button class="card" aria-label="' +
        name +
        '" title="' +
        (i + 1) +
        " · " +
        name +
        '"><div class="art" style="background-position-x:' +
        (isEvent(i) ? 50 : (100 * i) / (S.mode ? 2 : 4)) +
        '%"></div><span></span><div class="cool"></div><b>' +
        name +
        "</b><em>" +
        (i + 1) +
        "</em></button>",
    )
    .join("");
  $$(".card").forEach((a, i) => {
    a.onclick = () => choose(i, true);
    if (isBarrage(i)) {
      a.classList.add("cannon");
      a.title = "7 · 敌军炮击　远处炮声响起后，城区各处陆续爆炸";
    }
    if (isInvasion(i)) {
      a.classList.add("invade");
      a.title = "6 · 敌军入侵　5 艘舰齐射 · 3 波高空轰炸 · 3 波战机低空掠过";
    }
    a.querySelector(".art").style.backgroundImage =
      'url("' +
      window.ART[
        isBarrage(i)
          ? "barrage"
          : isInvasion(i)
            ? "invasion"
            : S.mode
              ? "gear"
              : "cards"
      ] +
      '")';
  });
  operationTray(choose, stopEvent);
  choose(S.selected[S.mode]);
}
export function setMode(k) {
  closePop();
  if (k === S.mode) return;
  if (k && S.watchTower) endObservation();
  S.setCameraMode(k);
  S.mode = k;
  resize();
  $$("[data-mode]").forEach((a, i) =>
    a.setAttribute("aria-pressed", String(i === k)),
  );
  $("#fireHint").textContent = k ? "发射" : "释放";
  $("#heightHint").hidden = !!k;
  cards();
}
export function visitWreck() {
  if (!S.wrecks.length || S.paused || S.surge?.challenge) return;
  setMode(0);
  inspectWreck();
}
function locate(i) {
  setMode(0);
  closePop();
  let a = places[i];
  S.fly(V(a[2], a[3], a[4]), a[5], a[6]);
}
function weatherUI() {
  $("#weatherName").textContent = weatherNames[S.weather];
  $("#skyIcon").innerHTML = svg(skyIcons[S.weather]);
  $("#windText").textContent = $("#speedOut").textContent =
    S.wind.toFixed(1) + " m/s";
  $("#directionOut").textContent =
    ["北", "东北", "东", "东南", "南", "西南", "西", "西北"][
      Math.round(S.direction / 45) % 8
    ] +
    " " +
    S.direction +
    "°";
  $("#hourOut").textContent =
    String(Math.floor(S.hour)).padStart(2, "0") +
    ":" +
    String(Math.round((S.hour % 1) * 60)).padStart(2, "0");
  $$("#skies button").forEach((a, i) =>
    a.setAttribute("aria-pressed", String(i === S.weather)),
  );
  for (const name of ["wind", "direction", "hour"])
    $("#" + name).value = S[name];
  S.shadows = true;
}
function sky(i) {
  S.weather = i;
  S.wind = [3.2, 21.5, 9.7, 28.6, 39.6][i];
  S.thunderAt = S.time + 0.89;
  weatherUI();
  conditions(true);
}
export function toggleSound() {
  S.sound = !S.sound;
  audio();
  audioFrame();
  $("#sound i").innerHTML = svg(S.sound ? "volume" : "mute");
  $("#sound").setAttribute("aria-label", S.sound ? "关闭声音" : "打开声音");
}
const entries = (rows) =>
  rows
    .map(
      ([a, b]) =>
        '<div class="line"><strong>' +
        a +
        "</strong><span>" +
        b +
        "</span></div>",
    )
    .join("");
export function resume() {
  S.paused = false;
  $("#shade").hidden = true;
  S.keys?.clear();
  audioFrame();
  S.last = performance.now();
}
export function dialog(type) {
  if (!$("#shade").hidden) {
    resume();
    return;
  }
  closePop();
  S.paused = true;
  S.release();
  audioFrame();
  const reset = type === "reset",
    guide = type === "guide",
    map = type === "map";
  const title = reset
    ? "重建城市"
    : guide
      ? "操作指南"
      : map
        ? "城市地图"
        : "游戏已暂停";
  let content = "";
  if (S.surge?.challenge) {
    content =
      "<p>选择浪高最大的两段升闸。从第三段开始，每次会换下最早选中的一段。第三轮还有一道后浪。</p>" +
      entries([
        ["调度防潮闸", "1–5 或点击闸段"],
        ["全景 / 慢放", "V / T"],
        ["通行分", S.surge.score + " 分 · 目标 80 分"],
      ]) +
      '<button class="full" id="leaveTide">返回沙盒（巨浪继续）</button>';
  } else if (reset)
    content =
      "<p>恢复建筑、桥梁、守军和植被，清空残骸与破坏记录。天气设置将会保留。</p>";
  else if (guide)
    content =
      "<p>点击场景选择落点。策略模式可自由飞行，第一人称模式沿街道移动。点击左上角的城市名可跳转到不同街区。外墙和承重构件各自受损，失去支撑的部分会坍塌。</p>" +
      entries([
        ["风暴潮", "J 进入挑战，1–5 调闸，V 返回全景"],
        ["自由观潮", "天气面板选「引发巨浪」，可叠加其他事件"],
        ["天气", "右上角选台风，前往海岸观潮或雨中街景"],
        ["移动 / 加速", "W A S D / Shift"],
        ["释放 / 连续释放", "左键 / 按住左键"],
        ["升高 / 降低", "Z / C（策略模式）"],
        ["向左转 / 向右转", "Q / E"],
        ["自由转动视角", "右键拖动或方向键"],
        ["切换能力", "策略 1 – 9、0 ／ 第一人称 1 – 3"],
        ["敌军入侵", "按 6 开始。点「看舰队」近看海面，按 G 跟拍六波编队"],
        ["海岸守军", "按 B 开关反击，点「看阵地」近看守军，按 V 返回全景"],
        ["黑洞", "按 3 后点击场景，物体会被拉脱、吞没"],
        ["桥区", "从地点菜单前往海湾大桥或海滨立交"],
        ["敌军炮击", "按 7 启动，先闻炮声，可看到移动的短尾迹"],
        ["蜂群 / 旋翼", "8 无人机分批俯冲，9 双旋翼机掠海"],
        [
          "巨浪冲城",
          "Y 引发巨浪，点「近看」观察水流冲击街区。J 进入防潮闸挑战",
        ],
        ["两栖登陆", "0 登陆，橙色车队与蓝色守军在滨海大道交战。B 开关守军"],
        ["查看残骸", "K 依次查看双方残骸。X 结束行动后仍保留，R 重建清除"],
        ["跟拍 / 返回", "G 或再次点正在进行的行动。移动时退出跟拍"],
        ["事件全景 / 结束全部", "V / X"],
        ["同时进行", "6、7、8、9、0 可同时进行。点对应 × 单独结束"],
        ["推近 / 拉远", "滚轮（策略模式）"],
        ["切换视角模式", "F"],
        ["静音 / 暂停 / 重建", "M / P / R"],
        ["慢放 / 恢复原速", "T ／ 暂停菜单可进入地基沉降演示"],
        ["触屏", "轻触释放，滑动转向，双指缩放"],
        [
          "音效署名",
          "Michel Baradari · spookymodem · dklon · qubodup ／ CC BY 3.0",
        ],
      ]);
  else if (map)
    content =
      '<p>点击地图移动到该区域</p><canvas id="overview" width="680" height="590" style="width:100%;border-radius:8px;cursor:crosshair"></canvas>';
  else
    content =
      entries([
        ["当前模式", S.mode ? "第一人称" : "策略"],
        ["城市破坏率", $("#rate").textContent],
        ["已断裂桥梁部件", S.crossing.lost + " / " + S.crossing.parts.length],
        [
          "已受损建筑",
          S.houses.filter((b) => b.loss > 0).length + " / " + S.houses.length,
        ],
      ]) +
      '<button class="full" id="towerView">' +
      icon("city") +
      "地基沉降演示</button>" +
      '<button class="full" id="screen">' +
      icon("full") +
      (document.fullscreenElement ? "退出全屏" : "全屏游戏") +
      '</button><button class="full" id="offline">' +
      icon("download") +
      "下载离线版</button>";
  $("#modal").innerHTML =
    '<header id="modalName">' +
    title +
    '<button aria-label="关闭" id="exit">' +
    icon("x") +
    "</button></header>" +
    content +
    '<div class="btns">' +
    (reset ? '<button class="secondary" id="cancel">取消</button>' : "") +
    '<button class="primary" id="accept">' +
    (reset ? "确认重建" : "继续游戏") +
    "</button></div>";
  $("#shade").hidden = false;
  $("#exit").onclick = resume;
  if ($("#leaveTide"))
    $("#leaveTide").onclick = () => {
      exitSurge();
      resume();
    };
  $("#accept").onclick = () => {
    if (reset) {
      resetFX();
      resetPhysics();
      endObservation();
      setMode(0);
      S.fly(V(0, 30, 125), S.camera.aspect < 0.78 ? -0.103 : 0, -0.177, true);
    }
    resume();
  };
  if (reset) $("#cancel").onclick = resume;
  if (map) {
    const el = $("#overview");
    drawMap(el, -10, -240, 0.47);
    el.onclick = (e) => {
      let r = el.getBoundingClientRect(),
        x = -10 + (((e.clientX - r.left) / r.width - 0.5) * 680) / 0.47,
        z = -240 + (((e.clientY - r.top) / r.height - 0.5) * 590) / 0.47;
      resume();
      setMode(0);
      S.fly(V(clamp(x, -556, 634), 142, clamp(z + 91, -799, 310)), 0, -0.93);
    };
  }
  if ($("#screen")) {
    $("#towerView").onclick = () => {
      resume();
      setMode(0);
      observeTower();
    };
    $("#screen").onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
        resume();
      } catch {
        $("#screen").textContent = "浏览器未允许全屏";
      }
    };
    if (location.protocol !== "file:") {
      const source = document.createElement("button");
      source.className = "full";
      source.innerHTML = icon("layers") + "下载游戏源码";
      source.onclick = () => {
        const a = document.createElement("a");
        a.href = "./luwan-source.zip";
        a.download = "鹭湾市-源码.zip";
        a.click();
      };
      $("#offline").after(source);
    }
    $("#offline").onclick = () => {
      let a = document.createElement("a");
      a.href = location.href;
      a.download = "鹭湾市.html";
      a.click();
    };
  }
}
export function ui() {
  $$("[data-i]").forEach((a) => (a.innerHTML = svg(a.dataset.i)));
  $("#locationList").innerHTML = places
    .map((a, i) => "<button>" + icon(a[1]) + a[0] + "</button>")
    .join("");
  $$("#locationList button").forEach((a, i) => (a.onclick = () => locate(i)));
  const wreckPlace = document.createElement("button");
  wreckPlace.id = "wreckPlace";
  wreckPlace.hidden = true;
  wreckPlace.setAttribute("aria-keyshortcuts", "K");
  wreckPlace.innerHTML = icon("pin") + "查看残骸 · K";
  $("#locationList").prepend(wreckPlace);
  setupOperations(stopEvent, visitWreck);
  $("#protect").onclick = changeDefense;
  $("#watchFleet").onclick = () => {
    if (!S.invasion) return;
    setMode(0);
    closePop();
    const fleet = S.invasion.fleet;
    const near = fleet.at(-1).mesh.position,
      far = fleet[0].mesh.position;
    const narrow = clamp((1.15 - S.camera.aspect) * 1.5, 0, 1);
    const eye = V(near.x - 194 + 69 * narrow, 68, near.z + 114 + 117 * narrow);
    const bearing = (p) => Math.atan2(p.x - eye.x, eye.z - p.z);
    const yaw = (bearing(near) + bearing(far)) * 0.5 + 0.036;
    S.fly(eye, yaw, -0.157);
  };
  $("#watch").onclick = () => {
    const last = S.invasion?.lastStation;
    const w = last?.group.visible
      ? last
      : S.wardens.find((w) => w.group.visible);
    if (!w) return;
    const p = w.group.localToWorld(w.rig.pivot.position.clone());
    setMode(0);
    closePop();
    S.fly(V(p.x - 10, 5.7, p.z + 10), 0.99, -0.055);
  };
  $("#places").onclick = () => pop("#locationList", "#places");
  $("#weather").onclick = () => {
    pop("#climate", "#weather");
    conditions(true);
  };
  $("#skies").innerHTML = weatherNames
    .map((name, i) => "<button>" + icon(skyIcons[i]) + name + "</button>")
    .join("");
  $$("#skies button").forEach((a, i) => (a.onclick = () => sky(i)));
  for (const name of ["wind", "direction", "hour"])
    $("#" + name).oninput = (e) => {
      S[name] = +e.target.value;
      weatherUI();
    };
  $("#defaultSky").onclick = () => {
    S.direction = 110;
    S.hour = 16;
    sky(0);
  };
  $("[data-close]").onclick = closePop;
  $("#chase").onclick = followFlight;
  $("#raidView").onclick = () =>
    S.invasion ? frameInvasion() : overviewBarrage();
  $("#raidEnd").onclick = () => stopEvent(S.invasion ? "invasion" : "barrage");
  $("#shellView").onclick = overviewBarrage;
  $("#shellEnd").onclick = () => stopEvent("barrage");
  $("#pause").onclick = () => dialog("pause");
  $("#reset").onclick = () => dialog("reset");
  $("#guide").onclick = () => dialog("guide");
  $("#shade").onclick = (e) => {
    if (e.target === $("#shade")) resume();
  };
  $("#sound").onclick = toggleSound;
  $("#map").onclick = () => dialog("map");
  $$("[data-mode]").forEach((a, i) => (a.onclick = () => setMode(i)));
  document.addEventListener(
    "pointerdown",
    (e) => {
      audio();
      if (!e.target.closest(".pop,#places,#weather")) closePop();
    },
    { capture: true },
  );
  cards();
  weatherUI();
  initDesk({ setMode, dialog, closePop, toggleSound });
  uiFrame();
}
function drawMap(el, x, z, k) {
  let ctx = el.getContext("2d"),
    w = el.width,
    h = el.height;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w * 0.5 - x * k, h * 0.5 - z * k);
  ctx.scale(k, k);
  ctx.fillStyle = "#242933";
  ctx.fillRect(-2400, -1800, 4300, 4100);
  ctx.beginPath();
  ctx.moveTo(1600, -1200);
  for (let a = -1200; a < 900; a += 6) ctx.lineTo(coast(a), a);
  ctx.lineTo(1600, 900);
  ctx.fillStyle = "#174657";
  ctx.fill();
  ctx.strokeStyle = "#7dbbbb";
  ctx.lineWidth = 4;
  ctx.stroke();
  const line = (x, y, a, b) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(a, b);
    ctx.stroke();
  };
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#687079";
  for (let i = 0; i < 14; i++) line(-551 - i * -42, -869, -551 - i * -42, 314);
  for (let a = -839; a < 314; a += 43) line(-603, a, -209, a);
  for (let a = -500; a < 320; a += 96) line(-269, a, road(a), a);
  for (const d of [0, 18, -16, -89, -164, -222]) {
    ctx.beginPath();
    for (let i = -960; i < 369; i += 6) ctx.lineTo(road(i) + d, i);
    ctx.strokeStyle = d === 0 ? "#889099" : "#73777e";
    ctx.lineWidth = d === 0 ? 9 : 2.5;
    ctx.stroke();
  }
  ctx.strokeStyle = "#b9b6a8";
  ctx.lineWidth = 3.5;
  for (const path of S.crossing.paths)
    for (const e of path) {
      ctx.lineWidth = e.kind === "匝道" ? 4.8 : 9.2;
      ctx.strokeStyle = e.intact ? "#b9b6a8" : "#993822";
      line(e.a.x, e.a.z, e.b.x, e.b.z);
    }
  for (const w of S.wardens)
    if (w.group.visible) {
      const p = w.group.position;
      ctx.beginPath();
      ctx.arc(p.x, p.z, 5.6 / k, 0, PI * 2);
      ctx.fillStyle = S.defenseEnabled ? "#36e8f4" : "#859197";
      ctx.fill();
      ctx.strokeStyle = "#102732";
      ctx.lineWidth = 1.6 / k;
      ctx.stroke();
    }
  ctx.lineWidth = 1.5;
  for (let b of S.houses) {
    if (
      Math.abs(x - b.x) > (w / k) * 0.5 + 30 ||
      Math.abs(z - b.z) > (h / k) * 0.5 + 30
    )
      continue;
    ctx.strokeStyle = !b.loss
      ? b.landmark
        ? "#ffe597"
        : "#5c6166"
      : "#ed8848";
    ctx.fillStyle = !b.loss ? (b.landmark ? "#dc993c" : "#343941") : "#ae6239";
    ctx.fillRect(b.x - b.w * 0.5, b.z - b.d * 0.5, b.w, b.d);
    ctx.strokeRect(b.x - b.w * 0.5, b.z - b.d * 0.5, b.w, b.d);
  }
  if (S.surge?.peakDepth > 0.05) {
    const h = S.surge.h;
    // Paint adjacent wet cells as runs, preserving gaps around dry blocks.
    for (let j = 0; j < rows; j++) {
      const z = rowZ(j),
        x = road(z) + edge;
      for (let i = 0; i < columns; ) {
        const depth = h[j * columns + i];
        if (depth < 0.12) {
          i++;
          continue;
        }
        const deep = depth > 0.75,
          start = i++;
        while (
          i < columns &&
          h[j * columns + i] >= 0.12 &&
          h[j * columns + i] > 0.75 === deep
        )
          i++;
        ctx.fillStyle = deep ? "#1abcedcf" : "#60c6da87";
        ctx.fillRect(
          x - i * cell,
          z - cell * 0.5,
          (i - start) * cell + 0.35,
          cell + 0.25,
        );
      }
    }
  }
  if (S.invasion && S.defenseEnabled) {
    for (const { w, time } of S.invasion.flares) {
      if (!w.group.visible || S.invasion.time < time) continue;
      ctx.beginPath();
      ctx.arc(
        w.pulse.x,
        w.pulse.z,
        (6 + (S.invasion.time - time) * 29) / k,
        0,
        PI * 2,
      );
      ctx.strokeStyle = "#ffe6aa";
      ctx.lineWidth = 2.8 / k;
      ctx.stroke();
    }
  }
  for (const ev of S.operations) {
    ctx.fillStyle = ev.air ? "#ffe9b8" : "#ffab72";
    for (const { mesh, team, wreck } of [...ev.units, ...(ev.armor || [])]) {
      if (!mesh.visible || wreck) continue;
      if (team === "guard")
        ctx.fillStyle = S.defenseEnabled ? "#65eaff" : "#9ca7ac";
      const p = mesh.position;
      ctx.beginPath();
      ctx.arc(p.x, p.z, (ev.kind === "swarm" ? 1.65 : 2.75) / k, 0, 2 * PI);
      ctx.fill();
    }
  }
  for (const w of S.wrecks) {
    const { x, z } = w.pos;
    ctx.strokeStyle = w.heat > 0 ? "#ff6636" : "#c0c4c8";
    ctx.lineWidth = 2.65 / k;
    const d = 3.8 / k;
    line(x - d, z - d, x + d, z + d);
    line(x - d, z + d, x + d, z - d);
  }
  for (const event of [S.invasion, S.barrage, ...S.operations])
    if (event)
      for (const { p, time, small } of event.recent) {
        const a = (event.time - time) / 1.52;
        ctx.strokeStyle = "rgba(255,143,38," + (1 - a) + ")";
        ctx.lineWidth = (small ? 1.9 : 4.7) / k;
        ctx.beginPath();
        ctx.arc(p.x, p.z, ((small ? 0.56 : 1) * (4 + 17 * a)) / k, 0, 2 * PI);
        ctx.stroke();
      }
  ctx.restore();
  ctx.save();
  ctx.translate(w * 0.5 + (S.cam.x - x) * k, h * 0.5 + (S.cam.z - z) * k);
  ctx.rotate(S.yaw);
  const cone = ctx.createRadialGradient(0, 0, 9, 0, 0, 154);
  cone.addColorStop(0, "#ffb91fc1");
  cone.addColorStop(1, "#ffb32a08");
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 154, -2.36, -0.79);
  ctx.closePath();
  ctx.fillStyle = cone;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -29);
  ctx.lineTo(23, 23);
  ctx.lineTo(0, 14);
  ctx.lineTo(-23, 23);
  ctx.closePath();
  ctx.fillStyle = "#ffbc20";
  ctx.shadowColor = "#080c11";
  ctx.shadowBlur = 6;
  ctx.strokeStyle = "#282015";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
let oldYaw,
  oldX,
  oldZ,
  lastFlood,
  oldDamage,
  oldPulses = false;
function invasionUI() {
  const barrage = S.invasion ? null : S.barrage,
    ev = S.invasion || barrage,
    bar = $("#raid"),
    marker = $("#raidMark");
  $("#hud").classList.toggle(
    "following",
    !!(S.invasion?.follow?.active || S.rider),
  );
  const legacy = !!ev && !(barrage && !barrage.landed);
  $("#legacyRaid").hidden = !legacy;
  bar.hidden = !legacy && !S.operations.length;
  operationsHUD(legacy);
  marker.hidden = true;
  const op = operationAt();
  const hint = op
    ? running(op.kind)
      ? "切换跟拍"
      : op.name
    : isBarrage()
      ? S.barrage
        ? "炮击中"
        : "敌军炮击"
      : isInvasion()
        ? S.invasion
          ? "标记城区"
          : "敌军入侵"
        : S.mode
          ? "发射"
          : "释放";
  if ($("#fireHint").textContent !== hint) $("#fireHint").textContent = hint;
  const card = $(".card.invade");
  if (card) card.classList.toggle("running", !!S.invasion);
  $(".card.cannon")?.classList.toggle("running", !!S.barrage);
  const both = !!(S.invasion && S.barrage);
  $("#secondRaid").hidden = !both;
  const cancel = both ? "仅结束入侵" : "结束事件";
  if ($("#raidEnd").title !== cancel) {
    $("#raidEnd").title = cancel;
    $("#raidEnd").setAttribute("aria-label", cancel);
  }
  if (both) {
    const t = S.barrage.time;
    const label = S.barrage.landed
      ? "第 " +
        (1 + clamp(Math.floor((t - quietLead) / interval), 0, 3)) +
        " 轮"
      : "远海炮声";
    const secs = Math.max(0, Math.ceil(barrageDuration - t)) + " s";
    if ($("#shellStage").textContent !== label)
      $("#shellStage").textContent = label;
    if ($("#shellClock").textContent !== secs)
      $("#shellClock").textContent = secs;
    $("#shellView").hidden = !!S.mode;
  }
  if (!legacy) return;
  $("#raidView").hidden = !!S.mode;
  $("#homeTeam").hidden = !!barrage;
  if (!barrage) {
    const count = S.wardens.filter((w) => w.group.visible).length;
    const on = S.defenseEnabled && count > 0;
    $("#watch").disabled = !count;
    $("#protect").disabled = !count && !S.groundBattle;
    $("#protect").setAttribute(
      "aria-pressed",
      String(on || (!!S.groundBattle && S.defenseEnabled)),
    );
    const status = !count
      ? S.groundBattle
        ? S.defenseEnabled
          ? "地面守军"
          : "守军关闭"
        : "阵地失守"
      : !on
        ? "守军关闭"
        : ev.time < ev.airUntil
          ? "对空开火"
          : ev.replies
            ? "守军反击"
            : "守军待命";
    const tag = $("#protect span");
    if (tag.textContent !== status) tag.textContent = status;
    const totals =
      ev.phase < 2 && !ev.airPasses
        ? "导弹 " +
          ev.fired.rain +
          "/" +
          ev.rainCount +
          "　拦截 " +
          ev.intercepted
        : ev.airPasses && on
          ? "打断 " + ev.disrupted + "　击退 " + ev.repelled
          : "拦截 " + ev.intercepted + "　击退 " + ev.repelled;
    const report =
      "舰炮 " +
      ev.fired.shell +
      " · 导弹 " +
      ev.fired.rain +
      " · 拦截 " +
      ev.intercepted +
      " · 击退 " +
      ev.repelled +
      " 架 · 打断 " +
      ev.disrupted +
      " 次攻击";
    if ($("#counts").title !== report) $("#counts").title = report;
    if ($("#counts").textContent !== totals) $("#counts").textContent = totals;
  }
  const chase = $("#chase");
  chase.hidden = !!(S.mode || barrage || ev.time >= followEnd);
  chase.setAttribute("aria-pressed", String(!!ev.follow));
  const tag = ev.follow ? (ev.follow.active ? "返回" : "待跟拍") : "跟拍";
  if (chase.lastChild.textContent !== tag) chase.lastChild.textContent = tag;
  const eventName = barrage ? "敌军炮击" : "敌军入侵";
  if ($("#eventName").textContent !== eventName)
    $("#eventName").textContent = eventName;
  const stage = barrage
    ? clamp(Math.floor((barrage.time - quietLead) / interval), 0, 3)
    : ev.phase;
  const group = !barrage && currentFormation(ev.time);
  const label = barrage
    ? "第 " + (stage + 1) + " 轮"
    : group
      ? (group.heavy ? "轰炸机" : "战斗机") + " " + (group.wave + 1) + "/3"
      : phaseNames[stage];
  if ($("#wave").textContent !== label) $("#wave").textContent = label;
  const t = ev.time,
    clock =
      Math.max(0, Math.ceil((barrage ? barrageDuration : duration) - t)) + " s";
  if ($("#leftTime").textContent !== clock) $("#leftTime").textContent = clock;
  $$("#waves span").forEach((el, i) => {
    el.style.setProperty(
      "--progress",
      clamp(
        barrage
          ? (t - quietLead - i * interval) /
              (i === 3 ? barrageDuration - quietLead - 3 * interval : interval)
          : (t - cuts[i]) / (cuts[i + 1] - cuts[i]),
        0,
        1,
      ) *
        100 +
        "%",
    );
    el.classList.toggle("live", i === stage);
  });
  if (!barrage && !S.mode && t < ev.markerUntil) {
    const p = ev.focus.clone();
    p.y += 1.2;
    p.project(S.camera);
    if (p.z < 1 && p.z >= -1 && Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.82) {
      marker.hidden = false;
      marker.style.left = (p.x + 1) * 50 + "%";
      marker.style.top = (1 - p.y) * 50 + "%";
    }
  }
}
let lastCondition = -1;
function conditions(force = false) {
  if (!force && ($("#climate").hidden || S.time - lastCondition < 0.22)) return;
  lastCondition = S.time;
  $("#gustOut").textContent = S.gust.toFixed(1) + " m/s";
  $("#pondOut").textContent =
    Math.round(Math.max(S.pond, ...(S.surge?.depths || [])) * 100) + " cm";
  $("#tideOut").textContent = S.tide.toFixed(2) + " m";
  const { trees, posts, panels } = S.stormLoss;
  const row = $("#weatherLoss");
  row.hidden = !trees && !posts && !panels && S.weather !== 4;
  row.textContent =
    trees || posts || panels
      ? "倒树 " + trees + "　折杆 " + posts + "　表层脱落 " + panels
      : "持续强风会吹倒树木，掀落屋面和外墙";
}
export function uiFrame() {
  tideUI();
  if (S.watchTower || S.slow) displayObservation();
  conditions();
  invasionUI();
  if (oldYaw !== S.yaw) {
    const c = $("#compass").getContext("2d"),
      dir = S.yaw / deg;
    c.clearRect(0, 0, 1000, 90);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.fillRect(0, 69, 1000, 1.5);
    for (let i = Math.floor(dir / 5) - 15; i <= Math.floor(dir / 5) + 15; i++) {
      const major = i % 9 === 0,
        x = 500 + 7.13 * (i * 5 - dir);
      c.fillRect(x - 1, major ? 54 : 58, major ? 3 : 2, major ? 21 : 12);
      if (major) {
        c.font = "bold " + (i % 18 === 0 ? 40 : 32) + "px Arial";
        c.fillText(
          ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][(((i / 9) % 8) + 8) % 8],
          x,
          44,
        );
      }
    }
  }
  if (
    S.surge?.ticks >> 2 !== lastFlood ||
    S.barrage?.landed ||
    S.invasion?.recent.length ||
    S.operations.length ||
    oldPulses ||
    oldYaw !== S.yaw ||
    oldX !== S.cam.x ||
    oldZ !== S.cam.z ||
    S.hole ||
    S.invasion ||
    oldDamage !== S.damage
  ) {
    const overview = Boolean(
      S.barrage?.landed || S.invasion?.next || S.operations.length,
    );
    if (
      S.groundBattle &&
      S.rider?.ev === S.groundBattle &&
      S.groundBattle.time > 10.6
    )
      drawMap($("#radar"), S.cam.x, S.cam.z, 1.48);
    else if (overview) drawMap($("#radar"), -124, -274, 0.354);
    else if (
      S.surge &&
      !S.surge.played &&
      !S.mode &&
      S.surge.phase === "active"
    )
      drawMap($("#radar"), -48, 0, 1.2);
    else drawMap($("#radar"), S.cam.x, S.cam.z, 1.16);
    lastFlood = S.surge?.ticks >> 2;
    oldPulses = overview;
    oldYaw = S.yaw;
    oldX = S.cam.x;
    oldZ = S.cam.z;
  }
  if (oldDamage !== S.damage) {
    $("#rate").textContent =
      S.damage > 0 && S.damage < 0.05 ? "<0.1%" : S.damage.toFixed(1) + "%";
    $("#fill").style.width = S.damage + "%";
    oldDamage = S.damage;
  }
  $$(".card .cool").forEach((a, i) => {
    if (isEvent(i)) return;
    let key = cooldownSlot(i),
      v = (100 * S.cool[key]) / times[key];
    if (v || a.dataset.busy) {
      a.style.height = v + "%";
      a.dataset.busy = v ? "1" : "";
    }
  });
  if (S.hole || S.swallowed?.until > S.time) {
    $("#feed").hidden = false;
    $("#feed").innerHTML =
      "黑洞已吞没　<strong>" + S.swallowed.count + " 组物体</strong>";
  } else if (S.bridgeAlert > S.time) {
    $("#feed").hidden = false;
    $("#feed").innerHTML =
      "海湾大桥　<strong>" + S.crossing.lost + " 处断裂</strong>";
  } else if (S.hits && S.hitEnd > S.time) {
    $("#feed").hidden = false;
    $("#feed").innerHTML =
      "<strong>" +
      S.hits +
      " 栋</strong>　" +
      ["局部开裂", "外墙脱落", "构件断裂", "结构过载", "失稳坍塌"][S.severity];
  } else {
    S.hits = 0;
    $("#feed").hidden = true;
  }
}
