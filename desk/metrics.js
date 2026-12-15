"use strict";

let detailView = "Outcomes";
let monthlyDetail = "Business";
const metricGroups = {
  Business: [
    "Cost",
    "Cost per case",
    "Predicted cost",
    "Net savings",
    "Net vs auto",
    "Review spend",
    "Net per review",
    "Review ROI",
  ],
  "ML metrics": [
    "F1 score",
    "Precision",
    "Recall",
    "Accuracy",
    "False flag rate",
  ],
  Operations: ["Missed fraud", "False flags", "Reviews"],
};
const fields = {
  "Cost per case": "cost_per_case",
  "Net vs auto": "net_vs_auto",
  "Net per review": "net_per_review",
  "Review spend": "review_spend",
  "Review ROI": "roi",
  "F1 score": "f1",
  Precision: "precision",
  Recall: "recall",
  Accuracy: "accuracy",
  "False flag rate": "false_positive_rate",
  "Missed fraud": "fn",
  "False flags": "fp",
  Reviews: "reviews",
};
const rateMetric = (k) =>
  k === "Review ROI" || metricGroups["ML metrics"].includes(k);
const signedMetric = (k) =>
  ["Net savings", "Net vs auto", "Net per review", "Review ROI"].includes(k);
const higherBetter = (k) =>
  signedMetric(k) || (rateMetric(k) && k !== "False flag rate");
function trendFormat(v, key) {
  if (v == null) return "—";
  if (key === "Review ROI")
    return diffText(v, Math.abs(v - Math.round(v)) < 1e-7 ? 0 : 1) + "%";
  if (rateMetric(key)) return pct(v / 100);
  if (key === "Cost per case") return fmt(v, 2);
  if (signedMetric(key))
    return diffText(
      v,
      key === "Net per review" || Math.abs(v - Math.round(v)) >= 1e-7 ? 2 : 0,
    );
  if (metricGroups.Operations.includes(key)) return fmt(v);
  return formatCost(v);
}
const trendNote = (key) =>
  ({
    Cost: "Total cost of mistakes and reviews in each group. Lower is better.",
    "Predicted cost": "Total predicted cost before checking the outcomes.",
    "Net savings": `${d.baseline} cost minus each strategy’s cost. Positive means savings.`,
    "Net vs auto":
      "Cost of Auto only minus each strategy’s total cost, including reviews.",
    "Review ROI":
      "Net savings vs Auto only divided by review fees. A dash means no spend.",
    "Net per review":
      "Net savings vs Auto only per completed review. A dash means no reviews.",
    "Cost per case":
      "Total cost divided by all incoming applications, including automatic decisions.",
    "Review spend": "Completed reviews multiplied by the price of one review.",
    Accuracy: "Share of all applications correctly flagged or cleared.",
    Recall: "Share of actual fraud detected by the final decisions.",
    Precision: "Share of final flags that correctly identify fraud.",
    "F1 score": "Harmonic mean of precision and recall. Higher is better.",
    "False flag rate":
      "Share of legitimate cases flagged by mistake. Lower is better.",
    "Missed fraud":
      "Fraudulent applications cleared by mistake. Lower is better.",
    "False flags":
      "Legitimate applications flagged by mistake. Lower is better.",
    Reviews:
      "Applications sent to analysts. A strategy may use fewer reviews than the limit allows.",
  })[key];

function metricSelector(metric) {
  return `<label class="select"><select aria-label="Chart metric" id="trendMetric">${Object.entries(
    metricGroups,
  )
    .map(
      ([group, items]) =>
        `<optgroup label="${group}">${items
          .filter((item) => screen !== 4 || item !== "Predicted cost")
          .map(
            (item) =>
              `<option ${item === metric ? "selected" : ""}>${item}</option>`,
          )
          .join("")}</optgroup>`,
    )
    .join("")}</select>${icon("down", 14)}</label>`;
}
const chartUnits = (v, key) =>
  v == null ? null : rateMetric(key) ? 100 * v : v;
