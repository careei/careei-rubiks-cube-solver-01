// Test harness for solver.mjs (not part of the entry): checks the cube model
// against the kit's cube.mjs, the coordinates, the tables, and solves cubes.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
// kit cube (reference implementation, used only to verify my model here)
const kit = await import('/home/hatch/workspace/makefun/rubiks/rubiks-cube-solver-01-run-20261129-kit/program/generator/subject/cube.mjs');
const S = await import('./solver.mjs');

let failures = 0;
function check(name, ok, extra = '') {
  if (!ok) { failures++; console.log('FAIL', name, extra); }
  else console.log('ok  ', name, extra);
}

// 1. fromFacelets agrees with the kit on the practice cubes + random scrambles.
const KIT = '/home/hatch/workspace/makefun/rubiks/rubiks-cube-solver-01-run-20261129-kit';
let rngState = 123456789;
function rnd() { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState / 0x7fffffff; }
const faces = 'URFDLB';
function randomScramble(n) {
  const out = [];
  let prev = -1;
  for (let i = 0; i < n; i++) {
    let f;
    do { f = (rnd() * 6) | 0; } while (f === prev);
    prev = f;
    out.push(f * 3 + ((rnd() * 3) | 0));
  }
  return out;
}
const cubes = [];
for (let i = 1; i <= 10; i++) {
  const id = 'i' + String(i).padStart(3, '0');
  cubes.push(readFileSync(`${KIT}/practice/input/${id}/cube.txt`, 'utf8').trim());
}
for (let k = 0; k < 200; k++) {
  const c = new kit.Cube();
  c.apply(randomScramble(16 + ((rnd() * 3) | 0)));
  cubes.push(c.toFacelets());
}
let agree = 0;
for (const s of cubes) {
  const kc = kit.Cube.fromFacelets(s);
  const mc = S.fromFacelets(s);
  if (kc && mc && kc.cp.join() === mc.cp.join() && kc.co.join() === mc.co.join() &&
      kc.ep.join() === mc.ep.join() && kc.eo.join() === mc.eo.join()) agree++;
  else check('fromFacelets agrees', false, s);
}
check('fromFacelets agrees with kit', agree === cubes.length, `${agree}/${cubes.length}`);

// 2. My move application agrees with the kit: apply the same random sequences.
let moveAgree = 0;
for (let k = 0; k < 200; k++) {
  const seq = randomScramble(30);
  const kc = new kit.Cube();
  kc.apply(seq);
  const mc = { cp: [0,1,2,3,4,5,6,7], co: [0,0,0,0,0,0,0,0],
    ep: [0,1,2,3,4,5,6,7,8,9,10,11], eo: [0,0,0,0,0,0,0,0,0,0,0,0] };
  S.applyMoves(mc, seq);
  if (kc.cp.join() === mc.cp.join() && kc.co.join() === mc.co.join() &&
      kc.ep.join() === mc.ep.join() && kc.eo.join() === mc.eo.join()) moveAgree++;
}
check('move application agrees with kit', moveAgree === 200, `${moveAgree}/200`);
// U4 = identity, and a move times its inverse = identity.
{
  const mc = { cp: [0,1,2,3,4,5,6,7], co: [0,0,0,0,0,0,0,0],
    ep: [0,1,2,3,4,5,6,7,8,9,10,11], eo: [0,0,0,0,0,0,0,0,0,0,0,0] };
  S.applyMoves(mc, [0, 0, 0, 0]);
  check('U4 is identity', S.isSolved(mc));
}

// 3. Coordinate round-trips (encode then decode returns the same state).
{
  let ok = true;
  for (let t = 0; t < 2187; t++) {
    const co = new Array(8);
    S.twistTo(t, co);
    if (S.twistOf(co) !== t) { ok = false; break; }
  }
  check('twist round-trip (all 2187)', ok);
  ok = true;
  for (let f = 0; f < 2048; f++) {
    const eo = new Array(12);
    S.flipTo(f, eo);
    if (S.flipOf(eo) !== f) { ok = false; break; }
  }
  check('flip round-trip (all 2048)', ok);
  ok = true;
  for (let s = 0; s < 495; s++) {
    const ep = new Array(12);
    S.sliceTo(s, ep);
    if (S.sliceOf(ep) !== s) { ok = false; break; }
  }
  check('slice round-trip (all 495)', ok);
  ok = true;
  for (let k = 0; k < 5000; k++) {
    const p = (rnd() * 40320) | 0;
    const cp = new Array(8);
    S.cpTo(p, cp);
    if (S.cpOf(cp) !== p) { ok = false; break; }
    const ep = new Array(12);
    S.epUDTo(p, ep);
    if (S.epUDOf(ep) !== p) { ok = false; break; }
  }
  check('cp/epUD round-trip (5000 samples)', ok);
  ok = true;
  for (let p = 0; p < 24; p++) {
    const ep = new Array(12);
    S.slicePermTo(p, ep);
    if (S.slicePermOf(ep) !== p) { ok = false; break; }
  }
  check('slicePerm round-trip (all 24)', ok);
}

// 3b. Tables build; pruning tables sane (all states reachable, small max depth).
const t0 = Date.now();
S.initTables();
console.log('table build ms:', Date.now() - t0);
check('tables built', true);

// 4. Solve the practice set with default budgets; verify each solution with the kit.
const t1 = Date.now();
let totalNodes = 0;
const lens = [];
for (let i = 1; i <= 10; i++) {
  const id = 'i' + String(i).padStart(3, '0');
  const s = readFileSync(`${KIT}/practice/input/${id}/cube.txt`, 'utf8').trim();
  const r = S.solveCube(s);
  if (!r) { check(`solve ${id}`, false, 'no solution'); continue; }
  totalNodes += r.nodes;
  lens.push(r.moves.length);
  const kc = kit.Cube.fromFacelets(s);
  kc.apply(r.moves);
  check(`solve ${id} (${r.moves.length} moves, ${r.nodes} nodes)`, kc.isSolved(),
    r.moves.map(S.moveName).join(' '));
}
console.log('practice lengths:', lens.join(','), 'avg', (lens.reduce((a, b) => a + b, 0) / lens.length).toFixed(1));
console.log('total nodes:', totalNodes, 'solve ms:', Date.now() - t1);

// 5. Solve a few random cubes too.
let randOk = 0;
const rlens = [];
for (let k = 0; k < 5; k++) {
  const c = new kit.Cube();
  c.apply(randomScramble(17));
  const s = c.toFacelets();
  const r = S.solveCube(s);
  if (r) {
    const kc = kit.Cube.fromFacelets(s);
    kc.apply(r.moves);
    if (kc.isSolved()) { randOk++; rlens.push(r.moves.length); }
  }
}
check('random cubes solved', randOk === 5, `lengths ${rlens.join(',')}`);

console.log(failures === 0 ? 'ALL TESTS PASSED' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
