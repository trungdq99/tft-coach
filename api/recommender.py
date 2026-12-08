"""TFT Set 19 Recommendation, Custom Flex Synthesis, and 4x7 Positioning Engine."""

from __future__ import annotations

import hashlib
from typing import Any

try:
    from .data_loader import (
        DEFAULT_SHOP_ODDS,
        TFTDataStore,
        clean_unlock_conditions,
        extract_unlock_level,
        norm_text,
    )
except ImportError:
    from api.data_loader import (  # type: ignore
        DEFAULT_SHOP_ODDS,
        TFTDataStore,
        clean_unlock_conditions,
        extract_unlock_level,
        norm_text,
    )

TIER_SCORE_WEIGHT: dict[str, float] = {
    "OP": 13.0,
    "+": 13.0,
    "S": 11.0,
    "A": 8.0,
    "B": 5.0,
    "C": 2.5,
    "D": 1.0,
    "FLEX": 7.0,
}

PLAYSTYLE_LABELS: dict[str, str] = {
    "reroll1": "Reroll 1 vàng (Lv5)",
    "reroll2": "Reroll 2 vàng (Lv6)",
    "reroll3": "Reroll 3 vàng (Lv7)",
    "fast8": "Lên cấp nhanh 8",
    "fast9": "Lên cấp nhanh 9",
    "flex": "Flex Tùy Biến",
}

STAGES_POWER_CURVE = [
    ("2-1", "Đầu trận", 4),
    ("2-5", "Giữ máu", 5),
    ("3-2", "Sau Lõi 2", 6),
    ("4-1", "Chuyển bài", 7),
    ("4-2", "Roll-down Lv8", 8),
    ("5-1", "Hoàn thiện", 9),
    ("6-1", "Đỉnh sức mạnh", 9),
]


def to_coord(row: int, col: int) -> str:
    """Convert 0-based (row, col) to TFT Coach H1-C1..H4-C7 label."""
    return f"H{row + 1}-C{col + 1}"


def hex_neighbors(row: int, col: int) -> list[tuple[int, int]]:
    """Return immediate adjacent cells on TFT's 4x7 staggered hex grid (odd rows shifted right)."""
    candidates: list[tuple[int, int]] = [(row, col - 1), (row, col + 1)]
    for nr in (row - 1, row + 1):
        if row % 2 == 0:
            candidates.extend([(nr, col - 1), (nr, col)])
        else:
            candidates.extend([(nr, col), (nr, col + 1)])
    return [(r, c) for r, c in candidates if 0 <= r < 4 and 0 <= c < 7]


def _normalize_comp_type(comp: dict[str, Any]) -> str:
    ct = norm_text(comp.get("comp_type") or "")
    if ct in ("reroll1", "reroll2", "reroll3", "fast8", "fast9"):
        return ct
    if comp.get("is_reroll"):
        return "reroll2"
    sl = comp.get("strategy_level") or 8
    return "fast9" if sl >= 9 else "fast8"


def _matches_playstyle_filter(comp_type: str, filter_val: str) -> bool:
    fv = norm_text(filter_val)
    if not fv:
        return True
    if fv == "reroll":
        return comp_type.startswith("reroll")
    return comp_type == fv


def _normalize_tier(tier_raw: Any) -> str:
    t = str(tier_raw or "B").strip().upper()
    if t == "+":
        return "OP"
    return t or "B"


def _matches_tier_filter(comp_tier: str, is_custom_flex: bool, filter_val: str) -> bool:
    fv = str(filter_val or "").strip().upper()
    if not fv:
        return True
    if fv == "FLEX":
        return is_custom_flex
    if fv == "S":
        return comp_tier in ("S", "OP")
    return comp_tier == fv