function trendValue(name, index, key, monthly) {
  if (monthly) {
    const row = periodComparison(chartMonths()[index], name, key);
    return gapMode() ? row.gap : row.actual;
  }
  const cost = (n) => d.curves[n][index] / scale();
  if (key === "Cost") return cost(name);
  if (key === "Predicted cost") return d.estimatedCurves[name][index] / scale();
  if (key === "Net savings") return cost(d.baseline) - cost(name);
  return chartUnits(d.budgetCounts[name][fields[key]][index], key);
}
function displayMetric(row, key) {
  return trendFormat(chartUnits(row[fields[key]], key), key);
}
const detailFor = (key) =>
  metricGroups["ML metrics"].includes(key)
    ? "ML metrics"
    : metricGroups.Business.includes(key)
      ? "Business"
      : "Outcomes";
function metricsStrip() {
  const ops = detailView === "Outcomes",
    business = detailView === "Business";
  const columns = business
    ? [
        "Cost per case",
        "Review spend",
        "Net vs auto",
        "Net per review",
        "Review ROI",
      ]
    : ["Accuracy", "Precision", "Recall", "F1 score", "False flag rate"];
  const description = ops
    ? "Select a count to see the cases"
    : business
      ? "Returns in this table use Auto only as the reference"
      : "Final decisions after automated and manual review";
  return `<section class="panel pair-results" aria-label="Results by strategy">
   <div class="detail-tools between">
     ${tabButtons("details", ["Outcomes", "Business", "ML metrics"], detailView)}
     <button class="metric-guide row" data-help="${ops ? "outcomes" : "metrics"}" aria-label="${ops ? "How to compare these results" : "How these metrics are calculated"}"><span>${description}</span>${icon("info", 15)}</button>
   </div>
   ${
     ops
       ? outcomeGrid()
       : `<div class="paired-grid table-labels"><span>${outcomeLabel()} · ${shortRange()}</span>${columns.map((key) => `<span>${key}</span>`).join("")}</div>
   ${currentPair()
     .map((n) => {
       const row = d.counts[n];
       return `<div class="paired-grid nums">
     <button class="rule-name" data-rule="${n}">${seriesDot(n)}${n}${icon("right", 12)}</button>
     ${columns.map((key) => `<button class="${signedMetric(key) ? changeClass(row[fields[key]]) : ""}" data-formula="${n}" title="${trendNote(key)}" aria-label="${n} · ${key} · ${displayMetric(row, key)}">${displayMetric(row, key)}</button>`).join("")}</div>`;
     })
     .join("")}`
   }
  </section>`;
}

function metricGuide(n = d.policy) {
  const scope = screen === 4 && focusPoint() ? focusPoint() : wholePeriod();
  const row = scope.counts[n],
    auto = scope.counts[A],
    q = scope.quality,
    tp = q.positives - row.fn;
  const roiText =
    row.roi == null
      ? "There is no review spend, so ROI is undefined."
      : `${fmt(row.net_vs_auto, 2)} ÷ ${fmt(row.review_spend, 2)} = <b>${displayMetric(row, "Review ROI")}</b>.`;
  const business = `<h3>Return on manual review</h3>
   <div class="soft">Auto only costs ${fmt((auto.actual * q.n) / 1000, 2)} units. ${n} costs ${fmt((row.actual * q.n) / 1000, 2)}, including ${fmt(row.reviews)} reviews at ${fmt(d.prices[2], 2)} each.<p>Net savings vs Auto only = ${fmt((auto.actual * q.n) / 1000, 2)} − ${fmt((row.actual * q.n) / 1000, 2)} = <b>${fmt(row.net_vs_auto, 2)}</b>.</p>
   <p>Review ROI = net savings ÷ review spend. ${roiText}</p></div>
   <p>Cost per case spreads all costs across ${fmt(q.n)} incoming cases. Net per review divides net savings by completed reviews. Negative values mean the strategy costs more than automation. The comparison chart also shows savings against the second strategy, currently ${d.baseline}.</p>`;
  const ml = `<h3>Quality of final decisions</h3>
   <div class="soft">There were ${q.positives} fraudulent applications. ${n} caught ${tp}, missed ${row.fn} and flagged ${row.fp} legitimate applications.</div>
   <div class="overflow"><table><thead><tr><th>Metric</th><th>Calculation</th><th>Result</th></tr></thead><tbody>
   ${[
     ["Precision", "Fraud caught ÷ all flags"],
     ["Recall", "Fraud caught ÷ all fraud"],
     ["F1 score", "2 × caught ÷ (2 × caught + misses + false flags)"],
     ["Accuracy", "Correct decisions ÷ all applications"],
     ["False flag rate", "False flags ÷ legitimate applications"],
   ]
     .map(
       ([key, formula]) =>
         `<tr><td>${key}</td><td>${formula}</td><td>${displayMetric(row, key)}</td></tr>`,
     )
     .join("")}</tbody></table></div>
   <p>F1 balances precision and recall. The model’s probability estimates are evaluated separately under Model quality on the Monthly page.</p>`;
  return openModal(
    "How these metrics are calculated",
    `<p>${seriesDot(n)} <b>${n}</b> · ${screen === 4 && focusPoint() ? pointName(scope, true) : monthLabel()} · ${fmt(q.n)} synthetic applications</p>${(screen === 4 ? monthlyDetail : detailView) === "ML metrics" ? ml + business : business + ml}<p>A dash means the denominator is zero. Costs use illustrative units.</p>`,
    true,
  );
}

