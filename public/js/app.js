// app.js — Master-Detail Controller, Hash Routing, Comp List & Global Unlock Popover

import {
  costClass,
  costHexColor,
  costTextClass,
  escapeHtml,
  fetchCatalog,
  fetchCompDetail,
  formatNum,
  formatPct,
  imgTag,
  placementClass,
  recommendComps,
  showToast,
  stripAccents,
  tierBadgeClass,
  tierDisplayLabel,
  traitStyleClass,
  unlockTriggerAttrs,
} from "./api.js";
import { renderActiveTab, renderCompHeader } from "./compDetail.js";
import { initSearchStudio } from "./searchBar.js";

const BOOKMARKS_KEY = "tft_coach_bookmarks_v1";

function loadBookmarks() {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr) : new Set();
  } catch {
    return new Set();
  }
}

function saveBookmarks(set) {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify([...set]));
  } catch {
    // Ignore storage quota errors
  }
}

const state = {
  catalog: null,
  champMetaByNorm: new Map(),
  filters: {
    champions: new Set(),
    traits: new Set(),
    items: new Set(),
    emblems: new Set(),
    augments: new Set(),
    emblemAugments: new Set(),
    playstyle: "",
    tier: "",
    bookmarksOnly: false,
    avoidUnlockables: false,
  },
  view: "list", // "list" | "detail"
  sidebarMode: "all", // all | meta | flex
  sidebarSort: "match", // match | avg | top4 | win
  recommendations: [],
  activeComp: null,
  activeTab: "overview", // overview | roadmap | analytics
  activeVariantIdx: 0,
  bookmarks: loadBookmarks(),
};

let searchStudio = null;
let recommendTimer = null;
let activePopoverTrigger = null;

function buildCatalogLookup(catalog) {
  state.champMetaByNorm.clear();
  for (const c of catalog?.champions || []) {
    if (c?.name) {
      state.champMetaByNorm.set(stripAccents(c.name), c);
    }
  }
}

function resolveUnitUnlock(unit) {
  if (!unit) return unit;
  const meta = state.champMetaByNorm.get(stripAccents(unit.name || ""));
  const isUnlockable = Boolean(unit.is_unlockable || meta?.is_unlockable);
  if (!isUnlockable) return unit;
  const conds =
    Array.isArray(unit.unlock_conditions) && unit.unlock_conditions.length
      ? unit.unlock_conditions
      : Array.isArray(meta?.unlock_conditions)
      ? meta.unlock_conditions
      : [];
  const level = unit.unlock_level ?? meta?.unlock_level ?? null;
  return {
    ...unit,
    is_unlockable: true,
    unlock_level: level,
    unlock_conditions: conds,
  };
}

function updateBookmarkBadge() {
  const el = document.getElementById("bookmark-count");
  if (el) el.textContent = String(state.bookmarks.size);
}

function getFilteredSortedComps() {
  let list = [...state.recommendations];

  if (state.filters.bookmarksOnly) {
    list = list.filter((c) => state.bookmarks.has(c.id));
  }
  if (state.sidebarMode === "meta") {
    list = list.filter((c) => !c.is_custom_flex);
  } else if (state.sidebarMode === "flex") {
    list = list.filter((c) => Boolean(c.is_custom_flex));
  }

  list.sort((a, b) => {
    const sa = a.stats || {};
    const sb = b.stats || {};
    if (state.sidebarSort === "avg") {
      return Number(sa.avg_placement ?? 9) - Number(sb.avg_placement ?? 9);
    }
    if (state.sidebarSort === "top4") {
      return Number(sb.top4_rate ?? 0) - Number(sa.top4_rate ?? 0);
    }
    if (state.sidebarSort === "win") {
      return Number(sb.win_rate ?? 0) - Number(sa.win_rate ?? 0);
    }
    const mDiff = Number(b.match_score ?? 0) - Number(a.match_score ?? 0);
    if (Math.abs(mDiff) > 0.01) return mDiff;
    return Number(sa.avg_placement ?? 9) - Number(sb.avg_placement ?? 9);
  });

  return list;
}

