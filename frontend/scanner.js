/*
 * scanner.js — scan a real cube with the device camera, entirely in the browser.
 *
 * Flow: open camera → capture 6 faces (guided) → classify colors (cube-logic.js)
 *   → valid scan: load it straight into the 3D cube + solution (window.cubeApp)
 *   → auto-fixed / invalid scan: show an editable net so the user can confirm or correct.
 */
(function () {
  "use strict";
  const L = window.CubeLogic;
  const SOLVED = L.FACES.map(f => f.repeat(9)).join("");

  // Kociemba reading orientation for each face (see cube-logic.js header).
  const STEPS = [
    { face: "F", top: "U", how: "Hold the cube with white on top and green facing the camera." },
    { face: "R", top: "U", how: "Turn the whole cube a quarter turn to the left (white stays on top)." },
    { face: "B", top: "U", how: "Turn the cube another quarter turn to the left." },
    { face: "L", top: "U", how: "Turn the cube another quarter turn to the left." },
    { face: "U", top: "B", how: "Turn back to green in front, then tip the top toward the camera: white faces you, blue on top." },
    { face: "D", top: "F", how: "Flip the cube top-to-bottom: yellow faces the camera, green on top." },
  ];

  // ---------------- DOM ----------------
  const $ = id => document.getElementById(id);
  const overlay = $("scanner");
  const canvas = $("scanCanvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const cameraView = $("scanCameraView");
  const cameraMsg = $("scanCameraMsg");
  const cameraMsgText = $("scanCameraMsgText");
  const instruction = $("scanInstruction");
  const howText = $("scanHow");
  const captureBtn = $("captureBtn");
  const facesBox = $("scanFaces");
  const review = $("scanReview");
  const netBox = $("scanNet");
  const reviewMsg = $("scanReviewMsg");
  const useBtn = $("scanUseBtn");
  const backToCameraBtn = $("scanBackToCameraBtn");
  const manualBtn = $("scanManualBtn");
  const retryCameraBtn = $("scanRetryCameraBtn");
  const msgManualBtn = $("scanMsgManualBtn");
  const closeBtn = $("scanCloseBtn");

  const video = document.createElement("video");
  video.setAttribute("playsinline", "");
  video.muted = true;
  video.autoplay = true;
  video.className = "scan-video";
  cameraView.appendChild(video);

  // ---------------- STATE ----------------
  let stream = null;
  let rafId = 0;
  let stepIdx = 0;
  let captures = {};        // face -> [[r,g,b] x9]
  let live = null;          // current 9 samples
  let reviewFacelets = null;
  let lastFacelets = null;  // last cube loaded from the scanner (for editing later)

  const W = canvas.width;
  const GRID = W * 0.72, ORIGIN = (W - GRID) / 2, CELL = GRID / 3, SAMPLE = CELL * 0.42;

  // ---------------- CAMERA ----------------
  function showCameraMessage(text) {
    cameraMsgText.textContent = text;
    cameraMsg.hidden = false;
    captureBtn.disabled = true;
  }

  async function startCamera() {
    cameraMsg.hidden = true;
    captureBtn.disabled = true;
    if (stream) { loop(); captureBtn.disabled = false; return; }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraMessage(window.isSecureContext
        ? "This browser can't access a camera."
        : "Camera access needs a secure (https) page.");
      return;
    }
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (e) {
      const name = e && e.name;
      showCameraMessage(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Camera access was blocked. Allow the camera for this site (icon in the address bar) and try again."
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "No camera was found on this device."
            : name === "NotReadableError"
              ? "The camera is being used by another app. Close it and try again."
              : "Couldn't start the camera" + (e && e.message ? `: ${e.message}` : ".")
      );
      return;
    }
    if (overlay.hidden) { s.getTracks().forEach(t => t.stop()); return; } // closed meanwhile
    stream = s;
    video.srcObject = stream;
    try { await video.play(); } catch (_) { /* autoplay will start it */ }
    captureBtn.disabled = false;
    loop();
  }

  function stopCamera() {
    cancelAnimationFrame(rafId);
    rafId = 0;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    video.srcObject = null;
    live = null;
  }

  // ---------------- SAMPLING + DRAWING ----------------
  function medianChannel(data, ch) {
    const vals = [];
    for (let i = ch; i < data.length; i += 4) vals.push(data[i]);
    vals.sort((a, b) => a - b);
    return vals[vals.length >> 1];
  }

  function sampleGrid() {
    const out = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const x = ORIGIN + c * CELL + (CELL - SAMPLE) / 2;
        const y = ORIGIN + r * CELL + (CELL - SAMPLE) / 2;
        const d = ctx.getImageData(Math.round(x), Math.round(y), Math.round(SAMPLE), Math.round(SAMPLE)).data;
        out.push([medianChannel(d, 0), medianChannel(d, 1), medianChannel(d, 2)]);
      }
    }
    return out;
  }

  function drawOverlay(samples) {
    // dim everything outside the grid
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, 0, W, ORIGIN);
    ctx.fillRect(0, ORIGIN + GRID, W, W - ORIGIN - GRID);
    ctx.fillRect(0, ORIGIN, ORIGIN, GRID);
    ctx.fillRect(ORIGIN + GRID, ORIGIN, W - ORIGIN - GRID, GRID);

    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        ctx.strokeRect(ORIGIN + j * CELL + 4, ORIGIN + i * CELL + 4, CELL - 8, CELL - 8);
      }
    }
    // live color swatches in the top-left of each cell
    if (samples) {
      samples.forEach((rgb, k) => {
        const x = ORIGIN + (k % 3) * CELL + 10, y = ORIGIN + Math.floor(k / 3) * CELL + 10, s = CELL * 0.22;
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect(x, y, s, s);
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#fff";
        ctx.strokeRect(x, y, s, s);
      });
    }
  }

  function loop() {
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
    if (!stream || video.readyState < 2 || !video.videoWidth) return;
    const vw = video.videoWidth, vh = video.videoHeight, side = Math.min(vw, vh);
    ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, W, W);
    live = sampleGrid();
    drawOverlay(live);
  }

  // ---------------- STEPS UI ----------------
  function chip(face) {
    return `<span class="chip" style="background:${L.FACE_COLORS[face]}"></span>${L.FACE_COLOR_NAMES[face].toUpperCase()}`;
  }

  function updateInstruction() {
    const st = STEPS[stepIdx];
    instruction.innerHTML =
      `Face ${stepIdx + 1} of 6: show the ${chip(st.face)} center, ${chip(st.top)} on top`;
    howText.textContent = st.how;
  }

  function renderFaces() {
    facesBox.innerHTML = "";
    STEPS.forEach((st, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "scan-thumb" + (i === stepIdx && review.hidden ? " current" : "") + (captures[st.face] ? " done" : "");
      b.title = captures[st.face] ? `Retake the ${L.FACE_COLOR_NAMES[st.face]} face` : `Scan the ${L.FACE_COLOR_NAMES[st.face]} face`;
      b.setAttribute("aria-label", b.title);
      const grid = document.createElement("span");
      grid.className = "thumb-grid";
      for (let k = 0; k < 9; k++) {
        const c = document.createElement("span");
        const rgb = captures[st.face] && captures[st.face][k];
        c.style.background = rgb ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` : "transparent";
        grid.appendChild(c);
      }
      const label = document.createElement("span");
      label.className = "thumb-label";
      label.innerHTML = chip(st.face);
      b.append(grid, label);
      b.onclick = () => { stepIdx = i; showCamera(); };
      facesBox.appendChild(b);
    });
  }

  function capture() {
    if (!live || captureBtn.disabled) return;
    captures[STEPS[stepIdx].face] = live.map(c => c.slice());
    canvas.classList.remove("flash");
    void canvas.offsetWidth; // restart the CSS animation
    canvas.classList.add("flash");

    const next = STEPS.findIndex(st => !captures[st.face]);
    if (next === -1) { finish(); return; }
    stepIdx = next;
    updateInstruction();
    renderFaces();
  }

  function finish() {
    const result = L.interpretScan(captures);
    if (result.status === "ok") {
      apply(result.facelets);
    } else {
      showReview(result.facelets,
        result.status === "fixed"
          ? `${result.note} Check that the colors below match your cube, then press “Use this cube”.`
          : `${result.error} Tap a sticker to fix its color, or go back to the camera and retake a face.`);
    }
  }

  function apply(facelets) {
    lastFacelets = facelets;
    close();
    if (window.cubeApp) window.cubeApp.loadFacelets(facelets, "scan");
  }

  // ---------------- REVIEW / MANUAL NET ----------------
  const NET_POS = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };

  function renderNet() {
    netBox.innerHTML = "";
    L.FACES.forEach((f, fi) => {
      const face = document.createElement("div");
      face.className = "net-face";
      face.style.gridColumn = NET_POS[f][0] + 1;
      face.style.gridRow = NET_POS[f][1] + 1;
      for (let i = 0; i < 9; i++) {
        const idx = fi * 9 + i;
        const letter = reviewFacelets[idx];
        const s = document.createElement("button");
        s.type = "button";
        s.className = "net-sticker";
        s.style.background = L.FACE_COLORS[letter];
        s.dataset.index = idx;
        s.setAttribute("aria-label", `${L.FACE_COLOR_NAMES[f]} face sticker ${i + 1}: ${L.FACE_COLOR_NAMES[letter]}`);
        if (i === 4) {
          s.disabled = true;
          s.classList.add("center");
        } else {
          s.onclick = () => {
            const arr = reviewFacelets.split("");
            arr[idx] = L.FACES[(L.FACES.indexOf(arr[idx]) + 1) % 6];
            reviewFacelets = arr.join("");
            renderNet();
            validateReview();
          };
        }
        face.appendChild(s);
      }
      netBox.appendChild(face);
    });
  }

  function validateReview(initialMessage) {
    const v = L.validateFacelets(reviewFacelets);
    useBtn.disabled = !v.ok;
    if (initialMessage) {
      reviewMsg.textContent = initialMessage;
    } else {
      reviewMsg.textContent = v.ok ? "✅ This is a valid cube — press “Use this cube”." : `⚠️ ${v.error}`;
    }
    reviewMsg.classList.toggle("bad", !v.ok);
  }

  function showReview(facelets, message) {
    reviewFacelets = facelets;
    cameraView.hidden = true;
    captureBtn.hidden = true;
    instruction.textContent = "Check your cube";
    howText.textContent = "Tap any sticker (except centers) to change its color.";
    review.hidden = false;
    facesBox.hidden = Object.keys(captures).length === 0;  // nothing scanned yet (manual entry)
    renderNet();
    renderFaces();
    validateReview(message);
    cancelAnimationFrame(rafId);
  }

  function showCamera() {
    review.hidden = true;
    facesBox.hidden = false;
    cameraView.hidden = false;
    captureBtn.hidden = false;
    updateInstruction();
    renderFaces();
    startCamera();
  }

  // ---------------- OPEN / CLOSE ----------------
  function open() {
    overlay.hidden = false;
    document.body.classList.add("modal-open");
    captures = {};
    stepIdx = 0;
    showCamera();
    closeBtn.focus();
  }

  function close() {
    stopCamera();
    overlay.hidden = true;
    document.body.classList.remove("modal-open");
  }

  function openManual() {
    if (overlay.hidden) {
      overlay.hidden = false;
      document.body.classList.add("modal-open");
      captures = {};
      stepIdx = 0;
    }
    stopCamera();
    showReview(lastFacelets || SOLVED,
      "Tap the stickers to match your cube (centers are fixed). Hold the cube with white on top and green in front.");
  }

  // ---------------- EVENTS ----------------
  captureBtn.onclick = capture;
  closeBtn.onclick = close;
  useBtn.onclick = () => { if (L.validateFacelets(reviewFacelets).ok) apply(reviewFacelets); };
  backToCameraBtn.onclick = () => {
    const missing = STEPS.findIndex(st => !captures[st.face]);
    stepIdx = missing === -1 ? 0 : missing;
    showCamera();
  };
  manualBtn.onclick = openManual;
  msgManualBtn.onclick = openManual;
  retryCameraBtn.onclick = startCamera;
  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });

  document.addEventListener("keydown", e => {
    if (overlay.hidden) return;
    if (e.key === "Escape") { close(); return; }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if ((e.code === "Space" || e.key === " ") && !typing && review.hidden) {
      e.preventDefault();
      capture();
    }
  });

  window.cubeScanner = { open, close, openManual };
})();
