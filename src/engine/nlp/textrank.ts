/** TextRank over sentences: a sentence matters if it shares vocabulary with many other sentences. */

export function textRank(sets: Set<string>[], iterations = 24, damping = 0.85): number[] {
  const n = sets.length;
  if (n === 0) return [];
  if (n === 1) return [1];
  const weights: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const outSum = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = sets[i];
      const b = sets[j];
      if (a.size < 2 || b.size < 2) continue;
      let overlap = 0;
      const [small, large] = a.size < b.size ? [a, b] : [b, a];
      for (const w of small) if (large.has(w)) overlap++;
      if (!overlap) continue;
      const w = overlap / (Math.log(a.size + 1) + Math.log(b.size + 1));
      weights[i][j] = w;
      weights[j][i] = w;
      outSum[i] += w;
      outSum[j] += w;
    }
  }
  let scores = new Array(n).fill(1 / n);
  for (let it = 0; it < iterations; it++) {
    const next = new Array(n).fill((1 - damping) / n);
    for (let j = 0; j < n; j++) {
      if (!outSum[j]) continue;
      const share = (damping * scores[j]) / outSum[j];
      const row = weights[j];
      for (let i = 0; i < n; i++) if (row[i]) next[i] += row[i] * share;
    }
    scores = next;
  }
  return scores;
}