function renderUnitTileHtml(rawUnit, matchedSet) {
  const unit = resolveUnitUnlock(rawUnit);
  const isMatched = matchedSet.has(unit.name);
  const cClass = costClass(unit.cost);
  const cText = costTextClass(unit.cost);
  const costVal = Math.min(7, Math.max(1, parseInt(unit.cost, 10) || 1));

  const roleBadge = unit.is_primary_carry
    ? `<span class="role-badge role-badge-1st" title="Chủ lực Tấn Công (1st Công)">1st</span>`
    : unit.is_primary_tank
    ? `<span class="role-badge role-badge-2nd" title="Chủ lực Phòng Thủ (2nd Thủ)">2nd</span>`
    : "";

  const starBadge =
    unit.target_3star || Number(unit.star) >= 3
      ? `<span class="star3-badge" title="Ưu tiên lên 3★">3★</span>`
      : "";

  const lockBadge = unit.is_unlockable
    ? `<button
        type="button"
        class="unlock-lock-badge"
        ${unlockTriggerAttrs(unit)}
        title="Bấm để xem nhiệm vụ mở khóa ${escapeHtml(unit.name)}"
        aria-label="Nhiệm vụ mở khóa ${escapeHtml(unit.name)}"
      >🔒</button>`
    : "";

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

  return `
    <div class="champ-tile" title="${escapeHtml(unit.name)} (${costVal} vàng)">
      <div class="champ-frame ${cClass} ${isMatched ? "is-matched" : ""} ${unit.is_unlockable ? "is-unlockable" : ""}">
        ${imgTag({
          src: unit.image_url,
          alt: unit.name,
          className: "champ-portrait",
          fallbackLabel: unit.name,
          fallbackColor: costHexColor(costVal),
        })}
        <span class="cost-pill ${cClass}">${costVal}</span>
        ${lockBadge}
        ${roleBadge}
        ${starBadge}
        ${itemsHtml}
      </div>
      <div class="champ-name-caption ${cText}">${escapeHtml(unit.name)}</div>
    </div>
  `;
}

