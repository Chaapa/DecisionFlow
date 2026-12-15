"use strict";
const svgText = (x, y, msg, attrs = "") =>
  `<text x="${x}" y="${y}" ${attrs}>${msg}</text>`;

function setProgress(p) {
  if (!$("budget")) return;
  $("budget").value = p;
  $("budget").style.setProperty("--progress", p * 2.5 + "%");
  $("percent").textContent = p + "%";
  $("reviewMax").textContent = reviewMaximum(p);
}
const routeGroups = () => {
  let reviewed = sum(d.loads),
    flags = d.routes.filter((j, i) => j < 0 && d.decision[i]).length;
  return [
    {
      label: "Auto clear",
      n: N() - flags - reviewed,
      c: "#148674",
      a: "#6cc8b3",
    },
    { label: "Auto flag", n: flags, c: "#ce6928", a: "#f7b467" },
    { label: "Reviewed", n: reviewed, c: "#254fec", a: "#88a5ff" },
  ];
};
function flow() {
  const node = $("flow");
  if (!node) return;
  const w = node.clientWidth,
    h = node.clientHeight,
    small = w < 390;
  const groups = routeGroups(),
    start = small ? 6 : 9,
    end = Math.max(start + 42, w - (small ? 148 : 174));
  const total = h * 0.6,
    gaps = (h - total) / 2,
    sy = (h - total) / 2;
  let source = sy,
    pos = 0;
  let svg = `<rect x="0" y="${sy}" width="6" height="${total}" rx="2" fill="#242d42"/>`;
  const links = groups.map((g, i) => {
    let size = (total * g.n) / N(),
      dest = pos + gaps * i,
      stop = dest + size,
      ctrl = (end - start) * 0.54;
    const path = `M${start} ${source}C${start + ctrl} ${source},${end - ctrl} ${dest},${end} ${dest}V${stop}C${end - ctrl} ${stop},${start + ctrl} ${source + size},${start} ${source + size}Z`;
    svg += `<defs><linearGradient id="g${i}"><stop offset="0" stop-color="${g.a}" stop-opacity=".31"/><stop offset="100%" stop-color="${g.a}" stop-opacity=".87"/></linearGradient></defs>
  <g data-filter="${g.label}"><title>${fmt(g.n)} ${g.label.toLowerCase()} · ${pct(g.n / N())}</title><path d="${path}" fill="url(#g${i})"/><rect x="${end}" y="${dest}" width="6" height="${size}" rx="1.5" fill="${g.c}"/></g>`;
    source += size;
    pos += size;
    const mid = Math.min(h - 15, Math.max(15, dest + size / 2));
    return { g, mid };
  });
  links.forEach((r, i) => {
    if (i) r.mid = Math.max(r.mid, links[i - 1].mid + 39);
  });
  for (let i = links.length - 1; i >= 0; i--)
    links[i].mid = Math.min(
      links[i].mid,
      i === links.length - 1 ? h - 16 : links[i + 1].mid - 39,
    );
  node.innerHTML =
    `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${svg}</svg>` +
    links
      .map(
        ({ g, mid }) =>
          `<button class="flowlabel" data-filter="${g.label}" style="top:${mid}px;left:${end + 11}px" title="Inspect ${g.label.toLowerCase()} cases"><span>${g.label}<small>${pct(g.n / N())}</small></span><b>${fmt(g.n)}</b>${icon("right", 13)}</button>`,
      )
      .join("");
}

const byCost = (a, b) =>
  Math.abs(total(a) - total(b)) < 1e-6
    ? Number(b === d.policy) - Number(a === d.policy)
    : total(a) - total(b);
