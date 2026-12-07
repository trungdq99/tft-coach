// compDetail.js — Header Card + all 6 OP.GG-style Detail Tabs

import {
  costClass,
  costHexColor,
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
} from "./api.js";
import { mountInteractiveHexBoard, renderMiniHexBoardHtml } from "./hexBoard.js";
import { renderPowerCurveTab } from "./powerChart.js";

function renderUnitAvatarTile(unit, matchedSet = new Set(), compact = false) {
  const isMatched = matchedSet.has(unit.name);
  const cClass = costClass(unit.cost);
  const roleBadge = unit.is_primary_carry
    ? `<span class="role-badge role-badge-1st" title="Chủ lực Tấn Công (1st Công)">1st</span>`
    : unit.is_primary_tank
    ? `<span class="role-badge role-badge-2nd" title="Chủ lực Phòng Thủ (2nd Thủ)">2nd</span>`
    : "";
  const starBadge =
    unit.target_3star || Number(unit.star) >= 3
      ? `<span class="star3-badge" title="Ưu tiên lên 3★">3★</span>`
      : "";
  const varBadge = unit.is_var ? `<span class="var-tag">VAR</span>` : "";

  const icons =
    Array.isArray(unit.item_icons) && unit.item_icons.length
      ? unit.item_icons.slice(0, 3)
      : (unit.items || []).slice(0, 3).map((n) => ({ name: n, image_url: "" }));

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

  if (compact) {
    return `
      <div class="variant-unit-tile ${cClass}" title="${escapeHtml(unit.name)}">
        ${imgTag({
          src: unit.image_url,
          alt: unit.name,
          className: "unit-thumb",
          fallbackLabel: unit.name,
          fallbackColor: costHexColor(unit.cost),
        })}
        ${roleBadge}
        ${starBadge}
        ${varBadge}
        ${itemsHtml}
      </div>
    `;
  }

  return `
    <div class="champ-card-mini" title="${escapeHtml(unit.name)} (${escapeHtml(unit.cost || "?")} vàng)">
      <div class="champ-avatar-box ${cClass} ${isMatched ? "is-matched" : ""}">
        ${imgTag({
          src: unit.image_url,
          alt: unit.name,
          className: "champ-portrait",
          fallbackLabel: unit.name,
          fallbackColor: costHexColor(unit.cost),
        })}
        ${roleBadge}
        ${starBadge}
        ${itemsHtml}
      </div>
      <div class="champ-name-caption">${escapeHtml(unit.name)}</div>
    </div>
  `;
}

