"use strict";

const modelShort = {
  score: "Score",
  logistic: "Logistic",
  boost: "Hist. boost",
  gb: "Gradient boost",
};
function modelButton() {
  return `<button class="team-button model-button btn" data-help="models" title="Compare risk models · ${langs[d.riskModel]}" aria-label="Risk model · ${langs[d.riskModel]}" aria-haspopup="dialog">
  ${icon("flow", 16)}<span>Model</span><em>${modelShort[d.riskModel]}</em><i>Model</i>${icon("down", 14)}</button>`;
}

function compareModels() {
  const winner = d.validationWinner,
    rows = d.modelComparison;
  const order = ["logistic", "gb", "boost", "score"];
  const notes = {
    logistic: "Adds up weighted signals to estimate the chance of fraud.",
    gb: "Builds 80 shallow trees. Each tree corrects errors from earlier trees.",
    boost: "Groups feature values into bins before growing 70 trees.",
    score: "Recalibrates the incoming risk score using month 4.",
  };
  const n = rows[winner].validation.n;
  function option(k) {
    const row = rows[k],
      active = k === d.riskModel;
    return `<button class="model-row" data-model="${k}" aria-label="${active ? "Active model" : "Use"} · ${langs[k]}" aria-pressed="${active}" ${active ? "disabled" : ""}>
      <strong>${langs[k]}${k === winner ? `<small>Validation choice</small>` : k === "gb" ? "<small>Extra benchmark</small>" : ""}</strong>
      <span data-label="Brier">${fmt(row.quality.brier, 4)}</span>
      <span data-label="AP">${row.quality.pr_auc == null ? "—" : fmt(row.quality.pr_auc, 3)}</span>
      <span data-label="Predicted">${formatCost(row.predictedCost)}</span>
      <b data-label="${outcomeLabel()}">${formatCost(row.total)}</b>
      <em>${active ? icon("check", 15) + " Active" : "Use " + icon("arrow", 13)}</em></button>`;
  }
  openModal(
    "Compare risk models",
    `<div class="model-compare">
  <p>Each model estimates fraud risk for the same <b>${fmt(N())} applications</b>. Select a row to rerun all strategies with that model. Analyst skills, prices and review limits stay fixed.</p>
  <div class="model-scope"><span>${seriesDot(d.policy)} <b>${d.policy}</b></span><span>${monthLabel()} · ${d.budget}% limit · ${teamInfo[team].name}</span></div>
  <div class="model-table">
   <div class="model-row model-head"><span>Risk model</span><span>Brier ↓</span><span>AP ↑</span><span>Predicted<br>cost</span><span>${outcomeLabel()}<br>cost</span><span></span></div>
   ${order.map(option).join("")}
  </div>
  <p class="model-caption">Brier measures probability error. Lower is better. Average precision (AP) measures how well the model ranks fraud. Higher is better. These scores cover the entire selected period, before routing. Costs include errors and reviews under <b>${d.policy}</b>.</p>
  <div class="model-choice"><div><b>${d.modelChoice === "auto" ? "Using the validation choice" : "Manual selection"}</b><span>${langs[d.riskModel]} · ${fmt(rows[d.riskModel].predictedFraud, 1)} fraud cases predicted, ${fmt(d.quality.positives)} observed</span></div>
  ${d.modelChoice === "auto" ? "" : `<button class="btn" data-model="auto">Use validation choice</button>`}</div>
  <details><summary>How the models work and how we chose the default</summary>
  <p>We fit on months 1–3, calibrate scores on one half of month 4 and compare them on the other ${fmt(n)} cases. Months 5–8 are held out. The original experiment picks the lowest automatic cost among models within 2% of the best validation Brier score. The extra gradient boosting benchmark is available for exploration and leaves that selection unchanged.</p>
  <div class="overflow"><table><thead><tr><th>Month 4 · Selection</th><th>Brier ↓</th><th>Auto cost / case ↓</th></tr></thead><tbody>
  ${order.map((k) => `<tr><td>${langs[k]}</td><td>${fmt(rows[k].validation.brier, 4)}</td><td>${fmt(rows[k].validation.cost_per_alert, 2)}</td></tr>`).join("")}
  </tbody></table></div>
  <p>The automatic cost uses the original study prices with no manual reviews. Changing a price here only affects the replay and its predictions.</p>
  ${order.map((k) => `<p><b>${langs[k]}</b> · ${notes[k]}</p>`).join("")}
  <p>Comparing models on test results is exploratory. For a new deployment, evaluate the chosen model on fresh data.</p></details>
  <div class="between actions">${pill("Model details", "help", "model")}<button class="link" data-download="models">${icon("download", 14)} Export models</button></div></div>`,
    true,
  );
  modal.classList.add("model-dialog");
}

const reviewMaximum = (p) =>
  `${fmt(Math.floor((monthlySize() * p) / 100) * monthCount())} reviews max`;
function reviewLimitInfo() {
  const m = current(),
    staffed = sum(d.limits),
    monthly = staffed / monthCount();
  const reason =
    d.policy === A
      ? "Auto only sends every case to the model."
      : m.reviews < staffed
        ? "This rule can skip a review when its expected saving does not cover the fee."
        : "This strategy uses all available reviews.";
  const formula = `${fmt(monthlySize())} cases × ${d.budget}% = ${fmt(d.monthlyK)} per month`;
  const entries = selectedMonths().map(
    (r) =>
      `<tr><td>M${r.month}</td><td>${fmt(d.monthlyK)}</td><td>${fmt(monthly)}</td><td>${fmt(r.counts[d.policy].reviews)}</td><td>${fmt(r.counts[d.baseline].reviews)}</td></tr>`,
  );
  openModal(
    "How the review limit works",
    `<p>One review means one analyst checks one application. The slider sets the largest share of cases the team may review <b>each month</b>. Unused reviews expire at the end of the month.</p>
    <div class="limit-equation"><b>${formula}</b><span>${fmt(d.monthlyK)} × ${monthCount()} ${monthCount() === 1 ? "month" : "months"} = <b>${fmt(d.k)} reviews allowed</b> for ${shortRange()}</span></div>
    <h3>${rangeName()} · ${teamInfo[team].name}</h3>
    <div class="overflow"><table><thead><tr><th>Month</th><th>Limit</th><th>Available</th><th>${seriesDot(d.policy)} ${d.policy}</th><th>${seriesDot(d.baseline)} ${d.baseline}</th></tr></thead><tbody>
    ${entries.join("")}
    ${monthCount() > 1 ? `<tr class="review-total"><td>Period</td><td>${fmt(d.k)}</td><td>${fmt(staffed)}</td><td>${fmt(m.reviews)}</td><td>${fmt(d.counts[d.baseline].reviews)}</td></tr>` : ""}</tbody></table></div>
    <p>${staffed < d.k ? `With this shift, the team can check <b>${fmt(staffed)} of ${fmt(d.k)}</b> allowed applications. Each analyst has their own limit.` : "The team can cover the full limit on this shift."} We simulate the two strategies separately. Each gets the same capacity.</p>
    <p><b>${d.policy}</b> sends ${fmt(m.reviews)} cases to analysts and leaves ${fmt(N() - m.reviews)} to the model. ${staffed ? reason : "No manual reviews are available."} The fee is ${fmt(d.prices[2], 2)} per completed review, for a total of <b>${fmt(m.review_spend, 2)}</b> cost units.</p>
    <div class="between wraprow">${pill("Shift & costs", "settings", "roster")}${navLink("Try other limits", 1)}</div>`,
    true,
  );
}
