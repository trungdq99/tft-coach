// app.js — Main TFT Coach Set 19 ES6 Frontend Controller

import {
  costClass,
  costHexColor,
  escapeHtml,
  fetchCatalog,
  fetchCompDetail,
  formatNum,
  formatPct,
  imgTag,
  placementClass,
  recommendComps,
  showToast,
  tierBadgeClass,
  tierDisplayLabel,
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
  },
  sidebarMode: "all", // all | meta | flex
  sidebarSort: "match", // match | avg | top4 | win
  recommendations: [],
  activeComp: null,
  activeTab: "overview",
  activeVariantIdx: 0,
  bookmarks: loadBookmarks(),
};

let searchStudio = null;
let recommendTimer = null;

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
    // default "match"
    const mDiff = Number(b.match_score ?? 0) - Number(a.match_score ?? 0);
    if (Math.abs(mDiff) > 0.01) return mDiff;
    return Number(sa.avg_placement ?? 9) - Number(sb.avg_placement ?? 9);
  });

  return list;
}

function renderSidebarList() {
  const listEl = document.getElementById("comp-list");
  const totalBadge = document.getElementById("comp-total-badge");
  if (!listEl) return;

  const items = getFilteredSortedComps();
  if (totalBadge) totalBadge.textContent = String(items.length);

  if (!items.length) {
    listEl.innerHTML = `<div class="empty-state">Không có đội hình nào khớp bộ lọc hiện tại. Hãy thử bỏ bớt điều kiện hoặc chọn "Flex Tự Ghép".</div>`;
    return;
  }

  const matchedInputChamps = state.filters.champions;

  listEl.innerHTML = items
    .map((c) => {
      const isActive = state.activeComp?.id === c.id;
      const stats = c.stats || {};
      const tierCls = tierBadgeClass(c.tier, c.is_custom_flex);
      const tierLbl = tierDisplayLabel(c.tier, c.is_custom_flex);
      const matchedSet = new Set([...matchedInputChamps, ...(c.matched_champions || [])]);
      const atk = c.primary_attack_carry;
      const def = c.primary_defense_tank;
      const matchVal = Math.round(Number(c.match_score ?? 0));

      return `
        <div
          class="comp-list-card ${isActive ? "active" : ""} ${c.is_custom_flex ? "is-flex" : ""}"
          data-comp-id="${escapeHtml(c.id)}"
          role="button"
          tabindex="0"
        >
          <div class="clc-top">
            <div class="clc-title-wrap">
              <span class="tier-badge tier-badge-sm ${tierCls}">${escapeHtml(tierLbl)}</span>
              <span class="clc-name" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</span>
            </div>
            <div class="clc-badges">
              ${c.is_custom_flex ? `<span class="flex-badge">FLEX TỰ GHÉP</span>` : ""}
              ${matchVal > 0 ? `<span class="match-badge">${matchVal}% khớp</span>` : ""}
            </div>
          </div>

          <div class="clc-meta-row">
            <span>${escapeHtml(c.playstyle || "Lên cấp nhanh 8")}</span>
            <span>${escapeHtml(c.damage_profile || "")}</span>
          </div>

          ${
            atk?.name || def?.name
              ? `<div class="clc-duos">
                  ${
                    atk?.name
                      ? `<span class="duo-chip" title="Chủ lực Tấn Công (1st Công)">
                          ${imgTag({
                            src: atk.image_url,
                            alt: atk.name,
                            fallbackLabel: atk.name,
                            fallbackColor: costHexColor(atk.cost),
                          })}
                          <span style="color:#f472b6; font-weight:700;">1st</span>
                          <span>${escapeHtml(atk.name)}</span>
                        </span>`
                      : ""
                  }
                  ${
                    def?.name
                      ? `<span class="duo-chip" title="Chủ lực Phòng Thủ (2nd Thủ)">
                          ${imgTag({
                            src: def.image_url,
                            alt: def.name,
                            fallbackLabel: def.name,
                            fallbackColor: costHexColor(def.cost),
                          })}
                          <span style="color:#38bdf8; font-weight:700;">2nd</span>
                          <span>${escapeHtml(def.name)}</span>
                        </span>`
                      : ""
                  }
                </div>`
              : ""
          }

          <div class="clc-units-preview">
            ${(c.units || [])
              .slice(0, 9)
              .map(
                (u) => `
              <div class="mini-unit-dot ${costClass(u.cost)} ${matchedSet.has(u.name) ? "is-matched" : ""}" title="${escapeHtml(u.name)}">
                ${imgTag({
                  src: u.image_url,
                  alt: u.name,
                  fallbackLabel: u.name,
                  fallbackColor: costHexColor(u.cost),
                })}
              </div>
            `
              )
              .join("")}
          </div>

          <div class="clc-stats">
            <span>TB: <strong class="${placementClass(stats.avg_placement)}">${formatNum(stats.avg_placement, 2)}</strong></span>
            <span>Top 4: <strong class="stat-good">${formatPct(stats.top4_rate ?? 0, 1)}</strong></span>
            <span>Thắng: <strong>${formatPct(stats.win_rate ?? 0, 1)}</strong></span>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll(".comp-list-card").forEach((card) => {
    const activate = () => selectCompById(card.dataset.compId);
    card.addEventListener("click", activate);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
  });
}

function renderDetailStage() {
  const headerEl = document.getElementById("comp-header-card");
  const tabsNav = document.getElementById("comp-tabs-nav");
  const tabContent = document.getElementById("comp-tab-content");

  if (!state.activeComp) {
    tabsNav?.classList.add("hidden");
  } else {
    tabsNav?.classList.remove("hidden");
  }

  renderCompHeader({
    headerEl,
    comp: state.activeComp,
    state,
    onToggleBookmark: (compId) => {
      if (state.bookmarks.has(compId)) {
        state.bookmarks.delete(compId);
        showToast("Đã bỏ lưu đội hình.", "info");
      } else {
        state.bookmarks.add(compId);
        showToast("Đã lưu đội hình vào danh sách yêu thích!", "success");
      }
      saveBookmarks(state.bookmarks);
      updateBookmarkBadge();
      renderDetailStage();
      if (state.filters.bookmarksOnly) renderSidebarList();
    },
  });

  tabsNav?.querySelectorAll(".comp-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
  });

  renderActiveTab({
    tabKey: state.activeTab,
    containerEl: tabContent,
    comp: state.activeComp,
    state,
    onSelectComp: (id) => selectCompById(id),
    onToggleItemFromMatrix: (itemName) => {
      if (!itemName) return;
      if (state.filters.items.has(itemName)) state.filters.items.delete(itemName);
      else state.filters.items.add(itemName);
      searchStudio?.renderChips();
      triggerRecommend();
    },
  });
}

async function selectCompById(compId) {
  if (!compId) return;
  const fromList = state.recommendations.find((c) => c.id === compId);
  state.activeVariantIdx = 0;

  if (fromList) {
    state.activeComp = fromList;
    renderSidebarList();
    renderDetailStage();
  }

  try {
    const detailed = await fetchCompDetail(compId);
    if (detailed && detailed.id) {
      state.activeComp = detailed;
      renderSidebarList();
      renderDetailStage();
    }
  } catch (err) {
    if (!fromList) {
      showToast(`Không tải được chi tiết đội hình (${err.message}).`, "error");
    }
  }
}

async function runRecommend() {
  const payload = {
    champions: [...state.filters.champions],
    traits: [...state.filters.traits],
    items: [...state.filters.items],
    emblems: [...state.filters.emblems],
    augments: [...state.filters.augments],
    playstyle: state.filters.playstyle,
    tier: state.filters.tier,
    limit: 30,
  };

  // Sync sidebarMode when user clicks the "Flex Tự Ghép" tier pill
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

    const visible = getFilteredSortedComps();
    const stillVisible = visible.find((c) => c.id === state.activeComp?.id);
    if (stillVisible) {
      state.activeComp = stillVisible;
    } else if (visible.length) {
      state.activeComp = visible[0];
      state.activeVariantIdx = 0;
    } else {
      state.activeComp = null;
    }

    renderSidebarList();
    renderDetailStage();
  } catch (err) {
    const listEl = document.getElementById("comp-list");
    if (listEl) {
      listEl.innerHTML = `<div class="empty-state" style="color:var(--bad);">Lỗi tải đề xuất: ${escapeHtml(err.message)}</div>`;
    }
  }
}

function triggerRecommend() {
  clearTimeout(recommendTimer);
  recommendTimer = setTimeout(runRecommend, 140);
}

function syncSidebarModeButtons() {
  document.querySelectorAll("#sidebar-type-filter .mode-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === state.sidebarMode);
  });
}

function bindGlobalControls() {
  // 6 Tab navigation
  document.querySelectorAll("#comp-tabs-nav .comp-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.dataset.tab || "overview";
      renderDetailStage();
    });
  });

  // Sidebar mode filter (All / Meta / Flex)
  document.querySelectorAll("#sidebar-type-filter .mode-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sidebarMode = btn.dataset.mode || "all";
      syncSidebarModeButtons();
      const visible = getFilteredSortedComps();
      if (visible.length && !visible.some((c) => c.id === state.activeComp?.id)) {
        state.activeComp = visible[0];
        state.activeVariantIdx = 0;
      }
      renderSidebarList();
      renderDetailStage();
    });
  });

  // Sidebar sort
  document.getElementById("sidebar-sort")?.addEventListener("change", (e) => {
    state.sidebarSort = e.target.value || "match";
    renderSidebarList();
  });

  // Bookmarks-only filter
  const bmBtn = document.getElementById("btn-bookmarks-only");
  bmBtn?.addEventListener("click", () => {
    state.filters.bookmarksOnly = !state.filters.bookmarksOnly;
    bmBtn.classList.toggle("active", state.filters.bookmarksOnly);
    const visible = getFilteredSortedComps();
    if (visible.length && !visible.some((c) => c.id === state.activeComp?.id)) {
      state.activeComp = visible[0];
    } else if (!visible.length) {
      state.activeComp = null;
    }
    renderSidebarList();
    renderDetailStage();
  });
}

async function bootstrap() {
  updateBookmarkBadge();
  bindGlobalControls();

  try {
    state.catalog = await fetchCatalog();
    const patchEl = document.getElementById("patch-badge");
    if (patchEl) {
      const p = state.catalog?.patch || "16.6";
      const s = state.catalog?.set || "Set 19";
      patchEl.textContent = `${s} · Patch ${p}`;
    }

    searchStudio = initSearchStudio({
      state,
      onFilterChange: triggerRecommend,
    });

    await runRecommend();
  } catch (err) {
    showToast(`Không kết nối được backend: ${err.message}`, "error");
    const listEl = document.getElementById("comp-list");
    if (listEl) {
      listEl.innerHTML = `<div class="empty-state" style="color:var(--bad);">Lỗi kết nối API: ${escapeHtml(err.message)}</div>`;
    }
  }
}

bootstrap();
