"""FastAPI entrypoint for TFT Coach (Vercel Python serverless & local dev compatible)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

try:
    from .data_loader import TFTDataStore
    from .recommender import TFTRecommender
except ImportError:
    from api.data_loader import TFTDataStore  # type: ignore
    from api.recommender import TFTRecommender  # type: ignore


class RecommendRequest(BaseModel):
    champions: list[str] = Field(default_factory=list)
    traits: list[str] = Field(default_factory=list)
    items: list[str] = Field(default_factory=list)
    augments: list[str] = Field(default_factory=list)
    emblems: list[str] = Field(default_factory=list)
    playstyle: str = ""
    tier: str = ""
    avoid_unlockables: bool = False
    limit: int = Field(default=20, ge=1, le=60)


class PositionUnitInput(BaseModel):
    name: str
    row: int | None = Field(default=None, ge=0, le=3)
    col: int | None = Field(default=None, ge=0, le=6)
    items: list[str] = Field(default_factory=list)
    role: str | None = None
    star: int | None = None


class PositionRequest(BaseModel):
    units: list[PositionUnitInput] = Field(default_factory=list)
    carry_side: str = "right"
    auto_fill_missing: bool = True


_store = TFTDataStore()
_recommender = TFTRecommender(_store)


def get_store() -> TFTDataStore:
    _store.ensure_fresh_assets()
    return _store


def get_recommender() -> TFTRecommender:
    _store.ensure_fresh_assets()
    return _recommender


app = FastAPI(
    title="TFT Coach Set 19 API",
    version="1.0.0",
    description="OP.GG-grade Set 19 TFT Meta & Custom Flex Recommendation + 4x7 Hex Positioning API",
    redirect_slashes=False,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    store = get_store()
    total_items = len(store.components_raw) + len(store.combined_raw) + len(store.other_items_raw)
    return {
        "ok": True,
        "status": "healthy",
        "patch": store.patch,
        "set": store.set_num,
        "counts": {
            "champions": len(store.champions_raw),
            "traits": len(store.traits_raw),
            "items": total_items,
            "augments": len(store.augments_raw),
            "meta_comps": len(store.meta_comps_raw),
            "challenger_comps": len(store.challenger_comps_raw),
        },
        "assets_manifest_loaded": store.assets_manifest_loaded,
        "asset_base_url": os.environ.get("ASSET_BASE_URL", "").strip(),
    }


@app.get("/api/catalog")
def catalog() -> dict[str, Any]:
    return get_recommender().get_catalog()


@app.post("/api/recommend")
def recommend(req: RecommendRequest) -> dict[str, Any]:
    return get_recommender().recommend(
        champions=req.champions,
        traits=req.traits,
        items=req.items,
        augments=req.augments,
        emblems=req.emblems,
        playstyle=req.playstyle,
        tier=req.tier,
        avoid_unlockables=req.avoid_unlockables,
        limit=req.limit,
    )


@app.get("/api/comps/{comp_id}")
def get_comp(comp_id: str) -> dict[str, Any]:
    comp = get_recommender().get_comp_by_id(comp_id)
    if not comp:
        raise HTTPException(status_code=404, detail=f"Comp '{comp_id}' not found")
    return comp


@app.post("/api/position")
def position(req: PositionRequest) -> dict[str, Any]:
    units_payload = [u.model_dump() for u in req.units]
    return get_recommender().position_board(
        units_payload,
        carry_side=req.carry_side,
        auto_fill_missing=req.auto_fill_missing,
    )


# Mount local assets fallback (/local-assets) if data/assets exists
_web_root = Path(__file__).resolve().parent.parent
_repo_root = _web_root.parent
for _assets_cand in (_repo_root / "data" / "assets", _web_root / "data" / "assets"):
    if _assets_cand.is_dir():
        app.mount("/local-assets", StaticFiles(directory=str(_assets_cand)), name="local_assets")
        break

# Mount static SPA frontend (web/public) for local uvicorn execution
_public_dir = _web_root / "public"
if _public_dir.is_dir():
    app.mount("/", StaticFiles(directory=str(_public_dir), html=True), name="public")
