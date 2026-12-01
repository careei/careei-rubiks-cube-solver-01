// Tuning harness: solve the practice set under given budgets, print lengths/time.
import { readFileSync } from 'node:fs';
const S = await import('./solver.mjs');
const KIT = '/home/hatch/workspace/makefun/rubiks/rubiks-cube-solver-01-run-20261129-kit';
const nodeLimit = Number(process.argv[2] ?? 3000000);
const p2cap = Number(process.argv[3] ?? 1000);
const d1max = Number(process.argv[4] ?? 12);
S.setBudgets({ nodeLimit, p2cap, d1max });
const t0 = Date.now();
S.initTables();
const buildMs = Date.now() - t0;
const pars = [14, 15, 14, 14, 16, 14, 14, 15, 16, 15];
const lens = [];
let totalNodes = 0;
for (let i = 1; i <= 10; i++) {
  const id = 'i' + String(i).padStart(3, '0');
  const s = readFileSync(`${KIT}/practice/input/${id}/cube.txt`, 'utf8').trim();
  const r = S.solveCube(s);
  lens.push(r ? r.moves.length : null);
  totalNodes += r ? r.nodes : 0;
  console.log(`  ${id}: len=${r ? r.moves.length : null} nodes=${r ? r.nodes : 0} p1=${S.STATS.p1nodes} p2=${S.STATS.p2nodes} g1=${S.STATS.g1} p2ok=${S.STATS.p2ok}`);
}
const score = lens.reduce((acc, L, i) => {
  if (L === null) return acc;
  const share = Math.min(1, pars[i] / L);
  return acc + 200 + 800 * share * share;
}, 0) / 10;
console.log(`nodeLimit=${nodeLimit} p2cap=${p2cap} d1max=${d1max} buildMs=${buildMs} solveMs=${Date.now() - t0 - buildMs} totalNodes=${totalNodes}`);
console.log('lengths:', lens.join(','));
console.log('avg len:', (lens.reduce((a, b) => a + b, 0) / 10).toFixed(2), 'score:', Math.round(score * 1000));