export function renderCompHeader({
  headerEl,
  comp,
  state,
  onToggleBookmark,
}) {
  if (!headerEl) return;
  if (!comp) {
    headerEl.innerHTML = `<div class="empty-state">Chọn một đội hình ở danh sách bên trái để xem chi tiết.</div>`;
    return;
  }

  const matchedSet = new Set([...(state.filters.champions || []), ...(comp.matched_champions || [])]);
  const stats = comp.stats || {};
  const isBookmarked = state.bookmarks.has(comp.id);
  const tierClass = tierBadgeClass(comp.tier, comp.is_custom_flex);
  const tierText = tierDisplayLabel(comp.tier, comp.is_custom_flex);

  const traitsHtml = (comp.traits || [])
    .map((tr) => {
      const styleCls = traitStyleClass(tr.style);
      const name = tr.name_vi || tr.name || "";
      return `
        <span class="trait-pill ${styleCls}" title="${escapeHtml(name)} (${escapeHtml(tr.count)})">
          ${imgTag({ src: tr.image_url, alt: name, fallbackLabel: name })}
          <span>${escapeHtml(tr.count)}</span>
          <span style="font-weight:500; color:var(--text-secondary); font-size:10.5px;">${escapeHtml(name)}</span>
        </span>
      `;
    })
    .join("");

  const unitsHtml = (comp.units || [])
    .map((u) => renderUnitAvatarTile(u, matchedSet, false))
    .join("");

  headerEl.innerHTML = `
    <div class="header-card-grid">
      <!-- Left: Tier + Title + Pills -->
      <div class="hc-identity">
        <div class="tier-badge tier-badge-lg ${tierClass}">${escapeHtml(tierText)}</div>
        <div class="hc-title-meta">
          <div class="hc-name-row">
            <h2 class="hc-name">${escapeHtml(comp.name)}</h2>
            ${comp.is_custom_flex ? `<span class="flex-badge">FLEX TỰ GHÉP</span>` : ""}
          </div>
          <div class="hc-pills">
            ${comp.playstyle ? `<span class="playstyle-pill">◈ ${escapeHtml(comp.playstyle)}</span>` : ""}
            ${comp.difficulty ? `<span class="difficulty-pill">${escapeHtml(comp.difficulty)}</span>` : ""}
            ${comp.damage_profile ? `<span class="picker-option-badge">${escapeHtml(comp.damage_profile)}</span>` : ""}
          </div>
          ${
            comp.primary_attack_carry || comp.primary_defense_tank
              ? `<div style="display:flex; gap:8px; flex-wrap:wrap; font-size:11px; color:var(--text-secondary); margin-top:2px;">
                  ${
                    comp.primary_attack_carry?.name
                      ? `<span><strong style="color:#f472b6;">1st Công:</strong> ${escapeHtml(comp.primary_attack_carry.name)}</span>`
                      : ""
                  }
                  ${
                    comp.primary_defense_tank?.name
                      ? `<span><strong style="color:#38bdf8;">2nd Thủ:</strong> ${escapeHtml(comp.primary_defense_tank.name)}</span>`
                      : ""
                  }
                </div>`
              : ""
          }
        </div>
      </div>

      <!-- Center: Traits + Champion Strip -->
      <div class="hc-center">
        <div class="traits-strip">${traitsHtml}</div>
        <div class="champion-strip">${unitsHtml}</div>
      </div>

      <!-- Right: Actions + 5 Stat Columns -->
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
            <div class="stat-col-label">Vị trí trung bình</div>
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
            <div class="stat-col-label">Tỉ lệ top 4</div>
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
    onToggleBookmark(comp.id);
  });
}

// =========================================================
// TAB 1: TỔNG QUÁT
// =========================================================
function renderOverviewTab(containerEl, comp, state) {
  const ov = comp.overview || {};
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

  let activeVariantIdx = Math.min(state.activeVariantIdx || 0, variants.length - 1);
  const situational = ov.situational_units || comp.situational_units || [];
  const emblems = ov.emblems_summary || comp.emblems_summary || [];
  const components = ov.key_components || comp.key_components || [];
  const artifacts = ov.artifact_recommendations || comp.artifact_recommendations || [];
  const stats = comp.stats || {};

  // Group artifacts by target_unit so layout mirrors screenshot
  const artifactGroups = new Map();
  for (const a of artifacts) {
    const unitName = a.target_unit || comp.primary_attack_carry?.name || "Chủ lực";
    if (!artifactGroups.has(unitName)) artifactGroups.set(unitName, []);
    artifactGroups.get(unitName).push(a);
  }
  const unitLookup = new Map((comp.units || []).map((u) => [u.name, u]));

  containerEl.innerHTML = `
    <div class="overview-grid">
      <!-- Left Column: Biến thể đội hình cuối + Tùy tình huống -->
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">
              Biến thể đội hình cuối
              <span class="help-dot" title="Nhấn vào từng biến thể để chuyển sơ đồ 4×7 bên phải">?</span>
            </h3>
            <div style="font-size:12px; color:var(--text-secondary);">
              Vị trí trung bình <strong class="${placementClass(stats.avg_placement)}">${formatNum(stats.avg_placement, 2)}</strong>
              &nbsp;·&nbsp; Trận <strong>${formatInt(stats.games ?? 0)}</strong>
            </div>
          </div>

          <div class="variants-list" id="variants-list">
            ${variants
              .map((v, idx) => {
                const vUnits = Array.isArray(v.units) && v.units.length ? v.units : comp.units || [];
                const hasStats = v.pick_rate !== undefined || v.avg_placement !== undefined;
                return `
                  <div
                    class="variant-row ${idx === activeVariantIdx ? "active" : ""}"
                    data-variant-idx="${idx}"
                    role="button"
                    tabindex="0"
                  >
                    <div class="variant-row-top">
                      <span class="variant-label">
                        ${escapeHtml(v.label || (idx === 0 ? "Đội hình cơ bản" : `Biến thể ${idx}`))}
                        ${v.emblem_badge ? `<span class="picker-option-badge">${escapeHtml(v.emblem_badge)}</span>` : ""}
                      </span>
                      <span style="font-size:11px; color:var(--text-muted);">${escapeHtml(v.description || "")}</span>
                    </div>
                    <div class="variant-row-body">
                      <div class="variant-units-strip">
                        ${vUnits.map((u) => renderUnitAvatarTile(u, new Set(), true)).join("")}
                      </div>
                      <div class="variant-stats-mini">
                        ${
                          hasStats
                            ? `<div>
                                <div class="vsm-primary">${formatPct(v.pick_rate ?? 0, 2)}</div>
                                <div class="vsm-sub">${formatInt(v.games ?? 0)}</div>
                              </div>
                              <div>
                                <div class="vsm-primary ${placementClass(v.avg_placement)}">${formatNum(v.avg_placement, 2)}</div>
                                <div class="vsm-sub">Vị trí TB</div>
                              </div>`
                            : `<div>
                                <div class="vsm-primary">${vUnits.length} tướng</div>
                                <div class="vsm-sub">Nhấn xem sơ đồ</div>
                              </div>`
                        }
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>

        <div class="section-card">
          <div class="section-header" style="margin-bottom:6px;">
            <h3 class="section-title">
              Tùy tình huống
              <span class="help-dot" title="Tướng kẹp thêm ở cấp 8-9 hoặc khi có Ấn/tình huống phù hợp">?</span>
            </h3>
          </div>
          ${
            situational.length
              ? `<div class="situational-grid">
                  ${situational
                    .map(
                      (su) => `
                    <div class="situational-item" title="${escapeHtml(su.when || "")}">
                      ${imgTag({
                        src: su.image_url,
                        alt: su.name,
                        fallbackLabel: su.name,
                        fallbackColor: costHexColor(su.cost),
                      })}
                      <div>
                        <div style="font-weight:700; font-size:12px;">${escapeHtml(su.name)}</div>
                        <div style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(su.when || su.role || "Kẹp cuối trận")}</div>
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div style="font-size:12px; color:var(--text-muted);">Không có tướng tùy tình huống bổ sung.</div>`
          }
        </div>
      </div>

      <!-- Right Column: 4x7 Hex Board + Emblems + Components + Artifacts -->
      <div class="overview-right-col">
        <div class="section-card" id="overview-hex-board-mount"></div>

        <div class="overview-subgrid">
          <div class="subcard-stack">
            <div class="section-card">
              <div class="section-header" style="margin-bottom:8px;">
                <h3 class="section-title">Ấn đội hình</h3>
              </div>
              ${
                emblems.length
                  ? `<div class="emblems-list">
                      ${emblems
                        .map(
                          (em) => `
                        <div class="emblem-badge-card" title="Người cầm: ${escapeHtml(em.holder || "")}">
                          ${imgTag({ src: em.image_url, alt: em.name || em.trait, fallbackLabel: em.trait || "Ấn" })}
                          <div>
                            <div style="font-weight:700; font-size:12px;">${escapeHtml(em.name || em.trait)}</div>
                            <div style="font-size:10.5px; color:var(--text-muted);">
                              ${em.holder ? `Cầm: ${escapeHtml(em.holder)}` : escapeHtml(em.priority || "Ưu tiên")}
                            </div>
                          </div>
                        </div>
                      `
                        )
                        .join("")}
                    </div>`
                  : `<div style="font-size:12px; color:var(--text-muted);">Không yêu cầu Ấn bắt buộc.</div>`
              }
            </div>

            <div class="section-card">
              <div class="section-header" style="margin-bottom:8px;">
                <h3 class="section-title">Trang bị thành phần chủ chốt</h3>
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
                  : `<div style="font-size:12px; color:var(--text-muted);">Chưa có thống kê mảnh thành phần.</div>`
              }
            </div>
          </div>

          <div class="section-card">
            <div class="section-header" style="margin-bottom:8px;">
              <h3 class="section-title">Tạo tác đội hình</h3>
            </div>
            ${
              artifactGroups.size
                ? `<div class="artifacts-list">
                    ${Array.from(artifactGroups.entries())
                      .map(([unitName, list]) => {
                        const uInfo = unitLookup.get(unitName);
                        return `
                          <div class="artifact-unit-row">
                            ${imgTag({
                              src: uInfo?.image_url || "",
                              alt: unitName,
                              className: "artifact-unit-avatar",
                              title: unitName,
                              fallbackLabel: unitName,
                              fallbackColor: costHexColor(uInfo?.cost),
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
                : `<div style="font-size:12px; color:var(--text-muted);">Chưa có khuyến nghị Tạo tác cụ thể.</div>`
            }
          </div>
        </div>
      </div>
    </div>
  `;

  const boardMount = document.getElementById("overview-hex-board-mount");
  const initialPos =
    Array.isArray(variants[activeVariantIdx]?.positioning) && variants[activeVariantIdx].positioning.length
      ? variants[activeVariantIdx].positioning
      : comp.positioning || [];

  const boardController = mountInteractiveHexBoard({
    containerEl: boardMount,
    initialPlacements: initialPos,
    initialTips: ov.positioning_tips || comp.positioning_tips || [],
  });

  containerEl.querySelectorAll(".variant-row").forEach((rowEl) => {
    const activate = () => {
      const idx = Number(rowEl.dataset.variantIdx);
      state.activeVariantIdx = idx;
      containerEl.querySelectorAll(".variant-row").forEach((el) => el.classList.remove("active"));
      rowEl.classList.add("active");
      const chosen = variants[idx];
      const nextPos =
        Array.isArray(chosen?.positioning) && chosen.positioning.length
          ? chosen.positioning
          : comp.positioning || [];
      boardController?.updateFromVariant(nextPos, ov.positioning_tips || comp.positioning_tips || []);
    };
    rowEl.addEventListener("click", activate);
    rowEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
  });
}

// =========================================================
// TAB 2: LỘ TRÌNH XÂY DỰNG
// =========================================================
function renderBuildPathTab(containerEl, comp, onSelectComp) {
  const bp = comp.build_path || {};
  const levels = Array.isArray(bp.level_progression) ? bp.level_progression : [];
  const early = bp.early_board || {};
  const mid = bp.mid_board || {};
  const finalPos = Array.isArray(bp.final_positioning) && bp.final_positioning.length
    ? bp.final_positioning
    : comp.positioning || [];
  const holders = bp.item_holders || {};
  const unlocks = Array.isArray(bp.unlock_requirements) ? bp.unlock_requirements : [];
  const pivots = Array.isArray(bp.pivot_options) ? bp.pivot_options : [];

  containerEl.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:14px;">
      <!-- Level Progression -->
      <div class="section-card">
        <div class="section-header">
          <h3 class="section-title">Tiến trình lên cấp (Level Progression)</h3>
          <span style="font-size:12px; color:var(--text-secondary);">Mục tiêu cấp: <strong>${escapeHtml(comp.strategy_level || 8)}</strong></span>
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
                      ${lv.win_rate ? `<span style="font-size:11.5px; color:var(--good); font-weight:700;">${formatPct(lv.win_rate, 1)} Win</span>` : ""}
                    </div>
                    <div style="font-size:12px; font-weight:600; color:var(--text-primary); margin-bottom:4px;">
                      ${escapeHtml((lv.units || []).join(", "))}
                    </div>
                    ${
                      lv.active_traits?.length
                        ? `<div style="font-size:11px; color:var(--text-muted);">${escapeHtml(lv.active_traits.join(" · "))}</div>`
                        : ""
                    }
                  </div>
                `
                  )
                  .join("")}
              </div>`
            : `<div style="color:var(--text-muted); font-size:12px;">Chưa có dữ liệu từng cấp chi tiết cho đội hình này.</div>`
        }
      </div>

      <!-- Early / Mid / Final Mini 4x7 Coordinate Boards -->
      <div class="boards-trio">
        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Đầu trận (Early · Cấp ${escapeHtml(early.level || 5)})</h3>
            ${early.win_rate ? `<span class="stat-good" style="font-weight:700;">${formatPct(early.win_rate, 1)}</span>` : ""}
          </div>
          ${renderMiniHexBoardHtml(early.units || [])}
        </div>

        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Giữa trận (Mid · Cấp ${escapeHtml(mid.level || 7)})</h3>
            ${mid.win_rate ? `<span class="stat-good" style="font-weight:700;">${formatPct(mid.win_rate, 1)}</span>` : ""}
          </div>
          ${renderMiniHexBoardHtml(mid.units || [])}
        </div>

        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Hoàn thiện (Final 4×7)</h3>
          </div>
          ${renderMiniHexBoardHtml(finalPos)}
        </div>
      </div>

      <!-- Item Holders + Unlock Requirements + Pivot Options -->
      <div class="two-col-grid">
        <div class="section-card">
          <div class="section-header">
            <h3 class="section-title">Tướng giữ đồ đầu trận (Item Holders)</h3>
          </div>
          ${
            holders.primary_carry
              ? `<div style="font-size:12px; margin-bottom:8px; color:var(--text-secondary);">
                  Giữ đồ cho <strong style="color:var(--accent-gold);">${escapeHtml(holders.primary_carry)}</strong>
                  ${holders.carry_items?.length ? `(${escapeHtml(holders.carry_items.join(", "))})` : ""}
                </div>`
              : ""
          }
          ${
            Array.isArray(holders.recommended_holders) && holders.recommended_holders.length
              ? `<div style="display:flex; flex-direction:column; gap:7px;">
                  ${holders.recommended_holders
                    .map(
                      (h) => `
                    <div class="situational-item" style="justify-content:space-between;">
                      <div style="display:flex; align-items:center; gap:8px;">
                        ${imgTag({
                          src: h.image_url,
                          alt: h.name || h,
                          fallbackLabel: h.name || h,
                          fallbackColor: costHexColor(h.cost),
                        })}
                        <div>
                          <div style="font-weight:700; font-size:12.5px;">${escapeHtml(h.name || h)}</div>
                          <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(h.reason || (h.traits ? h.traits.join(" · ") : "Tướng giữ trang bị tốt"))}</div>
                        </div>
                      </div>
                      ${h.cost ? `<span class="picker-option-badge">${escapeHtml(h.cost)} vàng</span>` : ""}
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div style="font-size:12px; color:var(--text-muted);">Dùng tướng 1-2 vàng cùng hệ Công/Phép để giữ đồ đầu trận.</div>`
          }
        </div>

        <div style="display:flex; flex-direction:column; gap:12px;">
          <div class="section-card">
            <div class="section-header" style="margin-bottom:8px;">
              <h3 class="section-title">Điều kiện mở khóa (Unlock Conditions)</h3>
            </div>
            ${
              unlocks.length
                ? `<div style="display:flex; flex-direction:column; gap:6px;">
                    ${unlocks
                      .map(
                        (u) => `
                      <div style="background:var(--bg-inset); padding:8px; border-radius:6px; border:1px solid var(--border-subtle);">
                        <strong style="color:var(--accent-gold);">${escapeHtml(u.name)}</strong>
                        <ul style="margin:4px 0 0 16px; padding:0; font-size:12px; color:var(--text-secondary);">
                          ${(u.unlock_conditions || []).map((c) => `<li>${escapeHtml(c)}</li>`).join("")}
                        </ul>
                      </div>
                    `
                      )
                      .join("")}
                  </div>`
                : `<div style="font-size:12px; color:var(--text-muted);">Không có điều kiện mở khóa đặc biệt.</div>`
            }
          </div>

          <div class="section-card">
            <div class="section-header" style="margin-bottom:8px;">
              <h3 class="section-title">Lối xoay bài (Pivot Options)</h3>
            </div>
            ${
              pivots.length
                ? `<div style="display:flex; flex-direction:column; gap:7px;">
                    ${pivots
                      .map(
                        (pv) => `
                      <button
                        type="button"
                        class="pivot-btn-card"
                        data-pivot-id="${escapeHtml(pv.target_comp_id)}"
                      >
                        <div>
                          <div style="font-weight:700; font-size:12.5px; color:var(--text-primary);">
                            <span class="tier-badge tier-badge-sm ${tierBadgeClass(pv.tier)}" style="margin-right:6px;">${escapeHtml(pv.tier || "A")}</span>
                            ${escapeHtml(pv.target_comp_name)}
                          </div>
                          <div style="font-size:11px; color:var(--text-muted); margin-top:3px;">
                            Chung ${pv.shared_units?.length || 0} tướng: ${escapeHtml((pv.shared_units || []).slice(0, 5).join(", "))}
                          </div>
                        </div>
                        <div style="text-align:right;">
                          <div class="${placementClass(pv.avg_placement)}" style="font-weight:700;">${formatNum(pv.avg_placement, 2)}</div>
                          <div style="font-size:10.5px; color:var(--accent-cyan);">Chuyển bài →</div>
                        </div>
                      </button>
                    `
                      )
                      .join("")}
                  </div>`
                : `<div style="font-size:12px; color:var(--text-muted);">Chưa có bài xoay tương ứng.</div>`
            }
          </div>
        </div>
      </div>
    </div>
  `;

  containerEl.querySelectorAll("[data-pivot-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.pivotId;
      if (id) onSelectComp(id);
    });
  });
}

// =========================================================
// TAB 3: ĐỘ ƯU TIÊN TRANG BỊ
// =========================================================
function renderItemPriorityTab(containerEl, comp, state, onToggleItemFromMatrix) {
  const ip = comp.item_priority || {};
  const atk = ip.attack_carry || comp.primary_attack_carry || {};
  const def = ip.defense_tank || comp.primary_defense_tank || {};
  const targets3 = Array.isArray(ip.three_star_targets) && ip.three_star_targets.length
    ? ip.three_star_targets
    : comp.three_star_targets || [];

  const matrix = Array.isArray(ip.component_matrix) && ip.component_matrix.length
    ? ip.component_matrix
    : state.catalog?.recipes || [];

  const craftList = Array.isArray(ip.craftable_from_selected) ? ip.craftable_from_selected : [];
  const craftableSet = new Set(craftList.map((x) => x.result || x.result_vi || x.name || x));
  const carousel = Array.isArray(ip.carousel_priority) ? ip.carousel_priority : [];
  const slams = Array.isArray(ip.universal_slams) ? ip.universal_slams : [];

  const renderFocusHeroCard = (title, cls, hero) => {
    if (!hero || !hero.name) {
      return `
        <div class="priority-hero-card ${cls}">
          <div style="font-weight:800; font-size:13px; margin-bottom:6px;">${escapeHtml(title)}</div>
          <div style="color:var(--text-muted); font-size:12px;">Chưa xác định tướng mục tiêu.</div>
        </div>
      `;
    }
    const icons = hero.item_icons?.length
      ? hero.item_icons
      : (hero.items || []).map((n) => ({ name: n, image_url: "" }));

    return `
      <div class="priority-hero-card ${cls}">
        <div style="font-weight:800; font-size:13px; margin-bottom:10px;">${escapeHtml(title)}</div>
        <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
          <div class="champ-avatar-box ${costClass(hero.cost)}" style="width:52px; height:52px;">
            ${imgTag({
              src: hero.image_url,
              alt: hero.name,
              className: "champ-portrait",
              fallbackLabel: hero.name,
              fallbackColor: costHexColor(hero.cost),
            })}
          </div>
          <div>
            <div style="font-weight:800; font-size:14px;">${escapeHtml(hero.name)}</div>
            <div style="font-size:11.5px; color:var(--text-secondary);">
              ${hero.cost ? `${escapeHtml(hero.cost)} vàng` : ""} ${hero.target_3star ? "· Mục tiêu 3★" : "· Mục tiêu 2★"}
            </div>
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:8px;">
          ${icons
            .map(
              (it) => `
            <div style="display:flex; align-items:center; gap:8px; background:var(--bg-card); padding:5px 8px; border-radius:6px; border:1px solid var(--border-subtle);">
              ${imgTag({ src: it.image_url, alt: it.name, className: "bis-item-icon", fallbackLabel: it.name })}
              <span style="font-size:12px; font-weight:600;">${escapeHtml(it.name)}</span>
            </div>
          `
            )
            .join("")}
        </div>
        ${hero.reason ? `<div style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(hero.reason)}</div>` : ""}
      </div>
    `;
  };

  containerEl.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:14px;">
      <!-- 3 Hero Priority Cards: Attack Carry (1st), Defense Tank (2nd), 3★ Targets -->
      <div class="priority-duos-grid">
        ${renderFocusHeroCard("Chủ lực Tấn Công (1st Công)", "is-attack", atk)}
        ${renderFocusHeroCard("Chủ lực Phòng Thủ (2nd Thủ)", "is-defense", def)}

        <div class="priority-hero-card is-three-star">
          <div style="font-weight:800; font-size:13px; margin-bottom:10px; color:var(--accent-gold);">
            Ưu tiên lên 3★ (Pool &amp; Thời điểm Roll)
          </div>
          ${
            targets3.length
              ? `<div style="display:flex; flex-direction:column; gap:8px;">
                  ${targets3
                    .map(
                      (t) => `
                    <div style="display:flex; align-items:flex-start; gap:9px; background:var(--bg-card); padding:7px; border-radius:6px; border:1px solid var(--border-subtle);">
                      ${imgTag({
                        src: t.image_url,
                        alt: t.name,
                        className: "artifact-unit-avatar",
                        fallbackLabel: t.name,
                        fallbackColor: costHexColor(t.cost),
                      })}
                      <div style="flex:1; min-width:0;">
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                          <strong style="font-size:12.5px;">${escapeHtml(t.name)} (${escapeHtml(t.cost || "?")}v)</strong>
                          <span class="level-badge">Roll cấp ${escapeHtml(t.roll_level || "?")}</span>
                        </div>
                        <div style="font-size:11px; color:var(--text-secondary); margin-top:2px;">
                          Bể tướng: <strong>${escapeHtml(t.pool_size ?? "?")}</strong> bản · Cần <strong>${escapeHtml(t.copies_needed ?? 9)}</strong> bản
                        </div>
                        ${t.reason ? `<div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${escapeHtml(t.reason)}</div>` : ""}
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div style="font-size:12px; color:var(--text-muted);">Đội hình lên cấp (Fast 8/9) — ưu tiên 2★ giữ máu thay vì cố roll 3★ sớm.</div>`
          }
        </div>
      </div>

      <!-- Carousel & Universal Slams -->
      <div class="two-col-grid">
        <div class="section-card">
          <div class="section-header" style="margin-bottom:8px;">
            <h3 class="section-title">Ưu tiên nhặt đồ Vòng Đi Chợ (Carousel)</h3>
          </div>
          ${
            carousel.length
              ? `<div style="display:flex; flex-wrap:wrap; gap:8px;">
                  ${carousel
                    .map(
                      (c, i) => `
                    <div class="emblem-badge-card">
                      <span class="picker-option-badge">#${i + 1}</span>
                      ${imgTag({ src: c.image_url, alt: c.name || c, fallbackLabel: c.name || c })}
                      <span style="font-weight:600; font-size:12px;">${escapeHtml(c.name || c)}</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div style="font-size:12px; color:var(--text-muted);">Ưu tiên mảnh trang bị cho Chủ lực 1st Công trước.</div>`
          }
        </div>

        <div class="section-card">
          <div class="section-header" style="margin-bottom:8px;">
            <h3 class="section-title">Trang bị ghép sớm giữ máu (Universal Slams)</h3>
          </div>
          ${
            slams.length
              ? `<div style="display:flex; flex-direction:column; gap:6px;">
                  ${slams
                    .map(
                      (s) => `
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; background:var(--bg-inset); padding:6px 9px; border-radius:6px; border:1px solid var(--border-subtle);">
                      <div style="display:flex; align-items:center; gap:8px;">
                        ${imgTag({ src: s.image_url, alt: s.name || s, className: "bis-item-icon", fallbackLabel: s.name || s })}
                        <span style="font-weight:700; font-size:12px;">${escapeHtml(s.name || s)}</span>
                      </div>
                      <span style="font-size:11px; color:var(--text-secondary);">${escapeHtml(s.note || s.tier || "Slam ngay")}</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<div style="font-size:12px; color:var(--text-muted);">Ghép sớm Cuồng Đao, Vô Cực, Giáp Lửa hoặc Thú Tượng để giữ chuỗi thắng.</div>`
          }
        </div>
      </div>

      <!-- Component Crafting Matrix -->
      <div class="section-card">
        <div class="section-header">
          <h3 class="section-title">Ma trận ghép trang bị thành phần</h3>
          <span style="font-size:11.5px; color:var(--text-secondary);">
            ${
              craftableSet.size
                ? `Đang làm nổi bật <strong style="color:var(--good);">${craftableSet.size}</strong> trang bị từ mảnh bạn chọn`
                : "Chọn mảnh ở bộ lọc trên hoặc nhấn vào trang bị để lọc công thức"
            }
          </span>
        </div>
        ${
          craftList.length
            ? `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
                ${craftList
                  .map((cf) => {
                    const name = cf.result || cf.result_vi || cf.name || "";
                    return `
                      <div class="craft-recipe-card is-craftable" style="min-width:240px;">
                        ${imgTag({ src: cf.image_url, alt: name, fallbackLabel: name })}
                        <div style="flex:1; min-width:0;">
                          <div style="font-weight:700; font-size:12px;">${escapeHtml(name)}</div>
                          <div style="font-size:10.5px; color:var(--text-secondary);">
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
                <div class="craft-recipe-card ${isCraftable ? "is-craftable" : ""}" data-craft-item="${escapeHtml(resName)}" style="${rc.needed_for_comp && !isCraftable ? "border-color:rgba(245,158,11,0.45);" : ""}">
                  ${imgTag({ src: rc.image_url, alt: resName, fallbackLabel: resName })}
                  <div style="min-width:0; flex:1;">
                    <div style="font-weight:700; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                      ${escapeHtml(resName)}
                    </div>
                    <div style="font-size:10.5px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                      ${escapeHtml(compA)} + ${escapeHtml(compB)}
                    </div>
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
      </div>
    </div>
  `;

  if (onToggleItemFromMatrix) {
    containerEl.querySelectorAll("[data-craft-item]").forEach((el) => {
      el.style.cursor = "pointer";
      el.addEventListener("click", () => {
        onToggleItemFromMatrix(el.dataset.craftItem);
      });
    });
  }
}

// =========================================================
// TAB 4: ĐỘI HÌNH THẮNG GẦN ĐÂY (Challenger Comps)
// =========================================================
function renderChallengerTab(containerEl, comp) {
  const list = Array.isArray(comp.recent_winning_comps) ? comp.recent_winning_comps : [];
  if (!list.length) {
    containerEl.innerHTML = `<div class="section-card"><div class="empty-state">Chưa tìm thấy giáo án Thách Đấu trùng khớp trực tiếp với bộ khung này.</div></div>`;
    return;
  }

  containerEl.innerHTML = `
    <div class="section-card">
      <div class="section-header">
        <h3 class="section-title">Đội hình Thắng Gần đây (Giáo án Thách Đấu)</h3>
        <span style="font-size:12px; color:var(--text-secondary);">Tìm thấy <strong>${list.length}</strong> bài đấu khớp</span>
      </div>
      <div class="challenger-grid">
        ${list
          .map(
            (ch) => `
          <div class="challenger-card">
            <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px;">
              <div>
                <div style="font-weight:800; font-size:13.5px;">${escapeHtml(ch.title)}</div>
                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
                  Chủ lực: <strong>${escapeHtml(ch.headline_champion || "")}</strong>
                  ${ch.damage_type ? `· ${escapeHtml(ch.damage_type)}` : ""}
                  ${ch.is_reroll ? "· Reroll" : ""}
                </div>
              </div>
              <span class="tier-badge tier-badge-sm ${tierBadgeClass(ch.tier)}">${escapeHtml(ch.tier || "A")}</span>
            </div>

            ${
              ch.match_reason
                ? `<div class="match-badge" style="align-self:flex-start;">${escapeHtml(ch.match_reason)}</div>`
                : ""
            }

            ${
              ch.headline_traits?.length
                ? `<div class="traits-strip">
                    ${ch.headline_traits
                      .map((tr) => `<span class="trait-pill">${escapeHtml(tr)}</span>`)
                      .join("")}
                  </div>`
                : ""
            }

            ${
              Array.isArray(ch.core_item_icons) && ch.core_item_icons.length
                ? `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <strong style="font-size:11.5px; color:var(--text-secondary);">Đồ lõi:</strong>
                    ${ch.core_item_icons
                      .map(
                        (it) => `
                      <span style="display:inline-flex; align-items:center; gap:4px; background:var(--bg-card); border:1px solid var(--border-subtle); padding:2px 6px 2px 3px; border-radius:4px; font-size:11px;">
                        ${imgTag({ src: it.image_url, alt: it.name, className: "bis-item-icon", fallbackLabel: it.name })}
                        <span>${escapeHtml(it.name)}</span>
                      </span>
                    `
                      )
                      .join("")}
                  </div>`
                : ch.core_items?.length
                ? `<div style="font-size:11.5px; color:var(--text-secondary);">
                    <strong>Đồ lõi:</strong> ${escapeHtml(ch.core_items.join(" · "))}
                  </div>`
                : ""
            }

            ${
              ch.summary
                ? `<div style="font-size:12px; color:var(--text-secondary); line-height:1.45;">${escapeHtml(ch.summary)}</div>`
                : ""
            }

            ${
              Array.isArray(ch.board) && ch.board.length
                ? `<div style="margin-top:4px;">${renderMiniHexBoardHtml(ch.board)}</div>`
                : ""
            }
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

// =========================================================
// TAB 6: TƯỚNG VÀ TRANG BỊ (Beta)
// =========================================================
function renderChampionItemStatsTab(containerEl, comp) {
  const rows = Array.isArray(comp.champion_item_stats) ? [...comp.champion_item_stats] : [];
  if (!rows.length) {
    containerEl.innerHTML = `<div class="section-card"><div class="empty-state">Chưa có dữ liệu thống kê Tướng &amp; Trang bị.</div></div>`;
    return;
  }

  let sortKey = "avg_placement";
  let sortAsc = true;

  const paint = () => {
    rows.sort((a, b) => {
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

    containerEl.innerHTML = `
      <div class="section-card">
        <div class="section-header">
          <h3 class="section-title">
            Thống kê Tướng và Trang bị BiS
            <span class="beta-badge">Beta</span>
          </h3>
          <span style="font-size:11.5px; color:var(--text-secondary);">Nhấn tiêu đề cột để sắp xếp</span>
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
              ${rows
                .map((r) => {
                  const recItems = Array.isArray(r.recommended_items) ? r.recommended_items.slice(0, 5) : [];
                  return `
                    <tr>
                      <td>
                        <div style="display:flex; align-items:center; gap:9px;">
                          <div class="champ-avatar-box ${costClass(r.cost)}" style="width:36px; height:36px;">
                            ${imgTag({
                              src: r.image_url,
                              alt: r.name,
                              className: "champ-portrait",
                              fallbackLabel: r.name,
                              fallbackColor: costHexColor(r.cost),
                            })}
                          </div>
                          <div>
                            <div style="font-weight:700;">${escapeHtml(r.name)}</div>
                            <div style="font-size:11px; color:var(--text-muted);">${escapeHtml((r.traits || []).join(" · "))}</div>
                          </div>
                        </div>
                      </td>
                      <td>${escapeHtml(r.cost || "?")}v</td>
                      <td class="${placementClass(r.avg_placement)}" style="font-weight:700;">${formatNum(r.avg_placement, 2)}</td>
                      <td class="stat-good">${formatPct(r.top4_rate ?? 0, 1)}</td>
                      <td>${formatPct(r.win_rate ?? 0, 1)}</td>
                      <td>${formatInt(r.games ?? 0)}</td>
                      <td>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                          ${recItems
                            .map(
                              (it) => `
                            <div style="display:inline-flex; align-items:center; gap:4px; background:var(--bg-inset); border:1px solid var(--border-subtle); padding:2px 6px 2px 3px; border-radius:5px;" title="${escapeHtml(it.name)}">
                              ${imgTag({ src: it.image_url, alt: it.name, className: "bis-item-icon", fallbackLabel: it.name })}
                              <span style="font-size:11px;">${escapeHtml(it.name)}</span>
                              ${it.tier ? `<span class="picker-option-badge">${escapeHtml(it.tier)}</span>` : ""}
                            </div>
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
      </div>
    `;

    containerEl.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const k = th.dataset.sort;
        if (sortKey === k) sortAsc = !sortAsc;
        else {
          sortKey = k;
          sortAsc = k === "avg_placement" || k === "name" || k === "cost";
        }
        paint();
      });
    });
  };

  paint();
}

export function renderActiveTab({
  tabKey,
  containerEl,
  comp,
  state,
  onSelectComp,
  onToggleItemFromMatrix,
}) {
  if (!containerEl) return;
  if (!comp) {
    containerEl.innerHTML = `<div class="empty-state">Chọn một đội hình để xem phân tích chi tiết.</div>`;
    return;
  }

  switch (tabKey) {
    case "overview":
      renderOverviewTab(containerEl, comp, state);
      break;
    case "build_path":
      renderBuildPathTab(containerEl, comp, onSelectComp);
      break;
    case "item_priority":
      renderItemPriorityTab(containerEl, comp, state, onToggleItemFromMatrix);
      break;
    case "recent_winning_comps":
      renderChallengerTab(containerEl, comp);
      break;
    case "power_curve":
      renderPowerCurveTab(containerEl, comp);
      break;
    case "champion_item_stats":
      renderChampionItemStatsTab(containerEl, comp);
      break;
    default:
      renderOverviewTab(containerEl, comp, state);
  }
}
