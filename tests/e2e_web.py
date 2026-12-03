"""
End-to-end browser tests for the website (frontend/), using a simulated camera.

    pip install playwright && playwright install chromium   (or use an installed Chrome)
    python -m http.server 5500 -d frontend &
    python tests/e2e_web.py http://127.0.0.1:5500/
    python tests/e2e_web.py https://<user>.github.io/rubiks-cube-scanner/   # live site

The fake camera replaces getUserMedia with a canvas stream that draws whichever cube face
the test is "holding up", with per-face lighting differences and pixel noise.
"""
import io
import sys
import time

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5500/"
CHANNEL = None if "--bundled" in sys.argv else "chrome"

FAKE_CAMERA = r"""
(() => {
  const REAL = { U: [222,226,228], R: [185,30,45], F: [30,160,80], D: [225,215,40], L: [240,110,30], B: [25,75,175] };
  window.__fake = { face: null, light: 1, mode: "ok", streams: [] };
  const c = document.createElement("canvas"); c.width = 640; c.height = 480;
  const g = c.getContext("2d");
  function draw() {
    g.fillStyle = "#2a2622"; g.fillRect(0, 0, 640, 480);            // table / background
    const f = window.__fake.face;
    if (f) {
      const cell = 480 * 0.72 / 3, x0 = 80 + 480 * 0.14, y0 = 480 * 0.14;
      g.fillStyle = "#050505"; g.fillRect(x0 - 10, y0 - 10, cell * 3 + 20, cell * 3 + 20);  // cube body
      for (let i = 0; i < 9; i++) {
        const rgb = REAL[f[i]].map(v => Math.min(255, v * window.__fake.light));
        g.fillStyle = `rgb(${rgb.join(",")})`;
        g.fillRect(x0 + (i % 3) * cell + 6, y0 + Math.floor(i / 3) * cell + 6, cell - 12, cell - 12);
      }
      // sensor noise
      const img = g.getImageData(x0, y0, cell * 3, cell * 3);
      for (let p = 0; p < img.data.length; p += 4) {
        const n = (Math.random() - 0.5) * 24;
        img.data[p] += n; img.data[p + 1] += n; img.data[p + 2] += n;
      }
      g.putImageData(img, x0, y0);
    }
    requestAnimationFrame(draw);
  }
  draw();
  const md = navigator.mediaDevices || (navigator.mediaDevices = {});
  md.getUserMedia = async () => {
    if (window.__fake.mode === "denied") throw new DOMException("Permission denied", "NotAllowedError");
    const s = c.captureStream(30);
    window.__fake.streams.push(s);
    return s;
  };
})();
"""

results = []


def check(name, cond, detail=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"   [{detail}]" if detail and not cond else ""))


def new_page(browser, fake_camera=True, block=(), wait_viewer=True, **kw):
    page = browser.new_page(**kw)
    errors = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: m.type == "error" and errors.append(f"console: {m.text}"))
    for pattern in block:
        page.route(pattern, lambda route: route.abort())
    if fake_camera:
        page.add_init_script(FAKE_CAMERA)
    page.goto(URL)
    page.wait_for_function("window.Cube && window.CubeLogic && window.cubeApp")
    if wait_viewer:
        page.wait_for_function("!!(window.__twistyStatus && customElements.get('twisty-player'))", timeout=30000)
    page.wait_for_function("document.querySelector('#status').textContent.includes('Solver ready')", timeout=30000)
    return page, errors


def cube_pixels(page):
    """Number of strongly colored (sticker) pixels visible in the cube viewer."""
    from PIL import Image
    time.sleep(1.5)  # let the viewer render
    img = Image.open(io.BytesIO(page.locator("#cube-viewer").screenshot())).convert("RGB")
    data = img.tobytes()
    return sum(1 for i in range(0, len(data), 3) if max(data[i:i + 3]) - min(data[i:i + 3]) > 100)


def text(page, sel):
    return page.inner_text(sel).strip()


def faces_of(facelets):
    return {f: facelets[i * 9:(i + 1) * 9] for i, f in enumerate("URFDLB")}


SCAN_ORDER = "FRBLUD"