const effects = () => {
  const a = current(),
    b = d.counts[d.baseline];
  return ["fn", "fp", "reviews"].map((k, i) => ({
    label: ["Missed fraud", "False flags", "Reviews"][i],
    a: a[k],
    b: b[k],
    price: d.prices[i],
    value: (b[k] - a[k]) * d.prices[i],
    n: 0,
  }));
};
function explain() {
  const rows = effects(),
    saving = total(d.baseline) - total(d.policy),
    max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  const lead = [...rows].sort(
    (a, b) => Math.abs(b.value) - Math.abs(a.value),
  )[0];
  const verb = lead.a < lead.b ? "fewer" : "more";
  const small = Math.abs(lead.a - lead.b) < 0.05;
  const driver =
    Math.abs(lead.value) < 0.001
      ? "Neither strategy has a cost advantage on this queue."
      : `${small ? "A small change in" : fmt(Math.abs(lead.a - lead.b), lead.n) + " " + verb} ${lead.label === "Missed fraud" ? "missed fraud cases" : lead.label.toLowerCase()} ${small ? "has" : "have"} the largest effect at ${fmt(lead.price, lead.price % 1 ? 2 : 0)} units each.`;
  return `<div class="explain"> <p class="driver">${driver}</p><div class="effectlabel"><span>Cost impact</span><span>Extra cost</span><span>Savings</span><span>Units</span></div>
 ${rows.map((r) => `<div class="effectrow"><div>${r.label}<small>${fmt(r.b, r.n)} → ${fmt(r.a, r.n)}</small></div><div class="effecttrack"><i style="width:${(Math.abs(r.value) / max) * 50}%;${r.value < 0 ? "right" : "left"}:50%;background:var(--${r.value < 0 ? "bad" : "good"})"></i></div><b class="${changeClass(r.value)}">${diffText(r.value, 1)}</b></div>`).join("")}
 </div>`;
}
function rosterPanel() {
  const cap = sum(d.limits),
    active = sum(d.loads);
  return `<section class="panel"><div class="head between">${subhead("Analyst workload", d.policy + " · " + fmt(active) + " of " + fmt(cap) + " available reviews used")}<button class="link" data-settings="roster">Edit shift ${icon("tune", 15)}</button></div>
 <div class="workload">${d.experts
   .map((name, j) => {
     let cap = d.limits[j],
       val = d.loads[j],
       ref = d.referenceLoads[j];
     return `<button data-person="${j}" class="workrow" title="Open ${expert(j)}’s alerts"><span>${expert(j)}</span><div class="loadtrack"><span style="width:${cap ? (100 * val) / cap : 0}%"></span>${cap ? `<i title="${d.baseline} uses ${ref}" style="left:${(100 * ref) / cap}%"></i>` : ""}</div><b>${j === d.offline ? "Offline" : val + " / " + cap}</b>${icon("right", 13)}</button>`;
   })
   .join("")}</div>
 <div class="caption">${teamInfo[team].short} The tick shows ${d.baseline} usage. Select a name to inspect assignments.</div>
 <div class="panel-bottom">${pill("What is one more review worth?", "help", "slot")}</div></section>`;
}
function riskPlot() {
  let hist = bandEdges.slice(1).map(() => [0, 0, 0]);
  d.ids.forEach((id, i) => {
    const a = hist[bandFor(i)];
    a[0]++;
    a[1] += Number(d.routes[i] >= 0);
    a[2] += Number(d.compare[i] >= 0);
  });
  let max = Math.max(1, ...hist.map((a) => a[0]));
  return `<section class="panel risk-chart"><div class="between head">${subhead("Where reviews go", "Predicted fraud risk · Select a band to filter alerts")}
 <div class="key"><span>${dot("#d7dce5")}All alerts</span><span>${seriesDot(d.policy)}${d.policy}</span><span>${seriesDot(d.baseline)}${d.baseline}</span></div></div>
 <div class="overflow"><div class="histogram">${hist.map(([num, p, b], i) => `<button data-band="${i}" class="${band === i ? "picked" : ""}" aria-pressed="${band === i}" title="${fmt(num)} alerts · ${p} reviewed by ${d.policy} · ${b} by ${d.baseline}"><div class="hist"><i style="height:${(num * 100) / max}%;background:#d7dce5"><b>${num}</b></i><i style="height:${(p * 100) / max}%;background:${d.colors[d.policy]}"></i><i style="height:${(b * 100) / max}%;background:${d.colors[d.baseline]}"></i></div><span>${bandName(i)}</span><small style="color:${d.colors[d.policy]}">${p} <span>vs</span> <b style="color:${d.colors[d.baseline]}">${b}</b></small></button>`).join("")}</div></div></section>`;
}
function budgetMatrix() {
  const points = d.grid.filter((p) => p % 5 === 0 || p === d.budget);
  const reference = d.curves[d.baseline];
  const rows = [...d.policies].sort(byCost).map((n) => ({
    name: n,
    cells: points.map((p) => {
      const j = d.grid.indexOf(p);
      return (reference[j] - d.curves[n][j]) / scale();
    }),
  }));
  const extent = Math.max(1, ...rows.flatMap((r) => r.cells.map(Math.abs)));
  const focus = rows.find((r) => r.name === d.policy),
    best = Math.max(...focus.cells),
    worst = Math.min(...focus.cells);
  const statement =
    best > 0.001
      ? `${d.policy} saves the most against ${d.baseline} at a ${points[focus.cells.indexOf(best)]}% cap among these columns, with ${fmt(best, 1)} units saved in this period.`
      : worst < -0.001
        ? `${d.policy} costs at least as much as ${d.baseline} at every cap shown.`
        : "These two rules have equal cost at the budgets shown.";
  return `<section class="panel matrix">
 <div class="head between wraprow">${subhead("Savings across review limits", outcomeLabel() + " savings vs " + d.baseline + " · Total units")}
 <div class="key"><span>${dot("#de8868")}Extra cost</span><span>${dot("#18816e")}Savings</span></div></div>
 <div class="overflow"><table><thead><tr><th>Strategy</th>${points.map((p) => `<th class="${p === d.budget ? "now" : ""}"><button data-cap="${p}" title="Set review budget to ${p}%">${p}%</button></th>`).join("")}</tr></thead><tbody>
 ${rows
   .map(
     (r) =>
       `<tr><td><button class="row rule-name" data-rule="${r.name}">${seriesDot(r.name)}${r.name}${r.name === d.baseline ? "<small>Base</small>" : ""}</button></td>${r.cells
         .map((v, i) => {
           const level = Math.sqrt(Math.abs(v) / extent);
           let cell =
             Math.abs(v) < 0.0001
               ? "#f5f6f8"
               : `rgba(${v < 0 ? "228,106,56" : "8,153,124"},${0.045 + 0.31 * level})`;
           const title = `${r.name} at ${points[i]}% · ${diffText(v, 2)} saved vs ${d.baseline}`;
           return `<td><button class="${points[i] === d.budget && r.name === d.policy ? "focus-cell" : ""}" style="background:${cell}" title="${title}" aria-label="${title}" data-cap="${points[i]}" data-row="${r.name}">${diffText(v, Math.abs(v) < 1 && Math.abs(v) > 0.001 ? 2 : 0)}</button></td>`;
         })
         .join("")}</tr>`,
   )
   .join("")}
 </tbody></table></div><div class="caption"><b>${statement}</b> Choose a cell to load that budget and policy.</div></section>`;
}
