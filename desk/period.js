"use strict";

let grouping = "Months",
  periodFocus = null;
const selectedMonths = () => d.months.slice(d.month - 1, d.endMonth);
const monthCount = () => d.endMonth - d.month + 1;
const monthlySize = () => d.monthSize;
const rangeName = (a = d.month, b = d.endMonth) =>
  a === b ? `Month ${a}` : `Months ${a}–${b}`;
const monthLabel = () => `${rangeName()} · ${d.stage}`;
const shortRange = () =>
  d.month === d.endMonth ? `M${d.month}` : `M${d.month}–M${d.endMonth}`;
const outcomeLabel = () => (d.stage === "Test" ? "Test" : "Replay");
const chartMonths = () =>
  grouping === "Weeks"
    ? selectedMonths().flatMap((m) => m.weeks)
    : selectedMonths();
const pointName = (r, full = false) =>
  r.week
    ? `M${r.month} · W${r.week}`
    : full
      ? `Month ${r.month} · ${r.stage}`
      : `M${r.month}`;
const selectedPeriod = () => periodFocus;
const focusPoint = () =>
  periodFocus == null ? null : chartMonths()[periodFocus];
const wholePeriod = () => ({
  quality: d.quality,
  meanRisk: d.meanRisk,
  predicted: d.predicted,
  counts: d.counts,
});
const caseMonth = (i) => d.month + Math.floor(i / d.monthSize);
function caseWeek(i) {
  let index = i % d.monthSize;
  for (let week = 1; week <= 4; week++) {
    index -= Math.floor(d.monthSize / 4) + Number(week <= d.monthSize % 4);
    if (index < 0) return week;
  }
}
function monthTitle() {
  return `<div class="period-context"><button class="period-button row" data-period="open" aria-haspopup="dialog" aria-label="Choose period · ${monthLabel()}">${icon("calendar", 15)}${rangeName()} <span>${d.stage}</span>${icon("down", 13)}</button>
   <button class="context" data-nav="3">${fmt(N())} synthetic cases ${icon("info", 12)}</button></div>`;
}
function stageNote() {
  if (d.stage === "Test") return "";
  return `<div class="stage-note between"><span><b>${monthLabel()}.</b> ${d.stage === "Training" ? "These cases trained the model." : d.stage === "Validation" ? "These cases calibrated probabilities and helped select the model." : "This range includes cases used during model development."} Use months 5–8 for independent testing.</span>${screen === 4 ? "" : `<button class="link" data-window="5-8">Test only ${icon("arrow", 13)}</button>`}</div>`;
}
function applyRange(a, b) {
  periodFocus = null;
  if (a === b) grouping = "Weeks";
  else if (d.month === d.endMonth) grouping = "Months";
  if (d.month === a && d.endMonth === b) return render();
  request({ month: a, endMonth: b });
}
function periodDialog() {
  let start = d.month,
    end = d.endMonth,
    anchor = null;
  const presets = [
    ["All months", 1, 8],
    ["Training", 1, 3],
    ["Validation", 4, 4],
    ["Test only", 5, 8],
  ];
  const field = (id, label, selected) =>
    `<label>${label}<span class="select"><select id="${id}" aria-label="${label}">${d.months.map((m) => `<option value="${m.month}" ${selected === m.month ? "selected" : ""}>Month ${m.month} · ${m.stage}</option>`).join("")}</select>${icon("down", 13)}</span></label>`;
  openModal(
    "Choose period",
    `<div class="picker">
  <div class="picker-presets">${presets.map(([label, a, b]) => `<button data-preset="${a}-${b}">${label}</button>`).join("")}</div>
  <div class="range-fields">${field("startMonth", "From", start)}${icon("arrow", 16)}${field("endMonth", "Through", end)}</div>
  <div class="picker-grid">${d.months.map((m) => `<button class="stage-${m.stage}" data-pick="${m.month}" aria-label="Month ${m.month} · ${m.stage}"><b>Month ${m.month}</b><span>${m.stage}</span></button>`).join("")}</div>
  <p id="pickerHelp"></p>
  <div class="picker-total" aria-live="polite"></div>
  <div class="range-actions between"><button class="plain" data-cancel="true">Cancel</button><button class="primary" data-apply="true">Apply period ${icon("arrow", 15)}</button></div>
  </div>`,
  );
  const root = modal.querySelector(".picker");
  function paint() {
    $("startMonth").value = start;
    $("endMonth").value = end;
    root
      .querySelectorAll("[data-preset]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", b.dataset.preset === `${start}-${end}`),
      );
    root.querySelectorAll("[data-pick]").forEach((b) => {
      const n = +b.dataset.pick;
      b.setAttribute("aria-pressed", n >= start && n <= end);
      b.classList.toggle("edge", n === start || n === end);
    });
    $("pickerHelp").textContent =
      anchor == null
        ? "Select the first and last month. Each simulated month contains four equal weekly groups."
        : `Month ${anchor} selected. Choose the other end or apply a single month.`;
    const cases = monthlySize() * (end - start + 1);
    root.querySelector(".picker-total").innerHTML =
      `<b>${rangeName(start, end)} · ${fmt(cases)} cases</b><span>${fmt(d.monthlyK)} reviews allowed per month · ${fmt(d.monthlyK * (end - start + 1))} in total</span><span>${start >= 5 ? "All selected cases were held out. M6–8 extend the original simulation." : "Includes development cases. Only months 5–8 were held out."}</span>`;
  }
  root.onchange = (e) => {
    anchor = null;
    if (e.target.id === "startMonth") {
      start = +e.target.value;
      end = Math.max(start, end);
    } else {
      end = +e.target.value;
      start = Math.min(start, end);
    }
    paint();
  };
  root.onclick = (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const x = button.dataset;
    e.stopPropagation();
    if (x.preset) {
      [start, end] = x.preset.split("-").map(Number);
      anchor = null;
    }
    if (x.pick) {
      const chosen = +x.pick;
      if (anchor == null) start = end = anchor = chosen;
      else {
        start = Math.min(anchor, chosen);
        end = Math.max(anchor, chosen);
        anchor = null;
      }
    }
    if (x.apply || x.cancel) {
      modal.close();
      if (x.apply) applyRange(start, end);
      return;
    }
    paint();
  };
  paint();
}
