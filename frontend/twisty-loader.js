/*
 * twisty-loader.js — makes sure the cube viewer always shows something.
 *
 *  1. No WebGL (graphics acceleration turned off, GPU blocked, …) → Twisty's 2D view.
 *  2. cdn.cubing.net blocked or failing (ad blocker, school/company network, outage)
 *     → the copy of Twisty bundled with the site (vendor/cubing, cubing.js v0.66.1).
 *  3. If neither loads → a visible explanation instead of an empty box.
 *
 * The CDN <script> in index.html is left untouched; a tiny inline script right after it
 * records whether it failed (window.__twistyCdnFailed + "twisty-cdn-failed" event).
 */
const CDN_TIMEOUT_MS = 12000;

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (_) {
    return false;
  }
}

function waitForCdn() {
  if (customElements.get("twisty-player")) return Promise.resolve("ok");
  if (window.__twistyCdnFailed) return Promise.resolve("failed");
  return new Promise((resolve) => {
    customElements.whenDefined("twisty-player").then(() => resolve("ok"));
    window.addEventListener("twisty-cdn-failed", () => resolve("failed"), { once: true });
    setTimeout(() => resolve("timed out"), CDN_TIMEOUT_MS);
  });
}

function showViewerMessage(text) {
  const viewer = document.getElementById("cube-viewer");
  if (!viewer || viewer.querySelector(".viewer-msg")) return;
  const p = document.createElement("p");
  p.className = "viewer-msg";
  p.textContent = text;
  viewer.appendChild(p);
}

const webgl = hasWebGL();
if (!webgl) {
  document.querySelectorAll("twisty-player").forEach((t) => t.setAttribute("visualization", "2D"));
}

const outcome = await waitForCdn();
let source = "cdn";
if (outcome !== "ok") {
  console.warn(`3D viewer: cdn.cubing.net ${outcome}; using the copy bundled with the site.`);
  source = "local";
  try {
    await import("./vendor/cubing/twisty.js");
  } catch (err) {
    console.error("3D viewer: the bundled copy failed to load too.", err);
  }
}

if (!customElements.get("twisty-player")) {
  source = "failed";
  showViewerMessage("The cube viewer couldn't load. Check your connection or ad blocker and reload the page. Scanning and solving still work.");
}

window.__twistyStatus = { source, webgl, visualization: webgl ? "3D" : "2D" };
