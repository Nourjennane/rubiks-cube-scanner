# backend/main.py
# FastAPI solve server. Run from the repo root:
#   python -m backend.main
#   (or: uvicorn backend.main:app --port 8000)

from typing import Dict, List, Union

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from backend.cube_validation import is_cube_solvable
from backend.solver import solve_cube

FACE_ORDER = ["U", "R", "F", "D", "L", "B"]

COLOR_TO_FACE = {
    # full color names
    "WHITE": "U",
    "YELLOW": "D",
    "GREEN": "F",
    "BLUE": "B",
    "RED": "R",
    "ORANGE": "L",
    # single-letter colors (R and B coincide with the facelet letters below)
    "W": "U",
    "Y": "D",
    "G": "F",
    "O": "L",
    # facelet letters
    "U": "U",
    "R": "R",
    "F": "F",
    "D": "D",
    "L": "L",
    "B": "B",
}


class SolveRequest(BaseModel):
    # Either a 54-char URFDLB facelet string, or {"U": [9 stickers], "R": [...], ...}
    cube: Union[str, Dict[str, List[str]]]


app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5500",
        "http://127.0.0.1:5500",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def normalize_cube_to_facelets(cube: Union[str, Dict[str, List[str]]]) -> str:
    """Return a 54-char URFDLB facelet string, or raise ValueError."""
    if isinstance(cube, str):
        stickers = list(cube.strip().upper())
        if len(stickers) != 54:
            raise ValueError(f"Cube string must have length 54, got {len(stickers)}.")
    else:
        stickers = []
        for f in FACE_ORDER:
            if f not in cube:
                raise ValueError(f"Missing face '{f}' in cube payload.")
            if len(cube[f]) != 9:
                raise ValueError(f"Face '{f}' must have 9 stickers.")
            stickers.extend(cube[f])

    out = []
    for s in stickers:
        key = str(s).strip().upper()
        if key not in COLOR_TO_FACE:
            raise ValueError(f"Unknown sticker value: {s}")
        out.append(COLOR_TO_FACE[key])

    facelets = "".join(out)

    for ch in "URFDLB":
        n = facelets.count(ch)
        if n != 9:
            raise ValueError(f"Bad counts: {ch} appears {n} times (must be 9).")

    return facelets


@app.post("/solve")
def solve(req: SolveRequest):
    try:
        cube_string = normalize_cube_to_facelets(req.cube)
        is_cube_solvable(cube_string)  # raises ValueError with the reason
        moves = solve_cube(cube_string)
        return {"moves": moves}
    except ValueError as e:
        return JSONResponse(status_code=400, content={"error": str(e)})


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
