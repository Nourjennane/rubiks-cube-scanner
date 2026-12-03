/*
 * cube-logic.js — pure cube helpers shared by the page, the scanner and the solver worker.
 *
 * Facelet strings are 54 chars in Kociemba URFDLB order:
 *   U1..U9 R1..R9 F1..F9 D1..D9 L1..L9 B1..B9  (each face row-major)
 * Faces are read as seen from the front of that face:
 *   F, R, B, L with U on top;  U with B on top;  D with F on top.
 */
(function (root) {
  "use strict";

  const FACES = ["U", "R", "F", "D", "L", "B"];
  const CENTER_INDEX = { U: 4, R: 13, F: 22, D: 31, L: 40, B: 49 };

  // Standard color scheme, used for display (Twisty uses the same scheme).
  const FACE_COLORS = {
    U: "#ffffff", R: "#d62828", F: "#1fa34a", D: "#ffd500", L: "#ff7b00", B: "#1e5bd8",
  };
  const FACE_COLOR_NAMES = {
    U: "white", R: "red", F: "green", D: "yellow", L: "orange", B: "blue",
  };

  // ---------------------------------------------------------------------------
  // Validation (port of backend/cube_validation.py, Kociemba facelet model)
  // ---------------------------------------------------------------------------
  const CORNER_FACELETS = [
    [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
    [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
  ];
  const CORNER_COLORS = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
  const EDGE_FACELETS = [
    [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
    [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
  ];
  const EDGE_COLORS = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];

  function permutationParity(p) {
    const seen = new Array(p.length).fill(false);
    let parity = 0;
    for (let i = 0; i < p.length; i++) {
      if (seen[i]) continue;
      let len = 0;
      for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; len++; }
      parity += len - 1;
    }
    return parity % 2;
  }

  function fail(error) { return { ok: false, error }; }

  function validateFacelets(s) {
    if (typeof s !== "string" || s.length !== 54) {
      return fail("The cube must have exactly 54 stickers.");
    }
    const counts = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0 };
    for (const ch of s) {
      if (!(ch in counts)) return fail(`Invalid sticker "${ch}".`);
      counts[ch]++;
    }
    for (const f of FACES) {
      if (counts[f] !== 9) {
        return fail(`There are ${counts[f]} ${FACE_COLOR_NAMES[f]} stickers (there must be 9).`);
      }
      if (s[CENTER_INDEX[f]] !== f) return fail("The center stickers are not in their standard positions.");
    }

    const cp = [], co = [];
    for (let i = 0; i < 8; i++) {
      const fl = CORNER_FACELETS[i];
      let ori = -1;
      for (let o = 0; o < 3; o++) {
        if (s[fl[o]] === "U" || s[fl[o]] === "D") { ori = o; break; }
      }
      if (ori < 0) return fail("A corner has no white or yellow sticker — a sticker was misread.");
      const c0 = s[fl[ori]], c1 = s[fl[(ori + 1) % 3]], c2 = s[fl[(ori + 2) % 3]];
      const j = CORNER_COLORS.findIndex(c => c[0] === c0 && c[1] === c1 && c[2] === c2);
      if (j < 0) return fail("A corner has an impossible color combination — a sticker was misread.");
      cp.push(j); co.push(ori);
    }
    if (new Set(cp).size !== 8) return fail("The same corner appears twice — a sticker was misread.");

    const ep = [], eo = [];
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELETS[i][0]], b = s[EDGE_FACELETS[i][1]];
      let j = EDGE_COLORS.findIndex(e => e[0] === a && e[1] === b);
      if (j >= 0) { ep.push(j); eo.push(0); continue; }
      j = EDGE_COLORS.findIndex(e => e[0] === b && e[1] === a);
      if (j < 0) return fail("An edge has an impossible color combination — a sticker was misread.");
      ep.push(j); eo.push(1);
    }
    if (new Set(ep).size !== 12) return fail("The same edge appears twice — a sticker was misread.");

    if (co.reduce((x, y) => x + y, 0) % 3 !== 0) {
      return fail("One corner is twisted — check the scan (this cube state is impossible).");
    }
    if (eo.reduce((x, y) => x + y, 0) % 2 !== 0) {
      return fail("One edge is flipped — check the scan (this cube state is impossible).");
    }
    if (permutationParity(cp) !== permutationParity(ep)) {
      return fail("Two pieces are swapped — check the scan (this cube state is impossible).");
    }
    return { ok: true, error: null };
  }

  // ---------------------------------------------------------------------------
  // Face rotations (fix faces captured at 90/180/270 degrees)
  // ---------------------------------------------------------------------------
  function rotateFaceCW(f) {
    return f[6] + f[3] + f[0] + f[7] + f[4] + f[1] + f[8] + f[5] + f[2];
  }

  function rotateFace(f, n) {
    for (let i = 0; i < ((n % 4) + 4) % 4; i++) f = rotateFaceCW(f);
    return f;
  }

  // All 4^6 rotation combos, fewest rotated faces first (identity first).
  const ROTATION_COMBOS = (() => {
    const combos = [];
    for (let n = 0; n < 4096; n++) {
      const r = [];
      for (let k = 0, x = n; k < 6; k++, x >>= 2) r.push(x & 3);
      combos.push(r);
    }
    const cost = r => r.filter(Boolean).length * 10 + r.reduce((a, b) => a + (b === 3 ? 1 : b), 0);
    return combos.sort((a, b) => cost(a) - cost(b));
  })();

  /** Returns {facelets, rotations} for the first valid in-place face rotation, or null. */
  function fixFaceRotations(s) {
    const faces = FACES.map((_, i) => s.slice(i * 9, i * 9 + 9));
    for (const rots of ROTATION_COMBOS) {
      const cand = faces.map((f, i) => rotateFace(f, rots[i])).join("");
      if (validateFacelets(cand).ok) return { facelets: cand, rotations: rots };
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Color classification
  // ---------------------------------------------------------------------------
  function srgbToLinear(c) {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function rgbToLab(rgb) {
    const r = srgbToLinear(rgb[0]), g = srgbToLinear(rgb[1]), b = srgbToLinear(rgb[2]);
    const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    const y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
    const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function linearToSrgb(v) {
    v = Math.max(0, Math.min(1, v));
    return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  }

  // Lightness differs a lot with shadows/glare, so it counts less than hue/chroma.
  function labFeature(linearRgb) {
    const l = rgbToLab(linearRgb.map(linearToSrgb));
    return [l[0] * 0.5, l[1], l[2]];
  }

  function distance(p, q) {
    const a = p[0] - q[0], b = p[1] - q[1], c = p[2] - q[2];
    return Math.sqrt(a * a + b * b + c * c);
  }

  function median(values) {
    const v = values.slice().sort((x, y) => x - y);
    return v[v.length >> 1];
  }

  function meanVector(vectors) {
    return [0, 1, 2].map(d => vectors.reduce((a, v) => a + v[d], 0) / vectors.length);
  }

  // Hungarian algorithm (min-cost perfect assignment), n x n cost matrix.
  function hungarian(cost) {
    const n = cost.length, INF = 1e18;
    const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0);
    const p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = new Array(n + 1).fill(INF), used = new Array(n + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = p[j0];
        let delta = INF, j1 = 0;
        for (let j = 1; j <= n; j++) {
          if (used[j]) continue;
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) {
          if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else { minv[j] -= delta; }
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const rowToCol = new Array(n);
    for (let j = 1; j <= n; j++) rowToCol[p[j] - 1] = j - 1;
    return rowToCol;
  }

  const CENTER_OF_STICKER = new Array(54).fill(-1);
  FACES.forEach((f, k) => { CENTER_OF_STICKER[CENTER_INDEX[f]] = k; });

  // Assign stickers to the 6 colors (exactly 9 each), refining the color references.
  function assignColors(features) {
    let refs = FACES.map(f => features[CENTER_INDEX[f]]);
    let labels = null, dist = null;
    for (let iter = 0; iter < 3; iter++) {
      dist = features.map(x => refs.map(r => distance(x, r)));
      const cost = dist.map((row, s) => {
        const out = new Array(54);
        for (let k = 0; k < 6; k++) {
          const c = CENTER_OF_STICKER[s] >= 0 ? (CENTER_OF_STICKER[s] === k ? 0 : 1e9) : row[k];
          for (let m = 0; m < 9; m++) out[k * 9 + m] = c;
        }
        return out;
      });
      labels = hungarian(cost).map(col => Math.floor(col / 9));
      refs = FACES.map((_, k) => meanVector(features.filter((_, s) => labels[s] === k)));
    }
    dist = features.map(x => refs.map(r => distance(x, r)));
    return { labels, dist };
  }

  /**
   * samples: {U: [[r,g,b] x9], R: [...], F, D, L, B} — raw camera colors (sRGB) per face slot.
   * Every face is photographed separately, so each face gets its own brightness:
   * we estimate a per-face lighting gain (all 9 stickers of a face share the same light)
   * and remove it, then match every sticker to one of the six centers so that each
   * color is used exactly 9 times (optimal assignment).
   * Returns {facelets, dist} where dist[s][k] is sticker s's distance to color k.
   */
  function classifyStickersDetailed(samples) {
    const raw = [];
    for (const f of FACES) {
      if (!samples[f] || samples[f].length !== 9) throw new Error(`Missing face ${f}`);
      for (const rgb of samples[f]) raw.push(rgb.map(srgbToLinear));
    }
    let corrected = raw.map(x => x.slice());
    let result = null;
    for (let round = 0; round < 4; round++) {
      result = assignColors(corrected.map(labFeature));
      const { labels } = result;
      const colorMeans = FACES.map((_, k) => meanVector(corrected.filter((_, s) => labels[s] === k)));
      const sum = v => v[0] + v[1] + v[2] + 1e-4;
      const next = raw.map(x => x.slice());
      for (let fi = 0; fi < 6; fi++) {
        const idx = Array.from({ length: 9 }, (_, i) => fi * 9 + i);
        const gain = median(idx.map(s => sum(raw[s]) / sum(colorMeans[labels[s]])));
        idx.forEach(s => { next[s] = raw[s].map(v => v / gain); });
      }
      corrected = next;
    }
    return { facelets: result.labels.map(k => FACES[k]).join(""), dist: result.dist };
  }

  function classifyStickers(samples) {
    return classifyStickersDetailed(samples).facelets;
  }

  /**
   * If a classified cube is invalid, try swapping the colors of two stickers
   * (keeps 9 of each color), cheapest swaps first, up to `maxTries` candidates.
   * Returns {facelets, swapped: [s1, s2]} or null.
   */
  function repairBySwaps(facelets, dist, maxTries = 400) {
    const labels = facelets.split("").map(ch => FACES.indexOf(ch));
    const pairs = [];
    for (let a = 0; a < 54; a++) {
      if (CENTER_OF_STICKER[a] >= 0) continue;
      for (let b = a + 1; b < 54; b++) {
        if (CENTER_OF_STICKER[b] >= 0 || labels[a] === labels[b]) continue;
        const delta = dist[a][labels[b]] + dist[b][labels[a]] - dist[a][labels[a]] - dist[b][labels[b]];
        pairs.push([delta, a, b]);
      }
    }
    pairs.sort((x, y) => x[0] - y[0]);
    for (const [, a, b] of pairs.slice(0, maxTries)) {
      const arr = facelets.split("");
      [arr[a], arr[b]] = [arr[b], arr[a]];
      const cand = arr.join("");
      if (validateFacelets(cand).ok) return { facelets: cand, swapped: [a, b] };
    }
    return null;
  }

  /**
   * Full pipeline used by the scanner. Returns
   *   {status: "ok"|"fixed"|"invalid", facelets, note, error}
   * "fixed" means the scan was auto-corrected and the user should confirm it.
   */
  function interpretScan(samples) {
    const { facelets, dist } = classifyStickersDetailed(samples);
    const v = validateFacelets(facelets);
    if (v.ok) return { status: "ok", facelets, note: null, error: null };

    const rot = fixFaceRotations(facelets);
    if (rot) {
      const names = FACES.filter((_, i) => rot.rotations[i]).map(f => FACE_COLOR_NAMES[f]);
      return {
        status: "fixed", facelets: rot.facelets, error: null,
        note: `The ${names.join(" and ")} face${names.length > 1 ? "s were" : " was"} captured rotated, so we turned ${names.length > 1 ? "them" : "it"} back.`,
      };
    }
    const rep = repairBySwaps(facelets, dist);
    if (rep) {
      return {
        status: "fixed", facelets: rep.facelets, error: null,
        note: "Two stickers were hard to read, so we picked the most likely colors.",
      };
    }
    return { status: "invalid", facelets, note: null, error: v.error };
  }

  // ---------------------------------------------------------------------------
  // Algorithms
  // ---------------------------------------------------------------------------
  function invertAlg(alg) {
    if (!alg || !alg.trim()) return "";
    return alg.trim().split(/\s+/).reverse().map(m => {
      if (m.endsWith("2")) return m;
      if (m.endsWith("'")) return m.slice(0, -1);
      return m + "'";
    }).join(" ");
  }

  const api = {
    FACES, CENTER_INDEX, FACE_COLORS, FACE_COLOR_NAMES,
    validateFacelets, fixFaceRotations, rotateFace,
    rgbToLab, classifyStickers, classifyStickersDetailed, repairBySwaps, interpretScan,
    hungarian, invertAlg,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CubeLogic = api;
})(typeof self !== "undefined" ? self : this);
