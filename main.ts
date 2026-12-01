// Rubik's Cube solver entry for rubiks-cube-solver-01-run-20261129.
// Reads every instance under /input/<id>/cube.txt and writes the solving move
// string to /output/<id>/solution.txt. The solver itself is solver.mjs: a
// from-scratch Kociemba two-phase search, budgeted by counted nodes (never by
// the clock), so two executions write identical bytes. Node 22 runs this file
// directly (plain JavaScript, no TypeScript-only syntax).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initTables, moveName, solveCube } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const solved = solveCube(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (solved === null ? [] : solved.moves).map(moveName).join(' ') + '\n');
}