function allMetrics() {
  const focus = focusPoint(),
    scope = focus || wholePeriod(),
    q = scope.quality;
  const predictions = monthlyDetail === "Predictions",
    ops = monthlyDetail === "Outcomes",
    business = monthlyDetail === "Business";
  const columns = ops
    ? ["Correct", "Missed fraud", "False flags", "Reviews", "Total cost"]
    : business
      ? [
          "Cost per case",
          "Review spend",
          "Net vs auto",
          "Net per review",
          "Review ROI",
        ]
      : ["Accuracy", "Precision", "Recall", "F1 score", "False flag rate"];
  const note = ops
    ? "Counts use final decisions after review."
    : business
      ? "Returns compare each rule with Auto only."
      : "These scores measure the final decision after any review.";
  const sortByMetric = charts[4].metric;
  const get = (name) => periodComparison(scope, name, sortByMetric).actual;
  const order = [...d.policies].sort(
    (a, b) =>
      Number(get(a) == null) - Number(get(b) == null) ||
      (higherBetter(sortByMetric) ? -1 : 1) * (get(a) - get(b)),
  );
  return `<section class="panel all-rules">
   <div class="head between wraprow"><div><h2>All seven strategies</h2><p class="sub">${fmt(q.n)} cases · ${fmt(q.positives)} fraud cases · ${fmt(q.n - q.positives)} legitimate</p></div>
   <div class="row plot-actions">
   <label class="select"><select id="focusPeriod" aria-label="Results for"><option value="">Entire period · ${shortRange()}</option>${chartMonths()
     .map(
       (p, i) =>
         `<option value="${i}" ${i === periodFocus ? "selected" : ""}>${pointName(p, true)}</option>`,
     )
     .join("")}</select>${icon("down", 13)}</label>
   ${tabButtons("summary", ["Predictions", "Business", "ML metrics", "Outcomes"], monthlyDetail)}</div></div>
   ${
     predictions
       ? predictionTable(scope, order, sortByMetric)
       : `
   <div class="overflow"><table class="strategy-table"><thead><tr><th>Strategy</th><th>How it works</th>${columns.map((key) => `<th class="${key === sortByMetric ? "chosen-col" : ""}">${key}</th>`).join("")}</tr></thead><tbody>
   ${order
     .map((n) => {
       const row = scope.counts[n];
       const value = (key) =>
         key === "Total cost"
           ? formatCost((row.actual * q.n) / 1000)
           : key === "Correct"
             ? fmt(q.n - row.fn - row.fp)
             : displayMetric(row, key);
       return `<tr><td><button class="rule-name row" data-rule="${n}">${seriesDot(n)}${n}${icon("right", 12)}</button></td><td>${descriptions[n]}</td>
       ${columns.map((key) => `<td data-label="${key}" class="${key === sortByMetric ? "chosen-col" : ""}"><button data-${ops ? "rule" : "formula"}="${n}" class="${signedMetric(key) ? changeClass(row[fields[key]]) : ""}" aria-label="${n} · ${key} · ${value(key)}">${value(key)}</button></td>`).join("")}</tr>`;
     })
     .join("")}</tbody></table></div>
   <div class="between panel-bottom wraprow"><span class="hint">${note} Sorted by ${sortByMetric.toLowerCase()}.</span>
   ${focus ? pill("Entire period", "unfocus", "all") : pill("Metric formulas", "help", "metrics")}</div>`
   }</section>`;
}
