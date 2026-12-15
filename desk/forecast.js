"use strict";

let forecastDifference = false,
  forecastAxis = "Time",
  forecastMetric = "Cost",
  forecastPoint = null;
const forecastKeys = {
  Cost: "cost",
  "Missed fraud": "fn",
  "False flags": "fp",
};

const hiddenPairLines = new Set();
function pairLines() {
  const lines = forecastDifference
    ? [
        ["saved", d.policy, false],
        ["estimate", d.policy, true],
      ]
    : [
        ["policy", d.policy, false],
        ["expected", d.policy, true],
        ["baseline", d.baseline, false],
        ["other", d.baseline, true],
      ];
  return lines.map(([key, n, predicted]) => {
    const name = forecastDifference ? `${d.baseline} − ${d.policy}` : n;
    const id = traceLabel(name, predicted);
    return { key, n, predicted, name, id, visible: !hiddenPairLines.has(id) };
  });
}
function togglePairLine(id) {
  if (hiddenPairLines.has(id)) hiddenPairLines.delete(id);
  else hiddenPairLines.add(id);
}
function forecastPanel() {
  const capacity = forecastAxis === "Review limit",
    single = monthCount() === 1;
  const periodAxis = single ? "By week" : "By month";
  const metricLabel = forecastDifference
    ? forecastMetric === "Cost"
      ? "Net savings"
      : forecastMetric === "Missed fraud"
        ? "Misses avoided"
        : "False flags avoided"
    : forecastMetric;
  const subtitle = capacity
    ? `${metricLabel} · ${shortRange()} · 0–40% monthly review limit`
    : `${metricLabel} per ${single ? "simulated week" : "month"} · ${shortRange()} · ${d.budget}% review limit`;
  return `<section class="panel forecast-panel" id="forecastPanel">
   <div class="between head wraprow"><div><h2>Prediction vs ${outcomeLabel().toLowerCase()} result <button class="help" data-help="predictions" aria-label="What explains the gap?">${icon("info", 14)}</button></h2>
   <p class="sub">${subtitle}</p></div>
   <div class="row wraprow forecast-controls">${select("forecastMetric", "Prediction metric", Object.keys(forecastKeys), forecastMetric)}<div class="tabs"><button data-forecastaxis="Time" aria-pressed="${!capacity}">${periodAxis}</button><button data-forecastaxis="Review limit" aria-pressed="${capacity}">By review limit</button></div></div></div>
   <div class="forecast-body"><div class="forecast-plot">
     <div class="between wraprow forecast-legend"><div role="group" aria-label="Compare lines" class="forecast-key pair-lines${forecastDifference ? " pair-difference" : ""}">${pairLines()
       .map(({ name, n, predicted, id, visible }) =>
         traceButton(name, predicted, visible, null, id, d.colors[n]),
       )
       .join(
         "",
       )}</div><button class="difference-switch" data-difference="toggle" aria-pressed="${forecastDifference}">${icon("compare", 14)} ${forecastDifference ? "Both strategies" : "Plot difference"}</button></div>
     <div id="forecastGraph" tabindex="0" role="group" aria-label="${metricLabel} by ${capacity ? "review limit" : single ? "week" : "month"}. Use the arrow keys to explore and Escape to return to the period."></div>
   <div class="forecast-hint">Select a point to keep its values and explain the gap.</div></div><div class="forecast-values"><div class="between"><b id="forecastScope"></b><button id="forecastClear" class="inline">Reset view</button></div>
   <div id="forecastTable" aria-live="polite"></div><div id="forecastNote"></div></div></div>
   <div class="panel-bottom between wraprow"><button class="link" data-help="models">${icon("flow", 15)} ${langs[d.riskModel]} · Compare models</button>${pill("Explain the gap", "help", "predictions")}</div>
  </section>`;
}

