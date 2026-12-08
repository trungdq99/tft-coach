// compDetail.js — Redesigned OP.GG-style Comp Header + 3 Spacious Detail Tabs (Overview, Roadmap, Analytics)

import {
  costClass,
  costHexColor,
  costLabel,
  costTextClass,
  escapeHtml,
  formatInt,
  formatNum,
  formatPct,
  imgTag,
  placementClass,
  showToast,
  tierBadgeClass,
  tierDisplayLabel,
  traitStyleClass,
  unlockTriggerAttrs,
} from "./api.js";
import { mountInteractiveHexBoard, renderMiniHexBoardHtml } from "./hexBoard.js";
import { renderPowerCurveTab } from "./powerChart.js";

const UNLOCK_STORAGE_KEY = "tft_coach_unlocked_champs_v1";

function loadUnlockedMap() {
  try {
    const raw = localStorage.getItem(UNLOCK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveUnlockedMap(map) {
  try {
    localStorage.setItem(UNLOCK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function normKey(name) {
  return String(name || "").trim().toLowerCase();
}

function cleanConditionLines(lines) {
  if (!Array.isArray(lines)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of lines) {
    for (const part of String(raw || "").split(/\r?\n/)) {
      const s = part.trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  return out;
}

/**
 * Builds a lookup map of champion name (lowercased) -> enriched unlock & catalog info
 */
function buildChampLookup(comp, state) {
  const map = new Map();

  for (const ch of state?.catalog?.champions || []) {
    const k = normKey(ch.name);
    if (!k) continue;
    map.set(k, {
      name: ch.name,
      cost: ch.cost,
      image_url: ch.image_url || "",
      is_unlockable: Boolean(ch.is_unlockable),
      unlock_level: ch.unlock_level ?? null,
      unlock_conditions: cleanConditionLines(ch.unlock_conditions),
    });
  }

  const mergeEntry = (entry, forceUnlock = false) => {
    const k = normKey(entry?.name);
    if (!k) return;
    const prev = map.get(k) || {};
    const conds = cleanConditionLines(entry.unlock_conditions);
    map.set(k, {
      name: entry.name || prev.name || "",
      cost: entry.cost ?? prev.cost ?? 1,
      image_url: entry.image_url || prev.image_url || "",
      is_unlockable: Boolean(forceUnlock || entry.is_unlockable || prev.is_unlockable || conds.length),
      unlock_level: entry.unlock_level ?? prev.unlock_level ?? null,
      unlock_conditions: conds.length ? conds : prev.unlock_conditions || [],
    });
  };

  for (const u of comp?.units || []) mergeEntry(u, false);
  for (const su of comp?.situational_units || []) mergeEntry(su, false);
  for (const ur of comp?.unlock_requirements || []) mergeEntry(ur, true);
  for (const ur of comp?.build_path?.unlock_requirements || []) mergeEntry(ur, true);

  return map;
}

function collectUnlockRequirements(comp, champLookup) {
  const result = [];
  const seen = new Set();

  const addReq = (item) => {
    const k = normKey(item?.name);
    if (!k || seen.has(k)) return;
    seen.add(k);
    const meta = champLookup.get(k) || {};
    const conds = cleanConditionLines(item.unlock_conditions || meta.unlock_conditions);
    result.push({
      name: item.name || meta.name || "",
      cost: Number(item.cost ?? meta.cost ?? 4) || 4,
      image_url: item.image_url || meta.image_url || "",
      unlock_level: item.unlock_level ?? meta.unlock_level ?? null,
      unlock_conditions: conds.length
        ? conds
        : ["Hoàn thành điều kiện mở khóa đặc biệt của tướng này trong trận."],
    });
  };

  for (const ur of comp?.unlock_requirements || []) addReq(ur);
  for (const ur of comp?.build_path?.unlock_requirements || []) addReq(ur);
  for (const u of comp?.units || []) {
    if (u?.is_unlockable || champLookup.get(normKey(u?.name))?.is_unlockable) {
      addReq(u);
    }
  }

  return result;
}

function enrichUnit(unit, champLookup) {
  if (!unit) return unit;
  const meta = champLookup.get(normKey(unit.name)) || {};
  const isUnlockable = Boolean(unit.is_unlockable || meta.is_unlockable);
  const unlockConditions = cleanConditionLines(
    unit.unlock_conditions?.length ? unit.unlock_conditions : meta.unlock_conditions
  );
  return {
    ...unit,
    cost: Number(unit.cost ?? meta.cost ?? 1) || 1,
    image_url: unit.image_url || meta.image_url || "",
    is_unlockable: isUnlockable,
    unlock_level: unit.unlock_level ?? meta.unlock_level ?? null,
    unlock_conditions: unlockConditions,
  };
}

/**
 * Unified Champion Tile across Header, Variants, Situational Units, Item Holders, Boards, and Stats.
 */
function renderChampTile(
  rawUnit,
  {
    champLookup = new Map(),
    matchedSet = new Set(),
    size = "md", // "sm" | "md" | "lg"
    showName = true,
    showItems = true,
    showCostPill = true,
    showRoleBadges = true,
    showVarBadge = false,
  } = {}
) {
  const unit = enrichUnit(rawUnit, champLookup);
  if (!unit?.name) return "";

  const costVal = Math.min(7, Math.max(1, parseInt(unit.cost, 10) || 1));
  const cClass = costClass(costVal);
  const cTextClass = costTextClass(costVal);
  const isMatched = matchedSet.has(unit.name);
  const sizeCls = size === "lg" ? "champ-tile-lg" : size === "sm" ? "champ-tile-sm" : "";

  const roleBadge = showRoleBadges
    ? unit.is_primary_carry
      ? `<span class="role-badge role-badge-1st" title="Chủ lực Tấn Công (1st Công)">1st</span>`
      : unit.is_primary_tank
      ? `<span class="role-badge role-badge-2nd" title="Chủ lực Phòng Thủ (2nd Thủ)">2nd</span>`
      : ""
    : "";

  const starBadge =
    showRoleBadges && (unit.target_3star || Number(unit.star) >= 3)
      ? `<span class="star3-badge" title="Ưu tiên lên 3★">3★</span>`
      : "";

  const varBadge = showVarBadge && unit.is_var ? `<span class="var-badge">VAR</span>` : "";

  const icons = showItems
    ? Array.isArray(unit.item_icons) && unit.item_icons.length
      ? unit.item_icons.slice(0, 3)
      : (unit.items || []).slice(0, 3).map((n) => ({ name: n, image_url: "" }))
    : [];

  const itemsHtml = icons.length
    ? `<div class="bis-items-row">
        ${icons
          .map((it) =>
            imgTag({
              src: it.image_url,
              alt: it.name || "",
              title: it.name || "",
              className: "bis-item-icon",
              fallbackLabel: it.name || "I",
            })
          )
          .join("")}
      </div>`
    : "";

  const unlockAttrs = unit.is_unlockable ? unlockTriggerAttrs(unit) : "";
  const lockBadge = unit.is_unlockable
    ? `<span class="unlock-lock-badge" title="Tướng mở khóa — Nhấn để xem nhiệm vụ">🔒</span>`
    : "";

  const titleAttr = `${unit.name} (${costLabel(costVal)})${unit.is_unlockable ? " · Tướng mở khóa (nhấn xem nhiệm vụ)" : ""}`;

  return `
    <div class="champ-tile ${sizeCls}" title="${escapeHtml(titleAttr)}">
      <div
        class="champ-frame ${cClass} ${isMatched ? "is-matched" : ""} ${unit.is_unlockable ? "is-unlockable" : ""}"
        ${unlockAttrs}
        ${unit.is_unlockable ? 'role="button" tabindex="0"' : ""}
      >
        ${imgTag({
          src: unit.image_url,
          alt: unit.name,
          className: "champ-portrait",
          fallbackLabel: unit.name,
          fallbackColor: costHexColor(costVal),
        })}
        ${showCostPill ? `<span class="cost-pill ${cClass}">${costVal}</span>` : ""}
        ${lockBadge}
        ${roleBadge}
        ${starBadge}
        ${varBadge}
        ${itemsHtml}
      </div>
      ${
        showName
          ? `<div class="champ-name-caption ${cTextClass}">${escapeHtml(unit.name)}</div>`
          : ""
      }
    </div>
  `;
}

// =========================================================
// COMP HEADER
// =========================================================
export function renderCompHeader({ headerEl, comp, state, onToggleBookmark }) {
  if (!headerEl) return;
  if (!comp) {
    headerEl.innerHTML = `<div class="empty-state">Chọn một đội hình từ danh sách để xem phân tích chi tiết.</div>`;
    return;
  }

  const champLookup = buildChampLookup(comp, state);
  const unlockReqs = collectUnlockRequirements(comp, champLookup);
  const matchedSet = new Set([
    ...(state?.filters?.champions || []),
    ...(comp.matched_champions || []),
  ]);
  const stats = comp.stats || {};
  const isBookmarked = Boolean(state?.bookmarks?.has(comp.id));
  const tierClass = tierBadgeClass(comp.tier, comp.is_custom_flex);
  const tierText = tierDisplayLabel(comp.tier, comp.is_custom_flex);

  const traitsHtml = (comp.traits || [])
    .map((tr) => {
      const styleCls = traitStyleClass(tr.style);
      const name = tr.name_vi || tr.name || "";
      return `
        <span class="trait-pill ${styleCls}" title="${escapeHtml(name)} (${escapeHtml(tr.count)})">
          ${imgTag({ src: tr.image_url, alt: name, fallbackLabel: name })}
          <span class="trait-count">${escapeHtml(tr.count)}</span>
          <span class="trait-name">${escapeHtml(name)}</span>
        </span>
      `;
    })
    .join("");

  const unitsHtml = (comp.units || [])
    .map((u) =>
      renderChampTile(u, {
        champLookup,
        matchedSet,
        size: "md",
        showName: true,
        showItems: true,
      })
    )
    .join("");

  const atk = comp.primary_attack_carry;
  const def = comp.primary_defense_tank;

  headerEl.innerHTML = `
    <div class="header-card-grid">
      <div class="hc-identity">
        <div class="tier-badge tier-badge-lg ${tierClass}">${escapeHtml(tierText)}</div>
        <div class="hc-title-meta">
          <div class="hc-name-row">
            <h2 class="hc-name">${escapeHtml(comp.name)}</h2>
            ${comp.is_custom_flex ? `<span class="flex-badge">FLEX TỰ GHÉP</span>` : ""}
            ${
              unlockReqs.length
                ? `<span class="unlock-warning-pill" title="Đội hình có ${unlockReqs.length} tướng cần làm nhiệm vụ mở khóa trong trận">🔒 ${unlockReqs.length} tướng mở khóa</span>`
                : ""
            }
          </div>
          <div class="hc-pills">
            ${comp.playstyle ? `<span class="playstyle-pill">◈ ${escapeHtml(comp.playstyle)}</span>` : ""}
            ${comp.difficulty ? `<span class="difficulty-pill">${escapeHtml(comp.difficulty)}</span>` : ""}
            ${comp.damage_profile ? `<span class="picker-option-badge">${escapeHtml(comp.damage_profile)}</span>` : ""}
          </div>
          ${
            atk?.name || def?.name
              ? `<div class="hc-duos-summary">
                  ${
                    atk?.name
                      ? `<span><strong class="role-label-1st">1st Công:</strong> <span class="${costTextClass(atk.cost)}">${escapeHtml(atk.name)}</span></span>`
                      : ""
                  }
                  ${
                    def?.name
                      ? `<span><strong class="role-label-2nd">2nd Thủ:</strong> <span class="${costTextClass(def.cost)}">${escapeHtml(def.name)}</span></span>`
                      : ""
                  }
                </div>`
              : ""
          }
        </div>
      </div>

      <div class="hc-center">
        <div class="traits-strip">${traitsHtml}</div>
        <div class="champion-strip">${unitsHtml}</div>
      </div>

      <div class="hc-right">
        <div class="hc-actions">
          <button
            type="button"
            class="action-icon-btn"
            id="btn-copy-team-code"
            title="Sao chép mã đội hình TFT"
          >
            ⎘ Mã đội hình
          </button>
          <button
            type="button"
            class="action-icon-btn ${isBookmarked ? "bookmarked" : ""}"
            id="btn-bookmark-comp"
            title="Lưu đội hình"
          >
            ${isBookmarked ? "★ Đã lưu" : "☆ Lưu"}
          </button>
        </div>

        <div class="hc-stats-grid">
          <div>
            <div class="stat-col-label">Vị trí TB</div>
            <div class="stat-col-value ${placementClass(stats.avg_placement)}">${formatNum(stats.avg_placement, 2)}</div>
          </div>
          <div>
            <div class="stat-col-label">Tỉ lệ chọn</div>
            <div class="stat-col-value">${formatPct(stats.pick_rate_lobby ?? 0, 2)}</div>
          </div>
          <div>
            <div class="stat-col-label">Tỉ lệ thắng</div>
            <div class="stat-col-value">${formatPct(stats.win_rate ?? 0, 2)}</div>
          </div>
          <div>
            <div class="stat-col-label">Top 4%</div>
            <div class="stat-col-value stat-good">${formatPct(stats.top4_rate ?? 0, 2)}</div>
          </div>
          <div>
            <div class="stat-col-label">Trận</div>
            <div class="stat-col-value">${formatInt(stats.games ?? 0)}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("btn-copy-team-code")?.addEventListener("click", async () => {
    const code = comp.team_code || "";
    if (!code) {
      showToast("Đội hình Flex Tự Ghép chưa có mã đội hình cố định.", "info");
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Đã sao chép mã đội hình: ${code.slice(0, 18)}...`, "success");
    } catch {
      showToast(`Mã đội hình: ${code}`, "info");
    }
  });

  document.getElementById("btn-bookmark-comp")?.addEventListener("click", () => {
    onToggleBookmark?.(comp.id);
  });
}

// =========================================================
// TAB 1: TỔNG QUAN & XẾP BÀI (overview)
// =========================================================
function renderUnlockGuideCardHtml(unlockReqs, unlockedMap, champLookup) {
  if (!unlockReqs.length) return "";
  const total = unlockReqs.length;
  const doneCount = unlockReqs.filter((u) => Boolean(unlockedMap[normKey(u.name)])).length;

  return `
    <section class="unlock-guide-card" aria-label="Nhiệm vụ mở khóa tướng trong đội hình">
      <div class="unlock-guide-header">
        <div>
          <h3 class="section-title">
            🔒 Nhiệm vụ mở khóa tướng trong đội hình
          </h3>
          <div class="section-subtitle">
            Tướng mở khóa chỉ xuất hiện trong cửa hàng sau khi bạn hoàn thành điều kiện dưới đây trong trận.
          </div>
        </div>
        <div class="unlock-guide-actions">
          <span class="unlock-guide-progress" id="unlock-guide-progress">
            ${doneCount}/${total} đã mở khóa
          </span>
          <button
            type="button"
            class="btn-ghost btn-reset-unlocks ${doneCount > 0 ? "" : "hidden"}"
            id="btn-reset-unlock-checks"
            title="Bỏ đánh dấu các nhiệm vụ mở khóa"
          >
            ↺ Đặt lại
          </button>
        </div>
      </div>

      <div class="unlock-mission-grid">
        ${unlockReqs
          .map((ur) => {
            const key = normKey(ur.name);
            const isDone = Boolean(unlockedMap[key]);
            const costVal = Math.min(7, Math.max(1, parseInt(ur.cost, 10) || 4));
            const unitMock = {
              name: ur.name,
              cost: costVal,
              image_url: ur.image_url,
              is_unlockable: true,
              unlock_level: ur.unlock_level,
              unlock_conditions: ur.unlock_conditions,
            };
            return `
              <label class="unlock-mission-item ${isDone ? "is-done" : ""}" data-unlock-key="${escapeHtml(key)}">
                <input
                  type="checkbox"
                  class="unlock-checkbox"
                  data-unlock-champ="${escapeHtml(key)}"
                  ${isDone ? "checked" : ""}
                  aria-label="Đánh dấu đã mở khóa ${escapeHtml(ur.name)}"
                />
                <div class="unlock-mission-portrait">
                  ${renderChampTile(unitMock, {
                    champLookup,
                    size: "sm",
                    showName: false,
                    showItems: false,
                    showCostPill: true,
                    showRoleBadges: false,
                  })}
                </div>
                <div class="unlock-mission-body">
                  <div class="unlock-mission-top">
                    <span class="unlock-mission-name ${costTextClass(costVal)}">${escapeHtml(ur.name)}</span>
                    <span class="cost-pill ${costClass(costVal)}">${costVal}G</span>
                    ${
                      ur.unlock_level
                        ? `<span class="unlock-level-pill">Mở từ Cấp ${escapeHtml(ur.unlock_level)}</span>`
                        : ""
                    }
                  </div>
                  <ul class="unlock-steps-list">
                    ${ur.unlock_conditions.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
                  </ul>
                </div>
              </label>
            `;
          })
          .join("")}
      </div>
    </section>
  `;
}

function renderFocusSpotlightCard(title, cls, hero, champLookup) {
  if (!hero || !hero.name) {
    return `
      <div class="priority-hero-card ${cls}">
        <div class="priority-card-title">${escapeHtml(title)}</div>
        <div class="empty-note">Chưa xác định tướng mục tiêu.</div>
      </div>
    `;
  }

  const enriched = enrichUnit(hero, champLookup);
  const costVal = Math.min(7, Math.max(1, parseInt(enriched.cost, 10) || 1));
  const icons = enriched.item_icons?.length
    ? enriched.item_icons
    : (enriched.items || []).map((n) => ({ name: n, image_url: "" }));

  return `
    <div class="priority-hero-card ${cls}">
      <div class="priority-card-title">${escapeHtml(title)}</div>
      <div class="priority-hero-head">
        ${renderChampTile(enriched, {
          champLookup,
          size: "lg",
          showName: false,
          showItems: false,
          showCostPill: true,
          showRoleBadges: false,
        })}
        <div class="priority-hero-info">
          <div class="priority-hero-name ${costTextClass(costVal)}">${escapeHtml(enriched.name)}</div>
          <div class="priority-hero-meta">
            <span>${costLabel(costVal)}</span>
            <span>·</span>
            <span>${enriched.target_3star ? "Mục tiêu 3★" : "Mục tiêu 2★"}</span>
            ${enriched.is_unlockable ? `<span>· 🔒 Mở khóa</span>` : ""}
          </div>
        </div>
      </div>
      <div class="priority-bis-list">
        ${
          icons.length
            ? icons
                .map(
                  (it) => `
                <div class="bis-item-pill">
                  ${imgTag({ src: it.image_url, alt: it.name, className: "bis-item-icon", fallbackLabel: it.name })}
                  <span>${escapeHtml(it.name)}</span>
                </div>
              `
                )
                .join("")
            : `<div class="empty-note">Tùy chọn trang bị linh hoạt theo đồ nhặt được.</div>`
        }
      </div>
      ${enriched.reason ? `<div class="priority-hero-reason">${escapeHtml(enriched.reason)}</div>` : ""}
    </div>
  `;
}

function renderOverviewTab(containerEl, comp, state, { onSwitchVariant, onToggleCheck }) {
  const champLookup = buildChampLookup(comp, state);
  const unlockReqs = collectUnlockRequirements(comp, champLookup);
  const unlockedMap = loadUnlockedMap();

  const ov = comp.overview || {};
  const ip = comp.item_priority || {};
  const variants =
    Array.isArray(ov.variants) && ov.variants.length
      ? ov.variants
      : Array.isArray(comp.variants) && comp.variants.length
      ? comp.variants
      : [
          {
            id: "base",
            label: "Đội hình cơ bản",
            description: "Khung đội hình tiêu chuẩn mạnh nhất",
            units: comp.units || [],
            positioning: comp.positioning || [],
          },
        ];

  let activeVariantIdx = Math.min(state?.activeVariantIdx || 0, variants.length - 1);
  if (activeVariantIdx < 0) activeVariantIdx = 0;

  const atk = ip.attack_carry || comp.primary_attack_carry || {};
  const def = ip.defense_tank || comp.primary_defense_tank || {};
  const targets3 =
    Array.isArray(ip.three_star_targets) && ip.three_star_targets.length
      ? ip.three_star_targets
      : comp.three_star_targets || [];

  const situational = ov.situational_units || comp.situational_units || [];
  const emblems = ov.emblems_summary || comp.emblems_summary || [];
  const components = ov.key_components || comp.key_components || [];
  const artifacts = ov.artifact_recommendations || comp.artifact_recommendations || [];
  const augGuidance = ov.augment_guidance || comp.augment_guidance || {};

  const artifactGroups = new Map();
  for (const a of artifacts) {
    const unitName = a.target_unit || atk?.name || "Chủ lực";
    if (!artifactGroups.has(unitName)) artifactGroups.set(unitName, []);
    artifactGroups.get(unitName).push(a);
  }
  const unitLookup = new Map((comp.units || []).map((u) => [u.name, u]));

  const renderVariantPreview = (variant) => {
    const vUnits = Array.isArray(variant?.units) && variant.units.length ? variant.units : comp.units || [];
    const hasStats = variant?.pick_rate !== undefined || variant?.avg_placement !== undefined;
    return `
      <div class="variant-preview-bar">
        <div class="variant-units-strip">
          ${vUnits
            .map((u) =>
              renderChampTile(u, {
                champLookup,
                size: "sm",
                showName: true,
                showItems: true,
                showVarBadge: true,
              })
            )
            .join("")}
        </div>
        <div class="variant-stats-bar">
          ${variant?.description ? `<span class="variant-desc-text">${escapeHtml(variant.description)}</span>` : ""}
          ${
            hasStats
              ? `<span class="variant-stat-chip">Chọn: <strong>${formatPct(variant.pick_rate ?? 0, 2)}</strong></span>
                 <span class="variant-stat-chip">TB: <strong class="${placementClass(variant.avg_placement)}">${formatNum(variant.avg_placement, 2)}</strong></span>`
              : `<span class="variant-stat-chip"><strong>${vUnits.length}</strong> tướng</span>`
          }
        </div>
      </div>
    `;
  };

  const priorityOrder = Array.isArray(augGuidance.priority_order) ? augGuidance.priority_order : [];
  const emblemAugs = Array.isArray(augGuidance.trait_emblem_augments) ? augGuidance.trait_emblem_augments : [];
  const recAugs = Array.isArray(augGuidance.recommended_augments) ? augGuidance.recommended_augments : [];

  containerEl.innerHTML = `
    <div class="overview-stack">
      ${renderUnlockGuideCardHtml(unlockReqs, unlockedMap, champLookup)}

      <!-- Interactive 4x7 Hex Board + Variants Selector -->
      <section class="section-card">
        <div class="section-header">
          <div>
            <h3 class="section-title">Biến thể &amp; Sơ đồ đội hình 4×7</h3>
            <div class="section-subtitle">Chọn biến thể để cập nhật bàn cờ bên dưới và kiểm tra quy tắc Set 19</div>
          </div>
          <div class="variant-pills-row" id="variant-pills-row" role="tablist" aria-label="Biến thể đội hình">
            ${variants
              .map((v, idx) => {
                const label = v.label || (idx === 0 ? "Đội hình cơ bản" : `Biến thể ${idx}`);
                return `
                  <button
                    type="button"
                    class="variant-pill ${idx === activeVariantIdx ? "active" : ""}"
                    data-variant-idx="${idx}"
                    role="tab"
                    aria-selected="${idx === activeVariantIdx ? "true" : "false"}"
                  >
                    <span>${escapeHtml(label)}</span>
                    ${v.emblem_badge ? `<span class="picker-option-badge">${escapeHtml(v.emblem_badge)}</span>` : ""}
                    ${
                      v.avg_placement !== undefined
                        ? `<span class="variant-pill-avg ${placementClass(v.avg_placement)}">${formatNum(v.avg_placement, 2)}</span>`
                        : ""
                    }
                  </button>
                `;
              })
              .join("")}
          </div>
        </div>

        <div id="variant-preview-container">
          ${renderVariantPreview(variants[activeVariantIdx])}
        </div>

        <div id="overview-hex-board-mount" style="margin-top:14px;"></div>
      </section>

      <!-- Carry & Tank BiS Spotlight + 3★ Targets -->
      <section class="spotlight-grid">
        ${renderFocusSpotlightCard("Chủ lực Tấn Công (1st Công)", "is-attack", atk, champLookup)}
        ${renderFocusSpotlightCard("Chủ lực Phòng Thủ (2nd Thủ)", "is-defense", def, champLookup)}

        <div class="priority-hero-card is-three-star">
          <div class="priority-card-title" style="color:var(--accent-gold);">
            Ưu tiên lên 3★ (Roll &amp; Bể tướng)
          </div>
          ${
            targets3.length
              ? `<div class="three-star-list">
                  ${targets3
                    .map((t) => {
                      const enrichedT = enrichUnit(t, champLookup);
                      return `
                        <div class="three-star-item">
                          ${renderChampTile(enrichedT, {
                            champLookup,
                            size: "sm",
                            showName: false,
                            showItems: false,
                            showRoleBadges: false,
                          })}
                          <div class="three-star-info">
                            <div class="three-star-head">
                              <strong class="${costTextClass(enrichedT.cost)}">${escapeHtml(enrichedT.name)}</strong>
                              <span class="level-badge">Roll cấp ${escapeHtml(t.roll_level || "?")}</span>
                            </div>
                            <div class="three-star-meta">
                              Bể tướng: <strong>${escapeHtml(t.pool_size ?? "?")}</strong> · Cần <strong>${escapeHtml(t.copies_needed ?? 9)}</strong> bản
                            </div>
                            ${t.reason ? `<div class="three-star-reason">${escapeHtml(t.reason)}</div>` : ""}
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<div class="empty-note">Đội hình Fast 8/9 — ưu tiên giữ vàng lên cấp và đánh bằng khung tướng 2★ thay vì roll 3★ sớm.</div>`
          }
        </div>
      </section>

      <!-- Augments, Emblems, Components, Artifacts & Situational -->
      <div class="overview-subgrid">
        <div class="subcard-stack">
          <div class="section-card">
            <div class="section-header">
              <h3 class="section-title">Lõi nâng cấp &amp; Ấn đội hình</h3>
            </div>
            ${
              priorityOrder.length
                ? `<div class="aug-priority-row">
                    <span class="aug-priority-label">Thứ tự ưu tiên:</span>
                    ${priorityOrder
                      .map((p, i) => `<span class="picker-option-badge">${i + 1}. ${escapeHtml(p)}</span>`)
                      .join("")}
                  </div>`
                : ""
            }
            ${
              recAugs.length || emblemAugs.length
                ? `<div class="aug-chips-wrap">
                    ${emblemAugs
                      .map((a) => `<span class="emblem-aug-chip">◆ ${escapeHtml(a)}</span>`)
                      .join("")}
                    ${recAugs
                      .slice(0, 6)
                      .map((a) => `<span class="rec-aug-chip">${escapeHtml(typeof a === "string" ? a : a.name || "")}</span>`)
                      .join("")}
                  </div>`
                : ""
            }
            ${augGuidance.note ? `<div class="empty-note" style="margin-top:8px;">${escapeHtml(augGuidance.note)}</div>` : ""}

            <div class="emblems-section-divider"></div>
            ${
              emblems.length
                ? `<div class="emblems-list">
                    ${emblems
                      .map(
                        (em) => `
                      <div class="emblem-badge-card" title="Người cầm: ${escapeHtml(em.holder || "")}">
                        ${imgTag({ src: em.image_url, alt: em.name || em.trait, fallbackLabel: em.trait || "Ấn" })}
                        <div>
                          <div class="emblem-name">${escapeHtml(em.name || em.trait)}</div>
                          <div class="emblem-holder">
                            ${em.holder ? `Cầm: ${escapeHtml(em.holder)}` : escapeHtml(em.priority || "Ưu tiên")}
                          </div>
                        </div>
                      </div>
                    `
                      )
                      .join("")}
                  </div>`
                : `<div class="empty-note">Không yêu cầu Ấn bắt buộc.</div>`
            }
          </div>

          <div class="section-card">
            <div class="section-header">
              <h3 class="section-title">Mảnh trang bị cần ưu tiên</h3>
            </div>
            ${
              components.length
                ? `<div class="components-row">
                    ${components
                      .map(
                        (cp) => `
                      <div class="component-count-card" title="${escapeHtml(cp.name)} ×${escapeHtml(cp.count)}">
                        ${imgTag({ src: cp.image_url, alt: cp.name, fallbackLabel: cp.name })}
                        <span class="qty-pill">×${escapeHtml(cp.count ?? 1)}</span>
                      </div>
                    `
                      )
                      .join("")}
                  </div>`
                : `<div class="empty-note">Chưa có thống kê mảnh thành phần.</div>`
            }
          </div>
        </div>

        <div class="subcard-stack">
          <div class="section-card">
            <div class="section-header">
              <h3 class="section-title">
                Tướng tùy tình huống
                <span class="help-dot" title="Tướng kẹp thêm ở cấp 8-9 hoặc khi ra Ấn/nhiều vàng">?</span>
              </h3>
            </div>
            ${
              situational.length
                ? `<div class="situational-grid">
                    ${situational
                      .map((su) => {
                        const enrichedSu = enrichUnit(su, champLookup);
                        return `
                          <div class="situational-item" title="${escapeHtml(su.when || "")}">
                            ${renderChampTile(enrichedSu, {
                              champLookup,
                              size: "sm",
                              showName: false,
                              showItems: false,
                              showRoleBadges: false,
                            })}
                            <div class="situational-info">
                              <div class="situational-name ${costTextClass(enrichedSu.cost)}">
                                ${escapeHtml(enrichedSu.name)}
                              </div>
                              <div class="situational-when">
                                ${escapeHtml(su.when || su.role || "Kẹp cuối trận")}
                              </div>
                            </div>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>`
                : `<div class="empty-note">Không có tướng tùy tình huống bổ sung.</div>`
            }
          </div>

          <div class="section-card">
            <div class="section-header">
              <h3 class="section-title">Tạo tác đội hình (Artifacts)</h3>
            </div>
            ${
              artifactGroups.size
                ? `<div class="artifacts-list">
                    ${Array.from(artifactGroups.entries())
                      .map(([unitName, list]) => {
                        const uInfo = enrichUnit(unitLookup.get(unitName) || { name: unitName }, champLookup);
                        return `
                          <div class="artifact-unit-row">
                            ${renderChampTile(uInfo, {
                              champLookup,
                              size: "sm",
                              showName: false,
                              showItems: false,
                              showRoleBadges: false,
                            })}
                            <div class="artifact-items-strip">
                              ${list
                                .slice(0, 4)
                                .map((art) => {
                                  const avgArt = Number(art.avg_placement);
                                  const deltaStr = Number.isFinite(avgArt)
                                    ? `#${avgArt.toFixed(2)}`
                                    : art.reason || "";
                                  const deltaCls = Number.isFinite(avgArt) ? placementClass(avgArt) : "";
                                  return `
                                    <div class="artifact-item-chip" title="${escapeHtml(art.name)} — ${escapeHtml(art.reason || "")}">
                                      ${imgTag({ src: art.image_url, alt: art.name, fallbackLabel: art.name })}
                                      <span class="artifact-delta ${deltaCls}">${escapeHtml(deltaStr)}</span>
                                    </div>
                                  `;
                                })
                                .join("")}
                            </div>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>`
                : `<div class="empty-note">Chưa có khuyến nghị Tạo tác cụ thể.</div>`
            }
          </div>
        </div>
      </div>
    </div>
  `;

  // Bind Unlock Mission Checkboxes (persisted in localStorage, instant UI sync)
  const syncUnlockProgressUi = (updatedMap) => {
    const done = unlockReqs.filter((u) => Boolean(updatedMap[normKey(u.name)])).length;
    const progressEl = containerEl.querySelector("#unlock-guide-progress");
    if (progressEl) {
      progressEl.textContent = `${done}/${unlockReqs.length} đã mở khóa`;
    }
    const resetBtn = containerEl.querySelector("#btn-reset-unlock-checks");
    if (resetBtn) {
      resetBtn.classList.toggle("hidden", done === 0);
    }
  };

  containerEl.querySelectorAll(".unlock-checkbox").forEach((cb) => {
    cb.addEventListener("change", () => {
      const champKey = cb.dataset.unlockChamp;
      if (!champKey) return;
      const latestMap = loadUnlockedMap();
      if (cb.checked) latestMap[champKey] = true;
      else delete latestMap[champKey];
      saveUnlockedMap(latestMap);
      cb.closest(".unlock-mission-item")?.classList.toggle("is-done", cb.checked);
      syncUnlockProgressUi(latestMap);
      onToggleCheck?.(comp, latestMap);
    });
  });

  containerEl.querySelector("#btn-reset-unlock-checks")?.addEventListener("click", () => {
    const latestMap = loadUnlockedMap();
    for (const ur of unlockReqs) {
      delete latestMap[normKey(ur.name)];
    }
    saveUnlockedMap(latestMap);
    containerEl.querySelectorAll(".unlock-checkbox").forEach((cb) => {
      cb.checked = false;
      cb.closest(".unlock-mission-item")?.classList.remove("is-done");
    });
    syncUnlockProgressUi(latestMap);
    onToggleCheck?.(comp, latestMap);
  });

  // Mount Interactive 4x7 Hex Board
  const boardMount = containerEl.querySelector("#overview-hex-board-mount");
  const initialPos =
    Array.isArray(variants[activeVariantIdx]?.positioning) && variants[activeVariantIdx].positioning.length
      ? variants[activeVariantIdx].positioning
      : comp.positioning || [];

  const boardController = mountInteractiveHexBoard({
    containerEl: boardMount,
    initialPlacements: initialPos,
    initialTips: ov.positioning_tips || comp.positioning_tips || [],
    unlockLookup: champLookup,
  });

  // Bind Variant Pills
  const previewEl = containerEl.querySelector("#variant-preview-container");
  containerEl.querySelectorAll(".variant-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const idx = Number(pill.dataset.variantIdx);
      if (!Number.isFinite(idx) || !variants[idx]) return;
      if (state) state.activeVariantIdx = idx;

      containerEl.querySelectorAll(".variant-pill").forEach((el) => {
        const active = Number(el.dataset.variantIdx) === idx;
        el.classList.toggle("active", active);
        el.setAttribute("aria-selected", active ? "true" : "false");
      });

      const chosen = variants[idx];
      if (previewEl) previewEl.innerHTML = renderVariantPreview(chosen);
      const nextPos =
        Array.isArray(chosen?.positioning) && chosen.positioning.length
          ? chosen.positioning
          : comp.positioning || [];
      boardController?.updateFromVariant(nextPos, ov.positioning_tips || comp.positioning_tips || []);
      onSwitchVariant?.(idx, chosen);
    });
  });
}

// =========================================================
// TAB 2: LỘ TRÌNH & TRANG BỊ (roadmap)
// =========================================================
function renderRoadmapTab(containerEl, comp, state, { onSelectComp, onToggleItemFromMatrix }) {
  const champLookup = buildChampLookup(comp, state);
  const bp = comp.build_path || {};
  const ip = comp.item_priority || {};

  const levels = Array.isArray(bp.level_progression) ? bp.level_progression : [];
  const early = bp.early_board || {};
  const mid = bp.mid_board || {};
  const finalPos =
    Array.isArray(bp.final_positioning) && bp.final_positioning.length
      ? bp.final_positioning
      : comp.positioning || [];
  const holders = bp.item_holders || {};
  const pivots = Array.isArray(bp.pivot_options) ? bp.pivot_options : [];

  const atk = ip.attack_carry || comp.primary_attack_carry || {};
  const def = ip.defense_tank || comp.primary_defense_tank || {};
  const matrix =
    Array.isArray(ip.component_matrix) && ip.component_matrix.length
      ? ip.component_matrix
      : state?.catalog?.recipes || [];
  const craftList = Array.isArray(ip.craftable_from_selected) ? ip.craftable_from_selected : [];
  const craftableSet = new Set(craftList.map((x) => x.result || x.result_vi || x.name || x));
  const carousel = Array.isArray(ip.carousel_priority) ? ip.carousel_priority : [];
  const slams = Array.isArray(ip.universal_slams) ? ip.universal_slams : [];

  containerEl.innerHTML = `
    <div class="roadmap-stack">
      <!-- Level Progression -->
      <section class="section-card">
        <div class="section-header">
          <div>
            <h3 class="section-title">Tiến trình lên cấp &amp; Chuyển khung</h3>
            <div class="section-subtitle">Khung tướng gợi ý qua từng mốc cấp độ để giữ máu và kích Tộc/Hệ</div>
          </div>
          <span class="difficulty-pill">Mục tiêu cấp: <strong>${escapeHtml(comp.strategy_level || 8)}</strong></span>
        </div>
        ${
          levels.length
            ? `<div class="level-timeline">
                ${levels
                  .map(
                    (lv) => `
                  <div class="level-step-card">
                    <div class="level-step-head">
                      <span class="level-badge">Cấp ${escapeHtml(lv.level)}</span>
                      ${lv.win_rate ? `<span class="stat-good" style="font-weight:700;">${formatPct(lv.win_rate, 1)} Win</span>` : ""}
                    </div>
                    <div class="level-units-chips">
                      ${(lv.units || [])
                        .map((uName) => {
                          const info = enrichUnit({ name: uName }, champLookup);
                          return `<span class="level-unit-chip ${costClass(info.cost)}" ${info.is_unlockable ? unlockTriggerAttrs(info) : ""}>
                            <span class="${costTextClass(info.cost)}">${escapeHtml(info.name)}</span>
                            ${info.is_unlockable ? `<span title="Tướng mở khóa">🔒</span>` : ""}
                          </span>`;
                        })
                        .join("")}
                    </div>
                    ${
                      lv.active_traits?.length
                        ? `<div class="level-traits-line">${escapeHtml(lv.active_traits.join(" · "))}</div>`
                        : ""
                    }
                  </div>
                `
                  )
                  .join("")}
              </div>`
            : `<div class="empty-note">Chưa có dữ liệu từng cấp chi tiết cho đội hình này.</div>`
        }
      </section>

      <!-- Early / Mid / Final Mini 4x7 Coordinate Boards -->
      <section class="boards-trio">
        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Đầu trận · Cấp ${escapeHtml(early.level || 5)}</h3>
            ${early.win_rate ? `<span class="stat-good" style="font-weight:700;">${formatPct(early.win_rate, 1)}</span>` : ""}
          </div>
          ${renderMiniHexBoardHtml(early.units || [], champLookup)}
        </div>

        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Giữa trận · Cấp ${escapeHtml(mid.level || 7)}</h3>
            ${mid.win_rate ? `<span class="stat-good" style="font-weight:700;">${formatPct(mid.win_rate, 1)}</span>` : ""}
          </div>
          ${renderMiniHexBoardHtml(mid.units || [], champLookup)}
        </div>

        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Hoàn thiện (4×7)</h3>
          </div>
          ${renderMiniHexBoardHtml(finalPos, champLookup)}
        </div>
      </section>

      <!-- Item Holders + Pivot Options -->
      <section class="two-col-grid">
        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Tướng giữ đồ đầu trận (Item Holders)</h3>
          </div>
          ${
            holders.primary_carry
              ? `<div class="holder-target-banner">
                  Giữ trang bị cho <strong class="${costTextClass(atk?.cost)}">${escapeHtml(holders.primary_carry)}</strong>
                  ${holders.carry_items?.length ? `<span>(${escapeHtml(holders.carry_items.join(" · "))})</span>` : ""}
                </div>`
              : ""
          }
          ${
            Array.isArray(holders.recommended_holders) && holders.recommended_holders.length
              ? `<div class="holders-list">
                  ${holders.recommended_holders
                    .map((h) => {
                      const rawObj = typeof h === "string" ? { name: h } : h;
                      const enrichedH = enrichUnit(rawObj, champLookup);
                      const costVal = Math.min(7, Math.max(1, parseInt(enrichedH.cost, 10) || 1));
                      return `
                        <div class="holder-row">
                          <div class="holder-row-left">
                            ${renderChampTile(enrichedH, {
                              champLookup,
                              size: "sm",
                              showName: false,
                              showItems: false,
                              showRoleBadges: false,
                            })}
                            <div>
                              <div class="holder-name ${costTextClass(costVal)}">
                                ${escapeHtml(enrichedH.name)}
                              </div>
                              <div class="holder-reason">
                                ${escapeHtml(rawObj.reason || (rawObj.traits ? rawObj.traits.join(" · ") : "Tướng giữ trang bị tốt đầu trận"))}
                              </div>
                            </div>
                          </div>
                          <span class="cost-pill ${costClass(costVal)}">${costLabel(costVal)}</span>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<div class="empty-note">Dùng tướng 1–2 vàng cùng hệ Công/Phép để giữ đồ đầu trận.</div>`
          }
        </div>

        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Lối xoay bài linh hoạt (Pivot Options)</h3>
          </div>
          ${
            pivots.length
              ? `<div class="pivots-list">
                  ${pivots
                    .map(
                      (pv) => `
                    <button
                      type="button"
                      class="pivot-btn-card"
                      data-pivot-id="${escapeHtml(pv.target_comp_id)}"
                    >
                      <div>
                        <div class="pivot-title">
                          <span class="tier-badge tier-badge-sm ${tierBadgeClass(pv.tier)}">${escapeHtml(pv.tier || "A")}</span>
                          <span>${escapeHtml(pv.target_comp_name)}</span>
                        </div>
                        <div class="pivot-shared">
                          Chung ${pv.shared_units?.length || 0} tướng: ${escapeHtml((pv.shared_units || []).slice(0, 5).join(", "))}
                        </div>
                      </div>
                      <div class="pivot-right">
                        <div class="${placementClass(pv.avg_placement)}" style="font-weight:700;">${formatNum(pv.avg_placement, 2)}</div>
                        <div class="pivot-go">Chuyển bài →</div>
                      </div>
                    </button>
                  `
                    )
                    .join("")}
                </div>`
              : `<div class="empty-note">Chưa có bài xoay tương ứng.</div>`
          }
        </div>
      </section>

      <!-- Carousel Priority & Universal Slams -->
      <section class="two-col-grid">
        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Ưu tiên Vòng Đi Chợ (Carousel)</h3>
          </div>
          ${
            carousel.length
              ? `<div class="carousel-list">
                  ${carousel
                    .map(
                      (c, i) => `
                    <div class="emblem-badge-card" title="${escapeHtml(c.reason || "")}">
                      <span class="picker-option-badge">#${i + 1}</span>
                      ${imgTag({ src: c.image_url, alt: c.name || c, fallbackLabel: c.name || c })}
                      <div>
                        <div class="emblem-name">${escapeHtml(c.name || c)}</div>
                        ${c.reason ? `<div class="emblem-holder">${escapeHtml(c.reason)}</div>` : ""}
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div class="empty-note">Ưu tiên mảnh trang bị cho Chủ lực 1st Công (${escapeHtml(atk?.name || "Carry")}) và Chống chịu (${escapeHtml(def?.name || "Tank")}).</div>`
          }
        </div>

        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Trang bị ghép sớm giữ máu (Universal Slams)</h3>
          </div>
          ${
            slams.length
              ? `<div class="slams-list">
                  ${slams
                    .map(
                      (s) => `
                    <div class="slam-row">
                      <div class="slam-left">
                        ${imgTag({ src: s.image_url, alt: s.name || s, className: "bis-item-icon", fallbackLabel: s.name || s })}
                        <span class="slam-name">${escapeHtml(s.name || s)}</span>
                      </div>
                      <span class="slam-note">${escapeHtml(s.note || s.tier || "Ghép sớm")}</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div class="empty-note">Ghép sớm Cuồng Đao, Vô Cực, Giáp Lửa hoặc Thú Tượng để giữ chuỗi thắng.</div>`
          }
        </div>
      </section>

      <!-- Component Crafting Matrix -->
      <section class="section-card">
        <div class="section-header">
          <div>
            <h3 class="section-title">Ma trận ghép trang bị</h3>
            <div class="section-subtitle">
              ${
                craftableSet.size
                  ? `Đang làm nổi bật <strong class="stat-good">${craftableSet.size}</strong> trang bị ghép được từ mảnh bạn chọn`
                  : "Nhấn vào trang bị bên dưới hoặc chọn mảnh ở thanh tìm kiếm để lọc công thức"
              }
            </div>
          </div>
        </div>
        ${
          craftList.length
            ? `<div class="craft-highlight-row">
                ${craftList
                  .map((cf) => {
                    const name = cf.result || cf.result_vi || cf.name || "";
                    return `
                      <div class="craft-recipe-card is-craftable">
                        ${imgTag({ src: cf.image_url, alt: name, fallbackLabel: name })}
                        <div class="craft-recipe-info">
                          <div class="craft-recipe-name">${escapeHtml(name)}</div>
                          <div class="craft-recipe-parts">
                            ${escapeHtml(cf.component_a || "")} + ${escapeHtml(cf.component_b || "")}
                            ${cf.recommended_for ? ` · Cho ${escapeHtml(cf.recommended_for)}` : ""}
                          </div>
                        </div>
                        <span class="match-badge">${escapeHtml(cf.craft_type || "Ghép được")}</span>
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
            : ""
        }
        <div class="craft-matrix-grid">
          ${matrix
            .slice(0, 36)
            .map((rc) => {
              const resName = rc.result || rc.result_vi || rc.name || rc.result_key;
              const compA = rc.component_a || rc.component_a_vi || "";
              const compB = rc.component_b || rc.component_b_vi || "";
              const isCraftable = craftableSet.has(resName) || Boolean(rc.craftable);
              return `
                <div
                  class="craft-recipe-card ${isCraftable ? "is-craftable" : ""} ${rc.needed_for_comp ? "is-bis-needed" : ""}"
                  data-craft-item="${escapeHtml(resName)}"
                  role="button"
                  tabindex="0"
                >
                  ${imgTag({ src: rc.image_url, alt: resName, fallbackLabel: resName })}
                  <div class="craft-recipe-info">
                    <div class="craft-recipe-name">${escapeHtml(resName)}</div>
                    <div class="craft-recipe-parts">${escapeHtml(compA)} + ${escapeHtml(compB)}</div>
                  </div>
                  ${
                    isCraftable
                      ? `<span class="match-badge">Ghép được</span>`
                      : rc.needed_for_comp
                      ? `<span class="picker-option-badge" style="color:var(--accent-gold);">BiS</span>`
                      : ""
                  }
                </div>
              `;
            })
            .join("")}
        </div>
      </section>
    </div>
  `;

  containerEl.querySelectorAll("[data-pivot-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.pivotId;
      if (id) onSelectComp?.(id);
    });
  });

  if (onToggleItemFromMatrix) {
    containerEl.querySelectorAll("[data-craft-item]").forEach((el) => {
      el.addEventListener("click", () => onToggleItemFromMatrix(el.dataset.craftItem));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggleItemFromMatrix(el.dataset.craftItem);
        }
      });
    });
  }
}

// =========================================================
// TAB 3: THỐNG KÊ NÂNG CAO (analytics)
// =========================================================
function renderAnalyticsTab(containerEl, comp, state) {
  const champLookup = buildChampLookup(comp, state);
  const winningList = Array.isArray(comp.recent_winning_comps) ? comp.recent_winning_comps : [];
  const statRows = Array.isArray(comp.champion_item_stats) ? [...comp.champion_item_stats] : [];

  containerEl.innerHTML = `
    <div class="analytics-stack">
      <div id="analytics-power-mount"></div>

      <!-- Recent Winning Comps -->
      <section class="section-card">
        <div class="section-header">
          <div>
            <h3 class="section-title">Đội hình thắng gần đây (Giáo án Thách Đấu)</h3>
            <div class="section-subtitle">Các biến thể thực chiến từ bậc Thách Đấu có khung tướng tương đồng</div>
          </div>
          <span class="difficulty-pill">Tìm thấy <strong>${winningList.length}</strong> bài đấu</span>
        </div>
        ${
          winningList.length
            ? `<div class="challenger-grid">
                ${winningList
                  .map((ch) => {
                    const boardUnits = Array.isArray(ch.board) ? ch.board : [];
                    return `
                      <div class="challenger-card">
                        <div class="challenger-head">
                          <div>
                            <div class="challenger-title">${escapeHtml(ch.title)}</div>
                            <div class="challenger-meta">
                              Chủ lực: <strong>${escapeHtml(ch.headline_champion || "")}</strong>
                              ${ch.damage_type ? ` · ${escapeHtml(ch.damage_type)}` : ""}
                              ${ch.is_reroll ? " · Reroll" : ""}
                            </div>
                          </div>
                          <span class="tier-badge tier-badge-sm ${tierBadgeClass(ch.tier)}">${escapeHtml(ch.tier || "A")}</span>
                        </div>

                        ${ch.match_reason ? `<div class="match-badge" style="align-self:flex-start;">${escapeHtml(ch.match_reason)}</div>` : ""}

                        ${
                          ch.headline_traits?.length
                            ? `<div class="traits-strip">
                                ${ch.headline_traits.map((tr) => `<span class="trait-pill">${escapeHtml(tr)}</span>`).join("")}
                              </div>`
                            : ""
                        }

                        ${
                          boardUnits.length
                            ? `<div class="challenger-units-strip">
                                ${boardUnits
                                  .map((u) =>
                                    renderChampTile(u, {
                                      champLookup,
                                      size: "sm",
                                      showName: true,
                                      showItems: true,
                                      showRoleBadges: false,
                                    })
                                  )
                                  .join("")}
                              </div>`
                            : ""
                        }

                        ${
                          Array.isArray(ch.core_item_icons) && ch.core_item_icons.length
                            ? `<div class="challenger-items-row">
                                <strong class="challenger-items-label">Đồ lõi:</strong>
                                ${ch.core_item_icons
                                  .map(
                                    (it) => `
                                  <span class="bis-item-pill">
                                    ${imgTag({ src: it.image_url, alt: it.name, className: "bis-item-icon", fallbackLabel: it.name })}
                                    <span>${escapeHtml(it.name)}</span>
                                  </span>
                                `
                                  )
                                  .join("")}
                              </div>`
                            : ""
                        }

                        ${ch.summary ? `<div class="challenger-summary">${escapeHtml(ch.summary)}</div>` : ""}
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
            : `<div class="empty-note">Chưa tìm thấy giáo án Thách Đấu trùng khớp trực tiếp với bộ khung này.</div>`
        }
      </section>

      <!-- Champion & Item Stats Table -->
      <section class="section-card" id="analytics-champ-stats-section"></section>
    </div>
  `;

  // Mount Power Curve Chart
  const powerMount = containerEl.querySelector("#analytics-power-mount");
  renderPowerCurveTab(powerMount, comp);

  // Render Sortable Champion & Item Stats Table
  const statsSection = containerEl.querySelector("#analytics-champ-stats-section");
  if (!statsSection) return;

  if (!statRows.length) {
    statsSection.innerHTML = `<div class="empty-state">Chưa có dữ liệu thống kê Tướng &amp; Trang bị.</div>`;
    return;
  }

  let sortKey = "avg_placement";
  let sortAsc = true;

  const paintStatsTable = () => {
    statRows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "string" || typeof bv === "string") {
        return sortAsc
          ? String(av || "").localeCompare(String(bv || ""), "vi")
          : String(bv || "").localeCompare(String(av || ""), "vi");
      }
      const na = Number(av ?? 999);
      const nb = Number(bv ?? 999);
      return sortAsc ? na - nb : nb - na;
    });

    const arrow = (k) => (sortKey === k ? (sortAsc ? " ▲" : " ▼") : "");

    statsSection.innerHTML = `
      <div class="section-header">
        <div>
          <h3 class="section-title">
            Thống kê Tướng &amp; Trang bị BiS
            <span class="beta-badge">Beta</span>
          </h3>
          <div class="section-subtitle">Nhấn tiêu đề cột để sắp xếp theo Vị trí TB, Top 4%, Tỉ lệ thắng hoặc Giá</div>
        </div>
      </div>

      <div class="stats-table-wrap">
        <table class="tft-table">
          <thead>
            <tr>
              <th data-sort="name">Tướng${arrow("name")}</th>
              <th data-sort="cost">Giá${arrow("cost")}</th>
              <th data-sort="avg_placement">Vị trí TB${arrow("avg_placement")}</th>
              <th data-sort="top4_rate">Top 4%${arrow("top4_rate")}</th>
              <th data-sort="win_rate">Tỉ lệ thắng${arrow("win_rate")}</th>
              <th data-sort="games">Trận${arrow("games")}</th>
              <th>Top 5 Trang bị đề xuất</th>
            </tr>
          </thead>
          <tbody>
            ${statRows
              .map((r) => {
                const enrichedR = enrichUnit(r, champLookup);
                const costVal = Math.min(7, Math.max(1, parseInt(enrichedR.cost, 10) || 1));
                const recItems = Array.isArray(r.recommended_items) ? r.recommended_items.slice(0, 5) : [];
                return `
                  <tr>
                    <td>
                      <div class="table-champ-cell">
                        ${renderChampTile(enrichedR, {
                          champLookup,
                          size: "sm",
                          showName: false,
                          showItems: false,
                          showRoleBadges: false,
                        })}
                        <div>
                          <div class="table-champ-name ${costTextClass(costVal)}">
                            ${escapeHtml(enrichedR.name)}
                            ${enrichedR.is_unlockable ? `<span title="Tướng mở khóa">🔒</span>` : ""}
                          </div>
                          <div class="table-champ-traits">${escapeHtml((r.traits || []).join(" · "))}</div>
                        </div>
                      </div>
                    </td>
                    <td><span class="cost-pill ${costClass(costVal)}">${costLabel(costVal)}</span></td>
                    <td class="${placementClass(r.avg_placement)}" style="font-weight:700;">${formatNum(r.avg_placement, 2)}</td>
                    <td class="stat-good" style="font-weight:700;">${formatPct(r.top4_rate ?? 0, 1)}</td>
                    <td>${formatPct(r.win_rate ?? 0, 1)}</td>
                    <td>${formatInt(r.games ?? 0)}</td>
                    <td>
                      <div class="table-items-wrap">
                        ${recItems
                          .map(
                            (it) => `
                          <span class="bis-item-pill" title="${escapeHtml(it.name)}">
                            ${imgTag({ src: it.image_url, alt: it.name, className: "bis-item-icon", fallbackLabel: it.name })}
                            <span>${escapeHtml(it.name)}</span>
                            ${it.tier ? `<span class="picker-option-badge">${escapeHtml(it.tier)}</span>` : ""}
                          </span>
                        `
                          )
                          .join("")}
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    statsSection.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const k = th.dataset.sort;
        if (sortKey === k) sortAsc = !sortAsc;
        else {
          sortKey = k;
          sortAsc = k === "avg_placement" || k === "name" || k === "cost";
        }
        paintStatsTable();
      });
    });
  };

  paintStatsTable();
}

// =========================================================
// PUBLIC TAB ROUTER
// =========================================================
export function renderActiveTab({
  tabKey,
  containerEl,
  comp,
  state,
  onSwitchVariant,
  onToggleCheck,
  onSelectComp,
  onToggleItemFromMatrix,
}) {
  if (!containerEl) return;
  if (!comp) {
    containerEl.innerHTML = `<div class="empty-state">Chọn một đội hình để xem phân tích chi tiết.</div>`;
    return;
  }

  const activeTab = tabKey || state?.activeTab || "overview";

  switch (activeTab) {
    case "overview":
      renderOverviewTab(containerEl, comp, state, { onSwitchVariant, onToggleCheck });
      break;
    case "roadmap":
    case "build_path":
    case "item_priority":
      renderRoadmapTab(containerEl, comp, state, { onSelectComp, onToggleItemFromMatrix });
      break;
    case "analytics":
    case "recent_winning_comps":
    case "power_curve":
    case "champion_item_stats":
      renderAnalyticsTab(containerEl, comp, state);
      break;
    default:
      renderOverviewTab(containerEl, comp, state, { onSwitchVariant, onToggleCheck });
  }
}
