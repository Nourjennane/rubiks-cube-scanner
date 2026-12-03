# 🧩🤖 Rubik’s Cube Scanner & Solver

An end-to-end **Rubik’s Cube scanner and solver** built using **computer vision**, **algorithmic validation**, and an **interactive 3D web interface**.

This project takes a **real physical Rubik’s Cube**, scans it using a camera, reconstructs its exact state, checks whether the configuration is physically valid, computes a solution, and visualizes the solving process step by step in the browser.

The goal is not just to solve the cube — but to build a **robust, modular, and realistic perception-to-solution pipeline**, handling real-world noise and ambiguity.

---

## 🚀 What this project does

✅ Scans a real Rubik’s Cube using a camera  
🎨 Classifies sticker colors by nearest match to a (calibratable) color palette, with frame-to-frame voting for stability  
🧠 Reconstructs the full cube state from scanned faces  
🔍 Validates physical solvability (edges, corners, parity)  
🧮 Computes a solving sequence (Kociemba two-phase algorithm)  
🧊 Animates the solution on a 3D cube in the browser  

---

## 🏗️ System architecture

The project has **three pieces**.

### 📷 Scanner (Python, command line) — `backend/qbr.py`

- Opens the webcam and detects the 3×3 sticker grid (OpenCV contours)
- Classifies each sticker to the closest palette color (press `c` to calibrate the palette to your cube and lighting)
- Builds the 54-character cube string, solves it with Kociemba, and prints:
  - the **solution**, and
  - the **reversed solution** (the scramble that produces your cube), which you paste into the web UI

### 🧮 Solve API (Python, FastAPI) — `backend/main.py`

- `POST /solve` with `{"cube": "<54-char URFDLB string>"}` (or `{"cube": {"U": [...9], "R": [...], ...}}` with letters or color names)
- Checks the cube is physically valid, then returns `{"moves": [...]}` or a `400` with the reason

### 🌐 Frontend (Web) — `frontend/`

- 🧊 Interactive 3D Rubik’s Cube (Twisty Player)
- 🔀 Random scramble, solved through the API
- 📋 Paste a move sequence (e.g. the scanner’s reversed solution) to see that cube and its solution
- ▶️ Full playback, ⏮️⏭️ step-by-step navigation, restart and reset

---

## 🔁 Processing pipeline

```
Camera input                     (backend/video.py)
    ↓
Sticker color classification     (backend/color_processing.py)
    ↓
Face + cube state reconstruction (backend/video.py, backend/qbr.py)
    ↓
Solution computation (Kociemba)  (backend/qbr.py)
    ↓  copy the printed "reversed solution"
3D visualization                 (frontend/, paste into "Paste move sequence")
```

The web UI's own scrambles go through the API instead:
`frontend → POST /solve → physical validation → Kociemba → frontend`.

---

## 🧰 Tech stack

### Backend
- Python 3  
- OpenCV, NumPy, Pillow  
- `kociemba` (solver), FastAPI + Uvicorn (API), python-i18n (scanner UI text)  
- Custom cube validation logic  

### Frontend
- HTML, CSS, JavaScript  
- Twisty Player from cubing.js (3D cube visualization)  
- cube.js (cube state model)  

Both frontend libraries are loaded from CDNs, so no build step is needed.

---

## 📁 Project structure

```
rubiks-cube-scanner/
├── backend/
│   ├── qbr.py               # Scanner entry point (webcam → cube string → solution)
│   ├── video.py             # Webcam UI, sticker detection, face capture, calibration
│   ├── color_processing.py  # Sticker color averaging + nearest-palette matching
│   ├── constants.py         # Palette, UI sizes, key bindings, error codes
│   ├── config.py            # Runtime settings
│   ├── helpers.py           # Locale helper
│   ├── translations/en.yml  # Scanner UI text
│   ├── main.py              # Solve API entry point (FastAPI)
│   ├── solver.py            # Kociemba wrapper
│   ├── cube_validation.py   # Physical feasibility checks (orientation, parity)
│   └── fix_cube.py          # Standalone tool: search orientations/face rotations for a valid scan
│
├── frontend/
│   ├── index.html           # Web interface
│   ├── app.js               # Frontend logic
│   └── style.css            # Styling
│
├── requirements.txt
└── README.md
```

---

## ▶️ Running the project locally

Install the Python dependencies (from the project root):
```
pip install -r requirements.txt
```

### 📷 Scanner

From the project root:
```
python -m backend.qbr
```

Show each face to the camera and press `SPACE` to capture it (`c` toggles calibrate mode, `ESC` quits).
Scan the four side faces (green, red, blue, orange) with **white on top**, then the white face with **blue on top** and the yellow face with **green on top** (the standard Kociemba face orientation).
If a face is captured rotated, the scanner tries all face rotations before giving up.
When all 6 faces are captured, the solution and the reversed solution are printed.

### 🧮 Solve API

From the project root:
```
python -m backend.main
```

This serves the API on `http://127.0.0.1:8000`.

### 🌐 Frontend

Serve the `frontend/` folder on port **5500** (the API only accepts requests from that origin), e.g.:
```
python -m http.server 5500 -d frontend
```
or VS Code Live Server, then open `http://127.0.0.1:5500`.

Paste the scanner's reversed solution into **Paste move sequence** and press **📦 Solve Pasted Moves**.

### 🛠️ Debugging a bad scan

```
python -m backend.fix_cube <54_CHAR_URFDLB_STRING>
```

This tries all 24 cube orientations and every face rotation, and explains why the scan is invalid if nothing works.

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
 Mobile camera support  
 Solution move count optimization  
 Exporting solutions in standard cube notation formats  

---

## 👩‍💻 Author

**Nour Jennane**  

GitHub: https://github.com/Nourjennane  

---

🧠✨ Built with curiosity, iteration, and a lot of debugging.
