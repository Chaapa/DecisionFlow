"use strict";

const teamInfo = {
  Specialized: {
    name: "Specialists",
    short: "Each reviewer makes fewer mistakes on one type of application.",
    detail:
      "The same specialties apply in training and across all test months. Matching a case to the right person can help.",
  },
  Identical: {
    name: "Equal skills",
    short:
      "The five reviewers share the same error probabilities on each case.",
    detail:
      "They can still give different answers. Small differences in their past results may be due to chance.",
  },
  Shifted: {
    name: "Changed specialties",
    short:
      "From month 5 onward, each reviewer becomes better at a different type of application.",
    detail:
      "The prediction still uses the original specialties. Test results show what happens when those skills change.",
  },
};
const shortRule = {
  [J]: "Match cases to analysts",
  [T]: "Highest fraud risk first",
  [C]: "Costliest errors first",
  [A]: "Model decides every case",
  Random: "Pick cases at random",
  Uncertainty: "Closest to 50% risk",
  "Greedy gain": "Best available pair first",
};
function teamChoices() {
  return `<div class="team-options">${teams
    .map((k) => {
      const info = teamInfo[k];
      return `<button data-team="${k}" aria-pressed="${k === team}" aria-label="${info.name}"><span class="radio-mark"></span><span><b>${info.name}</b><span>${info.short} ${info.detail}</span></span></button>`;
    })
    .join("")}</div>`;
}
function teamDialog() {
  openModal(
    "How do the team setups differ?",
    `<p>You are changing how the same five simulated analysts perform. All three setups use the same ${fmt(N())} applications, fraud labels and review limits.</p>
 ${teamChoices()}
 <div class="soft"><b>Who is on the team?</b><p>${d.experts.slice(0, -1).join(", ")} and ${d.experts.at(-1)}. A reviewer’s specialty affects accuracy. Their shift limit determines how many applications they can take.</p></div>
 <p>Pick a setup to update both the prediction and the replay result. Your budget, prices and staffing stay the same.</p>`,
  );
}
function chartGuide() {
  const v = comparisonAt(d.budget);
  return openModal(
    "How to read the chart",
    `<p>Each bar shows total cost for ${fmt(N())} applications in ${rangeName().toLowerCase()}. At <b>${d.budget}%</b> each strategy can use up to <b>${fmt(d.k)} reviews</b>.</p>
 <div class="overflow"><table><thead><tr><th>Period totals</th><th>Prediction</th><th>Actual</th><th>Gap</th></tr></thead><tbody>
 <tr><td>${seriesDot(d.policy)} ${d.policy}</td><td>${fmt(v.expected, 2)}</td><td>${fmt(v.policy, 2)}</td><td>${diffText(v.policy - v.expected, 2)}</td></tr>
 <tr><td>${seriesDot(d.baseline)} ${d.baseline}</td><td>${fmt(v.other, 2)}</td><td>${fmt(v.baseline, 2)}</td><td>${diffText(v.baseline - v.other, 2)}</td></tr>
 <tr><td><b>Savings</b></td><td class="${changeClass(v.estimate)}">${diffText(v.estimate, 2)}</td><td class="${changeClass(v.saved)}">${diffText(v.saved, 2)}</td><td class="${changeClass(v.saved - v.estimate)}">${diffText(v.saved - v.estimate, 2)}</td></tr>
 </tbody></table></div>
 <div class="soft"><b>Savings gap</b> = actual savings − predicted savings. For these strategies, ${fmt(v.saved, 2)} − (${fmt(v.estimate, 2)}) = <b>${diffText(v.saved - v.estimate, 2)}</b> units. A positive gap means the selected strategy did better relative to ${d.baseline} than predicted.</div>
 ${story("Vertical tick · Prediction", "Before seeing the answers, the model estimates the cost of missed fraud, false flags and reviews. We then lock in each strategy’s assignments.")}
 ${story("Stacked bar · " + outcomeLabel() + " result", "We check those decisions against the simulated fraud labels. The distance between the tick and the end of the bar shows how far the prediction was off.")}
 <div class="soft"><b>Cost</b> is measured in illustrative units. Lower is better.<p><b>Savings</b> = ${d.baseline} cost − ${d.policy} cost. A positive number means ${d.policy} costs less. We use the unrounded costs for each calculation.</p></div>
 <p>Select a bar to check individual cost components. Open Review capacity to see how results change at different review limits.</p>
 <div class="between wraprow">${pill("How they differ", "help", "pair")}${pill("See the cost calculation", "help", "cost")}</div>`,
  );
}
function quickGuide() {
  const r = current();
  openModal(
    "How DecisionFlow works",
    `<p>${fmt(N())} synthetic bank applications have already triggered alerts. The team can review only a limited number. Which ones should people check?</p><p><button class="inline" data-nav="1">Review capacity</button> varies the share of cases people can review. <button class="inline" data-nav="4">Monthly</button> compares one fixed model across training, validation and four test months. Choose Business for costs and review ROI, or ML metrics for precision, recall and F1.</p>
 ${story("1 · Set a review budget", `At ${d.budget}%, the limit is ${fmt(d.k)} reviews. With the current shift, the five analysts have ${fmt(sum(d.limits))} reviews available.`)}
 ${story("2 · Compare two strategies", `${d.policy} sends ${fmt(r.reviews)} cases to analysts. The model clears or flags the other ${fmt(N() - r.reviews)}. ${d.baseline} follows a different rule on the same applications.`)}
 <button class="link" data-help="pair">How these strategies work ${icon("right", 14)}</button>
 ${story("3 · Check the result", "Ticks show predictions. Colored bars show the cost of the same decisions across the selected period. A missed fraud is a fraud cleared by mistake. A false flag is a legitimate application flagged by mistake.")}
 <button class="link" data-help="chart">Read the chart ${icon("right", 14)}</button>
 <div class="soft">At the current prices, one miss costs <b>${d.prices[0]}</b> units, a false flag costs <b>${d.prices[1]}</b> and a review costs <b>${d.prices[2]}</b>. Lower total cost wins.</div>
 <div class="between wraprow">${pill("Compare team setups", "help", "team")}${navLink("Where the data comes from", 3)}</div>`,
  );
}
function pairDialog() {
  const changed = d.compare.findIndex((v, i) => v !== d.routes[i]);
  const example = d.compare.reduce(
    (i, x, k) =>
      x !== d.routes[k] &&
      (i < 0 ||
        Math.abs(d.estimatedSavings[k]) > Math.abs(d.estimatedSavings[i]))
        ? k
        : i,
    changed,
  );
  // Show the same analyst's alternative assignment for the selected pair.
  let alternative = "";
  if (
    example >= 0 &&
    [J, T].includes(d.policy) &&
    [J, T].includes(d.baseline)
  ) {
    const joint = d.policy === J ? d.routes : d.compare,
      top = d.policy === T ? d.routes : d.compare;
    const analyst = top[example];
    if (analyst >= 0 && joint[example] < 0) {
      const improvement = (k) => d.auto[k] - d.review[k][analyst];
      const k = joint.reduce(
        (best, a, i) =>
          a === analyst &&
          caseMonth(i) === caseMonth(example) &&
          top[i] < 0 &&
          (best < 0 || improvement(i) > improvement(best))
            ? i
            : best,
        -1,
      );
      if (k >= 0 && improvement(k) > 0.01)
        alternative = `<p>Under Joint assignment, ${expert(analyst)} reviews <button class="inline" data-case="${k}">${d.ids[k]}</button> instead. Its risk is ${pct(d.risk[k], 2)}. With the flag threshold at ${riskThreshold()}, review cuts its expected cost from <b>${fmt(d.auto[k], 2)}</b> to <b>${fmt(d.review[k][analyst], 2)}</b> units.</p>`;
    }
  }
  return openModal(
    "How these strategies work",
    `<p>We run two separate plans on the same ${fmt(N())} applications. Each gets the same team, prices and up to <b>${fmt(d.k)} reviews</b> across ${rangeName().toLowerCase()} (${fmt(d.monthlyK)} per month). The model clears or flags all other applications. We compare the cost of mistakes and reviews. Savings equal the cost of ${d.baseline} minus the cost of ${d.policy}. Swapping them reverses the sign.</p>
 <div class="pairtext">${[d.policy, d.baseline].map((n) => `<div><div class="row policy-title">${seriesDot(n)} ${n}</div><h3>${rules[n][0]}</h3><p>${rules[n][1]}</p><button class="link" data-rule="${n}">View numbers ${icon("right", 13)}</button></div>`).join("")}</div>
 <div class="soft">${
   example >= 0
     ? `<h3>Why the plans differ</h3><p>In month ${caseMonth(example)}, alert <b>${d.ids[example]}</b> has ${pct(d.risk[example], 2)} predicted fraud risk. ${d.policy} chooses <b>${route(d.routes[example], example)}</b> at ${fmt(d.planned[example], 2)} expected units. ${d.baseline} chooses <b>${route(d.compare[example], example)}</b> at ${fmt(perCase(d.compare[example], example), 2)}.</p>
 ${alternative}${pill("Inspect " + d.ids[example], "case", example)}`
     : `Both rules currently give every alert the same route. ${d.k ? "Try another rule or budget to compare decisions." : "Raise the review budget to allow manual reviews."}`
 }</div>
 <div class="between wraprow">${navLink("Compare all seven strategies", 1)}${pill("Try the two-review example", "help", "why")}</div>`,
    true,
  );
}
