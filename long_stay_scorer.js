// long_stay_scorer.js: scores one listing in the browser from long_stay_model.json
export function textScore(text, m) {
  const t = m.text;
  const toks = text.toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').filter(w => w.length >= 2);
  const grams = toks.concat(toks.slice(1).map((b, i) => toks[i] + ' ' + b));
  const counts = {};
  for (const g of grams) if (t.terms[g]) counts[g] = (counts[g] || 0) + 1;
  let norm = 0; const w = {};
  for (const g in counts) { w[g] = (1 + Math.log(counts[g])) * t.terms[g][0]; norm += w[g] * w[g]; }
  norm = Math.sqrt(norm) || 1;
  let z = t.intercept;
  for (const g in w) z += (w[g] / norm) * t.terms[g][1];
  return 1 / (1 + Math.exp(-z));
}

function walk(node, row, m) {
  while (!('leaf_value' in node)) {
    const f = m.feature_names[node.split_feature];
    const v = row[f];
    let left;
    if (node.decision_type === '==') {
      const code = m.categorical[f].indexOf(v);
      left = String(node.threshold).split('||').map(Number).includes(code);
    } else if (v === null || v === undefined || Number.isNaN(v)) {
      left = node.default_left;
    } else {
      left = v <= node.threshold;
    }
    node = left ? node.left_child : node.right_child;
  }
  return node.leaf_value;
}

function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 1; while (xs[i] < x) i++;
  return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
}

export function longStayRisk(row, m) {
  // row: same feature names as m.feature_names; text_score is filled in here from the description
  const r = { ...row, text_score: textScore(row.description || '', m) };
  let raw = 0;
  for (const tree of m.trees) raw += walk(tree, r, m);
  return interp(1 / (1 + Math.exp(-raw)), m.isotonic.x, m.isotonic.y);
}
