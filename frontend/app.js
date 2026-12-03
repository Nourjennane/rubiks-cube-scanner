// ---------------- DOM ----------------
const twisty           = document.getElementById("twisty");
const scrambleBtn      = document.getElementById("scrambleBtn");
const playBtn          = document.getElementById("playBtn");
const resetBtn         = document.getElementById("resetBtn");
const resetVirtualBtn  = document.getElementById("resetVirtualBtn");
const solveVirtualBtn  = document.getElementById("solveVirtualBtn");
const solveExternalBtn = document.getElementById("solveExternalBtn");
const prevStepBtn      = document.getElementById("prevStepBtn");
const nextStepBtn      = document.getElementById("nextStepBtn");
const stepLabel        = document.getElementById("stepLabel");
const statusLine       = document.getElementById("status");
const movesInput       = document.getElementById("movesInput");
const loadMovesBtn     = document.getElementById("loadMovesBtn");
const moveList         = document.getElementById("moveList");
const themeToggle      = document.getElementById("themeToggle");
const scanBtn          = document.getElementById("scanBtn");
const manualColorsBtn  = document.getElementById("manualColorsBtn");

// ---------------- SOLVER (runs in a Web Worker, no server needed) ----------------
const solver = (() => {
  const pending = new Map();
  let nextId = 1;
  let ready = false;
  let failed = null;
  let worker = null;

  try {
    worker = new Worker("solver-worker.js");
  } catch (e) {
    failed = "This browser can't run the solver (Web Workers unavailable).";
  }

  if (worker) {
    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === "ready") {
        ready = true;
        if (statusLine.dataset.preparing === "1") {
          statusLine.dataset.preparing = "";
          log("✅ Solver ready — scan your cube or press Scramble.");
        }
        return;
      }
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.moves);
    };
    worker.onerror = (event) => {
      failed = "The solver failed to load" + (event.message ? `: ${event.message}` : ".");
      pending.forEach(p => p.reject(new Error(failed)));
      pending.clear();
      log("❌ " + failed);
    };
  }

  return {
    isReady: () => ready,
    solve(facelets) {
      if (failed) return Promise.reject(new Error(failed));
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, facelets });
      });
    },
  };
})();

// ---------------- STATE ----------------
let scrambleAlg     = "";  // moves that produced the cube currently shown
let currentSetupAlg = "";  // setup shown at step 0
let solutionMoves   = [];  // ["R", "U", "R'", ...]
let solutionAlg     = "";  // solutionMoves joined
let stepIndex       = 0;   // 0 → solutionMoves.length
let playedAlg       = "";  // solution moves applied so far

// ---------------- HELPERS ----------------
// Messages are shown under the controls (and mirrored to the console).
function log(text) {
  console.log(text);
  statusLine.textContent = text;
}

function normalizeMoves(raw) {
  return raw
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ");
}

function reverseAlgorithm(alg) {
  if (!alg) return "";
  return alg
    .trim()
    .split(/\s+/)
    .reverse()
    .map(m => {
      if (m.endsWith("2")) return m;        // R2 stays R2
      if (m.endsWith("'")) return m[0];     // R' → R
      return m + "'";                       // R → R'
    })
    .join(" ");
}

function showSolution() {
  moveList.textContent = solutionMoves.length
    ? solutionMoves.join(" ")
    : "No solution yet.";
}

function updateStepLabel() {
  stepLabel.textContent = solutionMoves.length
    ? `Step ${stepIndex} / ${solutionMoves.length}`
    : "";
}

function clearSolution() {
  solutionMoves = [];
  solutionAlg = "";
  stepIndex = 0;
  playedAlg = "";
  showSolution();
  updateStepLabel();
}

// Show `setupAlg` as a static cube with nothing queued to play.
function enterStepModeFromSetupAlg(setupAlg) {
  currentSetupAlg = setupAlg;
  playedAlg = "";
  twisty.removeAttribute("experimental-setup-serialized");
  twisty.setAttribute("experimental-setup-alg", setupAlg);
  twisty.setAttribute("alg", "");
  twisty.jumpToStart?.();
}

// ---------------- LOAD MOVES ----------------
function loadCubeFromMoves(movesRaw) {
  const moves = normalizeMoves(movesRaw);
  if (!moves) {
    log("❌ Please paste a move sequence.");
    return;
  }

  try {
    new Cube().move(moves); // throws on unparsable input
  } catch (e) {
    console.error(e);
    log("❌ Invalid move sequence.");
    return;
  }

  scrambleAlg = moves;
  clearSolution();
  enterStepModeFromSetupAlg(scrambleAlg);
  log("Moves applied:\n" + scrambleAlg);
}

movesInput.addEventListener("paste", () => {
  setTimeout(() => loadCubeFromMoves(movesInput.value), 0);
});

loadMovesBtn.onclick = () => loadCubeFromMoves(movesInput.value);

// ---------------- SCRAMBLE ----------------
function randomScramble(n = 20) {
  const m = ["R","R'","R2","L","L'","L2","U","U'","U2","D","D'","D2","F","F'","F2","B","B'","B2"];
  return Array.from({ length: n }, () => m[Math.floor(Math.random() * m.length)]).join(" ");
}

scrambleBtn.onclick = () => {
  scrambleAlg = randomScramble();
  clearSolution();
  enterStepModeFromSetupAlg(scrambleAlg);
  log("Scramble:\n" + scrambleAlg);
};

