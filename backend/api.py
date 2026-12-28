from typing import Any

import os

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import requests

from fetch_timetable import fetch_timetable


class SyncRequest(BaseModel):
    username: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=1, max_length=300)


app = FastAPI(title="Kaya Timetable API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[],
    allow_credentials=False,
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/sync")
def sync_timetable(request: SyncRequest, x_api_key: str | None = Header(default=None)) -> dict[str, Any]:
    configured_key = os.getenv("KAYA_API_KEY")
    if configured_key and x_api_key != configured_key:
        raise HTTPException(status_code=403, detail="Invalid API key.")
    try:
        return fetch_timetable(request.username, request.password, write_file=False)
    except RuntimeError as error:
        raise HTTPException(status_code=401, detail=str(error)) from error
    except requests.exceptions.Timeout as error:
        raise HTTPException(status_code=504, detail="Kaya took too long to respond.") from error
    except requests.exceptions.RequestException as error:
        raise HTTPException(status_code=502, detail="Could not connect to Kaya.") from error
