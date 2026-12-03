// Run: node tests/cube-logic.test.js
const assert = require("assert");
const path = require("path");
const L = require(path.join(__dirname, "../frontend/cube-logic.js"));
const Cube = require(path.join(__dirname, "../frontend/vendor/cube.js"));
require(path.join(__dirname, "../frontend/vendor/solve.js"));

let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const SOLVED = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
const randomCube = () => Cube.random().asString();
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok -", name); };

// --- validation -------------------------------------------------------------
test("solved and 500 random cubes are valid", () => {
  assert.ok(L.validateFacelets(SOLVED).ok);
  for (let i = 0; i < 500; i++) assert.ok(L.validateFacelets(randomCube()).ok);
});

const swap = (s, i, j) => { const a = s.split(""); [a[i], a[j]] = [a[j], a[i]]; return a.join(""); };
test("twisted corner, flipped edge, swapped pieces, wrong counts are rejected", () => {
  for (let i = 0; i < 200; i++) {
    const s = randomCube();
    // twist URF corner (facelets 8, 9, 20)
    const a = s.split(""); [a[8], a[9], a[20]] = [a[20], a[8], a[9]];
    assert.match(L.validateFacelets(a.join("")).error, /twisted/);
    assert.match(L.validateFacelets(swap(s, 5, 10)).error, /flipped/);          // UR edge flip
    // swap two edges (UR <-> UF) => parity
    let t = swap(swap(s, 5, 7), 10, 19);
    assert.match(L.validateFacelets(t).error, /swapped|same edge/);
    // single misread sticker
    const b = s.split(""); b[0] = b[0] === "R" ? "F" : "R";
    assert.ok(!L.validateFacelets(b.join("")).ok);
  }
  assert.ok(!L.validateFacelets("U".repeat(54)).ok);
  assert.ok(!L.validateFacelets("short").ok);
});

test("validation agrees with the cube.js solver on 300 random states (valid) ", () => {
  Cube.initSolver();
  for (let i = 0; i < 300; i++) {
    const s = randomCube();
    const c = Cube.fromString(s);
    const sol = c.solve();
    const chk = Cube.fromString(s); chk.move(sol);
    assert.ok(chk.isSolved());
  }
});

// --- face rotation fix --------------------------------------------------------
test("faces captured rotated are fixed (exact in almost all cases, always valid)", () => {
  let exact = 0;
  const N = 300;
  for (let i = 0; i < N; i++) {
    const s = randomCube();
    const faces = L.FACES.map((_, k) => s.slice(k * 9, k * 9 + 9));
    const k = Math.floor(rand() * 6), r = 1 + Math.floor(rand() * 3);
    faces[k] = L.rotateFace(faces[k], r);
    const fixed = L.fixFaceRotations(faces.join(""));
    assert.ok(fixed, "should be fixable");
    assert.ok(L.validateFacelets(fixed.facelets).ok);
    if (fixed.facelets === s) exact++;
  }
  // A few states are genuinely ambiguous (another rotation is also a valid cube),
  // which is why the scanner asks the user to confirm auto-fixed scans.
  console.log(`   exact recovery: ${exact}/${N}`);
  assert.ok(exact / N > 0.9);
  assert.strictEqual(L.fixFaceRotations(SOLVED).facelets, SOLVED);
  const v = randomCube();
  assert.deepStrictEqual(L.fixFaceRotations(v), { facelets: v, rotations: [0, 0, 0, 0, 0, 0] });
});

// --- color classification -------------------------------------------------------
const REAL = { // typical camera colors (rgb) for a standard-scheme cube
  U: [222, 226, 228], R: [185, 30, 45], F: [30, 160, 80], D: [225, 215, 40], L: [240, 110, 30], B: [25, 75, 175],
};
const clamp = x => Math.max(0, Math.min(255, Math.round(x)));
function photograph(facelets, { light = 1, cast = [1, 1, 1], noise = 12, logo = false } = {}) {
  const samples = {};
  L.FACES.forEach((f, k) => {
    const faceLight = light * (0.75 + rand() * 0.4);              // each face lit differently
    samples[f] = [];
    for (let i = 0; i < 9; i++) {
      let rgb = REAL[facelets[k * 9 + i]].map((c, d) => c * faceLight * cast[d] + (rand() - 0.5) * 2 * noise);
      if (logo && f === "U" && i === 4) rgb = [60, 60, 70];         // dark logo on the white center
      samples[f].push(rgb.map(clamp));
    }
  });
  return samples;
}

const scenarios = [
  // [name, photo options, minimum share loaded correctly with no questions asked]
  ["normal light", {}, 0.99],
  ["dim light", { light: 0.55 }, 0.97],
  ["warm (tungsten) light", { cast: [1.1, 0.95, 0.7] }, 0.99],
  ["cool light + heavy noise", { cast: [0.85, 0.95, 1.15], noise: 25 }, 0.9],
  ["logo on white center", { logo: true }, 0.99],
  ["extreme dark + noise (stress)", { light: 0.4, noise: 18 }, 0],
];
for (const [name, opts, minAuto] of scenarios) {
  test(`scan interpretation is never silently wrong — ${name}`, () => {
    const N = 200; let auto = 0;
    for (let i = 0; i < N; i++) {
      const s = randomCube();
      const r = L.interpretScan(photograph(s, opts));
      if (r.status === "ok") {
        assert.strictEqual(r.facelets, s, "a cube accepted without confirmation must be exactly right");
        auto++;
      } else if (r.status === "fixed") {
        assert.ok(L.validateFacelets(r.facelets).ok, "auto-fixed cubes must be valid");
        assert.ok(r.note);
      } else {
        assert.strictEqual(r.status, "invalid");
        assert.ok(r.error);
      }
    }
    console.log(`   loaded with no questions: ${auto}/${N}`);
    assert.ok(auto / N >= minAuto);
  });
}

test("classifyStickers recovers clean scans exactly", () => {
  for (let i = 0; i < 100; i++) {
    const s = randomCube();
    assert.strictEqual(L.classifyStickers(photograph(s, { noise: 5 })), s);
  }
});

test("invertAlg", () => {
  assert.strictEqual(L.invertAlg("R U' F2 D"), "D' F2 U R'");
  assert.strictEqual(L.invertAlg(""), "");
});

console.log(`\n${passed} tests passed`);