class TFTRecommender:
    """Recommendation engine, Tier-2 Custom Flex synthesizer, and Set 19 board positioner."""

    def __init__(self, store: TFTDataStore) -> None:
        self.store = store
        self._meta_comps_norm: list[dict[str, Any]] = []
        self._challenger_comps_norm: list[dict[str, Any]] = []
        self._comp_by_id: dict[str, dict[str, Any]] = {}
        self._flex_cache: dict[str, dict[str, Any]] = {}
        self._build_comp_indexes()

    def _build_comp_indexes(self) -> None:
        self._meta_comps_norm = []
        self._challenger_comps_norm = []
        self._comp_by_id = {}

        for raw in self.store.meta_comps_raw:
            normed = self._normalize_meta_comp(raw)
            self._meta_comps_norm.append(normed)
            self._comp_by_id[normed["id"]] = normed

        for raw in self.store.challenger_comps_raw:
            normed = self._normalize_challenger_comp(raw)
            self._challenger_comps_norm.append(normed)
            self._comp_by_id[normed["id"]] = normed

    def _normalize_meta_comp(self, raw: dict[str, Any]) -> dict[str, Any]:
        cid = str(raw.get("id") or "")
        comp_type = _normalize_comp_type(raw)
        return {
            "id": cid,
            "name": str(raw.get("name") or "Đội hình Meta"),
            "tier": _normalize_tier(raw.get("tier")),
            "is_custom_flex": False,
            "source_type": "meta",
            "playstyle": str(raw.get("playstyle") or PLAYSTYLE_LABELS.get(comp_type, "Lên cấp nhanh 8")),
            "comp_type": comp_type,
            "difficulty": str(raw.get("difficulty") or "Bình thường"),
            "damage_profile": str(raw.get("damage_profile") or "Mixed"),
            "cost": int(raw.get("cost") or 0),
            "team_code": str(raw.get("team_code") or ""),
            "is_reroll": bool(raw.get("is_reroll")),
            "strategy_level": int(raw.get("strategy_level") or 8),
            "target_level": int(raw.get("target_level") or 8),
            "stats": dict(raw.get("stats") or {}),
            "traits": list(raw.get("traits") or []),
            "units": list(raw.get("units") or []),
            "early_board": raw.get("early_board"),
            "mid_board": raw.get("mid_board"),
            "final_positioning": list(raw.get("final_positioning") or []),
            "summons": list(raw.get("summons") or []),
            "level_progression": list(raw.get("level_progression") or []),
            "flex_units": list(raw.get("flex_units") or []),
            "item_holders": raw.get("item_holders") or {},
            "cap_out_units": list(raw.get("cap_out_units") or []),
            "unlock_requirements": list(raw.get("unlock_requirements") or []),
            "pivot_options": list(raw.get("pivot_options") or []),
            "effects": list(raw.get("effects") or []),
            "augment_guidance": dict(raw.get("augment_guidance") or {}),
            "_raw": raw,
        }

    def _synthesize_board_for_challenger(self, raw: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Build an 8-unit board & trait list for challenger comps that lack a scraped guide.board."""
        guide = raw.get("guide") or {}
        board = guide.get("board") or []
        if board:
            units = []
            for idx, u in enumerate(board):
                ch = self.store.find_champion(u.get("name"))
                role = "carry" if u.get("is_carry") else self.store.get_role(u.get("name", ""))
                units.append({
                    "key": ch["key"] if ch else "",
                    "name": ch["name"] if ch else u.get("name", ""),
                    "cost": int(u.get("cost") or (ch["cost"] if ch else 3)),
                    "star": int(u.get("star") or 2),
                    "is_core": idx < 3 or bool(u.get("is_carry")),
                    "priority": 1 if u.get("is_carry") else (2 if role == "tank" else None),
                    "role": "carry" if u.get("is_carry") else ("tank" if role == "tank" else "other"),
                    "items": list(u.get("items") or []),
                    "row": u.get("row"),
                    "col": u.get("col"),
                })
            return units, list(guide.get("active_traits") or [])

        headline = str(raw.get("headline_champion") or "")
        head_traits = list(raw.get("headline_traits") or [])
        core_items = list(raw.get("core_items") or [])
        ch_head = self.store.find_champion(headline)

        # Try borrowing structural synergy from closest meta comp featuring headline_champion
        best_meta: dict[str, Any] | None = None
        best_overlap = -1
        hn = norm_text(headline)
        ht_norms = {norm_text(t) for t in head_traits}
        for mc in self.store.meta_comps_raw:
            u_norms = {norm_text(u.get("name")) for u in mc.get("units") or []}
            if hn not in u_norms:
                continue
            t_norms = {norm_text(t.get("name_vi")) for t in mc.get("traits") or []}
            score = len(ht_norms & t_norms) * 3 + (1 if any(norm_text(u.get("name")) == hn and u.get("is_core") for u in mc.get("units") or []) else 0)
            if score > best_overlap:
                best_overlap = score
                best_meta = mc

        if best_meta:
            units = [dict(u) for u in best_meta.get("units") or []]
            # Put core_items onto headline carry if missing
            for u in units:
                if norm_text(u.get("name")) == hn and not u.get("items"):
                    u["items"] = core_items[:3]
                    u["is_core"] = True
            return units, list(best_meta.get("traits") or [])

        # Fallback: synthesize around headline champion + traits
        seed_champs = [ch_head["name"]] if ch_head else []
        board_objs, trait_counts = self._assemble_flex_board(
            seed_champs=seed_champs,
            seed_traits=head_traits,
            target_size=8,
        )
        units = []
        for idx, ch in enumerate(board_objs):
            role_raw = self.store.get_role(ch["name"])
            is_head = norm_text(ch["name"]) == hn
            role = "carry" if is_head or role_raw in ("ad_carry", "ap_carry", "carry") else ("tank" if role_raw == "tank" else "other")
            itms = core_items[:3] if is_head else ((ch.get("stats") or {}).get("recommended_items_vi") or [])[:3]
            units.append({
                "key": ch["key"],
                "name": ch["name"],
                "cost": ch["cost"],
                "star": 3 if (raw.get("is_reroll") and ch["cost"] <= 3 and is_head) else 2,
                "is_core": is_head or idx < 2,
                "priority": 1 if is_head else (2 if role == "tank" else None),
                "role": role,
                "items": itms,
            })
        traits = self._format_active_traits(trait_counts)
        return units, traits

    def _normalize_challenger_comp(self, raw: dict[str, Any]) -> dict[str, Any]:
        cid = f"challenger_{raw.get('id')}"
        guide = raw.get("guide") or {}
        is_reroll = bool(raw.get("is_reroll"))
        cost_focus = guide.get("cost_focus") or []
        if is_reroll:
            comp_type = "reroll2"
            playstyle = "Reroll giữ máu (Challenger)"
            strat_lv, target_lv = 6, 8
        elif 5 in cost_focus or int(raw.get("headline_cost") or 4) >= 5:
            comp_type = "fast9"
            playstyle = "Lên cấp nhanh 9"
            strat_lv, target_lv = 9, 9
        else:
            comp_type = "fast8"
            playstyle = "Lên cấp nhanh 8"
            strat_lv, target_lv = 8, 9

        units, traits = self._synthesize_board_for_challenger(raw)
        tier = _normalize_tier(raw.get("tier"))
        tier_base_avg = {"OP": 3.75, "S": 4.02, "A": 4.22, "B": 4.41, "C": 4.62}.get(tier, 4.35)
        tier_top4 = {"OP": 64.5, "S": 58.2, "A": 54.0, "B": 50.1, "C": 46.5}.get(tier, 52.0)
        tier_win = {"OP": 18.4, "S": 14.2, "A": 12.1, "B": 10.2, "C": 8.4}.get(tier, 11.0)

        board_raw = guide.get("board") or []
        final_pos = []
        if board_raw:
            for u in board_raw:
                if u.get("row") is not None and u.get("col") is not None:
                    final_pos.append({
                        "name": u.get("name"),
                        "cost": u.get("cost", 3),
                        "star": u.get("star", 2),
                        "role": "carry" if u.get("is_carry") else self.store.get_role(u.get("name", "")),
                        "row": int(u["row"]),
                        "col": int(u["col"]),
                        "items": list(u.get("items") or []),
                    })

        return {
            "id": cid,
            "name": f"{raw.get('title', 'Challenger Comp')}",
            "tier": tier,
            "is_custom_flex": False,
            "source_type": "challenger",
            "playstyle": playstyle,
            "comp_type": comp_type,
            "difficulty": "Cao" if comp_type == "fast9" else "Bình thường",
            "damage_profile": str(raw.get("damage_type") or "Mixed"),
            "cost": sum(int(u.get("cost") or 0) * (3 if u.get("star") == 2 else 1) for u in units),
            "team_code": "",
            "is_reroll": is_reroll,
            "strategy_level": strat_lv,
            "target_level": target_lv,
            "stats": {
                "avg_placement": tier_base_avg,
                "win_rate": tier_win,
                "top4_rate": tier_top4,
                "pick_rate_lobby": 4.5 if raw.get("op_mark") else 2.8,
                "games": 12500 if guide.get("summary") else 6400,
            },
            "traits": traits,
            "units": units,
            "early_board": None,
            "mid_board": None,
            "final_positioning": final_pos,
            "summons": [],
            "level_progression": [],
            "flex_units": [],
            "item_holders": {},
            "cap_out_units": [],
            "unlock_requirements": [],
            "pivot_options": [],
            "effects": [],
            "augment_guidance": {
                "priority_order": list(guide.get("augment_priority") or ["Trang bị", "Kinh tế", "Giao tranh"]),
                "trait_emblem_augments": [],
                "recommended_augments": [],
                "note": str(guide.get("augment_guide") or ""),
            },
            "_challenger_raw": raw,
        }

    def _unlock_fields(self, key: str | None = None, name: str | None = None) -> dict[str, Any]:
        ul = self.store.get_unlock_info(key=key, name=name)
        return {
            "is_unlockable": ul["is_unlockable"],
            "unlock_level": ul["unlock_level"],
            "unlock_conditions": ul["unlock_conditions"],
        }

    # ------------------------------------------------------------------
    # Catalog
    # ------------------------------------------------------------------
    def get_catalog(self) -> dict[str, Any]:
        champions = []
        for ch in sorted(self.store.champions_raw, key=lambda c: (int(c.get("cost") or 0), str(c.get("name") or ""))):
            name = str(ch.get("name") or "")
            traits = list(ch.get("traits") or [])
            stats = dict(ch.get("stats") or {})
            rec_items = list(stats.get("recommended_items_vi") or [])
            ul = self.store.get_unlock_info(key=ch.get("key"), name=name)
            champions.append({
                "key": ch.get("key", ""),
                "name": name,
                "cost": int(ch.get("cost") or 1),
                "traits": traits,
                "role": self.store.get_role(name),
                "tier": str(ch.get("tier") or "B"),
                "is_unlockable": ul["is_unlockable"],
                "unlock_level": ul["unlock_level"],
                "unlock_conditions": ul["unlock_conditions"],
                "stats": {
                    "avg_placement": stats.get("avg_placement"),
                    "top4_rate": stats.get("top4_rate"),
                    "win_rate": stats.get("win_rate"),
                    "games": stats.get("games"),
                },
                "recommended_items": rec_items,
                "image_url": self.store.resolve_image_url("champions", ch.get("key"), name, ch),
                "search_text": norm_text(f"{name} {' '.join(traits)} {ch.get('key', '')}"),
            })

        traits = []
        for tr in sorted(self.store.traits_raw, key=lambda t: str(t.get("name_vi") or "")):
            name_vi = str(tr.get("name_vi") or "")
            raw_bp = tr.get("breakpoints") or []
            bp_norm = []
            for b in raw_bp:
                if isinstance(b, dict):
                    bp_norm.append({
                        "count": int(b.get("count") or 1),
                        "description": str(b.get("description") or ""),
                        "style": int(b.get("style") or 1),
                    })
                elif isinstance(b, (int, float)):
                    bp_norm.append({"count": int(b), "description": "", "style": 1})
            bp_norm.sort(key=lambda x: x["count"])
            if not bp_norm and tr.get("stats"):
                bp_norm = [{"count": int(s.get("count") or 1), "description": "", "style": 3} for s in tr["stats"][:1]]
            champs = list(tr.get("champions") or [])
            traits.append({
                "key": tr.get("key", ""),
                "name": name_vi,
                "name_vi": name_vi,
                "category": str(tr.get("category") or "origin"),
                "description": str(tr.get("description") or ""),
                "breakpoints": bp_norm,
                "champions": champs,
                "image_url": self.store.resolve_image_url("traits", tr.get("key"), name_vi, tr),
                "search_text": norm_text(f"{name_vi} {tr.get('key', '')} {' '.join(champs)}"),
            })

        def _fmt_item(it: dict[str, Any]) -> dict[str, Any]:
            nv = str(it.get("name_vi") or "")
            tr_vi = it.get("affected_trait_vi") or ""
            return {
                "key": it.get("key", ""),
                "name": nv,
                "name_vi": nv,
                "category": str(it.get("category") or ""),
                "tier": str(it.get("tier") or ""),
                "components": list(it.get("components") or []),
                "affected_trait_vi": it.get("affected_trait_vi"),
                "stat_description": str(it.get("stat_description") or ""),
                "description": str(it.get("description") or ""),
                "image_url": self.store.resolve_image_url("items", it.get("key"), nv, it),
                "search_text": norm_text(f"{nv} {tr_vi} {it.get('category', '')} {it.get('key', '')}"),
            }

        items_grouped: dict[str, list[dict[str, Any]]] = {
            "components": [_fmt_item(x) for x in self.store.components_raw],
            "combined": [_fmt_item(x) for x in self.store.combined_raw],
            "emblems": [],
            "other": [],
        }
        for it in self.store.other_items_raw:
            formatted = _fmt_item(it)
            if formatted["category"] == "emblem":
                items_grouped["emblems"].append(formatted)
            else:
                items_grouped["other"].append(formatted)

        recipes = []
        for rec in self.store.recipes_raw:
            rv = str(rec.get("result_vi") or "")
            rk = str(rec.get("result_key") or "")
            recipes.append({
                "component_a_key": rec.get("component_a_key", ""),
                "component_b_key": rec.get("component_b_key", ""),
                "component_a_vi": rec.get("component_a_vi", ""),
                "component_b_vi": rec.get("component_b_vi", ""),
                "result_key": rk,
                "result_vi": rv,
                "category": rec.get("category", "core"),
                "tier": rec.get("tier", ""),
                "image_url": self.store.resolve_image_url("items", rk, rv),
            })

        augments = []
        for aug in self.store.augments_raw:
            nv = str(aug.get("name_vi") or "")
            augments.append({
                "key": aug.get("key", ""),
                "name": nv,
                "name_vi": nv,
                "tier": str(aug.get("tier") or "silver"),
                "op_tier": str(aug.get("op_tier") or "B"),
                "description": str(aug.get("description") or ""),
                "image_url": self.store.resolve_image_url("augments", aug.get("key"), nv, aug),
                "search_text": norm_text(f"{nv} {aug.get('tier', '')} {aug.get('op_tier', '')} {aug.get('key', '')}"),
            })

        return {
            "patch": self.store.patch,
            "set": self.store.set_num,
            "champions": champions,
            "traits": traits,
            "items": items_grouped,
            "recipes": recipes,
            "augments": augments,
            "playstyles": [
                {"value": "", "label": "Tất cả lối chơi"},
                {"value": "reroll", "label": "Reroll"},
                {"value": "fast8", "label": "Fast 8"},
                {"value": "fast9", "label": "Fast 9"},
            ],
            "tiers": [
                {"value": "", "label": "Tất cả bậc"},
                {"value": "S", "label": "Bậc S / OP"},
                {"value": "A", "label": "Bậc A"},
                {"value": "B", "label": "Bậc B"},
                {"value": "C", "label": "Bậc C"},
                {"value": "D", "label": "Bậc D"},
                {"value": "FLEX", "label": "Flex Tự Ghép"},
            ],
        }

    # ------------------------------------------------------------------
    # Set 19 Positioning & Live Rule Evaluation
    # ------------------------------------------------------------------
    def _build_item_icons(self, item_names: list[str]) -> list[dict[str, str]]:
        out = []
        for nm in item_names:
            it = self.store.find_item(nm)
            disp = str(it.get("name_vi") if it else nm)
            key = str(it.get("key") if it else "")
            out.append({
                "name": disp,
                "image_url": self.store.resolve_image_url("items", key, disp, it),
            })
        return out

    def _evaluate_board_rules(self, placements: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
        """Evaluate live Set 19 hex positioning rules across current placements."""
        warnings: list[dict[str, Any]] = []
        tips: list[dict[str, Any]] = []

        pos_map: dict[tuple[int, int], list[dict[str, Any]]] = {}
        trait_counts: dict[str, int] = {}
        seen_names: set[str] = set()

        for p in placements:
            rc = (p["row"], p["col"])
            pos_map.setdefault(rc, []).append(p)
            ch = self.store.find_champion(p["name"])
            if ch and norm_text(ch["name"]) not in seen_names:
                seen_names.add(norm_text(ch["name"]))
                for tr in ch.get("traits") or []:
                    trait_counts[tr] = trait_counts.get(tr, 0) + 1

        # 0. Cell overlap check
        for (r, c), group in pos_map.items():
            if len(group) > 1:
                names = ", ".join(u["name"] for u in group)
                warnings.append({
                    "code": "cell_collision",
                    "severity": "warning",
                    "trait": "",
                    "unit": names,
                    "coord": to_coord(r, c),
                    "message_vi": f"Ô {to_coord(r, c)} đang bị trùng vị trí: {names}. Hãy tách sang ô trống!",
                })

        # 1. Emo (Amumu isolation)
        amumu_p = next((p for p in placements if norm_text(p["name"]) == "amumu"), None)
        if amumu_p:
            adj_units: list[dict[str, Any]] = []
            for nr, nc in hex_neighbors(amumu_p["row"], amumu_p["col"]):
                adj_units.extend(pos_map.get((nr, nc), []))
            if adj_units:
                adj_str = ", ".join(f"{u['name']} ({u['coord']})" for u in adj_units)
                warnings.append({
                    "code": "emo_adjacency",
                    "severity": "warning",
                    "trait": "Emo",
                    "unit": "Amumu",
                    "coord": amumu_p["coord"],
                    "message_vi": f"Amumu ({amumu_p['coord']}) đang đứng kề đồng minh {adj_str} — tách cô lập để kích nội tại Emo (+25/40/55 Giáp & Kháng Phép)!",
                })
            else:
                tips.append({
                    "trait": "Emo",
                    "severity": "ok",
                    "status": "ok",
                    "rule_vi": "Amumu đứng cô lập hoàn hảo — kích hoạt nội tại Emo (+Giáp & Kháng Phép).",
                    "message_vi": f"Amumu tại {amumu_p['coord']} không có đồng minh kề cạnh (Đạt chuẩn Emo).",
                })

        # 2. Biên Đạo (Row 0-1 Shield, Row 2-3 Damage Amp)
        bien_dao_units = [
            p for p in placements
            if any(norm_text(t) == "bien dao" for t in ((self.store.find_champion(p["name"]) or {}).get("traits") or []))
        ]
        if bien_dao_units or trait_counts.get("Biên Đạo", 0) >= 2:
            bd_bad = []
            for p in bien_dao_units:
                is_melee = self.store.is_melee(p["name"])
                if not is_melee and p["row"] <= 1:
                    bd_bad.append(f"{p['name']} ({p['coord']} nên lùi H3–H4 nhận Khuếch Đại Sát Thương x2)")
                elif is_melee and p["row"] >= 2:
                    bd_bad.append(f"{p['name']} ({p['coord']} nên lên H1–H2 nhận Lá Chắn)")
            if bd_bad:
                warnings.append({
                    "code": "choreographer_row",
                    "severity": "warning",
                    "trait": "Biên Đạo",
                    "unit": bien_dao_units[0]["name"],
                    "coord": bien_dao_units[0]["coord"],
                    "message_vi": f"Biên Đạo sai hàng: {'; '.join(bd_bad)}.",
                })
            else:
                tips.append({
                    "trait": "Biên Đạo",
                    "severity": "ok",
                    "status": "ok",
                    "rule_vi": "H1–H2 nhận Lá Chắn; H3–H4 nhận Khuếch Đại Sát Thương (tướng Biên Đạo nhận gấp đôi).",
                    "message_vi": "Đội hình Biên Đạo đang đứng đúng hàng (Tank/Đấu sĩ ở H1–H2, Carry tay dài ở H3–H4).",
                })

        # 3. Tango (Twisted Fate closest neighbor)
        tf_p = next((p for p in placements if norm_text(p["name"]) == "twisted fate"), None)
        if tf_p:
            carry_p = next((p for p in placements if p.get("is_primary_carry") and norm_text(p["name"]) != "twisted fate"), None)
            if not carry_p:
                carry_p = next(
                    (p for p in placements if not self.store.is_melee(p["name"]) and norm_text(p["name"]) != "twisted fate"),
                    None,
                )
            if carry_p:
                tf_nbrs = set(hex_neighbors(tf_p["row"], tf_p["col"]))
                if (carry_p["row"], carry_p["col"]) not in tf_nbrs:
                    warnings.append({
                        "code": "tango_adjacency",
                        "severity": "warning",
                        "trait": "Tango",
                        "unit": "Twisted Fate",
                        "coord": tf_p["coord"],
                        "message_vi": f"Twisted Fate ({tf_p['coord']}) chưa đứng kề Carry chính {carry_p['name']} ({carry_p['coord']}) để nối Tango (+15% Tốc Đánh)!",
                    })
                else:
                    tips.append({
                        "trait": "Tango",
                        "severity": "ok",
                        "status": "ok",
                        "rule_vi": "Twisted Fate chọn đồng minh gần nhất làm Bạn Nhảy Tango (+15% Tốc Đánh).",
                        "message_vi": f"Twisted Fate ({tf_p['coord']}) đang kề cạnh {carry_p['name']} ({carry_p['coord']}) — kích Tango chuẩn!",
                    })

        # 4. Quản Lý (Spotlight hex)
        if any(norm_text(t) == "quan ly" for t in trait_counts):
            tips.append({
                "trait": "Quản Lý",
                "severity": "tip",
                "status": "tip",
                "rule_vi": "Ô hào quang Quản Lý: đặt Carry chính lên ô phát sáng nếu ở hàng H3–H4, hoặc Tank chính nếu ô ở hàng H1–H2.",
                "message_vi": "Quản Lý đang kích hoạt — ưu tiên đặt chủ lực vào ô hào quang phát sáng trên sân.",
            })

        # 5. Ân Phong (Janna tornado column)
        janna_p = next((p for p in placements if norm_text(p["name"]) == "janna"), None)
        if janna_p:
            tips.append({
                "trait": "Ân Phong",
                "severity": "tip",
                "status": "tip",
                "rule_vi": "Janna phóng lốc thẳng theo cột đang đứng — căn cùng cột Carry hoặc Tank chính của đối thủ.",
                "message_vi": f"Janna đang tại {janna_p['coord']} — lốc Ân Phong sẽ quét thẳng cột C{janna_p['col'] + 1}.",
            })

        # 6. Nhóm Nhạc Nam (Rakan clone)
        if any(norm_text(p["name"]) == "rakan" for p in placements):
            tips.append({
                "trait": "Nhóm Nhạc Nam",
                "severity": "tip",
                "status": "tip",
                "rule_vi": "Rakan tạo phân thân sao chép trang bị hoàn chỉnh — dùng phân thân chắn góc hoặc chia sát thương AoE.",
                "message_vi": "Nhóm Nhạc Nam (Rakan): đặt phân thân ở góc đối diện Carry hoặc giữa tuyến đầu hút chiêu.",
            })

        # 7. Pop Bãi Biển (Nhạc Cụ)
        if any(norm_text(t) == "pop bai bien" for t in trait_counts):
            tips.append({
                "trait": "Pop Bãi Biển",
                "severity": "tip",
                "status": "tip",
                "rule_vi": "Đặt Nhạc Cụ kề cạnh Carry chính và Tank chính để hồi máu + cộng Tốc Đánh & Năng Lượng.",
                "message_vi": "Pop Bãi Biển: đặt Nhạc Cụ sát góc Carry (H4) hoặc cạnh Tank chính (H1).",
            })

        # 8. Baron Nashor 2-slot rule
        baron_p = next((p for p in placements if norm_text(p["name"]) == "baron nashor"), None)
        if baron_p:
            if baron_p["row"] >= 2:
                warnings.append({
                    "code": "baron_position",
                    "severity": "warning",
                    "trait": "Quái Vật Solo",
                    "unit": "Baron Nashor",
                    "coord": baron_p["coord"],
                    "message_vi": f"Baron Nashor chiếm 2 ô đội hình & miễn khống chế — nên đặt lên H1-C4 (hiện tại ở {baron_p['coord']}).",
                })
            else:
                tips.append({
                    "trait": "Quái Vật Solo",
                    "severity": "tip",
                    "status": "ok",
                    "rule_vi": "Baron Nashor chiếm 2 slot đội hình và không thể bị cản phá — đặt H1-C4 tung chiêu sớm nhất.",
                    "message_vi": f"Baron Nashor (2 slot) tại {baron_p['coord']} sẵn sàng càn tuyến trước.",
                })

        # 9. General role vs row safety warnings
        for p in placements:
            role = self.store.get_role(p["name"])
            is_melee = self.store.is_melee(p["name"])
            if not is_melee and role in ("carry", "ad_carry", "ap_carry") and p["row"] == 0:
                warnings.append({
                    "code": "ranged_frontline",
                    "severity": "warning",
                    "trait": "",
                    "unit": p["name"],
                    "coord": p["coord"],
                    "message_vi": f"Carry tay dài {p['name']} đang đứng tuyến đầu {p['coord']} — kéo xuống hàng H4 để tránh bốc hơi đầu giao tranh!",
                })
            elif role == "tank" and p["row"] == 3 and not p.get("is_bait"):
                warnings.append({
                    "code": "tank_backline",
                    "severity": "warning",
                    "trait": "",
                    "unit": p["name"],
                    "coord": p["coord"],
                    "message_vi": f"Tank {p['name']} đang đứng tuyến sau {p['coord']} — đẩy lên H1–H2 để che chắn cho chủ lực!",
                })

        active_traits = [
            {"name_vi": k, "count": v}
            for k, v in sorted(trait_counts.items(), key=lambda kv: (-kv[1], kv[0]))
        ]
        return placements, warnings, tips, active_traits  # type: ignore[return-value]

    def position_board(
        self,
        units: list[dict[str, Any]],
        *,
        carry_side: str = "right",
        auto_fill_missing: bool = True,
        primary_carry_name: str | None = None,
        primary_tank_name: str | None = None,
        three_star_names: set[str] | None = None,
    ) -> dict[str, Any]:
        """Place units on 4x7 hex grid (H1-C1..H4-C7) preserving user-specified coords and validating Set 19 rules."""
        side = "left" if str(carry_side).lower() == "left" else "right"
        t3_norms = three_star_names or set()

        resolved: list[dict[str, Any]] = []
        for idx, raw_u in enumerate(units):
            nm = str(raw_u.get("name") or "").strip()
            if not nm:
                continue
            ch = self.store.find_champion(nm)
            disp_name = str(ch["name"]) if ch else nm
            cost = int(raw_u.get("cost") or (ch["cost"] if ch else 3))
            star = int(raw_u.get("star") or (3 if norm_text(disp_name) in t3_norms else 2))
            role = str(raw_u.get("role") or self.store.get_role(disp_name))
            items = list(raw_u.get("items") or [])
            row_val = raw_u.get("row")
            col_val = raw_u.get("col")
            has_coords = (
                row_val is not None
                and col_val is not None
                and 0 <= int(row_val) <= 3
                and 0 <= int(col_val) <= 6
            )
            resolved.append({
                "idx": idx,
                "key": str(ch["key"]) if ch else str(raw_u.get("key") or ""),
                "name": disp_name,
                "cost": cost,
                "star": star,
                "role": role,
                "items": items,
                "row": int(row_val) if has_coords else None,
                "col": int(col_val) if has_coords else None,
                "reason": str(raw_u.get("reason") or ""),
            })

        # Determine primary carry & tank
        pc_norm = norm_text(primary_carry_name) if primary_carry_name else ""
        pt_norm = norm_text(primary_tank_name) if primary_tank_name else ""

        if not pc_norm:
            carries_cand = [
                u for u in resolved
                if u["role"] in ("carry", "ad_carry", "ap_carry", "main_carry")
                or (not self.store.is_melee(u["name"]) and u["items"])
            ]
            if not carries_cand:
                carries_cand = [u for u in resolved if not self.store.is_melee(u["name"])] or resolved
            if carries_cand:
                carries_cand.sort(key=lambda u: (len(u["items"]), u["cost"], u["star"]), reverse=True)
                pc_norm = norm_text(carries_cand[0]["name"])

        if not pt_norm:
            tank_cands = [
                u for u in resolved
                if u["role"] in ("tank", "main_tank", "frontline") or self.store.is_melee(u["name"])
            ]
            if tank_cands:
                tank_cands.sort(key=lambda u: (1 if u["role"] in ("tank", "main_tank") else 0, len(u["items"]), u["cost"]), reverse=True)
                pt_norm = norm_text(tank_cands[0]["name"])

        occupied: set[tuple[int, int]] = set()
        emo_reserved: set[tuple[int, int]] = set()
        placements: list[dict[str, Any]] = []

        # First register units that already have explicit coords
        fixed_units = [u for u in resolved if u["row"] is not None and u["col"] is not None]
        pending_units = [u for u in resolved if u["row"] is None or u["col"] is None]

        for u in fixed_units:
            r, c = int(u["row"]), int(u["col"])
            occupied.add((r, c))
            if norm_text(u["name"]) == "amumu":
                for nr, nc in hex_neighbors(r, c):
                    emo_reserved.add((nr, nc))
            un = norm_text(u["name"])
            placements.append({
                "name": u["name"],
                "key": u["key"],
                "cost": u["cost"],
                "star": u["star"],
                "row": r,
                "col": c,
                "coord": to_coord(r, c),
                "role": u["role"],
                "is_primary_carry": un == pc_norm,
                "is_primary_tank": un == pt_norm,
                "target_3star": un in t3_norms or u["star"] == 3,
                "items": u["items"],
                "item_icons": self._build_item_icons(u["items"]),
                "image_url": self.store.resolve_image_url("champions", u["key"], u["name"]),
                "reason": u["reason"] or f"Vị trí tùy chỉnh tại {to_coord(r, c)}.",
                **self._unlock_fields(key=u["key"], name=u["name"]),
            })

        if auto_fill_missing and pending_units:
            def _pick_cell(preferred: list[tuple[int, int]], is_melee_u: bool) -> tuple[int, int]:
                non_emo = [rc for rc in preferred if rc not in occupied and rc not in emo_reserved]
                if non_emo:
                    return non_emo[0]
                any_pref = [rc for rc in preferred if rc not in occupied]
                if any_pref:
                    return any_pref[0]
                row_order = range(4) if is_melee_u else range(3, -1, -1)
                fallback = [(r, c) for r in row_order for c in range(7) if (r, c) not in occupied]
                non_emo_fb = [rc for rc in fallback if rc not in emo_reserved]
                if non_emo_fb:
                    return non_emo_fb[0]
                return fallback[0] if fallback else (0, 0)

            def _add_placed(u: dict[str, Any], rc: tuple[int, int], role_lbl: str, reason: str) -> None:
                r, c = rc
                occupied.add((r, c))
                un = norm_text(u["name"])
                placements.append({
                    "name": u["name"],
                    "key": u["key"],
                    "cost": u["cost"],
                    "star": u["star"],
                    "row": r,
                    "col": c,
                    "coord": to_coord(r, c),
                    "role": role_lbl,
                    "is_primary_carry": un == pc_norm,
                    "is_primary_tank": un == pt_norm,
                    "target_3star": un in t3_norms or u["star"] == 3,
                    "items": u["items"],
                    "item_icons": self._build_item_icons(u["items"]),
                    "image_url": self.store.resolve_image_url("champions", u["key"], u["name"]),
                    "reason": reason,
                    **self._unlock_fields(key=u["key"], name=u["name"]),
                })

            # Partition pending units
            tanks = [u for u in pending_units if self.store.get_role(u["name"]) == "tank" or u["role"] in ("tank", "main_tank")]
            fighters = [u for u in pending_units if u not in tanks and self.store.is_melee(u["name"])]
            carries = [
                u for u in pending_units
                if u not in tanks and u not in fighters
                and (u["role"] in ("carry", "ad_carry", "ap_carry", "main_carry", "sub_carry") or norm_text(u["name"]) == pc_norm)
            ]
            utilities = [u for u in pending_units if u not in tanks and u not in fighters and u not in carries]

            # Amumu first if present
            amumus = [t for t in tanks if norm_text(t["name"]) == "amumu"]
            other_tanks = [t for t in tanks if norm_text(t["name"]) != "amumu"]
            if amumus:
                am = amumus[0]
                am_slots = [(0, 6), (0, 0), (0, 5), (0, 1)] if (other_tanks or fighters) else [(0, 3), (0, 6), (0, 0)]
                rc = _pick_cell(am_slots, True)
                for nr, nc in hex_neighbors(rc[0], rc[1]):
                    emo_reserved.add((nr, nc))
                _add_placed(am, rc, "main_tank" if not other_tanks else "frontline", "Amumu đứng cô lập kích nội tại Emo (+Giáp/Kháng Phép).")

            tank_slots = [(0, 3), (0, 2), (0, 4), (0, 1), (0, 5), (0, 0), (0, 6), (1, 3)]
            for idx, t in enumerate(sorted(other_tanks, key=lambda x: (-1 if norm_text(x["name"]) == pt_norm else 0, -x["cost"]))):
                rc = _pick_cell(tank_slots, True)
                is_main = norm_text(t["name"]) == pt_norm or (idx == 0 and not amumus)
                reason = "Baron Nashor (2 ô) tuyến đầu trung tâm." if norm_text(t["name"]) == "baron nashor" else (
                    "Tank chính hàng H1 giữa sân hút sát thương cho Thú Tượng." if is_main else "Tuyến đầu hàng H1 che sườn bảo vệ Carry."
                )
                _add_placed(t, rc, "main_tank" if is_main else "frontline", reason)

            fighter_slots = (
                [(1, 5), (1, 1), (0, 6), (0, 0), (1, 4), (1, 2), (0, 5), (0, 1)]
                if side == "right"
                else [(1, 1), (1, 5), (0, 0), (0, 6), (1, 2), (1, 4), (0, 1), (0, 5)]
            )
            for f in sorted(fighters, key=lambda x: -x["cost"]):
                rc = _pick_cell(fighter_slots, True)
                _add_placed(f, rc, "fighter", "Đấu sĩ hàng H2 hoặc sườn H1 lao vào nhịp 2 sau khi Tank nhận aggro.")

            carry_slots = (
                [(3, 6), (3, 0), (3, 4), (3, 2), (3, 5), (3, 1), (3, 3)]
                if side == "right"
                else [(3, 0), (3, 6), (3, 2), (3, 4), (3, 1), (3, 5), (3, 3)]
            )
            carries_sorted = sorted(carries, key=lambda x: (1 if norm_text(x["name"]) == pc_norm else 0, len(x["items"]), x["cost"]), reverse=True)
            primary_rc: tuple[int, int] | None = None
            for idx, ca in enumerate(carries_sorted):
                un = norm_text(ca["name"])
                if un == "twisted fate" and primary_rc is not None:
                    adj_pref = hex_neighbors(primary_rc[0], primary_rc[1])
                    back_adj = [rc for rc in adj_pref if rc[0] >= 2] + adj_pref
                    rc = _pick_cell(back_adj + carry_slots, False)
                    _add_placed(ca, rc, "sub_carry", "Twisted Fate đứng cạnh Carry chính kích Tango (+15% Tốc Đánh).")
                else:
                    rc = _pick_cell(carry_slots, False)
                    if idx == 0 or un == pc_norm:
                        primary_rc = rc
                    _add_placed(
                        ca,
                        rc,
                        "main_carry" if (idx == 0 or un == pc_norm) else "sub_carry",
                        "Carry chính góc an toàn hàng H4 tối đa tầm bắn." if (idx == 0 or un == pc_norm) else "Phụ công tuyến sau hàng H4 tránh ăn chung AoE.",
                    )

            util_slots = (
                [(3, 5), (3, 0), (3, 4), (3, 2), (2, 5), (2, 1), (3, 1), (3, 3)]
                if side == "right"
                else [(3, 1), (3, 6), (3, 2), (3, 4), (2, 1), (2, 5), (3, 5), (3, 3)]
            )
            for u in utilities:
                un = norm_text(u["name"])
                if un == "twisted fate" and primary_rc is not None:
                    adj_pref = [rc for rc in hex_neighbors(primary_rc[0], primary_rc[1]) if rc[0] >= 2]
                    rc = _pick_cell(adj_pref + util_slots, False)
                    _add_placed(u, rc, "utility", "Twisted Fate đứng cạnh Carry chính kích Tango (+15% Tốc Đánh).")
                else:
                    rc = _pick_cell(util_slots, False)
                    _add_placed(u, rc, "utility", "Hỗ trợ/mồi góc tuyến sau hàng H4 xả chiêu & hút móc kéo.")

        placements.sort(key=lambda p: (p["row"], p["col"]))
        placements, warnings, tips, active_traits = self._evaluate_board_rules(placements)  # type: ignore[misc]
        return {
            "board_size": "4x7",
            "coord_convention": "H1-C1 (front-left) to H4-C7 (back-right), coord = H{row+1}-C{col+1}",
            "placements": placements,
            "warnings": warnings,
            "tips": tips,
            "active_traits": active_traits,
        }

    # ------------------------------------------------------------------
    # Active trait helper
    # ------------------------------------------------------------------
    def _format_active_traits(self, counts: dict[str, int]) -> list[dict[str, Any]]:
        out = []
        for tr_name, cnt in counts.items():
            tr = self.store.find_trait(tr_name)
            style = 1
            if tr:
                bps = [b["count"] if isinstance(b, dict) else int(b) for b in (tr.get("breakpoints") or [])]
                bps_sorted = sorted(bps)
                active_idx = -1
                for i, bp in enumerate(bps_sorted):
                    if cnt >= bp:
                        active_idx = i
                if active_idx >= 0:
                    style = min(5, 2 + active_idx)
                elif not bps_sorted and cnt >= 1:
                    style = 3
            out.append({
                "name_vi": tr["name_vi"] if tr else tr_name,
                "count": cnt,
                "style": style,
                "image_url": self.store.resolve_image_url("traits", tr["key"] if tr else "", tr["name_vi"] if tr else tr_name, tr),
            })
        out.sort(key=lambda x: (-x["style"], -x["count"], x["name_vi"]))
        return out

    # ------------------------------------------------------------------
    # Full 6-Tab Comp Payload Enrichment
    # ------------------------------------------------------------------
    def _build_power_curve(self, comp: dict[str, Any]) -> dict[str, Any]:
        comp_type = comp.get("comp_type") or "fast8"
        stats = comp.get("stats") or {}
        avg_pl = float(stats.get("avg_placement") or 4.3)
        strength_bonus = max(-6.0, min(8.0, (4.35 - avg_pl) * 10.0))

        base_curves: dict[str, list[int]] = {
            "reroll1": [58, 68, 84, 88, 80, 74, 68],
            "reroll2": [54, 62, 76, 86, 84, 78, 72],
            "reroll3": [50, 56, 66, 82, 88, 84, 76],
            "fast8": [52, 56, 60, 64, 86, 88, 86],
            "fast9": [48, 52, 54, 56, 72, 92, 96],
            "flex": [54, 58, 66, 74, 82, 86, 84],
        }
        meta_avg_curve = [50, 55, 62, 68, 76, 80, 80]
        curve = base_curves.get(comp_type, base_curves["fast8"])

        early_wr = (comp.get("early_board") or {}).get("win_rate")
        mid_wr = (comp.get("mid_board") or {}).get("win_rate")

        points = []
        peak_stage = "4-2"
        peak_val = -1.0
        for idx, (stage, label, lv) in enumerate(STAGES_POWER_CURVE):
            score = float(curve[idx]) + strength_bonus
            if idx == 1 and early_wr is not None:
                score = score * 0.7 + float(early_wr) * 0.3
            elif idx == 3 and mid_wr is not None:
                score = score * 0.7 + float(mid_wr) * 0.3
            score = round(max(30.0, min(99.0, score)), 1)
            if score > peak_val:
                peak_val = score
                peak_stage = stage

            key_spike = False
            if comp_type.startswith("reroll") and stage in ("3-2", "4-1"):
                key_spike = True
            elif comp_type == "fast8" and stage in ("4-2", "5-1"):
                key_spike = True
            elif comp_type == "fast9" and stage in ("5-1", "6-1"):
                key_spike = True
            elif comp_type == "flex" and stage == "4-2":
                key_spike = True

            ann = label
            if stage == "2-1":
                ann = f"{label}: Ghép đồ giữ máu theo hướng {comp.get('damage_profile', 'Mixed')}"
            elif stage == "3-2":
                ann = f"{label} (Lv{lv}): {'Slow-roll 3★' if comp_type in ('reroll1', 'reroll2') else 'Giữ kinh tế 50g'}"
            elif stage == "4-2":
                ann = f"{label} (Lv{lv}): {'Chốt 3★ chủ lực' if comp_type.startswith('reroll') else 'Roll-down chốt khung 2★'}"
            elif stage == "5-1":
                ann = f"{label} (Lv{lv}): Kẹp tướng 5 vàng / kích mốc Tộc Hệ cao"
            elif stage == "6-1":
                ann = f"{label}: Hoàn thiện BiS & xoay vị trí khắc chế đối thủ"

            points.append({
                "stage": stage,
                "label": label,
                "level": lv,
                "power_score": score,
                "meta_avg": meta_avg_curve[idx],
                "annotation": ann,
                "key_spike": key_spike,
            })

        return {
            "archetype": comp_type,
            "peak_stage": peak_stage,
            "points": points,
            "summary": f"Ngưỡng sức mạnh đạt đỉnh tại Stage {peak_stage} ({comp.get('playstyle', '')}).",
        }

    def _compute_three_star_targets(
        self,
        comp: dict[str, Any],
        enriched_units: list[dict[str, Any]],
        primary_carry: dict[str, Any],
        primary_tank: dict[str, Any],
    ) -> list[dict[str, Any]]:
        is_reroll = bool(comp.get("is_reroll")) or str(comp.get("comp_type") or "").startswith("reroll")
        roll_level_by_cost = {1: 5, 2: 6, 3: 7, 4: 8, 5: 9, 7: 9}
        targets: list[dict[str, Any]] = []
        seen: set[str] = set()

        def _add_target(u: dict[str, Any], priority_label: str, reason: str) -> None:
            un = norm_text(u["name"])
            if un in seen:
                return
            seen.add(un)
            cost = int(u.get("cost") or 1)
            rlv = roll_level_by_cost.get(cost, 8)
            pool = self.store.bag_sizes.get(cost, 10)
            odds = DEFAULT_SHOP_ODDS.get(rlv, DEFAULT_SHOP_ODDS[8]).get(cost, 25)
            targets.append({
                "name": u["name"],
                "cost": cost,
                "role": u.get("role", "carry"),
                "roll_level": rlv,
                "pool_size": pool,
                "copies_needed": 9,
                "shop_odds_pct": odds,
                "priority": priority_label,
                "reason": reason,
                "image_url": u.get("image_url", ""),
                **self._unlock_fields(key=u.get("key"), name=u["name"]),
            })

        for u in enriched_units:
            if int(u.get("star") or 2) >= 3:
                cost = int(u.get("cost") or 2)
                rlv = roll_level_by_cost.get(cost, 6)
                _add_target(
                    u,
                    "Bắt buộc 3★" if norm_text(u["name"]) == norm_text(primary_carry.get("name")) else "Ưu tiên 3★",
                    f"Slow-roll trên 50 vàng ở Lv{rlv} ({DEFAULT_SHOP_ODDS.get(rlv, {}).get(cost, 30)}% tỉ lệ bậc {cost}, bể {self.store.bag_sizes.get(cost, 18)} bản sao).",
                )

        if not targets and is_reroll:
            for u in sorted(enriched_units, key=lambda x: (0 if x["is_primary_carry"] else 1, x["cost"])):
                if u["cost"] <= 3:
                    rlv = roll_level_by_cost.get(u["cost"], 6)
                    _add_target(
                        u,
                        "Chủ lực 3★",
                        f"Đội hình Reroll: slow-roll ở Lv{rlv} (bể {self.store.bag_sizes.get(u['cost'], 18)} bản sao) trước khi đẩy cấp.",
                    )
                    if len(targets) >= 2:
                        break

        if not targets and primary_carry.get("name"):
            cost = int(primary_carry.get("cost") or 4)
            rlv = roll_level_by_cost.get(cost, 8)
            _add_target(
                primary_carry,
                "Cơ hội 3★ Late (nếu không bị tranh)",
                f"Ưu tiên chốt {primary_carry['name']} 2★ ở Lv{rlv}; chỉ lên 3★ khi không có nhà tranh (bể {self.store.bag_sizes.get(cost, 10)} bản sao).",
            )
            if primary_tank.get("name") and norm_text(primary_tank["name"]) != norm_text(primary_carry["name"]):
                tcost = int(primary_tank.get("cost") or 4)
                trlv = roll_level_by_cost.get(tcost, 8)
                _add_target(
                    primary_tank,
                    "Tank phụ 3★ (tùy chọn)",
                    f"Chốt 2★ trước ở Lv{trlv}; gom lên 3★ ở Stage 5-6 nếu dư vàng (bể {self.store.bag_sizes.get(tcost, 10)} bản sao).",
                )

        return targets[:3]

    def _build_variants(
        self,
        comp: dict[str, Any],
        base_units: list[dict[str, Any]],
        base_positioning: list[dict[str, Any]],
        pc_name: str,
        pt_name: str,
        t3_norms: set[str],
        *,
        avoid_unlockables: bool = False,
        allowed_unlockables: set[str] | None = None,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Build 4 variants (Đội hình cơ bản + Biến thể 1..3) and situational_units."""
        board_norms = {norm_text(u["name"]) for u in base_units}
        comp_trait_norms = {norm_text(t.get("name_vi")) for t in comp.get("traits") or []}
        allowed_ul = allowed_unlockables or set()

        # Find situational & cap-out units
        situational: list[dict[str, Any]] = []
        seen_sit: set[str] = set()

        def _sit_unlock_meta(ch_obj: dict[str, Any], cap_obj: dict[str, Any]) -> dict[str, Any]:
            ul = self.store.get_unlock_info(key=ch_obj.get("key"), name=ch_obj.get("name"))
            if not ul["is_unlockable"] and cap_obj.get("unlock_conditions"):
                conds = clean_unlock_conditions(cap_obj.get("unlock_conditions"))
                return {
                    "is_unlockable": bool(conds),
                    "unlock_level": extract_unlock_level(conds),
                    "unlock_conditions": conds,
                }
            return ul

        for cap in comp.get("cap_out_units") or []:
            nm = str(cap.get("name") or "")
            if not nm or norm_text(nm) in board_norms or norm_text(nm) in seen_sit:
                continue
            ch = self.store.find_champion(nm)
            if not ch:
                continue
            ul = _sit_unlock_meta(ch, cap)
            if avoid_unlockables and ul["is_unlockable"] and norm_text(ch["name"]) not in allowed_ul:
                continue
            seen_sit.add(norm_text(nm))
            situational.append({
                "name": ch["name"],
                "key": ch["key"],
                "cost": ch["cost"],
                "traits": ch.get("traits") or [],
                "role": self.store.get_role(ch["name"]),
                "when": f"Kẹp thêm ở Lv9 hoặc thay tướng phụ để kích {cap.get('shared_trait') or 'sức mạnh 5 vàng'}.",
                "is_unlockable": ul["is_unlockable"],
                "unlock_level": ul["unlock_level"],
                "unlock_conditions": ul["unlock_conditions"],
                "image_url": self.store.resolve_image_url("champions", ch["key"], ch["name"], ch),
            })

        for cap in self.store.synergy_combos.get("high_cost_cap_outs") or []:
            nm = str(cap.get("name") or "")
            if not nm or norm_text(nm) in board_norms or norm_text(nm) in seen_sit:
                continue
            ch = self.store.find_champion(nm)
            if not ch:
                continue
            ul = _sit_unlock_meta(ch, cap)
            if avoid_unlockables and ul["is_unlockable"] and norm_text(ch["name"]) not in allowed_ul:
                continue
            shared = [t for t in ch.get("traits") or [] if norm_text(t) in comp_trait_norms]
            if shared or cap.get("cost", 5) >= 5:
                seen_sit.add(norm_text(nm))
                situational.append({
                    "name": ch["name"],
                    "key": ch["key"],
                    "cost": ch["cost"],
                    "traits": ch.get("traits") or [],
                    "role": self.store.get_role(ch["name"]),
                    "when": cap.get("splash_reason") or f"Tướng bậc {ch['cost']} đẩy trần đội hình cuối trận.",
                    "is_unlockable": ul["is_unlockable"],
                    "unlock_level": ul["unlock_level"],
                    "unlock_conditions": ul["unlock_conditions"],
                    "image_url": self.store.resolve_image_url("champions", ch["key"], ch["name"], ch),
                })
                if len(situational) >= 5:
                    break

        variants: list[dict[str, Any]] = [
            {
                "id": "base",
                "label": "Đội hình cơ bản",
                "description": "Khung đội hình chuẩn tối ưu ổn định sức mạnh tại cấp mục tiêu.",
                "units": base_units,
                "positioning": base_positioning,
            }
        ]

        # Variant 1: Cap Lv9 (+1 situational/5-cost unit)
        if situational:
            v1_add = situational[0]
            v1_ch = self.store.find_champion(v1_add["name"])
            v1_items = ((v1_ch.get("stats") or {}).get("recommended_items_vi") or [])[:3] if v1_ch else []
            v1_units = list(base_units) + [{
                "name": v1_add["name"],
                "key": v1_ch["key"] if v1_ch else "",
                "cost": v1_add["cost"],
                "star": 2,
                "is_core": False,
                "priority": None,
                "role": v1_add["role"],
                "is_primary_carry": False,
                "is_primary_tank": False,
                "target_3star": False,
                "items": v1_items,
                "item_icons": self._build_item_icons(v1_items),
                "image_url": v1_add["image_url"],
                "is_unlockable": v1_add["is_unlockable"],
                "unlock_level": v1_add["unlock_level"],
                "unlock_conditions": v1_add["unlock_conditions"],
            }]
            v1_pos = self.position_board(
                v1_units, carry_side="right", primary_carry_name=pc_name, primary_tank_name=pt_name, three_star_names=t3_norms
            )["placements"]
            variants.append({
                "id": "var_1",
                "label": "Biến thể 1: Đẩy Cấp 9",
                "description": f"Kẹp thêm {v1_add['name']} ({v1_add['cost']}v) ở Lv9 để tối đa sát thương/khống chế cuối trận.",
                "units": v1_units,
                "positioning": v1_pos,
            })

        # Variant 2: Emblem / Trait Flex Swap (replace lowest-cost non-core unit with second situational unit or bridge unit)
        swap_unit = situational[1] if len(situational) > 1 else (situational[0] if situational else None)
        if swap_unit and len(base_units) >= 2:
            drop_candidates = [u for u in base_units if not u.get("is_core") and not u.get("is_primary_carry") and not u.get("is_primary_tank")]
            drop_u = min(drop_candidates, key=lambda x: x["cost"]) if drop_candidates else base_units[-1]
            v2_ch = self.store.find_champion(swap_unit["name"])
            v2_items = ((v2_ch.get("stats") or {}).get("recommended_items_vi") or [])[:3] if v2_ch else []
            v2_units = [u for u in base_units if norm_text(u["name"]) != norm_text(drop_u["name"])] + [{
                "name": swap_unit["name"],
                "key": v2_ch["key"] if v2_ch else "",
                "cost": swap_unit["cost"],
                "star": 2,
                "is_core": False,
                "priority": None,
                "role": swap_unit["role"],
                "is_primary_carry": False,
                "is_primary_tank": False,
                "target_3star": False,
                "items": v2_items,
                "item_icons": self._build_item_icons(v2_items),
                "image_url": swap_unit["image_url"],
                "is_unlockable": swap_unit["is_unlockable"],
                "unlock_level": swap_unit["unlock_level"],
                "unlock_conditions": swap_unit["unlock_conditions"],
            }]
            v2_pos = self.position_board(
                v2_units, carry_side="right", primary_carry_name=pc_name, primary_tank_name=pt_name, three_star_names=t3_norms
            )["placements"]
            variants.append({
                "id": "var_2",
                "label": "Biến thể 2: Xoay Ấn / Tộc Hệ",
                "description": f"Thay {drop_u['name']} bằng {swap_unit['name']} khi có Ấn hoặc lên sớm tướng 5 vàng.",
                "units": v2_units,
                "positioning": v2_pos,
            })

        # Variant 3: Anti-flank / Mirror Left-Side Positioning
        v3_raw_units = [{"name": u["name"], "cost": u["cost"], "star": u["star"], "role": u["role"], "items": u["items"]} for u in base_units]
        v3_pos = self.position_board(
            v3_raw_units, carry_side="left", primary_carry_name=pc_name, primary_tank_name=pt_name, three_star_names=t3_norms
        )["placements"]
        variants.append({
            "id": "var_3",
            "label": "Biến thể 3: Đảo Cánh Trái",
            "description": f"Đảo chủ lực {pc_name} sang góc trái H4-C1 khi scout thấy đối thủ xếp CC/sát thủ ở cánh phải.",
            "units": base_units,
            "positioning": v3_pos,
        })

        return variants, situational

    def _build_craftable_matrix(
        self,
        comp: dict[str, Any],
        selected_items: list[str],
        primary_carry: dict[str, Any],
        primary_tank: dict[str, Any],
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Build component crafting matrix and craftable items from user's selected components."""
        needed_items_norm: dict[str, str] = {}
        for u in comp.get("units") or []:
            for it_nm in u.get("items") or []:
                needed_items_norm.setdefault(norm_text(it_nm), u["name"])

        matrix: list[dict[str, Any]] = []
        for rec in self.store.recipes_raw:
            rv = str(rec.get("result_vi") or "")
            rk = str(rec.get("result_key") or "")
            rn = norm_text(rv)
            matrix.append({
                "component_a": rec.get("component_a_vi", ""),
                "component_b": rec.get("component_b_vi", ""),
                "result": rv,
                "result_key": rk,
                "image_url": self.store.resolve_image_url("items", rk, rv),
                "tier": str(rec.get("tier") or ""),
                "category": str(rec.get("category") or "core"),
                "needed_for_comp": rn in needed_items_norm,
                "recommended_for": needed_items_norm.get(rn, ""),
            })
        matrix.sort(key=lambda m: (0 if m["needed_for_comp"] else 1, -TIER_SCORE_WEIGHT.get(m["tier"], 0), m["result"]))

        # Extract selected component keys
        sel_comp_keys: list[str] = []
        for raw_it in selected_items:
            it = self.store.find_item(raw_it)
            if it and it.get("category") == "component":
                sel_comp_keys.append(str(it["key"]))
            elif it:
                for ck in it.get("components") or []:
                    sel_comp_keys.append(str(ck))

        craftable: list[dict[str, Any]] = []
        seen_results: set[str] = set()
        if len(sel_comp_keys) >= 2:
            for i in range(len(sel_comp_keys)):
                for j in range(i + 1, len(sel_comp_keys)):
                    pair = tuple(sorted((sel_comp_keys[i], sel_comp_keys[j])))
                    rec = self.store.recipes_by_pair.get(pair)
                    if rec and rec["result_vi"] not in seen_results:
                        seen_results.add(rec["result_vi"])
                        rn = norm_text(rec["result_vi"])
                        craftable.append({
                            "component_a": rec.get("component_a_vi", ""),
                            "component_b": rec.get("component_b_vi", ""),
                            "result": rec["result_vi"],
                            "image_url": self.store.resolve_image_url("items", rec.get("result_key"), rec["result_vi"]),
                            "tier": str(rec.get("tier") or ""),
                            "fits_comp": rn in needed_items_norm,
                            "recommended_for": needed_items_norm.get(rn) or (
                                primary_tank.get("name") if rn in {"thu tuong thach giap", "giap mau warmog", "giap tam linh", "ao choang lua"} else primary_carry.get("name", "")
                            ),
                            "craft_type": "Ghép ngay (đủ 2 mảnh)",
                        })

        if sel_comp_keys:
            sel_set = set(sel_comp_keys)
            for rec in self.store.recipes_raw:
                ka, kb = rec.get("component_a_key", ""), rec.get("component_b_key", "")
                if (ka in sel_set or kb in sel_set) and rec["result_vi"] not in seen_results:
                    rn = norm_text(rec["result_vi"])
                    if rn in needed_items_norm or str(rec.get("tier") or "").upper() in ("OP", "S"):
                        seen_results.add(rec["result_vi"])
                        craftable.append({
                            "component_a": rec.get("component_a_vi", ""),
                            "component_b": rec.get("component_b_vi", ""),
                            "result": rec["result_vi"],
                            "image_url": self.store.resolve_image_url("items", rec.get("result_key"), rec["result_vi"]),
                            "tier": str(rec.get("tier") or ""),
                            "fits_comp": rn in needed_items_norm,
                            "recommended_for": needed_items_norm.get(rn, ""),
                            "craft_type": "Cần thêm 1 mảnh đi chợ",
                        })
                        if len(craftable) >= 12:
                            break

        return matrix, craftable

    def _enrich_comp_payload(
        self,
        comp: dict[str, Any],
        *,
        match_score: float = 0.0,
        match_reasons: list[str] | None = None,
        matched_champions: list[str] | None = None,
        matched_traits: list[str] | None = None,
        matched_items: list[str] | None = None,
        selected_items: list[str] | None = None,
        avoid_unlockables: bool = False,
        allowed_unlockables: set[str] | None = None,
    ) -> dict[str, Any]:
        """Convert normalized comp dict into the full 6-tab CompPayload."""
        raw_units = list(comp.get("units") or [])
        pos_seed = list(comp.get("final_positioning") or [])

        # Identify primary attack carry & defense tank
        carries = [
            u for u in raw_units
            if u.get("role") == "carry" or self.store.get_role(u.get("name", "")) in ("ad_carry", "ap_carry", "carry")
        ]
        if not carries:
            carries = [u for u in raw_units if not self.store.is_melee(u.get("name", ""))] or raw_units
        carries.sort(key=lambda u: (1 if u.get("priority") == 1 else 0, 1 if u.get("is_core") else 0, len(u.get("items") or []), int(u.get("cost") or 1)), reverse=True)
        pc_unit = carries[0] if carries else {"name": "", "cost": 4, "role": "carry", "star": 2, "items": []}

        tanks = [
            u for u in raw_units
            if u.get("role") == "tank" or self.store.get_role(u.get("name", "")) == "tank"
        ]
        if not tanks:
            tanks = [u for u in raw_units if self.store.is_melee(u.get("name", "")) and norm_text(u.get("name")) != norm_text(pc_unit.get("name"))]
        tanks.sort(key=lambda u: (1 if u.get("priority") == 2 else 0, 1 if u.get("is_core") else 0, len(u.get("items") or []), int(u.get("cost") or 1)), reverse=True)
        pt_unit = tanks[0] if tanks else {"name": "", "cost": 4, "role": "tank", "star": 2, "items": []}

        pc_name = str(pc_unit.get("name") or "")
        pt_name = str(pt_unit.get("name") or "")

        # Determine 3-star targets
        is_reroll = bool(comp.get("is_reroll")) or str(comp.get("comp_type") or "").startswith("reroll")
        t3_norms: set[str] = {norm_text(u.get("name")) for u in raw_units if int(u.get("star") or 2) >= 3}
        if is_reroll and not t3_norms and pc_name:
            t3_norms.add(norm_text(pc_name))
            if pt_name and int(pt_unit.get("cost") or 4) <= 3:
                t3_norms.add(norm_text(pt_name))

        # Enrich units
        enriched_units: list[dict[str, Any]] = []
        for u in raw_units:
            nm = str(u.get("name") or "")
            ch = self.store.find_champion(nm)
            disp = str(ch["name"]) if ch else nm
            key = str(ch["key"]) if ch else str(u.get("key") or "")
            un = norm_text(disp)
            items = list(u.get("items") or [])
            if not items and (un == norm_text(pc_name) or un == norm_text(pt_name)) and ch:
                items = list(((ch.get("stats") or {}).get("recommended_items_vi") or [])[:3])
            enriched_units.append({
                "name": disp,
                "key": key,
                "cost": int(u.get("cost") or (ch["cost"] if ch else 3)),
                "star": int(u.get("star") or (3 if un in t3_norms else 2)),
                "is_core": bool(u.get("is_core")) or un in (norm_text(pc_name), norm_text(pt_name)),
                "priority": u.get("priority"),
                "role": str(u.get("role") or self.store.get_role(disp)),
                "is_primary_carry": un == norm_text(pc_name),
                "is_primary_tank": un == norm_text(pt_name),
                "target_3star": un in t3_norms or int(u.get("star") or 2) >= 3,
                "items": items,
                "item_icons": self._build_item_icons(items),
                "image_url": self.store.resolve_image_url("champions", key, disp, ch),
                **self._unlock_fields(key=key, name=disp),
            })

        # Primary carry & tank objects
        def _make_key_unit(u_obj: dict[str, Any], default_reason: str) -> dict[str, Any]:
            nm = str(u_obj.get("name") or "")
            ch = self.store.find_champion(nm)
            disp = str(ch["name"]) if ch else nm
            ukey = str(u_obj.get("key") or (ch["key"] if ch else ""))
            items = list(u_obj.get("items") or [])
            if not items and ch:
                items = list(((ch.get("stats") or {}).get("recommended_items_vi") or [])[:3])
            return {
                "name": disp,
                "key": ukey,
                "cost": int(u_obj.get("cost") or (ch["cost"] if ch else 4)),
                "role": str(u_obj.get("role") or self.store.get_role(disp)),
                "star": int(u_obj.get("star") or (3 if norm_text(disp) in t3_norms else 2)),
                "target_3star": norm_text(disp) in t3_norms,
                "items": items,
                "item_icons": self._build_item_icons(items),
                "alternative_items": list(((ch.get("stats") or {}).get("recommended_items_vi") or [])[:5]) if ch else items,
                "reason": default_reason,
                "image_url": self.store.resolve_image_url("champions", ukey, disp, ch),
                **self._unlock_fields(key=ukey, name=disp),
            }

        primary_attack_carry = _make_key_unit(
            pc_unit,
            f"Chủ lực sát thương chính ({comp.get('damage_profile', 'Mixed')}); ưu tiên hoàn thiện 3 trang bị BiS trước.",
        )
        primary_defense_tank = _make_key_unit(
            pt_unit,
            "Tuyến đầu chống chịu chính đứng hàng H1; cầm đồ tank giữ máu và hút CC cho Carry.",
        )

        three_star_targets = self._compute_three_star_targets(
            comp, enriched_units, primary_attack_carry, primary_defense_tank
        )

        # Positioning (merge coordinates from final_positioning if valid, else auto-place)
        pos_by_norm = {norm_text(p.get("name")): p for p in pos_seed if p.get("row") is not None and p.get("col") is not None}
        pos_inputs = []
        for u in enriched_units:
            p_old = pos_by_norm.get(norm_text(u["name"]))
            pos_inputs.append({
                "name": u["name"],
                "key": u["key"],
                "cost": u["cost"],
                "star": u["star"],
                "role": u["role"],
                "items": u["items"],
                "row": p_old["row"] if p_old else None,
                "col": p_old["col"] if p_old else None,
            })
        pos_result = self.position_board(
            pos_inputs,
            carry_side="right",
            auto_fill_missing=True,
            primary_carry_name=pc_name,
            primary_tank_name=pt_name,
            three_star_names=t3_norms,
        )
        positioning = pos_result["placements"]
        positioning_tips = pos_result["tips"] + [
            {
                "trait": w.get("trait") or "Cảnh báo",
                "severity": w.get("severity", "warning"),
                "status": "warning",
                "rule_vi": w.get("message_vi", ""),
                "message_vi": w.get("message_vi", ""),
            }
            for w in pos_result["warnings"]
        ]
        if not positioning_tips:
            positioning_tips = [{
                "trait": "Xếp bài chuẩn",
                "severity": "ok",
                "status": "ok",
                "rule_vi": "Đặt Tank chính ở H1-C4, Đấu sĩ ở H2 bọc sườn, Carry chính góc an toàn H4-C7.",
                "message_vi": "Đội hình chuẩn tuyến đầu H1 – Carry góc H4.",
            }]

        # Variants & situational
        variants, situational_units = self._build_variants(
            comp,
            enriched_units,
            positioning,
            pc_name,
            pt_name,
            t3_norms,
            avoid_unlockables=avoid_unlockables,
            allowed_unlockables=allowed_unlockables,
        )

        # Traits enriched with icons
        traits_enriched = []
        for tr in comp.get("traits") or []:
            nm_vi = str(tr.get("name_vi") or "")
            tr_obj = self.store.find_trait(nm_vi)
            traits_enriched.append({
                "name_vi": nm_vi,
                "count": int(tr.get("count") or 1),
                "style": int(tr.get("style") or 1),
                "image_url": self.store.resolve_image_url("traits", tr_obj["key"] if tr_obj else "", nm_vi, tr_obj),
            })

        # Emblems summary
        emblems_summary: list[dict[str, Any]] = []
        seen_emb: set[str] = set()
        for tr in traits_enriched[:4]:
            tr_nm = tr["name_vi"]
            emb_it = self.store.find_item(f"Ấn {tr_nm}")
            if emb_it and emb_it["name_vi"] not in seen_emb:
                seen_emb.add(emb_it["name_vi"])
                holder = next((u["name"] for u in enriched_units if not u["is_primary_carry"]), pc_name)
                emblems_summary.append({
                    "name": emb_it["name_vi"],
                    "trait": tr_nm,
                    "holder": holder,
                    "priority": "Cao" if tr["style"] >= 3 else "Trung bình",
                    "image_url": self.store.resolve_image_url("items", emb_it["key"], emb_it["name_vi"], emb_it),
                })

        # Key components counted from all unit items
        comp_counts: dict[str, dict[str, Any]] = {}
        for u in enriched_units:
            for it_nm in u.get("items") or []:
                rec = self.store.recipe_by_result_norm.get(norm_text(it_nm))
                if not rec:
                    continue
                for ck, cv in (
                    (rec.get("component_a_key"), rec.get("component_a_vi")),
                    (rec.get("component_b_key"), rec.get("component_b_vi")),
                ):
                    if not cv:
                        continue
                    entry = comp_counts.setdefault(cv, {"name": cv, "key": ck or "", "count": 0, "used_in": []})
                    entry["count"] += 1
                    if it_nm not in entry["used_in"]:
                        entry["used_in"].append(it_nm)
        key_components = [
            {
                "name": v["name"],
                "key": v["key"],
                "count": v["count"],
                "used_in": v["used_in"][:4],
                "image_url": self.store.resolve_image_url("items", v["key"], v["name"]),
            }
            for v in sorted(comp_counts.values(), key=lambda x: (-x["count"], x["name"]))
        ]

        # Artifact recommendations matched to comp units
        unit_norms = {norm_text(u["name"]) for u in enriched_units}
        artifact_recs: list[dict[str, Any]] = []
        for it in self.store.other_items_raw:
            if it.get("category") != "artifact":
                continue
            recs = it.get("recommended_champions") or []
            matched_u = next((r for r in recs if norm_text(r.get("name")) in unit_norms), None)
            if matched_u:
                artifact_recs.append({
                    "name": it["name_vi"],
                    "target_unit": matched_u["name"],
                    "avg_placement": float(matched_u.get("avg_placement") or (it.get("stats") or {}).get("avg_placement") or 4.3),
                    "reason": f"Hợp cho {matched_u['name']} (TB #{matched_u.get('avg_placement', 4.1)}).",
                    "image_url": self.store.resolve_image_url("items", it["key"], it["name_vi"], it),
                })
        artifact_recs.sort(key=lambda a: a["avg_placement"])
        artifact_recommendations = artifact_recs[:5]

        # Tab 2: Build Path
        def _enrich_stage_board(raw_board: dict[str, Any] | None, fallback_level: int) -> dict[str, Any]:
            if isinstance(raw_board, dict) and raw_board.get("units"):
                b_units = []
                for u in raw_board["units"]:
                    ch = self.store.find_champion(u.get("name"))
                    r = int(u.get("row") if u.get("row") is not None else (0 if self.store.is_melee(u.get("name", "")) else 3))
                    c = int(u.get("col") if u.get("col") is not None else 3)
                    itms = list(u.get("items") or [])
                    b_units.append({
                        "name": ch["name"] if ch else u.get("name", ""),
                        "key": ch["key"] if ch else u.get("key", ""),
                        "cost": int(u.get("cost") or (ch["cost"] if ch else 1)),
                        "star": int(u.get("star") or 1),
                        "row": r,
                        "col": c,
                        "coord": to_coord(r, c),
                        "items": itms,
                        "item_icons": self._build_item_icons(itms),
                        "image_url": self.store.resolve_image_url("champions", ch["key"] if ch else "", u.get("name", ""), ch),
                        **self._unlock_fields(key=ch["key"] if ch else u.get("key", ""), name=ch["name"] if ch else u.get("name", "")),
                    })
                return {
                    "level": int(raw_board.get("level") or fallback_level),
                    "win_rate": float(raw_board.get("win_rate") or 55.0),
                    "units": b_units,
                    "active_traits": list(raw_board.get("active_traits") or []),
                }

            # Synthesize early (Lv5) or mid (Lv7) board from comp units + holders
            holders_raw = (comp.get("item_holders") or {}).get("recommended_holders") or []
            picked_names: list[str] = []
            allowed_ul = allowed_unlockables or set()
            for h in holders_raw:
                h_name = h.get("name")
                if not h_name or h_name in picked_names:
                    continue
                if avoid_unlockables and self.store.is_unlockable(name=h_name) and norm_text(h_name) not in allowed_ul:
                    continue
                picked_names.append(h_name)
            for u in sorted(enriched_units, key=lambda x: x["cost"]):
                if len(picked_names) >= fallback_level:
                    break
                if u["name"] not in picked_names and (fallback_level >= 7 or u["cost"] <= 3):
                    picked_names.append(u["name"])
            for u in enriched_units:
                if len(picked_names) >= fallback_level:
                    break
                if u["name"] not in picked_names:
                    picked_names.append(u["name"])

            synth_in = []
            for idx_p, nm in enumerate(picked_names[:fallback_level]):
                ch = self.store.find_champion(nm)
                itms = primary_attack_carry["items"][:2] if idx_p == 0 else (primary_defense_tank["items"][:2] if idx_p == 1 else [])
                synth_in.append({"name": nm, "cost": ch["cost"] if ch else 2, "star": 2 if fallback_level >= 7 else 1, "items": itms})
            placed = self.position_board(synth_in, carry_side="right", auto_fill_missing=True)
            return {
                "level": fallback_level,
                "win_rate": 58.0 if fallback_level <= 5 else 54.0,
                "units": placed["placements"],
                "active_traits": placed["active_traits"],
            }

        early_board = _enrich_stage_board(comp.get("early_board"), 5)
        mid_board = _enrich_stage_board(comp.get("mid_board"), 7)

        raw_prog = comp.get("level_progression") or []
        level_progression: list[dict[str, Any]] = []
        if raw_prog:
            stage_hints = {4: "2-1", 5: "2-5", 6: "3-2", 7: "3-5 / 4-1", 8: "4-2", 9: "5-1"}
            for step in raw_prog:
                lv = int(step.get("level") or 4)
                u_list = list(step.get("units") or [])
                u_icons = []
                for nm in u_list:
                    ch = self.store.find_champion(nm)
                    u_icons.append({
                        "name": ch["name"] if ch else nm,
                        "cost": ch["cost"] if ch else 1,
                        "image_url": self.store.resolve_image_url("champions", ch["key"] if ch else "", nm, ch),
                    })
                level_progression.append({
                    "level": lv,
                    "stage_hint": stage_hints.get(lv, f"Lv{lv}"),
                    "play": int(step.get("play") or 100),
                    "win_rate": float(step.get("win_rate") or 55.0),
                    "units": u_list,
                    "unit_icons": u_icons,
                    "active_traits": list(step.get("active_traits") or []),
                })
        else:
            all_intervals = self.store.econ_rules.get("leveling_intervals") or {}
            intervals = all_intervals.get(comp.get("comp_type", "fast8")) or all_intervals.get("fast8") or []
            for step in intervals:
                lv = int(step.get("target_level") or 6)
                slice_units = sorted(enriched_units, key=lambda x: x["cost"])[:min(lv, len(enriched_units))]
                level_progression.append({
                    "level": lv,
                    "stage_hint": step.get("stage", ""),
                    "play": 100,
                    "win_rate": 55.0,
                    "units": [u["name"] for u in slice_units],
                    "unit_icons": [{"name": u["name"], "cost": u["cost"], "image_url": u["image_url"]} for u in slice_units],
                    "active_traits": [step.get("condition_vi", "")],
                })

        # Item holders
        ih_raw = dict(comp.get("item_holders") or {})
        rec_holders = []
        for h in ih_raw.get("recommended_holders") or []:
            ch = self.store.find_champion(h.get("name"))
            rec_holders.append({
                "name": ch["name"] if ch else h.get("name", ""),
                "cost": int(h.get("cost") or (ch["cost"] if ch else 2)),
                "shared_traits": list(h.get("shared_traits") or []),
                "reason": str(h.get("reason") or "Giữ đồ đầu trận chuẩn nhịp"),
                "image_url": self.store.resolve_image_url("champions", ch["key"] if ch else "", h.get("name", ""), ch),
            })
        if not rec_holders:
            arch_key = "AD_AS" if comp.get("damage_profile") == "AD" else "AP_MANA"
            arch = self.store.item_archetypes.get(arch_key) or {}
            for entry in (arch.get("early_holders") or [])[:4]:
                nm = entry.get("name") if isinstance(entry, dict) else str(entry)
                notes = entry.get("notes_vi") if isinstance(entry, dict) else ""
                ch = self.store.find_champion(nm)
                if ch:
                    rec_holders.append({
                        "name": ch["name"],
                        "cost": ch["cost"],
                        "shared_traits": list(entry.get("traits") or ch.get("traits") or []) if isinstance(entry, dict) else (ch.get("traits") or []),
                        "reason": notes or f"Cầm hộ đồ {arch.get('name_vi', 'Carry')} đầu trận.",
                        "image_url": self.store.resolve_image_url("champions", ch["key"], ch["name"], ch),
                    })
        item_holders = {
            "primary_carry": pc_name,
            "primary_carry_cost": primary_attack_carry["cost"],
            "carry_items": primary_attack_carry["items"],
            "recommended_holders": rec_holders,
        }

        # Unlock requirements (clean & enriched for both Meta comps and Custom Flex comps)
        unlock_reqs: list[dict[str, Any]] = []
        seen_un: set[str] = set()
        enriched_by_norm = {norm_text(u["name"]): u for u in enriched_units}

        for ur in comp.get("unlock_requirements") or []:
            nm = str(ur.get("name") or "")
            un = norm_text(nm)
            if nm and un not in seen_un:
                seen_un.add(un)
                u_match = enriched_by_norm.get(un)
                ch = self.store.find_champion(nm)
                ukey = (u_match.get("key") if u_match else "") or (ch.get("key") if ch else "")
                disp_nm = u_match["name"] if u_match else (ch["name"] if ch else nm)
                ul_info = self.store.get_unlock_info(key=ukey, name=disp_nm)
                conds = clean_unlock_conditions(
                    list(ur.get("unlock_conditions") or []) + list(ul_info["unlock_conditions"] or [])
                )
                ul_lv = ul_info["unlock_level"] if ul_info["unlock_level"] is not None else extract_unlock_level(conds)
                img = u_match["image_url"] if u_match else self.store.resolve_image_url("champions", ukey, disp_nm, ch)
                unlock_reqs.append({
                    "name": disp_nm,
                    "cost": int(ur.get("cost") or (u_match["cost"] if u_match else (ch["cost"] if ch else 4))),
                    "image_url": img,
                    "unlock_level": ul_lv,
                    "unlock_conditions": conds,
                })
        for u in enriched_units:
            un = norm_text(u["name"])
            if un not in seen_un:
                ul_info = self.store.get_unlock_info(key=u.get("key"), name=u.get("name"))
                if ul_info["is_unlockable"]:
                    seen_un.add(un)
                    unlock_reqs.append({
                        "name": u["name"],
                        "cost": int(u["cost"]),
                        "image_url": u["image_url"],
                        "unlock_level": ul_info["unlock_level"],
                        "unlock_conditions": ul_info["unlock_conditions"],
                    })

        # Pivot options
        pivot_options = list(comp.get("pivot_options") or [])
        if not pivot_options:
            for mc in self.store.meta_comps_raw:
                if mc["id"] == comp.get("id"):
                    continue
                mc_units = {u["name"] for u in mc.get("units") or []}
                shared_u = sorted(mc_units & {u["name"] for u in enriched_units})
                if len(shared_u) >= 2:
                    pivot_options.append({
                        "target_comp_id": mc["id"],
                        "target_comp_name": mc["name"],
                        "tier": mc["tier"],
                        "avg_placement": (mc.get("stats") or {}).get("avg_placement", 4.4),
                        "shared_units": shared_u,
                        "shared_traits": [t["name_vi"] for t in mc.get("traits") or [] if any(norm_text(t["name_vi"]) == norm_text(ct["name_vi"]) for ct in traits_enriched)],
                        "shared_items": [],
                        "pivot_score": round(len(shared_u) * 10.0, 1),
                    })
            pivot_options.sort(key=lambda p: (-p["pivot_score"], p["avg_placement"]))
            pivot_options = pivot_options[:5]

        # Tab 3: Item Priority
        component_matrix, craftable_from_selected = self._build_craftable_matrix(
            comp, selected_items or [], primary_attack_carry, primary_defense_tank
        )
        carousel_priority = [
            {
                "name": kc["name"],
                "image_url": kc["image_url"],
                "count": kc["count"],
                "reason": f"Cần {kc['count']} mảnh cho {', '.join(kc['used_in'][:2])}" if kc["used_in"] else "Mảnh ưu tiên hàng đầu",
            }
            for kc in key_components[:5]
        ]
        universal_slams = []
        for it_nm in (self.store.item_slam_tiers.get("S_universal_slam") or [])[:6]:
            it_obj = self.store.find_item(it_nm)
            universal_slams.append({
                "name": it_nm,
                "tier": "S",
                "image_url": self.store.resolve_image_url("items", it_obj["key"] if it_obj else "", it_nm, it_obj),
                "note": "Ghép giữ máu mạnh từ Stage 2-3",
            })

        # Tab 4: Recent Winning Comps (matched from 51 challenger_comps)
        recent_winning_comps = self._match_challenger_comps(enriched_units, traits_enriched, primary_attack_carry["items"])

        # Tab 5: Power Curve
        power_curve = self._build_power_curve(comp)

        # Tab 6: Champion & Item Stats
        champion_item_stats = []
        for u in enriched_units:
            ch = self.store.find_champion(u["name"])
            cstats = (ch.get("stats") or {}) if ch else {}
            rec_items_raw = list(cstats.get("recommended_items_vi") or u["items"])[:5]
            rec_items = []
            for r_nm in rec_items_raw:
                it_obj = self.store.find_item(r_nm)
                rec_items.append({
                    "name": r_nm,
                    "image_url": self.store.resolve_image_url("items", it_obj["key"] if it_obj else "", r_nm, it_obj),
                    "tier": str(it_obj.get("tier") or "") if it_obj else "",
                })
            champion_item_stats.append({
                "name": u["name"],
                "key": u["key"],
                "cost": u["cost"],
                "role": u["role"],
                "traits": list(ch.get("traits") or []) if ch else [],
                "image_url": u["image_url"],
                "is_unlockable": u["is_unlockable"],
                "unlock_level": u["unlock_level"],
                "unlock_conditions": u["unlock_conditions"],
                "avg_placement": float(cstats.get("avg_placement") or 4.35),
                "top4_rate": float(cstats.get("top4_rate") or 52.0),
                "win_rate": float(cstats.get("win_rate") or 12.0),
                "games": int(cstats.get("games") or 10000),
                "comp_items": u["items"],
                "recommended_items": rec_items,
            })

        overview_data = {
            "variants": variants,
            "situational_units": situational_units,
            "positioning": positioning,
            "positioning_tips": positioning_tips,
            "emblems_summary": emblems_summary,
            "key_components": key_components,
            "artifact_recommendations": artifact_recommendations,
            "augment_guidance": comp.get("augment_guidance") or {},
            "effects": comp.get("effects") or [],
            "summons": comp.get("summons") or [],
        }

        build_path_data = {
            "early_board": early_board,
            "mid_board": mid_board,
            "final_positioning": positioning,
            "level_progression": level_progression,
            "item_holders": item_holders,
            "unlock_requirements": unlock_reqs,
            "pivot_options": pivot_options,
        }

        item_priority_data = {
            "attack_carry": primary_attack_carry,
            "defense_tank": primary_defense_tank,
            "three_star_targets": three_star_targets,
            "component_matrix": component_matrix,
            "craftable_from_selected": craftable_from_selected,
            "carousel_priority": carousel_priority,
            "universal_slams": universal_slams,
        }

        return {
            "id": comp["id"],
            "name": comp["name"],
            "tier": comp["tier"],
            "is_custom_flex": bool(comp.get("is_custom_flex")),
            "source_type": comp.get("source_type", "meta"),
            "playstyle": comp["playstyle"],
            "comp_type": comp["comp_type"],
            "difficulty": comp["difficulty"],
            "damage_profile": comp["damage_profile"],
            "cost": comp["cost"],
            "team_code": comp.get("team_code") or "",
            "match_score": round(match_score, 1),
            "match_reasons": match_reasons or [],
            "matched_champions": matched_champions or [],
            "matched_traits": matched_traits or [],
            "matched_items": matched_items or [],
            "stats": comp["stats"],
            "traits": traits_enriched,
            "units": enriched_units,
            "primary_attack_carry": primary_attack_carry,
            "primary_defense_tank": primary_defense_tank,
            "three_star_targets": three_star_targets,
            "variants": variants,
            "situational_units": situational_units,
            "positioning": positioning,
            "positioning_tips": positioning_tips,
            "emblems_summary": emblems_summary,
            "key_components": key_components,
            "artifact_recommendations": artifact_recommendations,
            "unlock_requirements": unlock_reqs,
            "unlockable_count": len(unlock_reqs),
            "overview": overview_data,
            "build_path": build_path_data,
            "item_priority": item_priority_data,
            "recent_winning_comps": recent_winning_comps,
            "power_curve": power_curve,
            "champion_item_stats": champion_item_stats,
        }

    def _match_challenger_comps(
        self,
        enriched_units: list[dict[str, Any]],
        traits_enriched: list[dict[str, Any]],
        carry_items: list[str],
    ) -> list[dict[str, Any]]:
        unit_norms = {norm_text(u["name"]) for u in enriched_units}
        trait_norms = {norm_text(t["name_vi"]) for t in traits_enriched}
        item_norms = {norm_text(i) for i in carry_items}

        scored: list[tuple[float, dict[str, Any], list[str]]] = []
        for ch_norm in self._challenger_comps_norm:
            raw = ch_norm.get("_challenger_raw") or {}
            hc = str(raw.get("headline_champion") or "")
            ht = list(raw.get("headline_traits") or [])
            ci = list(raw.get("core_items") or [])
            reasons: list[str] = []
            sc = TIER_SCORE_WEIGHT.get(ch_norm["tier"], 4.0) * 0.5
            if norm_text(hc) in unit_norms:
                sc += 35.0
                reasons.append(f"Trùng chủ lực {hc}")
            shared_tr = [t for t in ht if norm_text(t) in trait_norms]
            if shared_tr:
                sc += len(shared_tr) * 14.0
                reasons.append(f"Chung hệ {', '.join(shared_tr)}")
            shared_it = [i for i in ci if norm_text(i) in item_norms]
            if shared_it:
                sc += len(shared_it) * 6.0
                reasons.append(f"Chung trang bị {', '.join(shared_it[:2])}")
            if reasons:
                scored.append((sc, ch_norm, reasons))

        scored.sort(key=lambda x: -x[0])
        if not scored:
            scored = [(1.0, c, ["Đội hình top Thách Đấu gợi ý"]) for c in self._challenger_comps_norm[:3]]

        out: list[dict[str, Any]] = []
        for _, ch_norm, reasons in scored[:5]:
            raw = ch_norm.get("_challenger_raw") or {}
            guide = raw.get("guide") or {}
            placed = self.position_board(
                [{"name": u["name"], "cost": u["cost"], "star": u["star"], "role": u["role"], "items": u["items"], "row": u.get("row"), "col": u.get("col")} for u in ch_norm["units"]],
                carry_side="right",
            )["placements"]
            out.append({
                "id": ch_norm["id"],
                "title": raw.get("title", ch_norm["name"]),
                "tier": ch_norm["tier"],
                "damage_type": raw.get("damage_type", "Mixed"),
                "is_reroll": bool(raw.get("is_reroll")),
                "headline_champion": raw.get("headline_champion", ""),
                "headline_cost": int(raw.get("headline_cost") or 4),
                "headline_traits": list(raw.get("headline_traits") or []),
                "core_items": list(raw.get("core_items") or []),
                "core_item_icons": self._build_item_icons(list(raw.get("core_items") or [])),
                "summary": str(guide.get("summary") or f"Bài leo rank Thách Đấu xoay quanh {raw.get('headline_champion', '')}."),
                "strategy_notes": dict(guide.get("strategy_notes") or {}),
                "board": placed,
                "match_reason": " • ".join(reasons),
            })
        return out

    # ------------------------------------------------------------------
    # Tier 2: Custom Flex Synthesizer
    # ------------------------------------------------------------------
    def _assemble_flex_board(
        self,
        *,
        seed_champs: list[str],
        seed_traits: list[str],
        target_size: int = 8,
        prefer_alt_bridge: bool = False,
        avoid_unlockables: bool = False,
    ) -> tuple[list[dict[str, Any]], dict[str, int]]:
        """Assemble a role-balanced Set 19 board using synergy_combos.json bridge_champions & splash_traits."""
        board: list[dict[str, Any]] = []
        seen: set[str] = set()
        allowed_unlockables: set[str] = set()

        def _is_blocked_unlockable(champ_or_name: dict[str, Any] | str | None) -> bool:
            if not avoid_unlockables or not champ_or_name:
                return False
            if isinstance(champ_or_name, dict):
                ch = champ_or_name
            else:
                ch = self.store.find_champion(str(champ_or_name))
            ukey = str(ch.get("key") or "") if ch else ""
            uname = str(ch.get("name") or "") if ch else str(champ_or_name)
            if not self.store.is_unlockable(key=ukey, name=uname):
                return False
            return norm_text(uname) not in allowed_unlockables

        def _add_champ(nm: str, *, is_seed: bool = False) -> None:
            ch = self.store.find_champion(nm)
            if not ch:
                return
            un = norm_text(ch["name"])
            if is_seed:
                allowed_unlockables.add(un)
            elif _is_blocked_unlockable(ch):
                return
            if un not in seen:
                seen.add(un)
                board.append(ch)

        for nm in seed_champs:
            _add_champ(nm, is_seed=True)

        # Add champions for requested traits until each requested trait reaches at least its min breakpoint (or 2-3 units)
        seed_trait_norms = {norm_text(st) for st in seed_traits}
        for tr_nm in seed_traits:
            tr = self.store.find_trait(tr_nm)
            if not tr:
                continue
            bps = [b["count"] if isinstance(b, dict) else int(b) for b in (tr.get("breakpoints") or [])]
            min_bp = min(bps) if bps else 1
            target_for_trait = min(3, max(1, min_bp))
            cur_cnt = sum(1 for c in board if any(norm_text(t) == norm_text(tr["name_vi"]) for t in c.get("traits") or []))
            tr_champs = [self.store.find_champion(c) for c in (tr.get("champions") or [])]
            tr_champs = [
                c for c in tr_champs
                if c and norm_text(c["name"]) not in seen and not _is_blocked_unlockable(c)
            ]
            # Prefer bridge champions that also match another seed trait!
            tr_champs.sort(
                key=lambda c: (
                    sum(1 for t in c.get("traits") or [] if norm_text(t) in seed_trait_norms),
                    int(c.get("cost") or 1),
                    -((c.get("stats") or {}).get("avg_placement") or 4.5),
                ),
                reverse=True,
            )
            for cand in tr_champs:
                if cur_cnt >= target_for_trait or len(board) >= target_size - 2:
                    break
                _add_champ(cand["name"])
                cur_cnt += 1

        def _trait_counts() -> dict[str, int]:
            counts: dict[str, int] = {}
            for c in board:
                for t in c.get("traits") or []:
                    counts[t] = counts.get(t, 0) + 1
            return counts

        # Step 1: Add bridge champions from synergy_combos.json connecting current board traits
        bridges = self.store.synergy_combos.get("bridge_champions") or []
        tc = _trait_counts()
        scored_bridges = []
        for b in bridges:
            nm = b.get("name")
            if not nm or norm_text(nm) in seen or _is_blocked_unlockable(nm):
                continue
            b_traits = set(b.get("traits") or [])
            overlap = sum(1 for t in b_traits if t in tc or any(norm_text(t) == norm_text(st) for st in seed_traits))
            if overlap >= 1:
                avg_p = float(b.get("avg_placement") or 4.5)
                sc = overlap * 12.0 + float(b.get("meta_comp_count") or 1) * 0.5 + (5.0 - avg_p) * 3.0
                scored_bridges.append((sc, nm))
        scored_bridges.sort(key=lambda x: -x[0])
        if prefer_alt_bridge and len(scored_bridges) > 2:
            scored_bridges = scored_bridges[1:]

        for _, nm in scored_bridges:
            if len(board) >= target_size - 2:
                break
            _add_champ(nm)

        # Step 2: Ensure Role Balance (Frontline Tank + Attack Carry) via splash_traits
        splash_list = self.store.synergy_combos.get("splash_traits") or []

        def _has_tank() -> bool:
            return sum(1 for c in board if self.store.get_role(c["name"]) == "tank" or self.store.is_melee(c["name"])) >= 2

        def _has_carry() -> bool:
            return any(self.store.get_role(c["name"]) in ("ad_carry", "ap_carry", "carry") for c in board)

        if not _has_tank():
            for sp in splash_list:
                if sp.get("splash_role") == "frontline":
                    for u_nm in sp.get("best_splash_units") or []:
                        if norm_text(u_nm) not in seen and len(board) < target_size and not _is_blocked_unlockable(u_nm):
                            _add_champ(u_nm)
                        if _has_tank() or len(board) >= target_size:
                            break
                if _has_tank() or len(board) >= target_size:
                    break

        if not _has_carry() and len(board) < target_size:
            tc = _trait_counts()
            carry_cands = [
                c for c in self.store.champions_raw
                if norm_text(c["name"]) not in seen
                and not _is_blocked_unlockable(c)
                and self.store.get_role(c["name"]) in ("ad_carry", "ap_carry", "carry")
            ]
            carry_cands.sort(
                key=lambda c: (
                    sum(1 for t in c.get("traits") or [] if t in tc),
                    c.get("cost", 3),
                    -((c.get("stats") or {}).get("avg_placement") or 4.5),
                ),
                reverse=True,
            )
            if carry_cands:
                _add_champ(carry_cands[0]["name"])

        # Step 3: Fill remaining slots up to target_size maximizing trait breakpoints & splash value
        while len(board) < target_size:
            tc = _trait_counts()
            best_c = None
            best_sc = -999.0
            for c in self.store.champions_raw:
                if norm_text(c["name"]) in seen or _is_blocked_unlockable(c):
                    continue
                if norm_text(c["name"]) == "baron nashor" and len(board) + 2 > target_size:
                    continue
                tr_match = sum(1 for t in c.get("traits") or [] if t in tc)
                seed_tr_bonus = sum(10.0 for t in c.get("traits") or [] if norm_text(t) in seed_trait_norms)
                if tr_match == 0 and seed_tr_bonus == 0 and len(board) < target_size - 1:
                    continue
                role = self.store.get_role(c["name"])
                role_bonus = 3.0 if (not _has_tank() and role == "tank") or (not _has_carry() and "carry" in role) else 0.0
                avg_p = float((c.get("stats") or {}).get("avg_placement") or 4.5)
                sc = tr_match * 8.0 + seed_tr_bonus + role_bonus + int(c.get("cost") or 2) * 1.1 + (5.0 - avg_p) * 2.5
                if sc > best_sc:
                    best_sc = sc
                    best_c = c
            if not best_c:
                break
            _add_champ(best_c["name"])

        return board, _trait_counts()

    def _synthesize_custom_flex(
        self,
        *,
        champions: list[str],
        traits: list[str],
        items: list[str],
        emblems: list[str],
        avoid_unlockables: bool = False,
        limit: int = 2,
    ) -> list[dict[str, Any]]:
        """Synthesize Tier-2 Custom Flex Comps around user's selected champions, traits, emblems, and items."""
        resolved_champs: list[str] = []
        for nm in champions:
            ch = self.store.find_champion(nm)
            if ch and ch["name"] not in resolved_champs:
                resolved_champs.append(ch["name"])
        allowed_unlockables = {norm_text(nm) for nm in resolved_champs}

        resolved_traits: list[str] = []
        for tr_nm in traits:
            tr = self.store.find_trait(tr_nm)
            if tr and tr["name_vi"] not in resolved_traits:
                resolved_traits.append(tr["name_vi"])
        for emb in emblems + items:
            etr = self.store.resolve_emblem_trait(emb)
            if etr and etr not in resolved_traits:
                resolved_traits.append(etr)

        if not resolved_champs and not resolved_traits and not items:
            return []

        # If only items supplied, pick a top carry matching those items as seed
        if not resolved_champs and not resolved_traits and items:
            sel_item_norms = {norm_text(x) for x in items}
            for ch in sorted(self.store.champions_raw, key=lambda c: (-int(c.get("cost") or 1), (c.get("stats") or {}).get("avg_placement") or 4.5)):
                if avoid_unlockables and self.store.is_unlockable(key=ch.get("key"), name=ch.get("name")):
                    continue
                rec = {norm_text(x) for x in ((ch.get("stats") or {}).get("recommended_items_vi") or [])}
                if rec & sel_item_norms:
                    resolved_champs.append(ch["name"])
                    break

        results: list[dict[str, Any]] = []
        variants_cfg = [
            (8, False, "Lv8 Cân Bằng"),
            (9, True, "Lv9 Đẩy Trần"),
        ]
        for target_sz, alt_bridge, label_suffix in variants_cfg[:limit]:
            board_objs, tc = self._assemble_flex_board(
                seed_champs=resolved_champs,
                seed_traits=resolved_traits,
                target_size=target_sz,
                prefer_alt_bridge=alt_bridge,
                avoid_unlockables=avoid_unlockables,
            )
            if not board_objs:
                continue

            # Determine carry & tank on synthesized board
            carry_cands = [c for c in board_objs if self.store.get_role(c["name"]) in ("ad_carry", "ap_carry", "carry")]
            if not carry_cands:
                carry_cands = [c for c in board_objs if not self.store.is_melee(c["name"])] or board_objs
            carry_cands.sort(key=lambda c: (1 if c["name"] in resolved_champs else 0, c["cost"]), reverse=True)
            pc_name = carry_cands[0]["name"]

            tank_cands = [c for c in board_objs if self.store.get_role(c["name"]) == "tank" or self.store.is_melee(c["name"])]
            tank_cands = [c for c in tank_cands if c["name"] != pc_name] or tank_cands
            tank_cands.sort(key=lambda c: (1 if self.store.get_role(c["name"]) == "tank" else 0, c["cost"]), reverse=True)
            pt_name = tank_cands[0]["name"] if tank_cands else board_objs[0]["name"]

            # Build units with BiS items
            units = []
            for ch in board_objs:
                nm = ch["name"]
                role_raw = self.store.get_role(nm)
                role = "carry" if nm == pc_name else ("tank" if nm == pt_name or role_raw == "tank" else "other")
                rec_it = list(((ch.get("stats") or {}).get("recommended_items_vi") or [])[:3])
                units.append({
                    "key": ch["key"],
                    "name": nm,
                    "cost": ch["cost"],
                    "star": 2,
                    "is_core": nm in resolved_champs or nm in (pc_name, pt_name),
                    "priority": 1 if nm == pc_name else (2 if nm == pt_name else None),
                    "role": role,
                    "items": rec_it if (nm in (pc_name, pt_name) or nm in resolved_champs) else [],
                })

            formatted_traits = self._format_active_traits(tc)
            top_trait_lbl = " • ".join(t["name_vi"] for t in formatted_traits[:2])
            seed_lbl = " + ".join(resolved_champs[:3]) if resolved_champs else top_trait_lbl
            comp_name = f"Flex Tự Ghép: {seed_lbl} ({label_suffix})"

            sig = f"{','.join(sorted(resolved_champs))}|{','.join(sorted(resolved_traits))}|{target_sz}|{alt_bridge}"
            if avoid_unlockables:
                sig += "|avoid_ul=1"
            fid = f"flex_{hashlib.md5(sig.encode('utf-8')).hexdigest()[:12]}"

            pc_role = self.store.get_role(pc_name)
            dmg_prof = "AD" if pc_role == "ad_carry" else ("AP" if pc_role == "ap_carry" else "Mixed")

            raw_flex = {
                "id": fid,
                "name": comp_name,
                "tier": "FLEX",
                "is_custom_flex": True,
                "source_type": "custom_flex",
                "playstyle": f"Flex Tùy Biến ({label_suffix})",
                "comp_type": "fast9" if target_sz >= 9 else "flex",
                "difficulty": "Linh hoạt",
                "damage_profile": dmg_prof,
                "cost": sum(int(u["cost"]) * 3 for u in units),
                "team_code": "",
                "is_reroll": False,
                "strategy_level": target_sz,
                "target_level": target_sz,
                "stats": {
                    "avg_placement": 4.18 if not alt_bridge else 4.05,
                    "win_rate": 13.5 if not alt_bridge else 16.0,
                    "top4_rate": 56.5 if not alt_bridge else 59.0,
                    "pick_rate_lobby": 0.0,
                    "games": 0,
                },
                "traits": formatted_traits,
                "units": units,
                "early_board": None,
                "mid_board": None,
                "final_positioning": [],
                "summons": [],
                "level_progression": [],
                "flex_units": [],
                "item_holders": {},
                "cap_out_units": [],
                "unlock_requirements": [],
                "pivot_options": [],
                "effects": [],
                "augment_guidance": {
                    "priority_order": ["Trang bị", "Kinh tế", "Giao tranh"],
                    "trait_emblem_augments": [f"Vương Miện {t['name_vi']}" for t in formatted_traits[:3]],
                    "recommended_augments": [],
                },
            }

            reasons = []
            if resolved_champs:
                reasons.append(f"Ghép đủ {len(resolved_champs)}/{len(resolved_champs)} tướng bạn chọn ({', '.join(resolved_champs)})")
            if resolved_traits:
                reasons.append(f"Kích hoạt Tộc/Hệ mục tiêu: {', '.join(resolved_traits)}")
            reasons.append(f"Cân bằng tuyến đầu ({pt_name}) + chủ lực ({pc_name}) bằng Bridge & Splash Traits")

            payload = self._enrich_comp_payload(
                raw_flex,
                match_score=92.0 if not alt_bridge else 87.5,
                match_reasons=reasons,
                matched_champions=resolved_champs,
                matched_traits=[t["name_vi"] for t in formatted_traits if any(norm_text(t["name_vi"]) == norm_text(rt) for rt in resolved_traits)],
                matched_items=[],
                selected_items=items,
                avoid_unlockables=avoid_unlockables,
                allowed_unlockables=allowed_unlockables,
            )
            self._flex_cache[fid] = payload
            results.append(payload)

        return results

    # ------------------------------------------------------------------
    # Recommend & Lookup
    # ------------------------------------------------------------------
    def get_comp_by_id(self, comp_id: str) -> dict[str, Any] | None:
        if comp_id in self._flex_cache:
            return self._flex_cache[comp_id]
        raw_norm = self._comp_by_id.get(comp_id)
        if not raw_norm:
            return None
        return self._enrich_comp_payload(raw_norm, match_score=100.0)

    def recommend(
        self,
        *,
        champions: list[str] | None = None,
        traits: list[str] | None = None,
        items: list[str] | None = None,
        augments: list[str] | None = None,
        emblems: list[str] | None = None,
        playstyle: str = "",
        tier: str = "",
        avoid_unlockables: bool = False,
        limit: int = 20,
    ) -> dict[str, Any]:
        req_champs = [c for c in (champions or []) if str(c).strip()]
        req_traits = [t for t in (traits or []) if str(t).strip()]
        req_items = [i for i in (items or []) if str(i).strip()]
        req_augs = [a for a in (augments or []) if str(a).strip()]
        req_emblems = [e for e in (emblems or []) if str(e).strip()]
        limit_val = max(1, min(60, int(limit or 20)))

        # Resolve query tokens
        sel_champ_norms: list[str] = []
        for c in req_champs:
            ch = self.store.find_champion(c)
            sel_champ_norms.append(norm_text(ch["name"]) if ch else norm_text(c))

        sel_trait_norms: list[str] = []
        for t in req_traits:
            tr = self.store.find_trait(t)
            sel_trait_norms.append(norm_text(tr["name_vi"]) if tr else norm_text(t))

        sel_emblem_traits: list[str] = []
        for e in req_emblems + req_items:
            et = self.store.resolve_emblem_trait(e)
            if et:
                sel_emblem_traits.append(norm_text(et))

        sel_comp_keys: set[str] = set()
        sel_combined_norms: set[str] = set()
        for raw_i in req_items:
            it = self.store.find_item(raw_i)
            if it and it.get("category") == "component":
                sel_comp_keys.add(str(it["key"]))
            elif it:
                sel_combined_norms.add(norm_text(it["name_vi"]))
                for ck in it.get("components") or []:
                    sel_comp_keys.add(str(ck))
            else:
                sel_combined_norms.add(norm_text(raw_i))

        sel_aug_norms = [norm_text(a) for a in req_augs]
        allowed_unlockables = set(sel_champ_norms)
        has_user_inputs = bool(sel_champ_norms or sel_trait_norms or sel_comp_keys or sel_combined_norms or sel_aug_norms or sel_emblem_traits)

        # Tier 1: Score all 48 meta_comps_extended + 51 challenger_comps
        tier1_scored: list[tuple[float, dict[str, Any], dict[str, Any]]] = []
        want_flex_only = str(tier or "").strip().upper() == "FLEX"

        if not want_flex_only:
            all_tier1 = self._meta_comps_norm + self._challenger_comps_norm
            for comp in all_tier1:
                if not _matches_playstyle_filter(comp["comp_type"], playstyle):
                    continue
                if not _matches_tier_filter(comp["tier"], False, tier):
                    continue
                if avoid_unlockables:
                    has_blocked_unlockable = any(
                        self.store.is_unlockable(key=u.get("key"), name=u.get("name"))
                        and norm_text(u.get("name")) not in allowed_unlockables
                        for u in (comp.get("units") or [])
                    ) or any(
                        self.store.is_unlockable(name=ur.get("name"))
                        and norm_text(ur.get("name")) not in allowed_unlockables
                        for ur in (comp.get("unlock_requirements") or [])
                    )
                    if has_blocked_unlockable:
                        continue

                unit_names_norm = {norm_text(u["name"]): u for u in comp["units"]}
                trait_names_norm = {norm_text(t["name_vi"]): t for t in comp["traits"]}
                all_comp_items: set[str] = set()
                for u in comp["units"]:
                    for it_nm in u.get("items") or []:
                        all_comp_items.add(norm_text(it_nm))

                score = 0.0
                reasons: list[str] = []
                matched_champs: list[str] = []
                matched_traits: list[str] = []
                matched_items: list[str] = []

                # Multi-champion overlap
                for cn in sel_champ_norms:
                    if cn in unit_names_norm:
                        u_obj = unit_names_norm[cn]
                        score += 20.0 if u_obj.get("is_core") else 14.0
                        matched_champs.append(u_obj["name"])
                if sel_champ_norms and len(matched_champs) == len(sel_champ_norms):
                    score += 14.0
                if matched_champs:
                    reasons.append(f"Khớp {len(matched_champs)}/{len(sel_champ_norms)} tướng: {', '.join(matched_champs)}")

                # Multi-trait activation
                for tn in sel_trait_norms:
                    if tn in trait_names_norm:
                        score += 15.0 + int(trait_names_norm[tn].get("style") or 1)
                        matched_traits.append(trait_names_norm[tn]["name_vi"])
                if len(matched_traits) >= 2:
                    score += 10.0
                if matched_traits:
                    reasons.append(f"Kích hoạt hệ: {', '.join(matched_traits)}")

                # Emblem fit
                for etn in sel_emblem_traits:
                    if etn in trait_names_norm:
                        score += 15.0
                        t_disp = trait_names_norm[etn]["name_vi"]
                        if t_disp not in matched_traits:
                            matched_traits.append(t_disp)
                        reasons.append(f"Hợp Ấn {t_disp}")

                # Item & component BiS match
                for it_n in sel_combined_norms:
                    if it_n in all_comp_items:
                        score += 11.0
                        it_obj = self.store.find_item(it_n)
                        matched_items.append(it_obj["name_vi"] if it_obj else it_n)
                if sel_comp_keys:
                    craft_hits = 0
                    for it_n in all_comp_items:
                        rec = self.store.recipe_by_result_norm.get(it_n)
                        if rec and (rec.get("component_a_key") in sel_comp_keys or rec.get("component_b_key") in sel_comp_keys):
                            craft_hits += 1
                            if len(matched_items) < 4 and rec["result_vi"] not in matched_items:
                                matched_items.append(rec["result_vi"])
                    score += min(24.0, craft_hits * 5.0)
                    if craft_hits:
                        reasons.append(f"Mảnh đồ ghép được {craft_hits} BiS")

                # Augment fit
                aug_guid = comp.get("augment_guidance") or {}
                rec_augs_norm = {norm_text(a) for a in (aug_guid.get("recommended_augments") or []) + (aug_guid.get("trait_emblem_augments") or [])}
                aug_hits = sum(1 for an in sel_aug_norms if an in rec_augs_norm)
                if aug_hits:
                    score += aug_hits * 10.0
                    reasons.append(f"Khớp {aug_hits} Lõi nâng cấp")

                # Skip completely unrelated Tier 1 comps when user gave specific champion/trait filters and match is 0
                if (sel_champ_norms or sel_trait_norms or sel_emblem_traits) and not (matched_champs or matched_traits):
                    continue

                # Compute balanced match_score (0..100): up to 75 from input coverage + up to 25 from meta strength
                total_criteria = max(1, len(sel_champ_norms) + len(sel_trait_norms) + len(sel_emblem_traits) + (1 if (sel_comp_keys or sel_combined_norms) else 0) + len(sel_aug_norms))
                matched_units_cnt = len(matched_champs) + len(matched_traits) + (1 if matched_items else 0) + aug_hits
                coverage_ratio = min(1.0, matched_units_cnt / total_criteria) if has_user_inputs else 0.0

                stats = comp.get("stats") or {}
                avg_pl = float(stats.get("avg_placement") or 4.5)
                top4 = float(stats.get("top4_rate") or 50.0)
                meta_strength = (
                    TIER_SCORE_WEIGHT.get(comp["tier"], 4.0) * 1.1
                    + max(0.0, (5.2 - avg_pl) * 4.0)
                    + top4 * 0.08
                    + (2.0 if comp["source_type"] == "meta" else 0.0)
                )
                meta_capped = min(25.0, meta_strength)
                if has_user_inputs:
                    total_score = coverage_ratio * 74.0 + meta_capped + min(8.0, score * 0.05)
                else:
                    total_score = 55.0 + meta_capped

                tier1_scored.append((
                    total_score,
                    comp,
                    {
                        "reasons": reasons,
                        "matched_champs": matched_champs,
                        "matched_traits": matched_traits,
                        "matched_items": matched_items,
                    },
                ))

        tier1_scored.sort(key=lambda x: (-x[0], float((x[1].get("stats") or {}).get("avg_placement") or 4.5)))

        # Tier 2: Custom Flex synthesis
        flex_comps: list[dict[str, Any]] = []
        if has_user_inputs or want_flex_only:
            flex_comps = self._synthesize_custom_flex(
                champions=req_champs,
                traits=req_traits,
                items=req_items,
                emblems=req_emblems,
                avoid_unlockables=avoid_unlockables,
                limit=3 if want_flex_only else 2,
            )

        recommendations: list[dict[str, Any]] = []
        if want_flex_only:
            recommendations = flex_comps[:limit_val]
        else:
            # Determine if any Tier 1 comp fully covers all user champions/traits
            full_tier1_match = any(
                len(meta["matched_champs"]) >= len(sel_champ_norms)
                and len(meta["matched_traits"]) >= len(sel_trait_norms)
                for _, _, meta in tier1_scored[:5]
            )
            max_t1 = max(1, limit_val - len(flex_comps)) if flex_comps else limit_val
            tier1_enriched = [
                self._enrich_comp_payload(
                    comp,
                    match_score=min(99.0, max(35.0, sc)),
                    match_reasons=meta["reasons"],
                    matched_champions=meta["matched_champs"],
                    matched_traits=meta["matched_traits"],
                    matched_items=meta["matched_items"],
                    selected_items=req_items,
                    avoid_unlockables=avoid_unlockables,
                    allowed_unlockables=allowed_unlockables,
                )
                for sc, comp, meta in tier1_scored[:max_t1]
            ]

            if flex_comps and (not full_tier1_match or not tier1_enriched):
                # Unusual combo where no single meta comp covers everything -> Custom Flex near top!
                if tier1_enriched:
                    recommendations = [tier1_enriched[0]] + flex_comps + tier1_enriched[1:]
                else:
                    recommendations = flex_comps
            else:
                # Place Custom Flex right after top meta matches (slot 3 or end of top 4)
                if flex_comps and len(tier1_enriched) >= 3:
                    recommendations = tier1_enriched[:3] + flex_comps + tier1_enriched[3:]
                else:
                    recommendations = tier1_enriched + flex_comps

            recommendations = recommendations[:limit_val]

        custom_flex_count = sum(1 for r in recommendations if r.get("is_custom_flex"))
        return {
            "query": {
                "champions": req_champs,
                "traits": req_traits,
                "items": req_items,
                "augments": req_augs,
                "emblems": req_emblems,
                "playstyle": playstyle,
                "tier": tier,
                "avoid_unlockables": bool(avoid_unlockables),
                "limit": limit_val,
            },
            "total": len(recommendations),
            "meta_count": len(recommendations) - custom_flex_count,
            "custom_flex_count": custom_flex_count,
            "recommendations": recommendations,
        }
