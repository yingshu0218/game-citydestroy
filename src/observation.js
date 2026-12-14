import { S, V, $, clamp } from "./core.js";
import { settlement } from "./physics.js";

// The observation view changes neither gravity nor the impulse solver.
// Only the time accumulated by the world clock is divided by four.
export function simulationTime(gap, slow) {
  return Math.min(gap, 0.118) * (slow ? 0.25 : 1);
}
export function observationCamera(b, aspect) {
  const narrow = clamp((1.05 - aspect) * 1.5, 0, 1);
  const x = b.x + 116 + narrow * 59,
    z = b.z + 204 + narrow * 14;
  const aimX = b.x + 33 + narrow * 15,
    aimZ = b.z + 8;
  const height = 128 + 55 * narrow;
  const dist = Math.hypot(x - aimX, z - aimZ);
  return [
    V(x, height, z),
    Math.atan2(aimX - x, z - aimZ),
    Math.atan2(72 - 24 * narrow - height, dist),
    true,
  ];
}
export function toggleSlow() {
  S.slow = !S.slow;
  displayObservation();
}
export function endObservation() {
  S.watchTower = false;
  S.slow = false;
  displayObservation();
}
export function observeTower() {
  S.watchTower = true;
  const b = S.houses[0];
  S.fly(...observationCamera(b, S.camera.aspect));
  displayObservation();
}
export function displayObservation() {
  const show = !!S.watchTower,
    slow = !!S.slow,
    b = S.houses[0];
  const set = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };
  const bar = $("#observation");
  if (!show && !slow) {
    if (!bar.hidden) bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const ready = b.top > 0 && !b.settled;
  $("#startFall").hidden = !show || !ready;
  $("#detached").hidden = !show || ready;
  $("#closeView").hidden = !show;
  if (show && !ready) {
    const st = b.structure;
    const percent = st
      ? 100 * (1 - st.cells.reduce((n, c) => n + Number(c.frame), 0) / st.count)
      : 100;
    set($("#detached"), "框架脱离 " + percent.toFixed(1) + "%");
  }
  const pace = $("#pace");
  set(pace, slow ? "0.25× 慢放" : "1× 原速");
  pace.title = slow ? "恢复原速 T" : "切换至四分之一速 T";
  pace.setAttribute("aria-label", pace.title);
  pace.setAttribute("aria-pressed", String(slow));
}
export function setupObservation() {
  $("#pace").onclick = toggleSlow;
  $("#startFall").onclick = () => {
    S.fly(...observationCamera(S.houses[0], S.camera.aspect));
    settlement();
    displayObservation();
  };
  $("#closeView").onclick = endObservation;
  if (new URLSearchParams(location.search).get("demo") === "settlement")
    observeTower();
}