def hold_and_capture(page, face9, light=1.0):
    page.evaluate("([f, l]) => { window.__fake.face = f; window.__fake.light = l; }", [face9, light])
    time.sleep(0.35)  # let the live preview settle on the new face
    page.click("#captureBtn")
    time.sleep(0.1)


def scan_cube(page, facelets, overrides=None):
    overrides = overrides or {}
    fc = faces_of(facelets)
    page.click("#scanBtn")
    page.wait_for_function("!document.querySelector('#captureBtn').disabled", timeout=10000)
    for i, f in enumerate(SCAN_ORDER):
        hold_and_capture(page, overrides.get(f, fc[f]), light=[1, 0.85, 1.1, 0.8, 1.05, 0.9][i])


def shown_cube(page):
    """Facelets of the cube currently shown at step 0 (setup alg applied to a solved cube)."""
    return page.evaluate("""() => { const c = new Cube();
        const a = document.querySelector('#twisty').getAttribute('experimental-setup-alg');
        if (a) c.move(a); return c.asString(); }""")


def solution_solves(page):
    return page.evaluate("""() => { const c = new Cube();
        const t = document.querySelector('#twisty');
        const setup = t.getAttribute('experimental-setup-alg'), sol = document.querySelector('#moveList').textContent.trim();
        if (setup) c.move(setup); if (sol && !sol.startsWith('No solution')) c.move(sol); return c.isSolved(); }""")


def random_cube(page, n=25):
    return page.evaluate(f"""() => {{ const m = ["R","R'","R2","L","L'","L2","U","U'","U2","D","D'","D2","F","F'","F2","B","B'","B2"];
        const a = Array.from({{length: {n}}}, () => m[Math.floor(Math.random() * m.length)]).join(" ");
        const c = new Cube(); c.move(a); return c.asString(); }}""")


