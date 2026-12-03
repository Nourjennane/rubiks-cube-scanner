/*
 * solver-worker.js — runs the Kociemba two-phase solver (cube.js) off the main thread.
 *
 * Request:  {id, facelets}   (54-char URFDLB string)
 * Response: {id, moves: ["R", "U'", ...]}  or  {id, error}
 * On startup it posts {type: "ready"} once the solver tables are built (~1s).
 */
importScripts("vendor/cube.js", "vendor/solve.js", "cube-logic.js");

Cube.initSolver();
self.postMessage({ type: "ready" });

self.onmessage = (event) => {
  const { id, facelets } = event.data || {};
  try {
    // Never hand an impossible state to the solver (it would search forever).
    const check = CubeLogic.validateFacelets(facelets);
    if (!check.ok) throw new Error(check.error);

    const cube = Cube.fromString(facelets);
    const moves = cube.isSolved() ? [] : cube.solve().trim().split(/\s+/).filter(Boolean);
    self.postMessage({ id, moves });
  } catch (err) {
    self.postMessage({ id, error: err && err.message ? err.message : String(err) });
  }
};
