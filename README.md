# 🧩🤖 Rubik’s Cube Scanner & Solver

An end-to-end **Rubik’s Cube scanner and solver** built using **computer vision**, **algorithmic validation**, and an **interactive 3D web interface**.

This project takes a **real physical Rubik’s Cube**, scans it using a camera, reconstructs its exact state, checks whether the configuration is physically valid, computes a solution, and visualizes the solving process step by step in the browser.

The goal is not just to solve the cube — but to build a **robust, modular, and realistic perception-to-solution pipeline**, handling real-world noise and ambiguity.

---

## 🌐 Try it live

**👉 https://nourjennane.github.io/rubiks-cube-scanner/**

Open it on a laptop or phone, press **📷 Scan My Cube**, allow the camera and follow the on-screen steps.
The scanned cube appears in 3D with its solution, which you can play or step through move by move.
Everything runs in your browser: no install, no server, and the camera images never leave your device.

---

## 🚀 What this project does

✅ Scans a real Rubik’s Cube with your camera (in the browser, or with the Python scanner)  
🎨 Classifies sticker colors robustly (per-face lighting correction + optimal color assignment)  
🧠 Reconstructs the full cube state from the six scanned faces  
🔍 Validates physical solvability (edges, corners, parity) and auto-fixes common scan mistakes  
🧮 Computes a solution with the Kociemba two-phase algorithm (≈20 moves)  
🧊 Animates the solution on a 3D cube, with play and step-by-step controls  

---

## 🏗️ System architecture

### 🌐 Website — `frontend/` (deployed to GitHub Pages)

Runs entirely in the browser:

| File | Role |
|---|---|
| `index.html`, `style.css` | Page, scanner dialog, responsive layout (desktop + phone) |
| `scanner.js` | Camera access, 3×3 guide, guided 6-face capture, review / manual color editor |
| `cube-logic.js` | Validation, color classification, auto-fixing rotated faces and misread stickers |
| `solver-worker.js` | Kociemba solver in a Web Worker (keeps the page responsive) |
| `app.js` | 3D cube (Twisty Player), solution playback and stepping |
| `twisty-loader.js` | Keeps the viewer working: 2D view without WebGL, bundled copy if the CDN is blocked |
| `vendor/` | cube.js 1.3.2 (cube model + solver, MIT); cubing.js 0.66.1 Twisty fallback copy (MPL-2.0) |

**Scan pipeline:**

```
Camera frame → 3×3 sampling (median color per sticker)
    ↓  × 6 faces (guided orientation)
Per-face lighting correction → optimal assignment (9 stickers per color)
    ↓
Validation ──valid──→ solve → 3D cube + solution        (automatic)
    │
    └─invalid─→ try face rotations / most-likely sticker fixes
                   ↓
                Review screen: confirm, edit stickers, or retake a face
```

A scan that looks valid is loaded straight away. If the scan needed fixing, the review screen asks you to confirm it first, so a wrong cube is never loaded without asking you.

### 🐍 Python tools — `backend/` (optional, run locally)

- `qbr.py`: command-line webcam scanner (OpenCV) that prints the solution and the reversed solution
- `main.py`: FastAPI `POST /solve` with validation
- `fix_cube.py`: debug tool for invalid scan strings

---

## 🧰 Tech stack

- **Website:** HTML, CSS, JavaScript; Twisty Player (cubing.js) for 3D; cube.js for the cube model and solver; GitHub Pages + GitHub Actions
- **Python tools:** Python 3, OpenCV, NumPy, Pillow, `kociemba`, FastAPI + Uvicorn, python-i18n

---

## 📁 Project structure

```
rubiks-cube-scanner/
├── frontend/                # The website (deployed as-is, no build step)
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   ├── scanner.js
│   ├── cube-logic.js
│   ├── solver-worker.js
│   └── vendor/              # cube.js 1.3.2 + license
├── backend/                 # Python scanner, API and tools
│   ├── qbr.py, video.py, color_processing.py, constants.py, config.py, helpers.py
│   ├── main.py, solver.py, cube_validation.py, fix_cube.py
│   └── translations/en.yml
├── tests/
│   ├── cube-logic.test.js   # node tests/cube-logic.test.js
│   └── e2e_web.py           # browser tests with a simulated camera
├── .github/workflows/pages.yml   # test, then deploy to GitHub Pages
├── requirements.txt
└── README.md
```

---

## 🧪 Tests

Every push and pull request runs both test suites on GitHub Actions. The website is only deployed if they pass.

```
node tests/cube-logic.test.js                          # validation, solver, color classification
python -m http.server 5500 -d frontend &
python tests/e2e_web.py http://127.0.0.1:5500/         # full browser flows with a simulated camera
```

`e2e_web.py` also accepts the live URL to test the deployed site.

---

## ▶️ Running locally

### 🌐 Website

```
python -m http.server 5500 -d frontend
```

Then open `http://127.0.0.1:5500`. Browsers allow camera access on `localhost`/`127.0.0.1` and on https sites.

### 📷 Python scanner (optional)

```
pip install -r requirements.txt
python -m backend.qbr
```

Show each face to the camera and press `SPACE` to capture it (`c` toggles calibrate mode, `ESC` quits).
Scan the four side faces (green, red, blue, orange) with **white on top**, then the white face with **blue on top** and the yellow face with **green on top** (the standard Kociemba face orientation).
If a face is captured rotated, the scanner tries all face rotations before giving up.

### 🧮 Solve API (optional)

```
python -m backend.main          # http://127.0.0.1:8000/solve
```

### 🛠️ Debugging a bad scan string

```
python -m backend.fix_cube <54_CHAR_URFDLB_STRING>
```

---

## 🎥 Demo

A short demo video demonstrates:
- Scanning a real cube  
- Computing a solution  
- Playing the solution step by step on the 3D cube  

📹 https://www.youtube.com/watch?v=wHzycR4h8b0

---

## 🎯 Motivation

This project was built to explore the intersection of:
-  Computer vision applied to physical objects  
- Constraint-based validation problems  
-  Algorithmic reasoning  
-  Full-stack system integration  

Real-world cube scanning introduces noise, lighting issues, and ambiguity — a major focus of the project was making the system **robust, not just correct**.

---

## 🔮 Possible improvements

 More robust color detection under difficult lighting  
 Faster multi-face scanning  
 Solution move count optimization  
 Exporting solutions in standard cube notation formats  

---

## 👩‍💻 Author

**Nour Jennane**  

GitHub: https://github.com/Nourjennane  

---

🧠✨ Built with curiosity, iteration, and a lot of debugging.
