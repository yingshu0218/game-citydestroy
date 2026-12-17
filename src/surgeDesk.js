import { S, V, $, $$, road, clamp } from "./core.js";
import {
  zoneNames,
  gateZ,
  gateHeight,
  goal,
  newSurge,
  clearSurge,
  toggleGate,
  startSurge,
} from "./surge.js";
import { endObservation, toggleSlow } from "./observation.js";
const bestKey = "luwan.surge.best.1";
const n0 = (x) => x.toFixed(1);
const pins = [],
  choices = [];
let methods,
  best = 0;
const write = (el, t) => {
  if (el.textContent !== t) el.textContent = t;
};
export function watchCoast(aspect = S.camera.aspect) {
  const fov = ((52 + clamp((1.1 - aspect) * 36, 0, 24)) * Math.PI) / 180;
  const distance = Math.max(227, 195 / (Math.tan(fov * 0.5) * aspect));
  const elevation = 0.61 + clamp(1.25 - aspect, 0, 1) * 0.36;
  const height = Math.min(445, Math.sin(elevation) * distance);
  const x = Math.sqrt(distance ** 2 - height ** 2);
  return [
    V(x + 8, height, 0),
    -Math.PI / 2,
    -Math.atan2(height, x) + 0.018,
    true,
  ];
}
function focus() {
  S.fly(...watchCoast());
  if (S.surge) S.surge.aspect = S.camera.aspect;
}
function takeView() {
  methods.closePop();
  if (S.mode) methods.setMode(0);
  endObservation();
  S.release();
}
function loadRecord() {
  try {
    best = clamp(parseInt(localStorage.getItem(bestKey), 10) || 0, 0, 100);
  } catch {}
}
function record(s) {
  if (s.recorded) return;
  s.recorded = true;
  s.record = s.score > best;
  if (s.record) {
    best = s.score;
    try {
      localStorage.setItem(bestKey, String(best));
    } catch {}
  }
}
// Look along the wave front from the bay or down at the first two
// streets. A view change never restarts the running flood.
export function waveView(near, instant = false) {
  const s = S.surge;
  if (!s || s.challenge) return;
  s.near = near;
  const slim = clamp((1.18 - S.camera.aspect) * 1.46, 0, 1);
  const eye = near
    ? V(29 + 29 * slim, 28 + slim * 22, 66 + slim * 39)
    : V(117 + 91 * slim, 65 + 55 * slim, 154 + 69 * slim);
  const aim = near ? V(-41, 6, 7) : V(-20, 6, -5);
  const dir = aim.sub(eye);
  S.fly(
    eye,
    Math.atan2(dir.x, -dir.z),
    Math.atan2(dir.y, Math.hypot(dir.x, dir.z)),
    instant,
  );
}
export function enterSurge(challenge = true) {
  takeView();
  if (S.surge?.phase === "active" && !S.surge.challenge) {
    // Reframe a wave already in progress, preserving the flooding.
    if (S.surge.played) {
      S.surge.challenge = true;
      $("#hud").hidden = true;
      $("#tideDesk").hidden = false;
    }
  } else {
    newSurge(challenge);
    $("#hud").hidden = challenge;
    $("#tideDesk").hidden = !challenge;
  }
  if (S.surge.challenge) focus();
  else waveView(false, true);
  tideUI();
}
export function exitSurge() {
  const s = S.surge;
  if (!s?.challenge) return;
  if (s.phase === "ready") clearSurge();
  else {
    s.challenge = false;
    s.selected.length = 0;
    if (s.phase === "result") s.phase = "drain";
  }
  S.release();
  endObservation();
  $("#tideDesk").hidden = true;
  $("#hud").hidden = false;
  tideUI();
}
export function tideAction() {
  const s = S.surge;
  if (!s?.challenge) return;
  if (s.phase === "result") {
    enterSurge(true);
    return;
  }
  if (s.phase === "ready") startSurge();
  tideUI();
}
export function initDesk(opts) {
  methods = opts;
  loadRecord();
  const button = (name, cb) => {
    $("#" + name).onclick = cb;
  };
  button("surgeOpen", () => enterSurge());
  button("freeWave", () => enterSurge(false));
  button("waveView", () => {
    takeView();
    waveView(!S.surge?.near);
  });
  button("tideClose", exitSurge);
  button("tideReturn", exitSurge);
  button("tidePause", () => methods.dialog("pause"));
  button("tideSound", () => {
    methods.toggleSound();
    tideUI();
  });
  button("tideSpeed", () => {
    toggleSlow();
    tideUI();
  });
  button("tideView", focus);
  button("tideStart", tideAction);
  $("#gatePins").innerHTML = zoneNames
    .map(
      (name, i) =>
        `<button aria-label="${name}防潮闸" aria-pressed="false" aria-keyshortcuts="${i + 1}">${i + 1}</button>`,
    )
    .join("");
  $("#gateChoices").innerHTML = zoneNames
    .map(
      (name, i) => `<button aria-pressed="false" aria-keyshortcuts="${i + 1}">
  <span class="gateName"><em>${i + 1}</em>${name}</span>
  <span class="gateReading"><b>0.0 m</b><small>浪高</small></span>
  <span class="gateLevel"><span></span></span>
  <span class="gateState">升闸</span>
  </button>`,
    )
    .join("");
  pins.length = choices.length = 0;
  for (const [i, pin] of $$("#gatePins button").entries()) {
    const btn = $$("#gateChoices button")[i];
    pin.onclick = btn.onclick = () => {
      toggleGate(i);
      tideUI();
    };
    pins.push(pin);
    choices.push({
      btn,
      meter: btn.querySelector(".gateLevel span"),
      label: btn.querySelector("small"),
      wave: btn.querySelector("b"),
      state: btn.querySelector(".gateState"),
    });
  }
  const demo = new URLSearchParams(location.search).get("demo");
  if (demo === "surge" || demo === "wave") enterSurge(demo === "surge");
}
export function surgeKey(code) {
  if (code.startsWith("Digit")) toggleGate(Number(code.slice(5)) - 1);
  if (code === "KeyV") focus();
  if (code === "KeyM") methods.toggleSound();
  if (code === "KeyT") toggleSlow();
  if (code === "Space") tideAction();
  tideUI();
}
const pos = V();
function positionPin(pin, s, i) {
  const z = gateZ(i);
  pos.set(road(z) + 20, gateHeight(s, i) + 2, z).project(S.camera);
  pin.hidden =
    pos.z < -1 ||
    pos.z > 1 ||
    Math.abs(pos.x) > 0.92 ||
    pos.y < -0.42 ||
    pos.y > 0.57;
  if (pin.hidden) return;
  pin.style.left = ((pos.x + 1) * 50).toFixed(2) + "%";
  pin.style.top = ((1 - pos.y) * 50).toFixed(2) + "%";
}
function updateButtons(s, done) {
  const top = s.forecasts.slice().sort((a, b) => b - a)[1];
  for (let i = 0; i < 5; i++) {
    const { btn, wave, label, meter, state } = choices[i];
    const pin = pins[i],
      selected = s.selected.includes(i);
    const danger = s.forecasts[i] >= top && top > 0.05;
    const value = done ? s.maxEver[i] : s.forecasts[i];
    const gate = s.gates[i];
    const tag = done
      ? s.maxEver[i] > 0.4
        ? "曾受淹"
        : "畅通"
      : selected
        ? gate > 0.998
          ? "挡水中"
          : "正在升起"
        : gate > 0.01
          ? "正在降下"
          : "升闸";
    if (done) pin.hidden = true;
    else positionPin(pin, s, i);
    const signature = [done, selected, danger, n0(value), tag].join("/");
    if (choices[i].last === signature) continue;
    choices[i].last = signature;
    for (const el of [btn, pin]) {
      el.setAttribute("aria-pressed", String(selected));
      el.classList.toggle("risk", danger && !done);
      el.disabled = done;
    }
    write(label, done ? "水深" : "浪高");
    write(wave, n0(value) + " m");
    meter.style.width = clamp((value / (done ? 2.7 : 6.5)) * 100, 1, 100) + "%";
    write(state, tag);
    const mark = selected ? "，点击降闸" : "";
    btn.setAttribute(
      "aria-label",
      zoneNames[i] +
        (done ? "最深积水" : "预报越堤浪高") +
        n0(value) +
        " 米，" +
        tag +
        (done ? "" : mark),
    );
  }
  write($("#gateCount"), s.selected.length + " / 2");
  write($("#tideBest"), best ? "最佳 " + best + " 分" : "切换约 2 秒");
}
function waveReport(s) {
  const el = $("#waveReport");
  el.hidden =
    !s ||
    s.challenge ||
    s.played ||
    (s.endTime !== undefined && S.time - s.endTime > 8);
  if (el.hidden) return;
  const approaching = s.time < s.timing[0] && s.peakDepth < 0.1;
  const stage = approaching
    ? "巨浪逼近"
    : s.phase === "drain"
      ? "灾情统计"
      : s.time > 17
        ? "潮水回落"
        : s.facades
          ? "街区受冲击"
          : "巨浪越堤";
  write($("#wavePhase"), stage);
  write(
    $("#waveWater"),
    approaching
      ? Math.ceil(s.timing[0] - s.time) + " 秒到岸"
      : "最深 " + n0(s.maxRoad) + " 米",
  );
  const view = $("#waveView");
  write(view, s.near ? "全景" : "近看");
  view.setAttribute("aria-pressed", String(!!s.near));
  write(
    $("#waveLoss"),
    "受损 " +
      s.facades +
      " 栋　倒塌 " +
      s.collapsed +
      " 栋　损失车辆 " +
      (s.washed + s.floodedVehicles) +
      " 辆",
  );
}
export function tideUI() {
  if (!methods) return;
  const s = S.surge;
  waveReport(s);
  const riding = s?.phase === "active" && !s.challenge;
  write(
    $("#surgeOpen span"),
    riding ? (s.played ? "继续挑战" : "观潮") : "风暴潮",
  );
  write(
    $("#freeWave span"),
    riding ? (s.played ? "继续风暴潮挑战" : "查看当前巨浪") : "引发巨浪 · Y",
  );
  if (!s?.challenge) return;
  if (s.aspect !== S.camera.aspect) focus();
  const desk = $("#tideDesk");
  const ready = s.phase === "ready",
    done = s.phase === "result";
  if (done) record(s);
  desk.dataset.phase = s.phase;
  const eta = s.timing[s.round] - s.time;
  const wave =
    s.round === 3 ? "第三轮 · 后浪" : ["第一轮", "第二轮", "第三轮"][s.round];
  const high = Math.max(...s.depths);
  const peak = Math.max(...s.forecasts);
  const safe = s.score >= goal;
  write($("#tideScore"), String(s.score));
  $("#scoreTrack span").style.width = s.score + "%";
  desk.classList.toggle("below", !safe);
  write($("#tideSpeed"), S.slow ? "0.25×" : "1×");
  if ($("#tideSound").dataset.enabled !== String(S.sound)) {
    $("#tideSound").dataset.enabled = String(S.sound);
    $("#tideSound").innerHTML = $("#sound").innerHTML;
    $("#tideSound").setAttribute(
      "aria-label",
      S.sound ? "关闭声音" : "打开声音",
    );
  }
  $("#tideClock").hidden = ready || done;
  $("#tideStart").hidden = !ready && !done;
  $("#tideReturn").hidden = !done;
  write($("#tideStart"), done ? "再来一局" : "开始挑战");
  if (ready) {
    write($("#tideTitle"), "风暴潮 · 守住滨海大道");
    write(
      $("#tideCopy"),
      "选两段闸拦截高浪，换闸约需 2 秒。扛过三轮，通行分达到 80 即可过关。",
    );
  } else if (done) {
    write(
      $("#tideTitle"),
      (safe ? "守住了滨海大道" : "滨海大道受淹") +
        " · " +
        s.score +
        " 分" +
        (s.record ? "　新纪录" : ""),
    );
    write(
      $("#tideCopy"),
      "最深积水 " +
        n0(s.maxRoad) +
        " 米　受损 " +
        s.facades +
        " 栋　倒塌 " +
        s.collapsed +
        " 栋　车辆损失 " +
        (s.washed + s.floodedVehicles) +
        " 辆",
    );
  } else {
    write($("#tideRound"), wave);
    write(
      $("#tideTimer"),
      eta > 0
        ? "距浪峰 " + Math.ceil(eta) + " 秒"
        : eta > -3
          ? "巨浪到岸"
          : "正在退潮",
    );
    write(
      $("#tideStatus"),
      "积水 " +
        n0(high) +
        " m" +
        (s.facades ? " · 受损 " + s.facades + " 栋" : ""),
    );
    $(".tideProgress div").style.width = (s.time / s.duration) * 100 + "%";
    write(
      $("#tideTitle"),
      eta > 0
        ? "预报越堤浪高　" + n0(peak) + " 米"
        : eta > -3
          ? "海水冲击防潮闸"
          : "海水回落",
    );
    write(
      $("#tideCopy"),
      s.round === 2
        ? "本轮有后浪，留意闸段预报变化。"
        : s.round === 3 && eta < -3
          ? "退潮后结算。积水越深、持续越久，失分越多。"
          : "按 1–5 或点选闸段。积水越深、持续越久，失分越多。",
    );
  }
  updateButtons(s, done);
}
