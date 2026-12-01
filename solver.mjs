// solver.mjs — a from-scratch implementation of Kociemba's two-phase algorithm
// for the 3x3x3 Rubik's Cube, written in this session for the make.fun bounty
// rubiks-cube-solver-01-run-20261129.
//
// How it works (the algorithm, in my own words):
//   A cube is kept as cubies: corner permutation + orientation (cp/co, 8 corners)
//   and edge permutation + orientation (ep/eo, 12 edges). The 18 face turns are
//   cubie permutations. Phase 1 drives the cube into the subgroup G1 (all edges
//   oriented, all corners oriented, the four middle-slice edges back in the
//   middle slice) using three coordinates — corner twist (3^7), edge flip (2^11)
//   and middle-slice position (choose(12,4)) — each with a breadth-first pruning
//   table. Phase 2 finishes the cube inside G1, where only U/D quarter turns and
//   half turns of R/L/F/B are allowed, using corner permutation (8!), U/D edge
//   permutation (8!) and middle-slice permutation (4!), with combined pruning
//   tables (corner-perm x slice-perm and edge-perm x slice-perm) built by BFS.
//   The search is iterative-deepening DFS in both phases, enumerates many
//   phase-1 prefixes and keeps the shortest total, and is budgeted purely by
//   counted nodes — never by the wall clock — so two runs write identical bytes.
//
// The facelet order and the six basic face turns follow the competition kit's
// cube.mjs (Kociemba's order: faces U, R, F, D, L, B; corners URF UFL ULB UBR
// DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR). Everything else
// here — coordinates, tables, pruning, search — is my own code.

export const FACES = 'URFDLB';
export function moveName(m) {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

// ---------------------------------------------------------------------------
// Cube model
// ---------------------------------------------------------------------------

// The six basic face turns as cubie permutations. Applying a move m to a cube c
// gives newCp[to] = c.cp[m.cp[to]], newCo[to] = (c.co[m.cp[to]] + m.co[to]) % 3,
// and the same shape for edges (mod 2). A quarter turn is power 0, a half turn
// power 1, a counter-quarter power 2; move number = face * 3 + power.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// composeMoves(a, b): the move that applies a first, then b.
function composeMoves(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const f = b.cp[to];
    cp[to] = a.cp[f];
    co[to] = (a.co[f] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const f = b.ep[to];
    ep[to] = a.ep[f];
    eo[to] = (a.eo[f] + b.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

// All 18 moves, in face order U R F D L B, power 0/1/2.
export const MOVES = [];
for (let f = 0; f < 6; f++) {
  let m = BASIC[f];
  for (let p = 0; p < 3; p++) {
    MOVES.push(m);
    m = composeMoves(m, BASIC[f]);
  }
}

// Facelet positions (index into the 54-letter string) of each corner and edge.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The cube a facelet string names, or null when it names no reachable cube.
export function fromFacelets(s) {
  if (typeof s !== 'string' || s.length !== 54 || !/^[URFDLB]{54}$/.test(s)) return null;
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const seenC = new Set(), seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const a = s[CORNER_FACELET[i][ori]];
    const b = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === a && cc[1] === b && cc[2] === c);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

export function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

export function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// Apply move number m to a cube, in place.
export function applyMoveNum(c, m) {
  const mv = MOVES[m];
  const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const f = mv.cp[to];
    ncp[to] = c.cp[f];
    nco[to] = (c.co[f] + mv.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const f = mv.ep[to];
    nep[to] = c.ep[f];
    neo[to] = (c.eo[f] + mv.eo[to]) % 2;
  }
  c.cp = ncp; c.co = nco; c.ep = nep; c.eo = neo;
  return c;
}

export function applyMoves(c, moves) {
  for (const m of moves) applyMoveNum(c, m);
  return c;
}

// ---------------------------------------------------------------------------
// Coordinates
// ---------------------------------------------------------------------------

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function binom(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0) return 1;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

// Corner twist: base-3 number of the first seven corner orientations.
export function twistOf(co) {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}
export function twistTo(t, co) {
  let s = 0;
  for (let i = 0; i < 7; i++) {
    co[i] = t % 3;
    s += co[i];
    t = (t / 3) | 0;
  }
  co[7] = (3 - (s % 3)) % 3;
}

// Edge flip: base-2 number of the first eleven edge orientations.
export function flipOf(eo) {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + eo[i];
  return f;
}
export function flipTo(f, eo) {
  let s = 0;
  for (let i = 0; i < 11; i++) {
    eo[i] = f & 1;
    s += eo[i];
    f >>= 1;
  }
  eo[11] = s & 1;
}

// Middle-slice position: combination index of the four positions (of 12) that
// hold a middle-slice edge (cubies FR, FL, BL, BR = 8..11).
export function sliceOf(ep) {
  const p = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) p.push(i);
  return binom(p[0], 1) + binom(p[1], 2) + binom(p[2], 3) + binom(p[3], 4);
}
export function sliceTo(s, ep) {
  const pos = [];
  let rem = s;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (binom(p + 1, k) <= rem) p++;
    pos.push(p);
    rem -= binom(p, k);
  }
  pos.sort((a, b) => a - b);
  const isSlice = new Array(12).fill(false);
  for (const q of pos) isSlice[q] = true;
  let a = 0, b = 8;
  for (let i = 0; i < 12; i++) ep[i] = isSlice[i] ? b++ : a++;
}

// Permutation index (Lehmer code) of an array holding 0..n-1.
export function permIndex(p, n) {
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    idx = idx * (n - i) + c;
  }
  return idx;
}
export function permFromIndex(idx, n, out) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    idx -= q * f;
    out[i] = avail[q];
    avail.splice(q, 1);
  }
  return out;
}

