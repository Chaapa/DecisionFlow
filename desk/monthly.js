"use strict";

// A value is a period total or a rate calculated from the whole cohort.
// Percentages use the same units on the chart, in the legend and in the table.
function periodComparison(scope, name, key) {
  function read(rows, costField) {
    const cost = (n) => (rows[n][costField] * scope.quality.n) / 1000;
    if (key === "Cost") return cost(name);
    if (key === "Net savings") return cost(d.baseline) - cost(name);
    return chartUnits(rows[name][fields[key]], key);
  }
  const actual = read(scope.counts, "actual");
  const predicted = read(scope.predicted, "expected");
  const gap = actual == null || predicted == null ? null : actual - predicted;
  return { predicted, actual, gap };
}
const gapMode = () => charts[4].mode === "Gaps";
const fixedAtRouting = (key) => ["Review spend", "Reviews"].includes(key);
const forecastCount = (key) => ["Missed fraud", "False flags"].includes(key);
function predictionText(v, key) {
  if (v == null) return "—";
  return forecastCount(key) ? fmt(v, 1) : trendFormat(v, key);
}
function gapText(v, key, legend = false) {
  if (v == null) return "—";
  if (rateMetric(key))
    return diffText(v, 1) + (legend && key === "Review ROI" ? "" : " pp");
  const places = forecastCount(key)
    ? 1
    : key === "Cost per case" ||
        key === "Net per review" ||
        (signedMetric(key) && Math.abs(v - Math.round(v)) >= 1e-7) ||
        (Math.abs(v) < 1 && Math.abs(v) > 1e-8)
      ? 2
      : 0;
  return diffText(v, places);
}
const gapColor = (gap, key) =>
  gap == null || fixedAtRouting(key)
    ? "neutral"
    : changeClass((higherBetter(key) ? 1 : -1) * gap);
const pairedLines = () => !gapMode() && !fixedAtRouting(charts[4].metric);
function forecastNames() {
  return pairedLines() ? (charts[4].predicted ?? [d.policy]) : [];
}

function monthlySettings() {
  const key = charts[4].metric;
  if (fixedAtRouting(key))
    return `<span class="known-review">Review counts and fees are fixed when the routes are assigned.</span>`;
  function group(predicted) {
    const count = (predicted ? forecastNames() : shownSeries(charts[4])).length;
    const label = predicted ? "Predicted" : "Actual";
    const full = count === d.policies.length;
    const hint = `${full ? "Hide" : "Show"} all ${label.toLowerCase()} lines`;
    return `<button class="line-type${predicted ? " predict" : ""}" data-linegroup="${predicted ? "predicted" : "visible"}" aria-pressed="${full ? "true" : count ? "mixed" : "false"}" aria-label="${hint}" title="${hint}"><i></i>${label} <small>${count}/${d.policies.length}</small></button>`;
  }
  return `<div class="trend-switch row">
   ${tabButtons("trendmode", ["Values", "Gaps"], charts[4].mode || "Values")}
   ${gapMode() ? `<span class="gap-key">Actual − prediction${rateMetric(key) ? " · percentage points" : ""} · Zero means an exact match</span>` : `<div class="trace-groups">${group(false)}${group(true)}</div>`}
  </div>`;
}
function legendNumbers(point, name, key) {
  const v = periodComparison(point, name, key);
  return `<span>${predictionText(v.predicted, key)}</span><b>${trendFormat(v.actual, key)}</b><span class="${gapColor(v.gap, key)}">${gapText(v.gap, key, true)}</span>`;
}
function monthlyKey(order, names, pos, key) {
  const point = chartMonths()[pos];
  const period = `<span id="trendPeriod">${pointName(point, true)}</span>`;
  const gap = key === "Review ROI" ? "Gap (pp)" : "Gap";
  if (!pairedLines())
    return `<aside class="series-key month-key ${gapMode() ? "show-gaps" : ""}">
      <div class="month-line series-title">${period}<div class="legend-numbers"><span>Predicted</span><span>Actual</span><span>${gap}</span></div></div>
      ${order
        .map(
          (
            name,
          ) => `<button class="series-toggle month-line" data-seriesname="${name}" aria-pressed="${names.includes(name)}" style="--series:${d.colors[name]}" title="Show or hide ${name}">
        <span><i>${icon("check", 11)}</i>${name}</span>
        <span class="legend-numbers">${legendNumbers(point, name, key)}</span></button>`,
        )
        .join("")}
    </aside>`;
  const predictions = forecastNames();
  return `<aside class="series-key month-key trace-key">
    <div class="trace-head series-title">${period}<span>Value</span><span>${gap}</span></div>
    ${order
      .map((name) => {
        const row = periodComparison(point, name, key);
        return `<div class="trace-pair">
        ${traceButton(name, false, names.includes(name), trendFormat(row.actual, key))}
        ${traceButton(name, true, predictions.includes(name), predictionText(row.predicted, key))}
        <span data-gap="${name}" class="${gapColor(row.gap, key)}" title="Actual minus predicted">${gapText(row.gap, key, true)}</span>
      </div>`;
      })
      .join("")}
  </aside>`;
}
const comparisonHint = (key) =>
  fixedAtRouting(key)
    ? "The plan fixes both the number of manual checks and their cost."
    : metricGroups["ML metrics"].includes(key)
      ? "Predicted rates use expected counts. The gap is in percentage points."
      : key === "Review ROI"
        ? "Return uses Auto only as the reference. The gap is in percentage points."
        : key === "Net savings"
          ? `Savings = ${d.baseline} cost − each strategy’s cost.`
          : forecastCount(key)
            ? "Predicted counts sum probabilities and can be fractional."
            : "The gap is the actual result minus the prediction.";