function forecastSample(index) {
  const limitMode = forecastAxis === "Review limit",
    single = monthCount() === 1;
  const item =
    !limitMode && index != null
      ? (single ? selectedMonths()[0].weeks : selectedMonths())[index]
      : null;
  const pct = limitMode && index != null ? index : d.budget;
  const factor = item ? item.quality.n / 1000 : 1 / scale();
  const scope = item
    ? pointName(item, true)
    : shortRange() + (limitMode ? "" : " total");
  const rows = {};
  for (const name of currentPair()) {
    const points = d.budgetCounts[name];
    const p = item ? item.predicted[name] : d.errorCurves[name][pct];
    const a = item
      ? item.counts[name]
      : {
          fn: points.fn[pct],
          fp: points.fp[pct],
          reviews: points.reviews[pct],
          actual: d.curves[name][pct],
        };
    rows[name] = {
      predicted: { ...p, cost: p.expected * factor },
      observed: { ...a, cost: a.actual * factor },
    };
  }
  return { rows, scope, stage: item?.stage || d.stage, limit: pct };
}

function forecastValues(sample) {
  const key = forecastKeys[forecastMetric];
  const [a, b] = currentPair().map((n) => sample.rows[n]);
  const policy = a.observed[key],
    baseline = b.observed[key],
    expected = a.predicted[key],
    other = b.predicted[key];
  return {
    policy,
    baseline,
    expected,
    other,
    saved: baseline - policy,
    estimate: other - expected,
  };
}

function forecastReadout(v, scope, pinned) {
  $("forecastScope").textContent = scope;
  $("forecastClear").style.visibility = pinned ? "visible" : "hidden";
  const cost = forecastMetric === "Cost",
    precision = cost ? 0 : 1;
  const number = (x) => (cost ? formatCost(x) : fmt(x, 1));
  const line = (
    name,
    expected,
    actual,
    net = false,
  ) => `<div class="forecast-line ${net ? "net" : ""}">
  <span>${net ? name : seriesDot(name) + " " + name}</span><span>${net ? diffText(expected, precision) : number(expected)}</span><b>${net ? diffText(actual, 0) : cost ? formatCost(actual) : fmt(actual)}</b>
  <span class="${changeClass((net ? 1 : -1) * (actual - expected))}">${diffText(actual - expected, precision)}</span></div>`;
  $("forecastTable").innerHTML =
    `<div class="forecast-line labels"><span>Strategy</span><span>Predicted</span><span>Actual</span><span>Gap</span></div>
    ${line(d.policy, v.expected, v.policy)}${line(d.baseline, v.other, v.baseline)}${line(cost ? "Net savings" : "Errors avoided", v.estimate, v.saved, true)}`;
  const improvement = v.saved - v.estimate;
  const unit = cost
    ? "units"
    : forecastMetric === "Missed fraud"
      ? "misses"
      : "false flags";
  const delta =
    Math.abs(improvement) < (cost ? 0.005 : 0.05)
      ? "matched the forecast"
      : `were <b>${number(Math.abs(improvement))} ${unit} ${improvement > 0 ? "above" : "below"}</b> the forecast`;
  $("forecastNote").innerHTML =
    `${cost ? "Savings" : "Errors avoided"} ${delta}. We subtract <b>${d.policy}</b> from <b>${d.baseline}</b> for both columns.`;
}