function renderMasterList() {
  const listEl = document.getElementById("comp-list");
  const totalBadge = document.getElementById("comp-total-badge");
  if (!listEl) return;

  const items = getFilteredSortedComps();
  if (totalBadge) totalBadge.textContent = String(items.length);

  if (!items.length) {
    listEl.innerHTML = `<div class="empty-state">Không có đội hình nào khớp bộ lọc hiện tại. Hãy thử bỏ bớt điều kiện, tắt "Tránh tướng mở khóa", hoặc chọn "Flex Tự Ghép".</div>`;
    return;
  }

  const matchedInputChamps = state.filters.champions;

  listEl.innerHTML = items
    .map((c) => {
      const stats = c.stats || {};
      const tierCls = tierBadgeClass(c.tier, c.is_custom_flex);
      const tierLbl = tierDisplayLabel(c.tier, c.is_custom_flex);
      const matchedSet = new Set([...matchedInputChamps, ...(c.matched_champions || [])]);
      const matchVal = Math.round(Number(c.match_score ?? 0));
      const isBookmarked = state.bookmarks.has(c.id);

      const unlockReqs = Array.isArray(c.unlock_requirements) ? c.unlock_requirements : [];
      const unlockCount =
        Number.isFinite(Number(c.unlockable_count)) && Number(c.unlockable_count) > 0
          ? Number(c.unlockable_count)
          : unlockReqs.length || (c.units || []).filter((u) => resolveUnitUnlock(u)?.is_unlockable).length;

      const traitsHtml = (c.traits || [])
        .slice(0, 7)
        .map((tr) => {
          const styleCls = traitStyleClass(tr.style);
          const name = tr.name_vi || tr.name || "";
          return `
            <span class="trait-pill ${styleCls}" title="${escapeHtml(name)} (${escapeHtml(tr.count)})">
              ${imgTag({ src: tr.image_url, alt: name, fallbackLabel: name })}
              <span>${escapeHtml(tr.count)}</span>
              <span class="trait-pill-name">${escapeHtml(name)}</span>
            </span>
          `;
        })
        .join("");

      const unitsHtml = (c.units || [])
        .slice(0, 10)
        .map((u) => renderUnitTileHtml(u, matchedSet))
        .join("");

      return `
        <article
          class="comp-row-card ${c.is_custom_flex ? "is-flex" : ""} ${state.activeComp?.id === c.id ? "active" : ""}"
          data-comp-id="${escapeHtml(c.id)}"
          role="button"
          tabindex="0"
        >
          <div class="crc-identity">
            <div class="tier-badge tier-badge-lg ${tierCls}">${escapeHtml(tierLbl)}</div>
            <div class="crc-title-block">
              <div class="crc-name-row">
                <h3 class="crc-name" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</h3>
                ${c.is_custom_flex ? `<span class="flex-badge">FLEX TỰ GHÉP</span>` : ""}
                ${matchVal > 0 ? `<span class="match-badge">${matchVal}% khớp</span>` : ""}
              </div>

              <div class="crc-meta-pills">
                ${c.playstyle ? `<span class="playstyle-pill">◈ ${escapeHtml(c.playstyle)}</span>` : ""}
                ${c.difficulty ? `<span class="difficulty-pill">${escapeHtml(c.difficulty)}</span>` : ""}
                ${c.damage_profile ? `<span class="damage-pill">${escapeHtml(c.damage_profile)}</span>` : ""}
                ${
                  unlockCount > 0
                    ? `<span class="unlock-warning-pill" title="Đội hình này có tướng cần làm nhiệm vụ mở khóa">🔒 ${unlockCount} tướng mở khóa</span>`
                    : ""
                }
              </div>

              ${traitsHtml ? `<div class="crc-traits-row">${traitsHtml}</div>` : ""}
            </div>
          </div>

          <div class="crc-units-strip">${unitsHtml}</div>

          <div class="crc-stats-actions">
            <div class="crc-stats-grid">
              <div class="crc-stat-cell">
                <span class="crc-stat-label">Vị trí TB</span>
                <strong class="crc-stat-value ${placementClass(stats.avg_placement)}">${formatNum(stats.avg_placement, 2)}</strong>
              </div>
              <div class="crc-stat-cell">
                <span class="crc-stat-label">Top 4%</span>
                <strong class="crc-stat-value stat-good">${formatPct(stats.top4_rate ?? 0, 1)}</strong>
              </div>
              <div class="crc-stat-cell">
                <span class="crc-stat-label">Thắng%</span>
                <strong class="crc-stat-value">${formatPct(stats.win_rate ?? 0, 1)}</strong>
              </div>
            </div>

            <div class="crc-actions">
              <button
                type="button"
                class="crc-bookmark-btn ${isBookmarked ? "bookmarked" : ""}"
                data-bookmark-id="${escapeHtml(c.id)}"
                title="${isBookmarked ? "Bỏ lưu đội hình" : "Lưu đội hình"}"
                aria-label="${isBookmarked ? "Bỏ lưu đội hình" : "Lưu đội hình"}"
              >${isBookmarked ? "★" : "☆"}</button>
              <span class="crc-open-cue">Chi tiết →</span>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  listEl.querySelectorAll(".comp-row-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-unlock-trigger]") || e.target.closest("[data-bookmark-id]")) {
        return;
      }
      selectCompById(card.dataset.compId, { pushHash: true });
    });

    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        if (e.target.closest("[data-unlock-trigger]") || e.target.closest("[data-bookmark-id]")) {
          return;
        }
        e.preventDefault();
        selectCompById(card.dataset.compId, { pushHash: true });
      }
    });
  });

  listEl.querySelectorAll("[data-bookmark-id]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleBookmark(btn.dataset.bookmarkId);
    });
  });
}

function toggleBookmark(compId) {
  if (!compId) return;
  if (state.bookmarks.has(compId)) {
    state.bookmarks.delete(compId);
    showToast("Đã bỏ lưu đội hình.", "info");
  } else {
    state.bookmarks.add(compId);
    showToast("Đã lưu đội hình vào danh sách yêu thích!", "success");
  }
  saveBookmarks(state.bookmarks);
  updateBookmarkBadge();
  renderMasterList();
  if (state.view === "detail" && state.activeComp?.id === compId) {
    renderDetailStage();
  }
}

function showListView({ clearHash = true } = {}) {
  closeUnlockPopover();
  state.view = "list";
  document.getElementById("view-list")?.classList.remove("hidden");
  document.getElementById("view-detail")?.classList.add("hidden");
  if (clearHash && window.location.hash.startsWith("#comp=")) {
    history.pushState(null, "", `${window.location.pathname}${window.location.search}`);
  }
  renderMasterList();
}

function showDetailView() {
  closeUnlockPopover();
  state.view = "detail";
  document.getElementById("view-list")?.classList.add("hidden");
  document.getElementById("view-detail")?.classList.remove("hidden");
  updateDetailNavigation();
  renderDetailStage();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function updateDetailNavigation() {
  const breadcrumb = document.getElementById("detail-breadcrumb");
  const prevBtn = document.getElementById("btn-prev-comp");
  const nextBtn = document.getElementById("btn-next-comp");
  const list = getFilteredSortedComps();
  const idx = list.findIndex((c) => c.id === state.activeComp?.id);

  if (breadcrumb) {
    const compName = state.activeComp?.name || "Chi tiết";
    breadcrumb.innerHTML = `<button type="button" class="breadcrumb-link" id="breadcrumb-back-link">Danh sách</button> <span class="breadcrumb-sep">/</span> <span class="breadcrumb-current">${escapeHtml(compName)}</span>`;
    document.getElementById("breadcrumb-back-link")?.addEventListener("click", () => {
      showListView({ clearHash: true });
    });
  }

  if (prevBtn) {
    prevBtn.disabled = idx <= 0;
  }
  if (nextBtn) {
    nextBtn.disabled = idx < 0 || idx >= list.length - 1;
  }
}

function renderDetailStage() {
  const headerEl = document.getElementById("comp-header-card");
  const tabsNav = document.getElementById("comp-tabs-nav");
  const tabContent = document.getElementById("comp-tab-content");

  if (!state.activeComp) {
    tabsNav?.classList.add("hidden");
    if (headerEl) {
      headerEl.innerHTML = `<div class="empty-state">Chọn một đội hình từ danh sách để xem phân tích chi tiết.</div>`;
    }
    if (tabContent) tabContent.innerHTML = "";
    return;
  }

  tabsNav?.classList.remove("hidden");

  renderCompHeader({
    headerEl,
    comp: state.activeComp,
    state,
    onToggleBookmark: (compId) => toggleBookmark(compId),
  });

  tabsNav?.querySelectorAll(".comp-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
  });

  renderActiveTab({
    tabKey: state.activeTab,
    containerEl: tabContent,
    comp: state.activeComp,
    state,
    onSwitchVariant: (idx) => {
      state.activeVariantIdx = Number(idx) || 0;
      renderDetailStage();
    },
    onToggleCheck: () => {
      // Optional hook when unlock mission checkbox changes inside Overview tab
    },
    onSelectComp: (id) => selectCompById(id, { pushHash: true }),
    onToggleItemFromMatrix: (itemName) => {
      if (!itemName) return;
      if (state.filters.items.has(itemName)) state.filters.items.delete(itemName);
      else state.filters.items.add(itemName);
      searchStudio?.renderChips();
      triggerRecommend({ stayInDetail: true });
    },
  });
}

async function selectCompById(compId, { pushHash = true } = {}) {
  if (!compId) return;
  const fromList = state.recommendations.find((c) => c.id === compId);
  state.activeVariantIdx = 0;

  if (pushHash) {
    const targetHash = `#comp=${encodeURIComponent(compId)}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }

  if (fromList) {
    state.activeComp = fromList;
    showDetailView();
  } else {
    state.view = "detail";
    document.getElementById("view-list")?.classList.add("hidden");
    document.getElementById("view-detail")?.classList.remove("hidden");
    const headerEl = document.getElementById("comp-header-card");
    if (headerEl) {
      headerEl.innerHTML = `<div class="empty-state">Đang tải chi tiết đội hình...</div>`;
    }
  }

  try {
    const detailed = await fetchCompDetail(compId);
    if (detailed && detailed.id) {
      state.activeComp = detailed;
      if (state.view === "detail") {
        updateDetailNavigation();
        renderDetailStage();
      }
    }
  } catch (err) {
    if (!fromList) {
      showToast(`Không tải được chi tiết đội hình (${err.message}).`, "error");
      showListView({ clearHash: true });
    }
  }
}

async function runRecommend({ stayInDetail = false } = {}) {
  const payload = {
    champions: [...state.filters.champions],
    traits: [...state.filters.traits],
    items: [...state.filters.items],
    emblems: [...state.filters.emblems],
    augments: [...state.filters.augments],
    playstyle: state.filters.playstyle,
    tier: state.filters.tier,
    avoid_unlockables: Boolean(state.filters.avoidUnlockables),
    limit: 30,
  };

  if (state.filters.tier === "FLEX") {
    state.sidebarMode = "flex";
    syncSidebarModeButtons();
  } else if (state.sidebarMode === "flex" && state.filters.tier !== "") {
    state.sidebarMode = "all";
    syncSidebarModeButtons();
  }

  try {
    const res = await recommendComps(payload);
    state.recommendations = Array.isArray(res.recommendations) ? res.recommendations : [];

    if (!stayInDetail && state.view === "detail") {
      showListView({ clearHash: true });
      return;
    }

    renderMasterList();
    if (state.view === "detail") {
      updateDetailNavigation();
      renderDetailStage();
    }
  } catch (err) {
    const listEl = document.getElementById("comp-list");
    if (listEl) {
      listEl.innerHTML = `<div class="empty-state" style="color:var(--bad);">Lỗi tải đề xuất: ${escapeHtml(err.message)}</div>`;
    }
  }
}

function triggerRecommend({ stayInDetail = false } = {}) {
  clearTimeout(recommendTimer);
  recommendTimer = setTimeout(() => runRecommend({ stayInDetail }), 140);
}

function syncSidebarModeButtons() {
  document.querySelectorAll("#sidebar-type-filter .mode-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === state.sidebarMode);
  });
}

// =========================================================
// Global Unlock Mission Popover (#unlock-popover)
// =========================================================
function closeUnlockPopover() {
  const pop = document.getElementById("unlock-popover");
  if (!pop) return;
  pop.classList.add("hidden");
  pop.innerHTML = "";
  activePopoverTrigger = null;
}

function openUnlockPopover(triggerEl) {
  const pop = document.getElementById("unlock-popover");
  if (!pop || !triggerEl) return;

  if (activePopoverTrigger === triggerEl && !pop.classList.contains("hidden")) {
    closeUnlockPopover();
    return;
  }

  const name = triggerEl.dataset.unlockName || "Tướng mở khóa";
  const meta = state.champMetaByNorm.get(stripAccents(name));
  const cost = Math.min(7, Math.max(1, parseInt(triggerEl.dataset.unlockCost || meta?.cost || "1", 10) || 1));
  const img = triggerEl.dataset.unlockImg || meta?.image_url || "";
  const level = triggerEl.dataset.unlockLevel || (meta?.unlock_level ? String(meta.unlock_level) : "");

  let conditions = [];
  try {
    const raw = triggerEl.dataset.unlockConditions;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) conditions = parsed.filter(Boolean);
    }
  } catch {
    conditions = [];
  }
  if (!conditions.length && Array.isArray(meta?.unlock_conditions)) {
    conditions = meta.unlock_conditions.filter(Boolean);
  }

  const cClass = costClass(cost);
  const cText = costTextClass(cost);

  pop.innerHTML = `
    <div class="unlock-popover-header">
      <div class="unlock-popover-unit">
        <div class="champ-frame ${cClass} unlock-popover-avatar">
          ${imgTag({
            src: img,
            alt: name,
            className: "champ-portrait",
            fallbackLabel: name,
            fallbackColor: costHexColor(cost),
          })}
          <span class="cost-pill ${cClass}">${cost}</span>
        </div>
        <div class="unlock-popover-meta">
          <div class="unlock-popover-name ${cText}">${escapeHtml(name)}</div>
          <div class="unlock-popover-badges">
            <span class="unlock-level-pill">🔒 Tướng mở khóa</span>
            ${level ? `<span class="unlock-level-pill">Mở từ Cấp ${escapeHtml(level)}</span>` : ""}
          </div>
        </div>
      </div>
      <button type="button" class="unlock-popover-close" aria-label="Đóng">✕</button>
    </div>
    <div class="unlock-popover-body">
      <div class="unlock-popover-label">Điều kiện mở khóa trong trận:</div>
      ${
        conditions.length
          ? `<ul class="unlock-popover-steps">
              ${conditions.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}
            </ul>`
          : `<p class="unlock-popover-fallback">Hoàn thành nhiệm vụ mở khóa tướng trong trận để mở khóa ${escapeHtml(name)} vào cửa hàng.</p>`
      }
    </div>
  `;

  pop.querySelector(".unlock-popover-close")?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeUnlockPopover();
  });

  pop.classList.remove("hidden");
  pop.style.left = "0px";
  pop.style.top = "0px";

  const rect = triggerEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const pad = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(pad, Math.min(left, vw - popRect.width - pad));

  let top = rect.bottom + 8;
  if (top + popRect.height > vh - pad) {
    const aboveTop = rect.top - popRect.height - 8;
    top = aboveTop >= pad ? aboveTop : Math.max(pad, vh - popRect.height - pad);
  }

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  activePopoverTrigger = triggerEl;
}

