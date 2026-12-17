import { $, $$, S } from "./core.js";
import { operations, running, featured, operationLabel } from "./operations.js";
import { followOperation, frameOperation } from "./operationView.js";
import { changeDefense } from "./wardens.js";

// Silhouettes at card scale, drawn in the same orientation as their models.
const emblems = [
  '<path d="M24 3h4l5 8 17 10v3l-19-4-5 5-5-5-19 4v-3l17-10z"/><path d="M9 4h2l2 3 6 4-8-1-2 2-1-2-7 1 6-4zm32 0h2l2 3 6 4-8-1-2 2-1-2-7 1 6-4z" opacity=".62"/>',
  '<path d="m3 12 5-3h11l4 3h6l4-3h11l5 3-6 2v4h-4v-4h-9l-1 7-3 4-3-4-1-7h-9v4H9v-4zm6-7h4v4H9zm30 0h4v4h-4zM0 3h22v2H0zm30 0h22v2H30z"/><path d="M16 21h5v2h-5zm15 0h5v2h-5z" opacity=".7"/>',
  '<path fill-rule="evenodd" d="M2 16h5V9h7V6h5V3h2v5h4l5 6h5V9h7l5 4v3h4l-5 6H8zm10-5v3h5v-3zm7 0v3h7l-3-3z"/><path d="m2 24 7-1 8 1 9-1 8 1 9-1 7 1v2l-7-1-9 1-8-1-9 1-8-1-7 1z" opacity=".65"/>',
];
export function operationTray(choose, stop) {
  if (S.mode) return;
  const el = document.createElement("div");
  el.id = "operations";
  el.className = "glass";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "入侵行动");
  el.innerHTML = operations
    .map(
      ({ key, name, kind, text }, i) =>
        `<div class="opSlot" data-kind="${kind}">
 <button class="opLaunch" aria-label="${name}" aria-keyshortcuts="${key}" title="${key} · ${name}　${text}">
 <svg viewBox="0 0 52 28" aria-hidden="true">${emblems[i]}</svg><span>${name}</span><kbd>${key}</kbd></button>
 <button class="opCancel" hidden aria-label="仅结束${name}" title="仅结束${name}">×</button></div>`,
    )
    .join("");
  $("#actions").append(el);
  $$(".opSlot").forEach((slot, i) => {
    const kind = operations[i].kind;
    slot.querySelector(".opLaunch").onclick = () => choose(7 + i, true);
    slot.querySelector(".opCancel").onclick = () => stop(kind);
  });
}
export function setupOperations(stop, inspect) {
  $("#opView").onclick = () => frameOperation(featured());
  $("#opChase").onclick = () => followOperation(featured());
  $("#opEnd").onclick = () => {
    const ev = featured();
    if (ev) stop(ev.kind);
  };
  $("#opGuard").onclick = changeDefense;
  $("#opWrecks").onclick = inspect;
  $("#wreckPlace").onclick = inspect;
}
function change(id, text) {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}
export function operationsHUD(legacy) {
  const active = featured();
  $("#opBar").hidden = !active;
  const slots = $$(".opSlot");
  slots.forEach((slot, i) => {
    const ev = running(operations[i].kind);
    slot.classList.toggle("live", !!ev);
    const button = slot.querySelector(".opLaunch");
    const spec = operations[i];
    const title =
      spec.key +
      " · " +
      spec.name +
      "　" +
      (ev ? (S.rider?.ev === ev ? "返回原视角" : "跟拍这组载具") : spec.text);
    if (button.title !== title) button.title = title;
    slot.querySelector(".opCancel").hidden = !ev;
    if (ev)
      slot.style.setProperty(
        "--time",
        ((ev.time / ev.duration) * 100).toFixed(1) + "%",
      );
  });
  $("#opBar").classList.toggle("extra", !!active && legacy);
  const wrecks = S.wrecks.length;
  $("#wreckPlace").hidden = !wrecks;
  if (!active) return;
  const riding = active === S.rider?.ev;
  const single = !S.invasion;
  $("#opGuard").hidden = !single;
  if (single) {
    const ready = !!S.groundBattle || S.wardens.some((w) => w.group.visible);
    $("#opGuard").disabled = !ready;
    $("#opGuard").setAttribute(
      "aria-pressed",
      String(ready && S.defenseEnabled),
    );
    change(
      "#opGuard",
      !ready ? "失守" : S.defenseEnabled ? "守军开" : "守军关",
    );
  }
  change("#opKind", active.name);
  change("#opStage", operationLabel(active));
  change("#opClock", Math.ceil(active.duration - active.time) + " s");
  for (const id of ["#opChase", "#opView"]) $(id).hidden = !!S.mode;
  change("#opChase", riding ? "返回" : "跟拍");
  $("#opChase").setAttribute("aria-pressed", String(riding));
  const cancel = "仅结束" + active.name;
  $("#opEnd").setAttribute("aria-label", cancel);
  $("#opEnd").title = cancel;
  $("#groundCount").hidden = active.air;
  $("#opCount").hidden = !active.air;
  if (!active.air) {
    const left = (units) => units.filter((c) => !c.wreck).length;
    change("#opAttackers", "登陆 " + left(active.convoy) + "/6");
    change(
      "#opDefenders",
      S.defenseEnabled ? "守军 " + left(active.guards) + "/6" : "守军停火",
    );
    $("#opWrecks").disabled = !wrecks;
    change("#opWrecks", wrecks ? "看残骸 " + wrecks : "残骸 0");
  } else {
    const stats =
      (active.kind === "swarm" ? "拦截 " : "打断 ") + active.blocked;
    change("#opCount", stats + "　爆点 " + active.landed);
  }
}