function drawForecast() {
  const host = $("forecastGraph");
  if (!host || !host.clientWidth) return;
  const capacity = forecastAxis === "Review limit",
    single = monthCount() === 1;
  const points = Array.from(
    { length: capacity ? d.grid.length : single ? 4 : monthCount() },
    (_, i) => forecastValues(forecastSample(i)),
  );
  const series = pairLines()
    .filter((line) => line.visible)
    .sort((a, b) => Number(b.predicted) - Number(a.predicted));
  if (!series.length) {
    host.innerHTML = `<div class="empty-trend"><b>No lines selected</b><span>Choose an actual or predicted line above the chart.</span></div>`;
    const sample = forecastSample(forecastPoint);
    forecastReadout(
      forecastValues(sample),
      `${sample.scope} · ${sample.limit}% limit`,
      forecastPoint != null,
    );
    $("forecastClear").onclick = () => {
      forecastPoint = null;
      drawForecast();
    };
    return;
  }
  const values = series.flatMap(({ key }) => points.map((v) => v[key]));
  if (forecastDifference) values.push(0);
  const min = Math.min(...values),
    max = Math.max(...values);
  const spread = Math.max(1, max - min),
    raw = spread / 4,
    unit = 10 ** Math.floor(Math.log10(raw));
  const step =
    unit *
    ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find((v) => v * unit >= raw) ||
      10);
  const lo =
      forecastDifference && min < 0
        ? Math.floor((min - 0.05 * spread) / step) * step
        : Math.max(0, Math.floor((min - 0.05 * spread) / step) * step),
    hi = Math.ceil((max + 0.05 * spread) / step) * step;
  const w = host.clientWidth,
    h = host.clientHeight;
  const tick = (v) =>
    Math.abs(v) >= 10000 && step >= 1000
      ? Number((v / 1000).toFixed(2)) + "k"
      : fmt(v, step < 1 ? 2 : step % 1 ? 1 : 0);
  const l = Math.max(40, Math.max(tick(hi).length, tick(lo).length) * 6.6 + 10),
    r = w - 22,
    t = 13,
    b = h - 30;
  const x = (i) => l + ((r - l) * i) / (points.length - 1);
  const y = (v) => b - ((v - lo) * (b - t)) / (hi - lo);
  const label = (i) =>
    capacity ? i + "%" : single ? "W" + (i + 1) : "M" + (i + d.month);
  let svg = "";
  for (let i = 0; i <= Math.round((hi - lo) / step); i++) {
    const v = lo + i * step;
    svg +=
      `<path d="M${l} ${y(v)}H${r}" stroke="${forecastDifference && Math.abs(v) < 1e-8 ? "#8b98a9" : "#e5e9ef"}"/>` +
      svgText(l - 9, y(v) + 4, tick(v), 'text-anchor="end"');
  }
  points.forEach((v, i) => {
    if (!capacity || i % (w < 500 ? 10 : 5) === 0)
      svg += svgText(x(i), h - 7, label(i), 'text-anchor="middle"');
  });
  if (capacity)
    svg += `<path d="M${x(d.budget)} ${t}V${b}" stroke="#b1bac8" stroke-dasharray="3 3"/>`;
  for (const { key: k, n, predicted: pred, id } of series) {
    const c = d.colors[n];
    const coords = points.map((v, i) => `${x(i)} ${y(v[k])}`).join("L");
    svg += `<g data-trace="${id}"><path d="M${coords}" fill="none" stroke="${c}" stroke-width="${pred ? 2 : 2.55}" stroke-linejoin="round" ${pred ? 'stroke-dasharray="6 5"' : ""}/>`;
    if (!capacity)
      svg += points
        .map(
          (v, i) =>
            `<circle cx="${x(i)}" cy="${y(v[k])}" r="${pred ? 3.5 : 4.2}" fill="${pred ? "white" : c}" stroke="${pred ? c : "white"}" stroke-width="1.7"/>`,
        )
        .join("");
    svg += "</g>";
  }
  host.innerHTML = `<svg width="${w}" height="${h}" aria-hidden="true">${svg}<g id="forecastPointer"></g></svg>`;
  let pinned = forecastPoint,
    cursor = null;
  const read = (index) => {
    cursor = index;
    const i = index ?? (capacity ? d.budget : null);
    const sample = forecastSample(i);
    const v = forecastValues(sample);
    forecastReadout(
      v,
      `${sample.scope} · ${sample.limit}% limit`,
      pinned != null,
    );
    $("forecastPointer").innerHTML =
      i == null
        ? ""
        : `<path d="M${x(i)} ${t}V${b}" stroke="#667383" stroke-width="1.2" stroke-dasharray="4 3"/>${series.map(({ key: k, n, predicted: pred }) => `<circle cx="${x(i)}" cy="${y(v[k])}" r="5" fill="${pred ? "white" : d.colors[n]}" stroke="${pred ? d.colors[n] : "white"}" stroke-width="2"/>`).join("")}`;
  };
  const nearest = (e) =>
    Math.min(
      points.length - 1,
      Math.max(
        0,
        Math.round(
          ((e.clientX - host.getBoundingClientRect().left - l) / (r - l)) *
            (points.length - 1),
        ),
      ),
    );
  host.onpointermove = (e) => {
    if (pinned == null && e.pointerType !== "touch" && nearest(e) !== cursor)
      read(nearest(e));
  };
  host.onpointerleave = () => {
    if (pinned == null) read(null);
  };
  const pin = (i) => {
    forecastPoint = pinned = i;
    read(i);
  };
  host.onclick = (e) => pin(pinned === nearest(e) ? null : nearest(e));
  host.onkeydown = (e) => {
    if (e.key === "Escape") pin(null);
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      const dir = e.key === "ArrowLeft" ? -1 : 1;
      const pos =
        cursor ?? (capacity ? d.budget : dir > 0 ? -1 : points.length);
      pin(Math.max(0, Math.min(points.length - 1, pos + dir)));
    }
  };
  $("forecastClear").onclick = () => pin(null);
  read(pinned);
}

