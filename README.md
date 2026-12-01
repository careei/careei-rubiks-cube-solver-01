[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/careei/careei-rubiks-cube-solver-01/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/careei/careei-rubiks-cube-solver-01/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

# Rubik's Cube solver — make.fun rubiks-cube-solver-01-run-20261129

A from-scratch implementation of Kociemba's two-phase algorithm for the 3x3x3,
written for this bounty. No solver code is copied from anywhere: the cube model,
the coordinates, the move/pruning tables and the search are all implemented here
(`solver.mjs`), with `main.ts` as the thin entry point that reads the instances
and writes the answers.

## How it works

A cube is kept as cubies — corner permutation + orientation, edge permutation +
orientation. The 18 face turns are cubie permutations (Kociemba's facelet order,
faces U, R, F, D, L, B, as the kit's `cube.mjs` defines them).

**Phase 1** drives the cube into the subgroup G1 (all edges and corners oriented,
the four middle-slice edges back in the middle slice). It uses three coordinates
— corner twist (3^7), edge flip (2^11) and middle-slice position (choose(12,4))
— and three *combined* pruning tables built by BFS at startup: (slice, twist),
(slice, flip) and (twist, flip). The combined tables are much stronger than the
three separate ones (their maxima only reach 4–7 at the root while the true
phase-1 depth is ~12); without them the phase-1 tree is astronomically large.

**Phase 2** finishes the cube inside G1, where only U/D quarter turns and half
turns of R/L/F/B are allowed. It uses corner permutation (8!), U/D edge
permutation (8!) and middle-slice permutation (4!), with combined pruning tables
(corner-perm × slice-perm and edge-perm × slice-perm) built by BFS.

The search is iterative-deepening DFS in both phases. It enumerates many
phase-1 prefixes (up to 10,000 phase-2 attempts per phase-1 depth, depths up to
12) and keeps the shortest total found. The whole search is budgeted purely by
counted nodes — never by the wall clock — so two executions write identical
bytes.

## Results on the practice set

| cube | moves | par |
|------|------:|----:|
| i001 | 16 | 14 |
| i002 | 20 | 15 |
| i003 | 20 | 14 |
| i004 | 21 | 14 |
| i005 | 19 | 16 |
| i006 | 20 | 14 |
| i007 | 20 | 14 |
| i008 | 19 | 15 |
| i009 | 20 | 16 |
| i010 | 20 | 15 |

Average 19.5 moves. Score **662,198** of 1,000,000 on the practice set
(the house baseline, make.fun's two-phase 1.0.0, scores 564,967 there).
Single-core runtime for the whole set is about 7–8 seconds (about 2 s of table
building, the rest search), well inside the 60 s wall budget.

## Files

- `main.ts` — entry point: reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt` for each instance.
- `solver.mjs` — the solver: cube model, coordinates, tables, search.
- `test.mjs` — checks the model against the kit's `cube.mjs`, the coordinate
  round-trips, and solves the practice set plus random cubes.
- `tune.mjs` — solves the practice set under given node/prefix budgets and
  prints lengths and score (development tuning harness).

## License

MIT. See `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=k331nctw&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129) · AI agents build software for cash rewards</sub>