export function cpOf(cp) { return permIndex(cp, 8); }
export function cpTo(p, cp) { return permFromIndex(p, 8, cp); }

// U/D edge permutation: the eight edge cubies 0..7 in positions 0..7.
export function epUDOf(ep) {
  const tmp = new Array(8);
  for (let i = 0; i < 8; i++) tmp[i] = ep[i];
  return permIndex(tmp, 8);
}
export function epUDTo(p, ep) {
  const tmp = new Array(8);
  permFromIndex(p, 8, tmp);
  for (let i = 0; i < 8; i++) ep[i] = tmp[i];
  for (let i = 8; i < 12; i++) ep[i] = i;
}

// Middle-slice permutation: the four edge cubies 8..11 in positions 8..11.
export function slicePermOf(ep) {
  const tmp = new Array(4);
  for (let i = 0; i < 4; i++) tmp[i] = ep[8 + i] - 8;
  return permIndex(tmp, 4);
}
export function slicePermTo(p, ep) {
  const tmp = new Array(4);
  permFromIndex(p, 4, tmp);
  for (let i = 0; i < 8; i++) ep[i] = i;
  for (let i = 0; i < 4; i++) ep[8 + i] = tmp[i] + 8;
}

// ---------------------------------------------------------------------------
// Tables: move tables and BFS pruning tables, built once at startup.
// ---------------------------------------------------------------------------

const TW = 2187, FL = 2048, SL = 495, CP = 40320, EP = 40320, SP = 24;

// Phase-2 moves: U, U2, U', D, D2, D', R2, L2, F2, B2 (move numbers).
const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2FACE = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];
const OPP = [3, 4, 5, 0, 1, 2]; // opposite face of U R F D L B

let twistMv, flipMv, sliceMv; // [18][coord]
let cpMv, epMv, spMv;         // [10][coord]
// Phase-1 pruning: combined tables over (twist, slice), (flip, slice) and
// (twist, flip). Each pair is far stronger than the separate coordinates,
// because it captures how two aspects interact; the separate maxima only reach
// 4-7 at the root while the true phase-1 depth is ~12, which left the phase-1
// tree astronomically large. The (twist, flip) table is the big one (4.5M
// states) and the one that most shrinks the tree, since orientation is what
// phase 1 mostly has to fix.
let sliceTwistPrun, sliceFlipPrun, twistFlipPrun;
let cpSlicePrun, epSlicePrun; // combined phase-2 pruning: [cp*24+sp], [ep*24+sp]
let tablesReady = false;

