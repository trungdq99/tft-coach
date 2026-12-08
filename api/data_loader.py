"""Data loader and asset URL resolver for TFT Coach FastAPI backend."""

from __future__ import annotations

import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Any

# Set 19 Melee & Role Classification Constants (aligned with scripts/flex_advisor.py)
MELEE_NAMED_UNITS: set[str] = {
    "renekton", "jax", "viego", "akali", "pyke", "graves", "yasuo", "yone",
    "lee sin", "mordekaiser", "vi", "smeech", "baron nashor", "rakan", "gwen", "nidalee",
    "camille", "briar", "kayn", "katarina", "qiyana", "evelynn", "nunu & willump",
    "zac", "yorick", "thresh", "garen", "leona", "shyvana", "ngo khong", "dr. mundo",
    "rell", "kobuko", "olaf", "taric", "elise", "kennen", "lillia", "sett", "annie",
    "gragas", "illaoi", "nasus", "amumu", "braum", "ekko", "galio", "k'sante", "swain", "tibbers",
}

FRONTLINE_TRAITS: set[str] = {
    "dung si", "ve si", "hat chinh", "bien dao", "phoi nhip", "quai vat solo", "hang dia",
}

MELEE_FIGHTER_TRAITS: set[str] = {
    "do te", "ngoai dao", "co phong", "ngau hung",
}

BACKLINE_CARRY_TRAITS: set[str] = {
    "xa thuat su", "nhac si tao hit", "phap su", "dien tiep", "phi thuong", "tango", "8-bit", "khuay dong", "goth",
}

ARCHETYPE_KEYWORDS: dict[str, set[str]] = {
    "AD_AS": {
        "cuong dao guinsoo", "thinh no thuy quai", "bua do", "kiem tu than",
        "cung xanh", "diet khong lo", "chuy doan con",
    },
    "AD_CRIT": {
        "vo cuc kiem", "cung xanh", "chuy doan con", "ban tay cong ly",
        "ao choang bong toi", "kiem tu than", "diet khong lo",
    },
    "AP_MANA": {
        "ngon giao shojin", "bua xanh", "gang bao thach", "mu phu thuy rabadon",
        "truong hu vo", "quy thu morello", "mu thich nghi", "quyen truong thien than",
    },
    "AP_AS": {
        "cuong dao guinsoo", "nanh nashor", "gang bao thach", "truong hu vo",
        "chuy doan con", "kiem sung hextech",
    },
    "FIGHTER": {
        "huyet kiem", "quyen nang khong lo", "mong vuot sterak", "ban tay cong ly",
        "ao choang bong toi", "vo cuc kiem",
    },
    "TANK": {
        "thu tuong thach giap", "giap mau warmog", "giap tam linh", "loi the ho ve",
        "vuong mien hoang gia", "ao choang lua", "giap gai", "vuot rong",
        "giap vai nguyet than", "no set", "trai tim kien dinh", "mu thich nghi",
    },
}

DEFAULT_BAG_SIZES: dict[int, int] = {
    1: 30,
    2: 25,
    3: 18,
    4: 10,
    5: 9,
    7: 9,
}

DEFAULT_SHOP_ODDS: dict[int, dict[int, int]] = {
    4: {1: 55, 2: 30, 3: 15, 4: 0, 5: 0},
    5: {1: 45, 2: 33, 3: 20, 4: 2, 5: 0},
    6: {1: 30, 2: 40, 3: 25, 4: 5, 5: 0},
    7: {1: 16, 2: 30, 3: 43, 4: 10, 5: 1},
    8: {1: 15, 2: 20, 3: 32, 4: 30, 5: 3},
    9: {1: 10, 2: 17, 3: 25, 4: 33, 5: 15},
    10: {1: 5, 2: 10, 3: 20, 4: 40, 5: 25},
}


def norm_text(s: str | None) -> str:
    """Strip Vietnamese diacritics, normalize đ/Đ, lowercase, and collapse spaces."""
    if not s:
        return ""
    text = unicodedata.normalize("NFD", str(s))
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D").lower().strip()
    return re.sub(r"\s+", " ", text)


