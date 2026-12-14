import { setupObservation, simulationTime } from "./observation.js";
import { setupStorm, sprayFrame } from "./stormFX.js";
import { T, V, S, $, setup, resize, clamp } from "./core.js";
import { setupWeather, weatherFrame } from "./weather.js";
import { city, living } from "./city.js";
import { physics, physicsFrame } from "./physics.js";
import { fxFrame } from "./powers.js";
import { ui, uiFrame } from "./ui.js";
import { cameraFrame, controls } from "./controls.js";
import { audioFrame } from "./audio.js";
let avg = 0.016,
  frames = 0;
function render(stamp) {
  const gap = Math.max(0.001, (stamp - S.last) / 1000);
  S.last = stamp;
  if (!S.paused && !document.hidden) {
    S.viewDt = Math.min(gap, 0.118);
    S.dt = simulationTime(gap, S.slow);
    S.time += S.dt;
    cameraFrame();
    fxFrame();
    weatherFrame();
    living();
    sprayFrame();
    physicsFrame();
    audioFrame();
    uiFrame();

    avg = 0.86 * avg + 0.14 * gap;
    frames++;
    if (frames % 70 === 0) {
      const was = S.quality;
      if (avg > 0.072)
        S.quality = Math.max(S.soft ? 0.69 : 0.7, S.quality - 0.13);
      else if (avg < 0.022) S.quality = Math.min(1, S.quality + 0.08);
      if (was !== S.quality) resize();
    }
    S.renderer.render(S.scene, S.camera);
  }
  requestAnimationFrame(render);
}
async function main() {
  await setup();
  setupWeather();
  setupStorm();
  city();
  $("#status").textContent = "正在加载城市物理…";
  await physics();
  controls();
  ui();
  if (!S.surge?.challenge && S.camera.aspect < 0.78) S.yaw = -0.103;
  setupObservation();
  S.last = performance.now() - 16;
  render(performance.now());
  $("#loading").hidden = true;
}
main().catch((e) => {
  console.error(e);
  $("#status").textContent = e.message.includes("WebGL")
    ? "请在支持 WebGL 2 的浏览器中开启硬件加速后刷新。"
    : e.message;
});