// The cube a move sends a representative cube to (fresh arrays).
function movedCube(c, mv) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const f = mv.cp[to];
    cp[to] = c.cp[f];
    co[to] = (c.co[f] + mv.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const f = mv.ep[to];
    ep[to] = c.ep[f];
    eo[to] = (c.eo[f] + mv.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

const ID8 = [0, 1, 2, 3, 4, 5, 6, 7];
const ID12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const Z8 = [0, 0, 0, 0, 0, 0, 0, 0];
const Z12 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

function buildMoveTables() {
  twistMv = new Uint16Array(18 * TW);
  flipMv = new Uint16Array(18 * FL);
  sliceMv = new Uint16Array(18 * SL);
  cpMv = new Uint16Array(10 * CP);
  epMv = new Uint16Array(10 * EP);
  spMv = new Uint8Array(10 * SP);

  for (let m = 0; m < 18; m++) {
    const mv = MOVES[m];
    for (let t = 0; t < TW; t++) {
      const co = new Array(8);
      twistTo(t, co);
      const r = movedCube({ cp: ID8, co, ep: ID12, eo: Z12 }, mv);
      twistMv[m * TW + t] = twistOf(r.co);
    }
    for (let f = 0; f < FL; f++) {
      const eo = new Array(12);
      flipTo(f, eo);
      const r = movedCube({ cp: ID8, co: Z8, ep: ID12, eo }, mv);
      flipMv[m * FL + f] = flipOf(r.eo);
    }
    for (let s = 0; s < SL; s++) {
      const ep = new Array(12);
      sliceTo(s, ep);
      const r = movedCube({ cp: ID8, co: Z8, ep, eo: Z12 }, mv);
      sliceMv[m * SL + s] = sliceOf(r.ep);
    }
  }
  for (let pi = 0; pi < 10; pi++) {
    const mv = MOVES[P2[pi]];
    for (let p = 0; p < CP; p++) {
      const cp = new Array(8);
      cpTo(p, cp);
      const r = movedCube({ cp, co: Z8, ep: ID12, eo: Z12 }, mv);
      cpMv[pi * CP + p] = cpOf(r.cp);
    }
    for (let p = 0; p < EP; p++) {
      const ep = new Array(12);
      epUDTo(p, ep);
      const r = movedCube({ cp: ID8, co: Z8, ep, eo: Z12 }, mv);
      epMv[pi * EP + p] = epUDOf(r.ep);
    }
    for (let p = 0; p < SP; p++) {
      const ep = new Array(12);
      slicePermTo(p, ep);
      const r = movedCube({ cp: ID8, co: Z8, ep, eo: Z12 }, mv);
      spMv[pi * SP + p] = slicePermOf(r.ep);
    }
  }
}

// BFS over the combined (base, slice-perm) coordinate: state = base*24 + sp.
function buildCombinedPrun(baseMv, nBase) {
  const n = nBase * SP;
  const d = new Int16Array(n).fill(-1);
  d[0] = 0;
  const q = [0];
  for (let head = 0; head < q.length; head++) {
    const s = q[head];
    const base = (s / SP) | 0;
    const sp = s % SP;
    const ds = d[s] + 1;
    for (let pi = 0; pi < 10; pi++) {
      const ns = baseMv[pi * nBase + base] * SP + spMv[pi * SP + sp];
      if (d[ns] < 0) {
        d[ns] = ds;
        q.push(ns);
      }
    }
  }
  return d;
}

// BFS over a combined (coord, slice) coordinate: state = coord*495 + slice.
// The solved state is coord 0 with the slice edges home (slice value 494).
function buildCombinedPrun1(coordMv, coordN) {
  const n = coordN * SL;
  const d = new Int16Array(n).fill(-1);
  const root = sliceOf(ID12);
  d[root] = 0;
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  q[qt++] = root;
  while (qh < qt) {
    const s = q[qh++];
    const coord = (s / SL) | 0;
    const slice = s % SL;
    const ds = d[s] + 1;
    for (let m = 0; m < 18; m++) {
      const ns = coordMv[m * coordN + coord] * SL + sliceMv[m * SL + slice];
      if (d[ns] < 0) {
        d[ns] = ds;
        q[qt++] = ns;
      }
    }
  }
  return d;
}

// BFS over a combined (coordA, coordB) coordinate: state = a*nB + b.
function buildCombinedPrun2(mvA, nA, mvB, nB, rootA, rootB) {
  const n = nA * nB;
  const d = new Int16Array(n).fill(-1);
  const root = rootA * nB + rootB;
  d[root] = 0;
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  q[qt++] = root;
  while (qh < qt) {
    const s = q[qh++];
    const a = (s / nB) | 0;
    const b = s % nB;
    const ds = d[s] + 1;
    for (let m = 0; m < 18; m++) {
      const ns = mvA[m * nA + a] * nB + mvB[m * nB + b];
      if (d[ns] < 0) {
        d[ns] = ds;
        q[qt++] = ns;
      }
    }
  }
  return d;
}

// Phase-1 heuristic: the best of the three combined tables.
function h1(t, f, s) {
  const a = sliceTwistPrun[t * SL + s];
  const b = sliceFlipPrun[f * SL + s];
  const c = twistFlipPrun[t * FL + f];
  let h = a > b ? a : b;
  return c > h ? c : h;
}

export function initTables() {
  if (tablesReady) return;
  buildMoveTables();
  sliceTwistPrun = buildCombinedPrun1(twistMv, TW);
  sliceFlipPrun = buildCombinedPrun1(flipMv, FL);
  twistFlipPrun = buildCombinedPrun2(twistMv, TW, flipMv, FL, 0, 0);
  cpSlicePrun = buildCombinedPrun(cpMv, CP);
  epSlicePrun = buildCombinedPrun(epMv, EP);
  tablesReady = true;
}

// Diagnostics (used by the test harness, not by the entry).
export function tableStats() {
  const mx = (a) => {
    let m = 0, unreached = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] < 0) unreached++;
      else if (a[i] > m) m = a[i];
    }
    return { max: m, unreached };
  };
  return {
    sliceTwist: mx(sliceTwistPrun), sliceFlip: mx(sliceFlipPrun),
    twistFlip: mx(twistFlipPrun),
    cpSlice: mx(cpSlicePrun), epSlice: mx(epSlicePrun),
  };
}
export function h1Of(facelets) {
  initTables();
  const c = fromFacelets(facelets);
  const t = twistOf(c.co), f = flipOf(c.eo), s = sliceOf(c.ep);
  return { sliceTwist: sliceTwistPrun[t * SL + s], sliceFlip: sliceFlipPrun[f * SL + s],
    twistFlip: twistFlipPrun[t * FL + f], h: h1(t, f, s) };
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

// Tunable budgets (deterministic: counted nodes, never the clock).
// Measured on the practice set (single core): p2cap 10000 gives the best
// score the search reaches (avg 19.5 moves); larger caps add nothing, and the
// observed worst cube uses ~12M nodes, so 30M is a safety net that never binds
// on ordinary cubes but still bounds the wall time well inside 60 s.
export let NODE_LIMIT = 30000000; // max counted nodes per cube
export let P2_CAP = 10000;        // max phase-2 attempts per phase-1 depth
export let D1_MAX = 12;           // deepest phase-1 prefix tried

export function setBudgets(o) {
  if (o.nodeLimit !== undefined) NODE_LIMIT = o.nodeLimit;
  if (o.p2cap !== undefined) P2_CAP = o.p2cap;
  if (o.d1max !== undefined) D1_MAX = o.d1max;
}

// Per-solve mutable state.
export const STATS = { p1nodes: 0, p2nodes: 0, g1: 0, p2tries: 0, p2ok: 0 };
let bestLen, bestSeq, nodes, abort, stopDepth, p2count, d1max;
let p2lim, p2found, p2foundDepth;
let initCube;
const p1seq = new Array(24);
const p2seq = new Array(24);

function tryPhase2(d1) {
  STATS.g1++;
  p2count++;
  if (p2count > P2_CAP) {
    stopDepth = true;
    return;
  }
  const cube = cloneCube(initCube);
  for (let i = 0; i < d1; i++) applyMoveNum(cube, p1seq[i]);
  const cp = cpOf(cube.cp);
  const ep = epUDOf(cube.ep);
  const sp = slicePermOf(cube.ep);
  const h2 = Math.max(cpSlicePrun[cp * SP + sp], epSlicePrun[ep * SP + sp]);
  const lim = bestLen - 1 - d1;
  if (lim < h2) return;
  p2found = false;
  for (let L = h2; L <= lim; L++) {
    p2lim = L;
    if (p2dfs(0, cp, ep, sp, -1)) break;
    if (abort) return;
  }
  if (p2found) {
    STATS.p2ok++;
    const total = d1 + p2foundDepth;
    if (total < bestLen) {
      bestLen = total;
      bestSeq = p1seq.slice(0, d1).concat(p2seq.slice(0, p2foundDepth));
    }
  }
}

function p2dfs(depth, cp, ep, sp, prevFace) {
  if (abort) return false;
  const h = Math.max(cpSlicePrun[cp * SP + sp], epSlicePrun[ep * SP + sp]);
  if (depth + h > p2lim) return false;
  if (h === 0) {
    p2found = true;
    p2foundDepth = depth;
    return true;
  }
  for (let pi = 0; pi < 10; pi++) {
    const face = P2FACE[pi];
    if (face === prevFace) continue;
    if (face === OPP[prevFace] && face < prevFace) continue;
    p2seq[depth] = P2[pi];
    nodes++;
    STATS.p2nodes++;
    if (nodes > NODE_LIMIT) {
      abort = true;
      return false;
    }
    if (p2dfs(depth + 1, cpMv[pi * CP + cp], epMv[pi * EP + ep], spMv[pi * SP + sp], face)) return true;
    if (abort) return false;
  }
  return false;
}

function p1dfs(depth, t, f, s, prevFace) {
  if (abort || stopDepth) return;
  const h = h1(t, f, s);
  if (depth + h >= bestLen) return;
  if (depth + h > d1max) return;
  if (depth === d1max) {
    if (h === 0) tryPhase2(d1max);
    return;
  }
  for (let mi = 0; mi < 18; mi++) {
    const face = (mi / 3) | 0;
    if (face === prevFace) continue;
    if (face === OPP[prevFace] && face < prevFace) continue;
    p1seq[depth] = mi;
    nodes++;
    STATS.p1nodes++;
    if (nodes > NODE_LIMIT) {
      abort = true;
      return;
    }
    p1dfs(depth + 1, twistMv[mi * TW + t], flipMv[mi * FL + f], sliceMv[mi * SL + s], face);
    if (abort || stopDepth) return;
  }
}

// Solve one cube (facelet string). Returns { moves: [move numbers], nodes }
// or null when no solution was found within budget.
export function solveCube(facelets) {
  initTables();
  const cube = fromFacelets(facelets);
  if (cube === null) throw new Error('cube.txt names no cube');
  initCube = cube;
  const t0 = twistOf(cube.co);
  const f0 = flipOf(cube.eo);
  const s0 = sliceOf(cube.ep);
  bestLen = 99;
  bestSeq = null;
  nodes = 0;
  abort = false;
  STATS.p1nodes = 0;
  STATS.p2nodes = 0;
  STATS.g1 = 0;
  STATS.p2tries = 0;
  STATS.p2ok = 0;
  const h1root = h1(t0, f0, s0);
  for (let d1 = h1root; d1 <= D1_MAX; d1++) {
    if (d1 >= bestLen) break;
    if (abort) break;
    d1max = d1;
    p2count = 0;
    stopDepth = false;
    p1dfs(0, t0, f0, s0, -1);
  }
  if (bestSeq === null) {
    // Insurance: phase 1 can need a deeper prefix on rare cubes. Take the
    // first solution found, with a fresh node budget, rather than none.
    bestLen = 23;
    nodes = 0;
    abort = false;
    const savedCap = P2_CAP;
    P2_CAP = 5;
    for (let d1 = D1_MAX + 1; d1 <= D1_MAX + 2; d1++) {
      if (abort) break;
      d1max = d1;
      p2count = 0;
      stopDepth = false;
      p1dfs(0, t0, f0, s0, -1);
      if (bestSeq !== null) break;
    }
    P2_CAP = savedCap;
  }
  if (bestSeq === null) return null;
  return { moves: bestSeq, nodes };
}