def _compact_norm(s: str | None) -> str:
    """Alphanumeric-only normalized key for fuzzy alias lookup."""
    return re.sub(r"[^a-z0-9]", "", norm_text(s))


def clean_unlock_conditions(raw_conditions: list[str] | str | None) -> list[str]:
    """Split embedded newlines, trim whitespace, drop blanks, preserve order & deduplicate."""
    if not raw_conditions:
        return []
    raw_items = [raw_conditions] if isinstance(raw_conditions, str) else list(raw_conditions)
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in raw_items:
        if item is None:
            continue
        for line in str(item).replace("\r\n", "\n").replace("\r", "\n").split("\n"):
            text = line.strip()
            if text and text not in seen:
                seen.add(text)
                cleaned.append(text)
    return cleaned


def extract_unlock_level(conditions: list[str] | None) -> int | None:
    """Extract numeric player unlock level from Vietnamese unlock lines (e.g. 'Cấp mở khóa: 7', 'ở Cấp 8')."""
    if not conditions:
        return None
    for line in conditions:
        m = re.search(r"cấp\s*mở\s*khóa\s*:\s*(\d+)", line, re.IGNORECASE)
        if m:
            return int(m.group(1))
        m2 = re.search(r"(?:ở|từ)?\s*cấp\s+(?:độ\s+)?(\d+)", line, re.IGNORECASE)
        if m2:
            return int(m2.group(1))
    return None


def resolve_data_dir() -> Path:
    """Check ../data (repo root data) first and fall back to web/data."""
    env_dir = os.environ.get("TFT_DATA_DIR", "").strip()
    if env_dir:
        p = Path(env_dir)
        if p.is_dir():
            return p

    web_root = Path(__file__).resolve().parent.parent
    repo_data = web_root.parent / "data"
    web_data = web_root / "data"

    # Prefer ../data when required datasets exist there (local dev & tests)
    if (repo_data / "champions.json").is_file() and (repo_data / "meta_comps_extended.json").is_file():
        return repo_data
    if (web_data / "champions.json").is_file():
        return web_data
    if repo_data.is_dir():
        return repo_data
    return web_data


def _read_json(path: Path, default: Any = None) -> Any:
    if not path.is_file():
        return {} if default is None else default
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