function forecastInfo() {
  const sample = forecastSample(forecastPoint);
  const v = forecastValues(sample);
  const explainRule = (name) => {
    const { predicted: p, observed: a } = sample.rows[name];
    const rows = [
      ["Missed fraud", "fn"],
      ["False flags", "fp"],
      ["Reviews", "reviews"],
    ];
    return `<h3>${seriesDot(name)} ${name} · ${sample.scope}</h3>
     <div class="overflow"><table><thead><tr><th>Event</th><th>Predicted</th><th>${outcomeLabel()}</th><th>Unit price</th><th>Cost gap</th></tr></thead><tbody>
     ${rows.map(([t, k], i) => `<tr><td>${t}</td><td>${fmt(p[k], k === "reviews" ? 0 : 1)}</td><td>${fmt(a[k])}</td><td>${fmt(d.prices[i], 2)}</td><td>${diffText((a[k] - p[k]) * d.prices[i], 2)}</td></tr>`).join("")}
     <tr class="review-total"><td>Total cost</td><td>${fmt(p.cost, 2)}</td><td>${fmt(a.cost, 2)}</td><td></td><td>${diffText(a.cost - p.cost, 2)}</td></tr></tbody></table></div>`;
  };
  openModal(
    "What explains the gap?",
    `<p><b>${sample.scope} · ${sample.limit}% review limit · ${langs[d.riskModel]}</b></p>
  <p>Select a name above the chart to show or hide its line. Dashed lines marked “Predicted” use estimated fraud probabilities and analyst error rates. The solid lines use the same assignments, scored against the simulated fraud labels and analyst responses. ${sample.stage === "Test" ? "These cases were held out during training and selection." : "This range includes development data. Only months 5–8 are held out."}</p>
  <div class="soft">Gap = ${outcomeLabel().toLowerCase()} result − prediction. Lower cost is better. Higher savings are better. Net savings = ${d.baseline} cost − ${d.policy} cost.</div>
  <p><b>${forecastMetric === "Cost" ? "Net savings" : "Errors avoided"} · ${forecastMetric}</b></p>
  <div class="delta-equations">
  <span>Predicted</span><b>${fmt(v.other, 2)} − ${fmt(v.expected, 2)} = ${diffText(v.estimate, 2)}</b>
  <span>Actual</span><b>${fmt(v.baseline, 2)} − ${fmt(v.policy, 2)} = ${diffText(v.saved, 2)}</b>
  <span>Gap</span><b class="${changeClass(v.saved - v.estimate)}">${fmt(v.saved, 2)} − (${fmt(v.estimate, 2)}) = ${diffText(v.saved - v.estimate, 2)}</b>
  </div>
  ${currentPair().map(explainRule).join("")}
  <p>Expected counts can be fractional because we add probabilities. Review fees are known when the plan is fixed. Each cost gap uses unrounded values.</p>`,
    true,
  );
}