function handleHashChange() {
  const hash = window.location.hash || "";
  const match = hash.match(/^#comp=(.+)$/);
  if (match && match[1]) {
    const compId = decodeURIComponent(match[1]);
    if (state.view !== "detail" || state.activeComp?.id !== compId) {
      selectCompById(compId, { pushHash: false });
    }
  } else if (state.view !== "list") {
    showListView({ clearHash: false });
  }
}

function bindGlobalControls() {
  // 3 Detail Tab navigation
  document.querySelectorAll("#comp-tabs-nav .comp-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.dataset.tab || "overview";
      renderDetailStage();
    });
  });

  // Back to list & Brand home trigger
  document.getElementById("btn-back-to-list")?.addEventListener("click", () => {
    showListView({ clearHash: true });
  });

  const brandHome = document.getElementById("brand-home-trigger");
  brandHome?.addEventListener("click", () => {
    if (state.view === "detail") showListView({ clearHash: true });
  });
  brandHome?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (state.view === "detail") showListView({ clearHash: true });
    }
  });

  // Prev / Next comp inside detail view
  document.getElementById("btn-prev-comp")?.addEventListener("click", () => {
    const list = getFilteredSortedComps();
    const idx = list.findIndex((c) => c.id === state.activeComp?.id);
    if (idx > 0) {
      selectCompById(list[idx - 1].id, { pushHash: true });
    }
  });

  document.getElementById("btn-next-comp")?.addEventListener("click", () => {
    const list = getFilteredSortedComps();
    const idx = list.findIndex((c) => c.id === state.activeComp?.id);
    if (idx >= 0 && idx < list.length - 1) {
      selectCompById(list[idx + 1].id, { pushHash: true });
    }
  });

  // Mode filter (All / Meta / Flex)
  document.querySelectorAll("#sidebar-type-filter .mode-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sidebarMode = btn.dataset.mode || "all";
      syncSidebarModeButtons();
      if (state.view === "detail") {
        showListView({ clearHash: true });
      } else {
        renderMasterList();
      }
    });
  });

  // Sort select
  document.getElementById("sidebar-sort")?.addEventListener("change", (e) => {
    state.sidebarSort = e.target.value || "match";
    searchStudio?.updateMobileFilterBadge();
    renderMasterList();
  });

  // Bookmarks-only filter
  const bmBtn = document.getElementById("btn-bookmarks-only");
  bmBtn?.addEventListener("click", () => {
    state.filters.bookmarksOnly = !state.filters.bookmarksOnly;
    bmBtn.classList.toggle("active", state.filters.bookmarksOnly);
    if (state.view === "detail") {
      showListView({ clearHash: true });
    } else {
      renderMasterList();
    }
  });

  // Delegated Global Unlock Popover click & dismiss
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-unlock-trigger]");
    if (trigger) {
      e.preventDefault();
      e.stopPropagation();
      openUnlockPopover(trigger);
      return;
    }
    const pop = document.getElementById("unlock-popover");
    if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target)) {
      closeUnlockPopover();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeUnlockPopover();
      searchStudio?.closeMobileDrawer();
    }
  });

  window.addEventListener("scroll", () => {
    const pop = document.getElementById("unlock-popover");
    if (pop && !pop.classList.contains("hidden")) {
      closeUnlockPopover();
    }
  }, { passive: true });

  window.addEventListener("hashchange", handleHashChange);
}

async function bootstrap() {
  updateBookmarkBadge();
  bindGlobalControls();

  try {
    state.catalog = await fetchCatalog();
    buildCatalogLookup(state.catalog);

    const patchEl = document.getElementById("patch-badge");
    if (patchEl) {
      const p = state.catalog?.patch || "16.6";
      const s = state.catalog?.set || "Set 19";
      patchEl.textContent = `${s} · Patch ${p}`;
    }

    searchStudio = initSearchStudio({
      state,
      onFilterChange: () => triggerRecommend({ stayInDetail: false }),
    });

    await runRecommend({ stayInDetail: true });

    // Respect initial deep link hash (#comp=<id>) if present
    const match = (window.location.hash || "").match(/^#comp=(.+)$/);
    if (match && match[1]) {
      await selectCompById(decodeURIComponent(match[1]), { pushHash: false });
    } else {
      showListView({ clearHash: false });
    }
  } catch (err) {
    showToast(`Không kết nối được backend: ${err.message}`, "error");
    const listEl = document.getElementById("comp-list");
    if (listEl) {
      listEl.innerHTML = `<div class="empty-state" style="color:var(--bad);">Lỗi kết nối API: ${escapeHtml(err.message)}</div>`;
    }
  }
}

bootstrap();