class TFTDataStore:
    """In-memory indexed store of Set 19 TFT data and OP.GG/R2 asset manifest."""

    def __init__(self, data_dir: Path | None = None) -> None:
        self.data_dir = Path(data_dir) if data_dir else resolve_data_dir()
        self.web_root = Path(__file__).resolve().parent.parent
        self.repo_root = self.web_root.parent
        self._manifest_mtime: float | None = None
        self.load()

    def load(self) -> None:
        d = self.data_dir
        champions_doc = _read_json(d / "champions.json", {})
        items_doc = _read_json(d / "items.json", {})
        traits_doc = _read_json(d / "traits.json", {})
        augments_doc = _read_json(d / "augments.json", {})
        meta_doc = _read_json(d / "meta_comps_extended.json", {})
        synergy_doc = _read_json(d / "synergy_combos.json", {})
        flex_doc = _read_json(d / "item_holders_and_flex.json", {})

        self.patch: str = str(meta_doc.get("patch") or champions_doc.get("patch") or "19.1b")
        self.set_num: int = int(meta_doc.get("set") or champions_doc.get("set") or 19)

        self.champions_raw: list[dict[str, Any]] = list(champions_doc.get("champions") or [])
        self.components_raw: list[dict[str, Any]] = list(items_doc.get("components") or [])
        self.combined_raw: list[dict[str, Any]] = list(items_doc.get("combined_items") or [])
        self.other_items_raw: list[dict[str, Any]] = list(items_doc.get("other_items") or [])
        self.recipes_raw: list[dict[str, Any]] = list(items_doc.get("recipes") or [])
        self.traits_raw: list[dict[str, Any]] = list(traits_doc.get("traits") or [])
        self.augments_raw: list[dict[str, Any]] = list(augments_doc.get("augments") or [])

        self.meta_comps_raw: list[dict[str, Any]] = list(meta_doc.get("comps") or [])
        self.challenger_comps_raw: list[dict[str, Any]] = list(meta_doc.get("challenger_comps") or [])
        self.patch_balance_notes: list[dict[str, Any]] = list(meta_doc.get("patch_balance_notes") or [])

        self.synergy_combos: dict[str, Any] = dict(synergy_doc or {})
        self.item_holders_flex: dict[str, Any] = dict(flex_doc or {})
        self.econ_rules: dict[str, Any] = dict(self.item_holders_flex.get("econ_rules") or {})
        self.positioning_templates: dict[str, Any] = dict(
            self.item_holders_flex.get("positioning_templates") or {}
        )
        self.item_slam_tiers: dict[str, Any] = dict(
            self.item_holders_flex.get("item_slam_tiers") or {}
        )
        self.item_archetypes: dict[str, Any] = dict(
            self.item_holders_flex.get("item_archetypes") or {}
        )

        # Bag sizes
        raw_bags = self.econ_rules.get("bag_sizes") or {}
        self.bag_sizes: dict[int, int] = dict(DEFAULT_BAG_SIZES)
        for k, v in raw_bags.items():
            try:
                self.bag_sizes[int(k)] = int(v)
            except (TypeError, ValueError):
                pass

        # Index champions
        self.champ_by_key: dict[str, dict[str, Any]] = {}
        self.champ_by_norm: dict[str, dict[str, Any]] = {}
        self.champ_by_compact: dict[str, dict[str, Any]] = {}
        for ch in self.champions_raw:
            key = str(ch.get("key") or "")
            name = str(ch.get("name") or "")
            if key:
                self.champ_by_key[key] = ch
                self.champ_by_norm[norm_text(key)] = ch
            if name:
                self.champ_by_norm[norm_text(name)] = ch
                self.champ_by_compact[_compact_norm(name)] = ch
            api_name = str(ch.get("api_name") or "")
            if api_name:
                self.champ_by_norm[norm_text(api_name)] = ch
        # Extra friendly aliases
        if "nunu & willump" in self.champ_by_norm:
            self.champ_by_norm["nunu"] = self.champ_by_norm["nunu & willump"]
        if "dr. mundo" in self.champ_by_norm:
            self.champ_by_norm["mundo"] = self.champ_by_norm["dr. mundo"]
            self.champ_by_norm["dr mundo"] = self.champ_by_norm["dr. mundo"]
        if "k'sante" in self.champ_by_norm:
            self.champ_by_norm["ksante"] = self.champ_by_norm["k'sante"]

        # Role inference using meta_comps votes + items + traits
        role_votes: dict[str, dict[str, int]] = {}
        for comp in self.meta_comps_raw:
            for u in comp.get("units") or []:
                un = norm_text(u.get("name"))
                r = u.get("role")
                if un and r:
                    role_votes.setdefault(un, {})
                    role_votes[un][r] = role_votes[un].get(r, 0) + 1

        self.champ_role_map: dict[str, str] = {}
        for ch in self.champions_raw:
            un = norm_text(ch.get("name"))
            self.champ_role_map[un] = self._infer_role(ch, role_votes.get(un, {}))

        # Index items (components + combined + other)
        self.all_items_raw: list[dict[str, Any]] = (
            self.components_raw + self.combined_raw + self.other_items_raw
        )
        self.item_by_key: dict[str, dict[str, Any]] = {}
        self.item_by_norm: dict[str, dict[str, Any]] = {}
        self.item_by_compact: dict[str, dict[str, Any]] = {}
        self.component_by_key: dict[str, dict[str, Any]] = {}
        self.component_by_norm: dict[str, dict[str, Any]] = {}

        for comp_it in self.components_raw:
            k = str(comp_it.get("key") or "")
            nv = str(comp_it.get("name_vi") or "")
            if k:
                self.component_by_key[k] = comp_it
                self.component_by_norm[norm_text(k)] = comp_it
            if nv:
                self.component_by_norm[norm_text(nv)] = comp_it

        for it in self.all_items_raw:
            k = str(it.get("key") or "")
            nv = str(it.get("name_vi") or "")
            if k:
                self.item_by_key[k] = it
                self.item_by_norm[norm_text(k)] = it
                raw_k = norm_text(k).replace("da_", "").replace("tft_item_", "")
                self.item_by_norm[raw_k] = it
            if nv:
                self.item_by_norm[norm_text(nv)] = it
                self.item_by_compact[_compact_norm(nv)] = it

        # Index recipes by result key and normalized name
        self.recipe_by_result_key: dict[str, dict[str, Any]] = {}
        self.recipe_by_result_norm: dict[str, dict[str, Any]] = {}
        self.recipes_by_pair: dict[tuple[str, str], dict[str, Any]] = {}
        for rec in self.recipes_raw:
            rk = str(rec.get("result_key") or "")
            rv = str(rec.get("result_vi") or "")
            if rk:
                self.recipe_by_result_key[rk] = rec
            if rv:
                self.recipe_by_result_norm[norm_text(rv)] = rec
            ka = str(rec.get("component_a_key") or "")
            kb = str(rec.get("component_b_key") or "")
            if ka and kb:
                pair = tuple(sorted((ka, kb)))
                self.recipes_by_pair[pair] = rec

        # Index traits
        self.trait_by_key: dict[str, dict[str, Any]] = {}
        self.trait_by_norm: dict[str, dict[str, Any]] = {}
        self.trait_by_compact: dict[str, dict[str, Any]] = {}
        for tr in self.traits_raw:
            k = str(tr.get("key") or "")
            nv = str(tr.get("name_vi") or "")
            if k:
                self.trait_by_key[k] = tr
                self.trait_by_norm[norm_text(k)] = tr
            if nv:
                self.trait_by_norm[norm_text(nv)] = tr
                self.trait_by_compact[_compact_norm(nv)] = tr

        # Index augments
        self.augment_by_key: dict[str, dict[str, Any]] = {}
        self.augment_by_norm: dict[str, dict[str, Any]] = {}
        for aug in self.augments_raw:
            k = str(aug.get("key") or "")
            nv = str(aug.get("name_vi") or "")
            if k:
                self.augment_by_key[k] = aug
                self.augment_by_norm[norm_text(k)] = aug
            if nv:
                self.augment_by_norm[norm_text(nv)] = aug

        # Index synergy_combos helpers (all 32 Set 19 unlockable units + meta_comps_extended unlock_requirements)
        self.unlockable_by_key: dict[str, dict[str, Any]] = {}
        self.unlockable_by_norm: dict[str, dict[str, Any]] = {}
        for entry in self.synergy_combos.get("unlockable_units") or []:
            if not isinstance(entry, dict) or not entry.get("name"):
                continue
            conds = clean_unlock_conditions(entry.get("unlock_conditions"))
            lv = extract_unlock_level(conds)
            norm_entry = {
                **entry,
                "unlock_conditions": conds,
                "unlock_level": lv,
                "is_unlockable": True,
            }
            ukey = str(entry.get("key") or "").strip()
            uname = str(entry.get("name") or "").strip()
            if ukey:
                self.unlockable_by_key[ukey] = norm_entry
                self.unlockable_by_key[norm_text(ukey)] = norm_entry
            if uname:
                self.unlockable_by_norm[norm_text(uname)] = norm_entry

        # Also merge/index any unlock_requirements from meta_comps_extended
        for comp in self.meta_comps_raw:
            units_by_norm = {
                norm_text(u.get("name")): u
                for u in (comp.get("units") or [])
                if u.get("name")
            }
            for ur in comp.get("unlock_requirements") or []:
                if not isinstance(ur, dict) or not ur.get("name"):
                    continue
                uname = str(ur["name"]).strip()
                un = norm_text(uname)
                unit_match = units_by_norm.get(un)
                ukey = str(unit_match.get("key") or "").strip() if unit_match else ""
                if not ukey:
                    ch = self.find_champion(uname)
                    ukey = str(ch.get("key") or "").strip() if ch else ""
                conds = clean_unlock_conditions(ur.get("unlock_conditions"))
                lv = extract_unlock_level(conds)
                existing = (self.unlockable_by_key.get(ukey) if ukey else None) or self.unlockable_by_norm.get(un)
                if existing:
                    merged = clean_unlock_conditions(list(existing.get("unlock_conditions") or []) + conds)
                    existing["unlock_conditions"] = merged
                    if existing.get("unlock_level") is None:
                        existing["unlock_level"] = extract_unlock_level(merged)
                else:
                    norm_entry = {
                        "name": uname,
                        "key": ukey,
                        "cost": int(ur.get("cost") or 4),
                        "unlock_conditions": conds,
                        "unlock_level": lv,
                        "is_unlockable": True,
                    }
                    if ukey:
                        self.unlockable_by_key[ukey] = norm_entry
                        self.unlockable_by_key[norm_text(ukey)] = norm_entry
                    self.unlockable_by_norm[un] = norm_entry

        self.cap_out_by_norm: dict[str, dict[str, Any]] = {}
        for entry in self.synergy_combos.get("high_cost_cap_outs") or []:
            if isinstance(entry, dict) and entry.get("name"):
                self.cap_out_by_norm[norm_text(entry["name"])] = entry

        # Load asset manifest
        self._load_assets_manifest()

    def _load_assets_manifest(self) -> None:
        manifest_path = self.data_dir / "assets_manifest.json"
        if not manifest_path.is_file():
            # Also check repo data/assets_manifest.json if data_dir is web/data
            alt = self.repo_root / "data" / "assets_manifest.json"
            if alt.is_file():
                manifest_path = alt

        self.assets_manifest: dict[str, Any] = {}
        self._manifest_path: Path = manifest_path
        self._asset_index: dict[str, dict[str, dict[str, Any]]] = {
            "champions": {},
            "items": {},
            "traits": {},
            "augments": {},
        }
        if manifest_path.is_file():
            try:
                self._manifest_mtime = manifest_path.stat().st_mtime
                self.assets_manifest = _read_json(manifest_path, {})
            except Exception:
                self.assets_manifest = {}
        else:
            self._manifest_mtime = None

        for cat in ("champions", "items", "traits", "augments"):
            cat_idx = self._asset_index[cat]
            raw_cat = self.assets_manifest.get(cat)
            if isinstance(raw_cat, dict):
                for k, v in raw_cat.items():
                    if isinstance(v, dict):
                        cat_idx[norm_text(k)] = v
                        for field in ("name", "name_vi", "key"):
                            if v.get(field):
                                cat_idx[norm_text(v[field])] = v
            elif isinstance(raw_cat, list):
                for v in raw_cat:
                    if isinstance(v, dict):
                        for field in ("key", "name", "name_vi"):
                            if v.get(field):
                                cat_idx[norm_text(v[field])] = v
            by_name = (self.assets_manifest.get("by_name") or {}).get(cat)
            if isinstance(by_name, dict):
                for nm, v in by_name.items():
                    if isinstance(v, dict):
                        cat_idx[norm_text(nm)] = v
                    elif isinstance(v, str):
                        cat_idx[norm_text(nm)] = {"image_url": v}

    def ensure_fresh_assets(self) -> None:
        """Reload assets_manifest.json cleanly if created or updated after startup."""
        candidates = [self.data_dir / "assets_manifest.json", self.repo_root / "data" / "assets_manifest.json"]
        for cand in candidates:
            if cand.is_file():
                mtime = cand.stat().st_mtime
                if self._manifest_mtime is None or mtime != self._manifest_mtime:
                    self._load_assets_manifest()
                return

    @property
    def assets_manifest_loaded(self) -> bool:
        self.ensure_fresh_assets()
        return bool(self.assets_manifest)

    def _infer_role(self, champ: dict[str, Any], votes: dict[str, int]) -> str:
        un = norm_text(champ.get("name"))
        traits_norm = {norm_text(t) for t in (champ.get("traits") or [])}
        rec = [norm_text(x) for x in ((champ.get("stats") or {}).get("recommended_items_vi") or [])]

        tank_hits = sum(1 for x in rec[:3] if x in ARCHETYPE_KEYWORDS["TANK"])
        fighter_hits = sum(1 for x in rec[:3] if x in ARCHETYPE_KEYWORDS["FIGHTER"])
        ap_hits = sum(1 for x in rec[:3] if x in ARCHETYPE_KEYWORDS["AP_MANA"] or x in ARCHETYPE_KEYWORDS["AP_AS"])
        ad_hits = sum(1 for x in rec[:3] if x in ARCHETYPE_KEYWORDS["AD_AS"] or x in ARCHETYPE_KEYWORDS["AD_CRIT"])

        if tank_hits >= 2 or (votes.get("tank", 0) > votes.get("carry", 0) and tank_hits >= 1):
            return "tank"
        if un in MELEE_NAMED_UNITS:
            if tank_hits >= 1 and (traits_norm & FRONTLINE_TRAITS):
                return "tank"
            if fighter_hits >= 1 or (traits_norm & MELEE_FIGHTER_TRAITS):
                return "fighter"
            return "tank" if (traits_norm & FRONTLINE_TRAITS) else "fighter"
        if ap_hits > ad_hits:
            return "ap_carry"
        if ad_hits > 0:
            return "ad_carry"
        if traits_norm & FRONTLINE_TRAITS:
            return "tank"
        if traits_norm & BACKLINE_CARRY_TRAITS:
            return "carry"
        return "utility"

    def find_champion(self, name_or_key: str | None) -> dict[str, Any] | None:
        if not name_or_key:
            return None
        n = norm_text(name_or_key)
        if n in self.champ_by_norm:
            return self.champ_by_norm[n]
        c = _compact_norm(name_or_key)
        return self.champ_by_compact.get(c)

    def find_item(self, name_or_key: str | None) -> dict[str, Any] | None:
        if not name_or_key:
            return None
        n = norm_text(name_or_key)
        if n in self.item_by_norm:
            return self.item_by_norm[n]
        c = _compact_norm(name_or_key)
        return self.item_by_compact.get(c)

    def find_trait(self, name_or_key: str | None) -> dict[str, Any] | None:
        if not name_or_key:
            return None
        n = norm_text(name_or_key)
        if n in self.trait_by_norm:
            return self.trait_by_norm[n]
        c = _compact_norm(name_or_key)
        return self.trait_by_compact.get(c)

    def find_augment(self, name_or_key: str | None) -> dict[str, Any] | None:
        if not name_or_key:
            return None
        n = norm_text(name_or_key)
        return self.augment_by_norm.get(n)

    def get_role(self, name: str) -> str:
        ch = self.find_champion(name)
        if not ch:
            return "flex"
        return self.champ_role_map.get(norm_text(ch.get("name")), "flex")

    def is_melee(self, name: str) -> bool:
        ch = self.find_champion(name)
        if not ch:
            return False
        cn = norm_text(ch.get("name"))
        if cn in MELEE_NAMED_UNITS:
            return True
        return self.champ_role_map.get(cn, "flex") in ("tank", "fighter")

    def get_unlock_info(
        self,
        name_or_key: str | None = None,
        *,
        key: str | None = None,
        name: str | None = None,
    ) -> dict[str, Any]:
        """Return unlock metadata {'is_unlockable', 'unlock_level', 'unlock_conditions'} for a champion."""
        entry: dict[str, Any] | None = None
        for probe_k in (key, name_or_key):
            if probe_k:
                entry = (
                    self.unlockable_by_key.get(str(probe_k))
                    or self.unlockable_by_key.get(norm_text(probe_k))
                )
                if entry:
                    break
        if not entry:
            for probe_n in (name, name_or_key):
                if probe_n:
                    entry = self.unlockable_by_norm.get(norm_text(probe_n))
                    if entry:
                        break
        if not entry:
            ch = self.find_champion(name or name_or_key or key)
            if ch:
                ck = str(ch.get("key") or "")
                cn = norm_text(ch.get("name"))
                entry = (self.unlockable_by_key.get(ck) if ck else None) or self.unlockable_by_norm.get(cn)
        if not entry:
            return {
                "is_unlockable": False,
                "unlock_level": None,
                "unlock_conditions": [],
            }
        return {
            "is_unlockable": True,
            "unlock_level": entry.get("unlock_level"),
            "unlock_conditions": list(entry.get("unlock_conditions") or []),
        }

    def is_unlockable(
        self,
        name_or_key: str | None = None,
        *,
        key: str | None = None,
        name: str | None = None,
    ) -> bool:
        return bool(self.get_unlock_info(name_or_key, key=key, name=name)["is_unlockable"])

    def resolve_emblem_trait(self, item_name: str) -> str | None:
        it = self.find_item(item_name)
        if it and it.get("category") == "emblem":
            if it.get("affected_trait_vi"):
                return str(it["affected_trait_vi"])
            if it.get("affected_trait"):
                tr = self.find_trait(it["affected_trait"])
                return str(tr["name_vi"]) if tr else str(it["affected_trait"])
        n = norm_text(item_name)
        if n.startswith("an "):
            cand = n[3:].strip()
            tr = self.find_trait(cand)
            if tr:
                return str(tr["name_vi"])
        return None

    def _local_asset_url(self, category: str, local_path: str | None, key: str | None) -> str:
        """Return /local-assets/... URL if a local downloaded asset file exists on disk."""
        assets_dirs = [self.data_dir / "assets", self.repo_root / "data" / "assets"]
        if local_path:
            p = Path(local_path)
            if not p.is_absolute():
                for base in (self.repo_root, self.data_dir):
                    cand = base / p
                    if cand.is_file():
                        for root in assets_dirs:
                            try:
                                rel = cand.resolve().relative_to(root.resolve())
                                return f"/local-assets/{rel.as_posix()}"
                            except ValueError:
                                pass
        if key:
            for root in assets_dirs:
                cat_dir = root / category
                if cat_dir.is_dir():
                    for ext in (".png", ".webp", ".jpg", ".svg"):
                        cand = cat_dir / f"{key}{ext}"
                        if cand.is_file():
                            return f"/local-assets/{category}/{key}{ext}"
        return ""

    def resolve_image_url(
        self,
        category: str,
        key: str | None = None,
        name: str | None = None,
        fallback_obj: dict[str, Any] | None = None,
    ) -> str:
        """Resolve icon URL with ASSET_BASE_URL rewrite -> manifest OP.GG CDN -> JSON field -> /local-assets."""
        self.ensure_fresh_assets()
        asset_base = os.environ.get("ASSET_BASE_URL", "").strip().rstrip("/")
        cat_idx = self._asset_index.get(category, {})

        manifest_entry: dict[str, Any] | None = None
        for probe in (key, name):
            if probe:
                manifest_entry = cat_idx.get(norm_text(probe))
                if manifest_entry:
                    break

        cdn_url = ""
        local_path = ""
        if manifest_entry:
            cdn_url = str(manifest_entry.get("image_url") or "")
            local_path = str(manifest_entry.get("local_path") or "")

        if not cdn_url and fallback_obj:
            cdn_url = str(fallback_obj.get("image_url") or "")

        # Rewrite asset URL if ASSET_BASE_URL is configured (e.g., Cloudflare R2)
        if asset_base:
            if manifest_entry and manifest_entry.get("r2_key"):
                return f"{asset_base}/{str(manifest_entry['r2_key']).lstrip('/')}"
            if local_path:
                lp = local_path.replace("\\", "/")
                if "/assets/" in lp:
                    rel = lp.split("/assets/", 1)[1].lstrip("/")
                    return f"{asset_base}/{rel}"
                if lp.startswith("assets/"):
                    return f"{asset_base}/{lp[len('assets/'):]}"
                return f"{asset_base}/{category}/{Path(lp).name}"
            if cdn_url:
                filename = Path(cdn_url.split("?", 1)[0]).name or f"{key or norm_text(name)}.png"
                return f"{asset_base}/{category}/{filename}"
            if key:
                return f"{asset_base}/{category}/{key}.png"

        if cdn_url:
            return cdn_url

        local_url = self._local_asset_url(category, local_path, key)
        if local_url:
            return local_url
        return ""