// ---------------- RESET VIRTUAL CUBE ----------------
resetVirtualBtn.onclick = () => {
  scrambleAlg = "";
  clearSolution();
  enterStepModeFromSetupAlg("");
  log("Cube reset to solved.");
};

// ---------------- SOLVE ----------------
// Show `setupAlg` as the starting cube with `moves` queued as its solution.
function applySolution(setupAlg, moves) {
  solutionMoves = moves;
  solutionAlg = moves.join(" ");
  stepIndex = 0;
  showSolution();

  enterStepModeFromSetupAlg(setupAlg);
  twisty.setAttribute("alg", solutionAlg);
  twisty.jumpToStart?.();
  updateStepLabel();
}

let solveToken = 0; // ignore results of superseded solves

async function solveAndShow(facelets, setupAlg, doneMessage) {
  const token = ++solveToken;
  log(solver.isReady() ? "🧠 Solving…" : "🧠 Preparing the solver (first time takes a second)…");
  let moves;
  try {
    moves = await solver.solve(facelets);
  } catch (e) {
    if (token === solveToken) log("❌ " + e.message);
    return false;
  }
  if (token !== solveToken) return false;

  applySolution(setupAlg === null ? CubeLogic.invertAlg(moves.join(" ")) : setupAlg, moves);
  log(moves.length
    ? `${doneMessage} ${moves.length} moves — press ▶ Play or step with ⏮️ / ⏭️.`
    : "✅ This cube is already solved!");
  return true;
}

solveVirtualBtn.onclick = () => {
  if (!scrambleAlg) {
    log("❌ Nothing to solve — scan your cube, scramble, or paste moves first.");
    return;
  }
  const cube = new Cube();
  cube.move(scrambleAlg);
  solveAndShow(cube.asString(), scrambleAlg, "✅ Solved in");
};

// ---------------- LOAD A SCANNED / ENTERED CUBE ----------------
// `facelets` is a 54-char URFDLB string (white on top, green in front).
async function loadFacelets(facelets) {
  const check = CubeLogic.validateFacelets(facelets);
  if (!check.ok) {
    log("❌ " + check.error);
    return false;
  }
  clearSolution();
  const ok = await solveAndShow(facelets, null, "✅ Cube loaded. Solution:");
  if (ok) {
    // The scramble that produces this cube (same format the text box accepts).
    scrambleAlg = CubeLogic.invertAlg(solutionAlg);
    movesInput.value = scrambleAlg;
  }
  return ok;
}

window.cubeApp = { loadFacelets };

scanBtn.onclick = () => window.cubeScanner.open();
manualColorsBtn.onclick = () => window.cubeScanner.openManual();

// ---------------- SOLVE (PASTED MOVES) ----------------
// The pasted moves are the scramble (e.g. the "reversed solution" printed by
// the scanner); the solution is simply their inverse.
solveExternalBtn.onclick = () => {
  const setupAlg = normalizeMoves(movesInput.value);
  if (!setupAlg) {
    log("❌ Paste a move sequence first.");
    return;
  }

  scrambleAlg = setupAlg;
  solutionAlg = reverseAlgorithm(setupAlg);
  solutionMoves = solutionAlg.split(" ");
  stepIndex = 0;
  showSolution();

  enterStepModeFromSetupAlg(setupAlg);
  twisty.setAttribute("alg", solutionAlg);
  twisty.jumpToStart?.();

  updateStepLabel();
  log("✅ Solution ready — press ▶ Play or step with ⏮️ / ⏭️.");
};

// ---------------- STEPPING ----------------
nextStepBtn.onclick = () => {
  if (stepIndex >= solutionMoves.length) return;

  playedAlg = solutionMoves.slice(0, stepIndex + 1).join(" ");
  twisty.setAttribute("alg", playedAlg);

  stepIndex++;
  updateStepLabel();
};

prevStepBtn.onclick = () => {
  if (stepIndex <= 0) return;

  stepIndex--;
  playedAlg = solutionMoves.slice(0, stepIndex).join(" ");
  twisty.setAttribute("alg", playedAlg);

  updateStepLabel();
};

// ---------------- PLAY ----------------
// Always animates the full solution from the setup position.
playBtn.onclick = () => {
  if (!solutionMoves.length) {
    log("❌ No solution to play yet.");
    return;
  }

  twisty.setAttribute("alg", solutionAlg);
  twisty.jumpToStart?.();
  twisty.play?.();

  playedAlg = solutionAlg;
  stepIndex = solutionMoves.length;
  updateStepLabel();
};

// ---------------- RESTART SOLUTION ----------------
resetBtn.onclick = () => {
  stepIndex = 0;
  enterStepModeFromSetupAlg(currentSetupAlg);
  if (solutionAlg) {
    twisty.setAttribute("alg", solutionAlg);
    twisty.jumpToStart?.();
  }
  updateStepLabel();
  log("Back to the start of the solution.");
};

// ---------------- STARTUP ----------------
if (!solver.isReady()) {
  statusLine.dataset.preparing = "1";
  log("⏳ Preparing the solver…");
}

// ---------------- THEME ----------------
themeToggle.onclick = () => {
  const dark = document.body.classList.toggle("apple-dark");
  document.body.classList.toggle("apple-light", !dark);
  themeToggle.textContent = dark ? "☀️ Light Mode" : "🌙 Dark Mode";
};