function predictionTable(scope, order, key) {
  const values = order.map((name) => ({
    name,
    ...periodComparison(scope, name, key),
  }));
  const max = Math.max(1e-8, ...values.map((v) => Math.abs(v.gap ?? 0)));
  const selected = focusPoint() ? pointName(scope, true) : shortRange();
  return `<div class="forecast-caption between wraprow"><span><b>${key}</b> · ${selected} · ${langs[d.riskModel]}</span><span>${comparisonHint(key)}</span></div>
  <div class="overflow"><table class="strategy-table prediction-table"><thead><tr>
    <th>Strategy</th><th>How it works</th><th>Predicted</th><th>Actual</th><th>Gap</th><th><span>Below</span> <span>Above</span></th>
  </tr></thead><tbody>
  ${values
    .map(({ name, predicted, actual, gap }) => {
      const tint = gapColor(gap, key),
        width = gap == null ? 0 : (Math.abs(gap) * 50) / max;
      return `<tr><td><button class="rule-name row" data-rule="${name}">${seriesDot(name)}${name}${icon("right", 12)}</button></td><td>${descriptions[name]}</td>
    ${[
      ["Predicted", predictionText(predicted, key)],
      ["Actual", trendFormat(actual, key)],
      ["Gap", gapText(gap, key)],
    ]
      .map(
        ([label, txt]) =>
          `<td data-label="${label}"><button data-prediction="${name}" class="${label === "Gap" ? tint : ""}" aria-label="${name} · ${label} · ${key} · ${txt}">${txt}</button></td>`,
      )
      .join("")}
    <td class="gap-bar"><div><i class="${tint}" style="width:${width}%;left:${gap < 0 ? 50 - width : 50}%"></i></div></td></tr>`;
    })
    .join("")}</tbody></table></div>
  <div class="between panel-bottom wraprow"><span class="hint">Select a number for details. Sorted by actual ${key.toLowerCase()}.</span>
  ${focusPoint() ? pill("Entire period", "unfocus", "all") : pill("How to read this", "help", "trends")}</div>`;
}
function predictionDetail(name) {
  const point = focusPoint(),
    scope = point || wholePeriod(),
    key = charts[4].metric;
  const labels = [
    ...new Set([
      key,
      "Cost",
      "Missed fraud",
      "False flags",
      "Review spend",
      "Net savings",
      "Review ROI",
      "F1 score",
    ]),
  ];
  const p = scope.predicted[name],
    a = scope.counts[name],
    n = scope.quality.n;
  const saved = periodComparison(scope, name, "Net savings");
  const val = (metric) => {
    const row = periodComparison(scope, name, metric);
    return `<tr class="${metric === key ? "review-total" : ""}"><td>${metric}</td><td>${predictionText(row.predicted, metric)}</td><td>${trendFormat(row.actual, metric)}</td><td class="${gapColor(row.gap, metric)}">${gapText(row.gap, metric)}</td></tr>`;
  };
  openModal(
    `${name} · Prediction vs actual`,
    `<p>${seriesDot(name)} <b>${point ? pointName(scope, true) : monthLabel()}</b> · ${fmt(n)} cases · ${langs[d.riskModel]} · ${d.budget}% monthly limit</p>
  <div class="overflow"><table><thead><tr><th>Metric</th><th>Predicted</th><th>Actual</th><th>Gap</th></tr></thead><tbody>${labels.map(val).join("")}</tbody></table></div>
  <h3>What changed the cost?</h3>
  <p>Missed fraud contributed <b>${diffText((a.fn - p.fn) * d.prices[0], 2)}</b> units to the gap and false flags contributed <b>${diffText((a.fp - p.fp) * d.prices[1], 2)}</b>. All ${fmt(a.reviews)} reviews were planned in advance, so fees stayed the same.</p>
  <div class="soft">${name === d.baseline ? `${name} is the reference for net savings. Its savings against itself are zero.` : `Net savings = ${d.baseline} cost − ${name} cost. Predicted savings were <b>${diffText(saved.predicted, 2)}</b>. Actual savings were <b>${diffText(saved.actual, 2)}</b>, a gap of <b>${diffText(saved.gap, 2)}</b> units.`}</div>
  <p>Predicted rates use the expected counts of fraud, misses and false flags. Actual rates use the simulated labels and decisions. ROI compares with Auto only. A gap in rates is measured in percentage points (pp). A dash means the denominator was zero.</p>
  <p>${(point?.stage ?? d.stage) === "Test" ? "These applications were held out for testing." : "This selection includes training or validation data. Only months 5–8 are held out."} All calculations use unrounded values.</p>`,
    true,
  );
}