with sync_playwright() as p:
    browser = p.chromium.launch(channel=CHANNEL, headless=True)

    # 1. Basic page + virtual cube flows ---------------------------------------
    page, errors = new_page(browser)
    check("page loads and solver becomes ready", "Solver ready" in text(page, "#status"))
    px = cube_pixels(page)
    check("the cube is visible in the viewer", px > 2000, f"{px} colored pixels, status={page.evaluate('window.__twistyStatus')}")
    page.click("#playBtn")
    check("play without a solution explains why", "No solution" in text(page, "#status"))
    page.click("#scrambleBtn")
    scramble = page.get_attribute("#twisty", "experimental-setup-alg")
    page.click("#solveVirtualBtn")
    page.wait_for_function("document.querySelector('#stepLabel').textContent.startsWith('Step 0')", timeout=20000)
    check("scramble + Solve (in-browser solver) produces a correct solution", solution_solves(page))
    n = len(text(page, "#moveList").split())
    page.click("#nextStepBtn"); page.click("#nextStepBtn"); page.click("#prevStepBtn")
    check("step forward/back", text(page, "#stepLabel") == f"Step 1 / {n}")
    page.click("#playBtn")
    check("play runs the whole solution", text(page, "#stepLabel") == f"Step {n} / {n}")
    page.click("#resetBtn")
    check("restart goes back to step 0", text(page, "#stepLabel") == f"Step 0 / {n}" and page.get_attribute("#twisty", "experimental-setup-alg") == scramble)
    page.fill("#movesInput", "R U R' U'")
    page.click("#loadMovesBtn")
    page.click("#solveExternalBtn")
    check("pasted moves still work", text(page, "#moveList") == "U R U' R'")
    page.fill("#movesInput", "Q Z")
    page.click("#loadMovesBtn")
    check("invalid moves are reported", "Invalid move" in text(page, "#status"))
    page.click("#resetVirtualBtn")
    check("reset to solved", page.get_attribute("#twisty", "experimental-setup-alg") == "")
    page.click("#solveVirtualBtn")
    check("solve with nothing scrambled explains why", "Nothing to solve" in text(page, "#status"))
    check("no unexpected console errors (basic flows)", not [e for e in errors if "Invalid move" not in e], errors)
    page.close()

    # 2. Full camera scan, several random cubes --------------------------------
    page, errors = new_page(browser)
    ok_all = True
    for k in range(3):
        cube = random_cube(page)
        scan_cube(page, cube)
        page.wait_for_function("document.querySelector('#scanner').hidden", timeout=10000)
        page.wait_for_function("document.querySelector('#status').textContent.includes('Cube loaded')", timeout=20000)
        same = shown_cube(page) == cube
        solves = solution_solves(page)
        ok_all &= same and solves
        check(f"scan #{k + 1}: 3D cube shows exactly the scanned cube and the solution solves it", same and solves,
              f"shown={shown_cube(page)} scanned={cube}")
    check("after a scan: move box filled + step label at 0",
          text(page, "#stepLabel").startswith("Step 0 /") and page.input_value("#movesInput").strip() != "")
    page.click("#solveVirtualBtn")
    page.wait_for_function("document.querySelector('#status').textContent.includes('Solved in')", timeout=20000)
    check("Solve button works on a scanned cube", solution_solves(page))
    tracks_live = page.evaluate("window.__fake.streams.some(s => s.getTracks().some(t => t.readyState === 'live'))")
    check("camera is switched off after scanning", not tracks_live)
    check("no console errors during scans", not errors, errors)

    # 3. One face held rotated -> review screen with a note -> confirm ----------
    cube = random_cube(page)
    fc = faces_of(cube)
    rot = page.evaluate("f => CubeLogic.rotateFace(f, 1)", fc["U"])
    scan_cube(page, cube, {"U": rot})
    page.wait_for_selector("#scanReview:not([hidden])", timeout=10000)
    check("rotated face -> review screen explains the fix", "rotated" in text(page, "#scanReviewMsg"), text(page, "#scanReviewMsg"))
    page.click("#scanUseBtn")
    page.wait_for_function("document.querySelector('#scanner').hidden")
    page.wait_for_function("document.querySelector('#status').textContent.includes('Cube loaded')", timeout=20000)
    check("confirmed fixed scan loads a valid cube with a working solution", solution_solves(page))

    # 4. Retake a face that was captured wrong ---------------------------------
    cube = random_cube(page)
    fc = faces_of(cube)
    page.click("#scanBtn")
    page.wait_for_function("!document.querySelector('#captureBtn').disabled")
    hold_and_capture(page, fc["R"])           # oops: showed the red face first
    page.click(".scan-thumb >> nth=0")         # retake face 1 (green)
    hold_and_capture(page, fc["F"])
    for f in "RBLUD":
        hold_and_capture(page, fc[f])
    page.wait_for_function("document.querySelector('#scanner').hidden", timeout=10000)
    page.wait_for_function("document.querySelector('#status').textContent.includes('Cube loaded')", timeout=20000)
    check("retaking a face gives the right cube", shown_cube(page) == cube)

    # 5. Manual color entry (edit stickers on the net) ----------------------------
    target = random_cube(page, 8)
    page.click("#manualColorsBtn")
    page.wait_for_selector("#scanReview:not([hidden])")
    for idx in range(54):
        if idx % 9 == 4:
            continue
        for _ in range(6):
            cur = page.evaluate("""i => { const el = document.querySelector(`.net-sticker[data-index="${i}"]`);
                return el.getAttribute('aria-label').split(': ')[1]; }""", idx)
            want = page.evaluate("ch => CubeLogic.FACE_COLOR_NAMES[ch]", target[idx])
            if cur == want:
                break
            page.click(f'.net-sticker[data-index="{idx}"]')
    check("manual entry: valid cube enables 'Use this cube'", not page.is_disabled("#scanUseBtn"), text(page, "#scanReviewMsg"))
    page.click('.net-sticker[data-index="0"]')
    check("manual entry: an impossible cube is flagged and blocked",
          page.is_disabled("#scanUseBtn") and "⚠️" in text(page, "#scanReviewMsg"))
    for _ in range(5):
        page.click('.net-sticker[data-index="0"]')   # cycle back to the original color
    page.click("#scanUseBtn")
    page.wait_for_function("document.querySelector('#status').textContent.includes('Cube loaded')", timeout=20000)
    check("manual entry loads exactly the entered cube", shown_cube(page) == target)

    # 6. Escape closes the scanner and stops the camera -------------------------
    page.click("#scanBtn")
    page.wait_for_function("!document.querySelector('#captureBtn').disabled")
    page.keyboard.press("Escape")
    check("Escape closes the scanner and turns the camera off",
          page.evaluate("document.querySelector('#scanner').hidden && !window.__fake.streams.some(s => s.getTracks().some(t => t.readyState === 'live'))"))
    check("no console errors in scanner flows", not errors, errors)
    page.close()

    # 7. Camera permission denied ----------------------------------------------
    page, errors = new_page(browser)
    page.evaluate("window.__fake.mode = 'denied'")
    page.click("#scanBtn")
    page.wait_for_selector("#scanCameraMsg:not([hidden])")
    check("denied camera shows a helpful message", "blocked" in text(page, "#scanCameraMsgText"))
    page.click("#scanMsgManualBtn")
    check("...and offers manual entry", page.is_visible("#scanNet"))
    page.close()

    # 8. Phone layout ------------------------------------------------------------
    page, errors = new_page(browser, viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("phone: no horizontal scrolling", overflow <= 0, f"overflow={overflow}px")
    if "--shots" in sys.argv:
        page.screenshot(path=sys.argv[sys.argv.index("--shots") + 1] + "/phone.png")
    page.click("#scanBtn")
    page.wait_for_function("!document.querySelector('#captureBtn').disabled")
    page.evaluate("f => { window.__fake.face = f; }", "UFRLFBDRU")
    time.sleep(0.4)
    if "--shots" in sys.argv:
        page.screenshot(path=sys.argv[sys.argv.index("--shots") + 1] + "/phone-scanner.png")
    page.close()

    # 9. 3D library CDN blocked -> bundled copy -----------------------------------
    page, errors = new_page(browser, block=["**/cdn.cubing.net/**"])
    status = page.evaluate("window.__twistyStatus")
    px = cube_pixels(page)
    check("CDN blocked: viewer falls back to the bundled copy and the cube is visible",
          status["source"] == "local" and px > 2000, f"status={status} pixels={px}")
    page.click("#scrambleBtn")
    page.click("#solveVirtualBtn")
    page.wait_for_function("document.querySelector('#stepLabel').textContent.startsWith('Step 0')", timeout=20000)
    check("CDN blocked: scramble + solve still work", solution_solves(page))
    check("CDN blocked: no errors besides the blocked request",
          not [e for e in errors if "ERR_FAILED" not in e and "Failed to load resource" not in e], errors)
    page.close()

    # 10. Nothing can load the viewer -> clear message, app still usable ---------
    page, errors = new_page(browser, block=["**/cdn.cubing.net/**", "**/vendor/cubing/**"], wait_viewer=False)
    page.wait_for_selector(".viewer-msg", timeout=30000)
    check("viewer unavailable: a message replaces the empty box", "couldn't load" in text(page, ".viewer-msg"))
    page.wait_for_function("document.querySelector('#status').textContent.includes('Solver ready')", timeout=30000)
    page.click("#playBtn")
    page.click("#scanBtn")
    check("viewer unavailable: scanner still opens, no crash", page.is_visible("#scanner") and not [e for e in errors if "pageerror" in e], errors)
    page.close()

    browser.close()

    # 11. WebGL disabled -> 2D view ---------------------------------------------
    browser = p.chromium.launch(channel=CHANNEL, headless=True, args=["--disable-webgl", "--disable-webgl2"])
    page, errors = new_page(browser)
    status = page.evaluate("window.__twistyStatus")
    px = cube_pixels(page)
    check("no WebGL: viewer switches to 2D and the cube is visible",
          status["visualization"] == "2D" and px > 2000, f"status={status} pixels={px}")
    page.click("#scrambleBtn")
    page.click("#solveVirtualBtn")
    page.wait_for_function("document.querySelector('#stepLabel').textContent.startsWith('Step 0')", timeout=20000)
    page.click("#nextStepBtn")
    check("no WebGL: solving and stepping still work", solution_solves(page) and text(page, "#stepLabel").startswith("Step 1"))
    if "--shots" in sys.argv:
        page.screenshot(path=sys.argv[sys.argv.index("--shots") + 1] + "/no-webgl.png")
    page.close()
    browser.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
