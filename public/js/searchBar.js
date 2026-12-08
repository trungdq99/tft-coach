// searchBar.js — Unified Omni-Search + Quick Filter Bar + Mobile Filter Drawer + Selected Chips

import {
  costClass,
  costHexColor,
  costLabel,
  costTextClass,
  escapeHtml,
  imgTag,
  stripAccents,
} from "./api.js";

function buildCatalogGroups(catalog) {
  const champItems = (catalog?.champions || []).map((c) => ({
    ...c,
    kind: "champions",
    groupKey: "champions",
    groupLabel: "Tướng",
    value: c.name,
    displayName: c.name,
    chipType: "Tướng",
    searchBlob: stripAccents(
      `${c.name || ""} ${c.name_vi || ""} ${c.search_text || ""} ${(c.traits || []).join(" ")} ${c.cost || ""}g`
    ),
  }));

  const traitItems = (catalog?.traits || []).map((t) => ({
    ...t,
    kind: "traits",
    groupKey: "traits",
    groupLabel: "Tộc / Hệ",
    value: t.name_vi || t.name,
    displayName: t.name_vi || t.name,
    chipType: "Tộc/Hệ",
    searchBlob: stripAccents(
      `${t.name || ""} ${t.name_vi || ""} ${t.search_text || ""} ${t.category || ""}`
    ),
  }));

  const rawItems = catalog?.items || {};
  const itemItems = [
    ...(rawItems.components || []).map((x) => ({ ...x, _group: "Mảnh trang bị" })),
    ...(rawItems.combined || []).map((x) => ({ ...x, _group: "Trang bị hoàn chỉnh" })),
    ...(rawItems.other || []).map((x) => ({ ...x, _group: "Tạo tác / Khác" })),
  ].map((it) => ({
    ...it,
    kind: "items",
    groupKey: "items",
    groupLabel: "Trang bị",
    value: it.name_vi || it.name,
    displayName: it.name_vi || it.name,
    chipType: "Trang bị",
    searchBlob: stripAccents(`${it.name || ""} ${it.name_vi || ""} ${it.search_text || ""} ${it._group || ""}`),
  }));

  const emblemItems = (rawItems.emblems || []).map((e) => ({
    ...e,
    kind: "emblems",
    groupKey: "emblemAugments",
    groupLabel: "Ấn & Lõi nâng cấp",
    value: e.name_vi || e.name,
    displayName: e.name_vi || e.name,
    chipType: "Ấn",
    searchBlob: stripAccents(`${e.name || ""} ${e.name_vi || ""} ${e.search_text || ""} an toc he emblem`),
  }));

  const augmentItems = (catalog?.augments || []).map((a) => ({
    ...a,
    kind: "augments",
    groupKey: "emblemAugments",
    groupLabel: "Ấn & Lõi nâng cấp",
    value: a.name_vi || a.name,
    displayName: a.name_vi || a.name,
    chipType: "Lõi",
    searchBlob: stripAccents(`${a.name || ""} ${a.name_vi || ""} ${a.search_text || ""} loi ${a.tier || ""}`),
  }));

  return {
    champItems,
    traitItems,
    itemItems,
    emblemAugItems: [...emblemItems, ...augmentItems],
  };
}

export function initSearchStudio({ state, onFilterChange }) {
  const catalog = state.catalog || {};
  const { champItems, traitItems, itemItems, emblemAugItems } = buildCatalogGroups(catalog);

  // Meta index for chip & unlock rendering
  const metaIndex = new Map();
  for (const it of [...champItems, ...traitItems, ...itemItems, ...emblemAugItems]) {
    metaIndex.set(`${it.kind}:${it.value}`, it);
  }

  const inputEl = document.getElementById("omni-search-input");
  const clearBtn = document.getElementById("omni-clear-input");
  const dropdownEl = document.getElementById("omni-search-dropdown");
  const searchWrap = inputEl?.closest(".omni-search-wrap");

  let isOpen = false;
  let highlightIdx = -1;
  let flatOptions = [];

  function isSelected(item) {
    return Boolean(state.filters[item.kind]?.has(item.value));
  }

  function toggleItem(item) {
    const set = state.filters[item.kind];
    if (!set) return;
    if (set.has(item.value)) {
      set.delete(item.value);
    } else {
      set.add(item.value);
    }
    if (item.kind === "emblems" || item.kind === "augments") {
      if (state.filters.emblemAugments.has(item.value)) state.filters.emblemAugments.delete(item.value);
      else state.filters.emblemAugments.add(item.value);
    }
    renderChips();
    onFilterChange();
  }

  function filterAndGroup(rawQuery) {
    const q = stripAccents(rawQuery);
    const groups = [
      { key: "champions", label: "Tướng", items: champItems, defaultCap: 8, queryCap: 12 },
      { key: "traits", label: "Tộc / Hệ", items: traitItems, defaultCap: 6, queryCap: 10 },
      { key: "items", label: "Trang bị & Mảnh", items: itemItems, defaultCap: 5, queryCap: 10 },
      { key: "emblemAugments", label: "Ấn & Lõi nâng cấp", items: emblemAugItems, defaultCap: 5, queryCap: 10 },
    ];

    const out = [];
    for (const grp of groups) {
      let matched;
      if (!q) {
        matched = grp.items.slice(0, grp.defaultCap);
      } else {
        const starts = [];
        const contains = [];
        for (const it of grp.items) {
          const nameNorm = stripAccents(it.displayName);
          if (nameNorm.startsWith(q)) starts.push(it);
          else if (it.searchBlob.includes(q)) contains.push(it);
        }
        matched = [...starts, ...contains].slice(0, grp.queryCap);
      }
      if (matched.length) {
        out.push({ key: grp.key, label: grp.label, items: matched });
      }
    }
    return out;
  }

  function renderOptionHtml(item, flatIdx) {
    const selected = isSelected(item);
    const highlighted = flatIdx === highlightIdx;

    let thumbHtml = "";
    let subtitle = "";
    let rightBadge = "";

    if (item.kind === "champions") {
      const cCls = costClass(item.cost);
      const cText = costTextClass(item.cost);
      const cLbl = costLabel(item.cost);
      thumbHtml = `
        <span class="omni-option-thumb ${cCls}">
          ${imgTag({
            src: item.image_url,
            alt: item.displayName,
            className: "omni-option-img",
            fallbackLabel: item.displayName,
            fallbackColor: costHexColor(item.cost),
          })}
          ${item.is_unlockable ? `<span class="omni-lock-dot unlock-lock-badge" title="Tướng mở khóa">🔒</span>` : ""}
        </span>
      `;
      subtitle = (item.traits || []).join(" · ");
      rightBadge = `
        <span class="omni-cost-pill ${cCls} ${cText}">${escapeHtml(cLbl)}</span>
        ${item.is_unlockable ? `<span class="omni-unlock-tag" title="Cần nhiệm vụ mở khóa">🔒 Mở khóa</span>` : ""}
      `;
    } else if (item.kind === "traits") {
      thumbHtml = `
        <span class="omni-option-thumb">
          ${imgTag({
            src: item.image_url,
            alt: item.displayName,
            className: "omni-option-img",
            fallbackLabel: item.displayName,
          })}
        </span>
      `;
      subtitle = item.breakpoints?.length
        ? `Mốc: ${item.breakpoints.map((b) => (typeof b === "object" ? b.count : b)).join("/")}`
        : item.category || "Tộc/Hệ";
      rightBadge = item.champions?.length
        ? `<span class="picker-option-badge">${escapeHtml(item.champions.length)} tướng</span>`
        : "";
    } else if (item.kind === "items") {
      thumbHtml = `
        <span class="omni-option-thumb">
          ${imgTag({
            src: item.image_url,
            alt: item.displayName,
            className: "omni-option-img",
            fallbackLabel: item.displayName,
          })}
        </span>
      `;
      subtitle = item._group || "Trang bị";
      rightBadge = item.tier ? `<span class="picker-option-badge">${escapeHtml(item.tier)}</span>` : "";
    } else {
      thumbHtml = `
        <span class="omni-option-thumb">
          ${imgTag({
            src: item.image_url,
            alt: item.displayName,
            className: "omni-option-img",
            fallbackLabel: item.displayName,
          })}
        </span>
      `;
      subtitle = item.kind === "emblems" ? "Ấn Tộc/Hệ" : `Lõi ${item.tier || ""}`.trim();
      rightBadge = `<span class="picker-option-badge">${escapeHtml(
        item.op_tier || (item.kind === "emblems" ? "Ấn" : "Lõi")
      )}</span>`;
    }

    const nameClass = item.kind === "champions" ? costTextClass(item.cost) : "";

    return `
      <button
        type="button"
        class="omni-option ${selected ? "is-selected" : ""} ${highlighted ? "is-highlighted" : ""}"
        data-flat-idx="${flatIdx}"
        role="option"
        aria-selected="${selected ? "true" : "false"}"
      >
        ${thumbHtml}
        <span class="omni-option-info">
          <span class="omni-option-name ${nameClass}">${escapeHtml(item.displayName)}</span>
          ${subtitle ? `<span class="omni-option-sub">${escapeHtml(subtitle)}</span>` : ""}
        </span>
        <span class="omni-option-meta">
          ${rightBadge}
          ${selected ? `<span class="omni-selected-check" aria-label="Đã chọn">✓</span>` : ""}
        </span>
      </button>
    `;
  }

  function renderDropdown() {
    if (!dropdownEl || !inputEl) return;
    const grouped = filterAndGroup(inputEl.value);
    flatOptions = [];

    if (!grouped.length) {
      dropdownEl.innerHTML = `<div class="picker-empty">Không tìm thấy Tướng, Tộc/Hệ, Trang bị hoặc Lõi phù hợp.</div>`;
      return;
    }

    const html = grouped
      .map((grp) => {
        const rows = grp.items
          .map((item) => {
            const idx = flatOptions.length;
            flatOptions.push(item);
            return renderOptionHtml(item, idx);
          })
          .join("");
        return `
          <div class="omni-group" data-group="${escapeHtml(grp.key)}">
            <div class="omni-group-header">
              <span>${escapeHtml(grp.label)}</span>
              <span class="omni-group-count">${grp.items.length}</span>
            </div>
            <div class="omni-group-list">${rows}</div>
          </div>
        `;
      })
      .join("");

    dropdownEl.innerHTML = html;

    if (highlightIdx >= 0 && highlightIdx < flatOptions.length) {
      const activeBtn = dropdownEl.querySelector(`.omni-option[data-flat-idx="${highlightIdx}"]`);
      activeBtn?.scrollIntoView({ block: "nearest" });
    }
  }

  dropdownEl?.addEventListener("mousedown", (e) => {
    if (e.target.closest(".omni-option")) {
      e.preventDefault();
    }
  });

  dropdownEl?.addEventListener("click", (e) => {
    const btn = e.target.closest(".omni-option");
    if (!btn) return;
    const idx = Number(btn.dataset.flatIdx);
    const chosen = flatOptions[idx];
    if (chosen) selectOption(chosen);
  });

  function selectOption(item) {
    toggleItem(item);
    if (inputEl) {
      inputEl.value = "";
      syncClearBtn();
    }
    highlightIdx = 0;
    renderDropdown();
  }

  function openDropdown() {
    if (!dropdownEl || !inputEl) return;
    isOpen = true;
    if (highlightIdx < 0) highlightIdx = 0;
    renderDropdown();
    dropdownEl.classList.remove("hidden");
    inputEl.setAttribute("aria-expanded", "true");
  }

  function closeDropdown() {
    if (!dropdownEl || !inputEl) return;
    isOpen = false;
    highlightIdx = -1;
    dropdownEl.classList.add("hidden");
    inputEl.setAttribute("aria-expanded", "false");
  }

  function syncClearBtn() {
    if (!clearBtn || !inputEl) return;
    clearBtn.classList.toggle("hidden", !inputEl.value.length);
  }

  if (inputEl) {
    inputEl.addEventListener("focus", () => {
      openDropdown();
    });

    inputEl.addEventListener("input", () => {
      syncClearBtn();
      highlightIdx = 0;
      isOpen = true;
      renderDropdown();
      dropdownEl?.classList.remove("hidden");
      inputEl.setAttribute("aria-expanded", "true");
    });

    inputEl.addEventListener("keydown", (e) => {
      if (!isOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
        e.preventDefault();
        openDropdown();
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        closeDropdown();
        inputEl.blur();
        return;
      }

      if (!isOpen) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (flatOptions.length) {
          highlightIdx = (highlightIdx + 1) % flatOptions.length;
          renderDropdown();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (flatOptions.length) {
          highlightIdx = (highlightIdx - 1 + flatOptions.length) % flatOptions.length;
          renderDropdown();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = flatOptions[highlightIdx >= 0 ? highlightIdx : 0];
        if (chosen) selectOption(chosen);
      }
    });
  }

  clearBtn?.addEventListener("click", () => {
    if (!inputEl) return;
    inputEl.value = "";
    syncClearBtn();
    highlightIdx = 0;
    inputEl.focus();
    openDropdown();
  });

  document.addEventListener("click", (e) => {
    if (searchWrap && !searchWrap.contains(e.target)) {
      closeDropdown();
    }
  });

  // Global `/` hotkey to focus Omni-Search
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const active = document.activeElement;
    const tag = active?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || active?.isContentEditable) {
      return;
    }
    if (inputEl) {
      e.preventDefault();
      inputEl.focus();
      openDropdown();
    }
  });

  // Playstyle select
  const playstyleSelect = document.getElementById("filter-playstyle");
  if (catalog?.playstyles?.length && playstyleSelect) {
    const hasEmpty = catalog.playstyles.some((p) => p.value === "");
    playstyleSelect.innerHTML =
      (hasEmpty ? "" : `<option value="">Tất cả lối chơi</option>`) +
      catalog.playstyles
        .map((p) => `<option value="${escapeHtml(p.value)}">${escapeHtml(p.label)}</option>`)
        .join("");
  }

  playstyleSelect?.addEventListener("change", () => {
    state.filters.playstyle = playstyleSelect.value;
    updateMobileFilterBadge();
    onFilterChange();
  });

  // Tier pills
  const tierContainer = document.getElementById("filter-tier");
  tierContainer?.querySelectorAll(".tier-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      tierContainer.querySelectorAll(".tier-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.filters.tier = btn.dataset.tier || "";
      updateMobileFilterBadge();
      onFilterChange();
    });
  });

  // Avoid unlockables toggle
  const avoidUnlockBtn = document.getElementById("btn-avoid-unlockables");
  avoidUnlockBtn?.addEventListener("click", () => {
    state.filters.avoidUnlockables = !state.filters.avoidUnlockables;
    avoidUnlockBtn.classList.toggle("active", state.filters.avoidUnlockables);
    avoidUnlockBtn.setAttribute("aria-pressed", state.filters.avoidUnlockables ? "true" : "false");
    updateMobileFilterBadge();
    onFilterChange();
  });

  function updateMobileFilterBadge() {
    const badge = document.getElementById("mobile-filter-badge");
    if (!badge) return;
    let count = 0;
    if (state.filters.tier) count += 1;
    if (state.filters.avoidUnlockables) count += 1;
    if (state.filters.playstyle) count += 1;
    if (state.sidebarSort && state.sidebarSort !== "match") count += 1;
    badge.textContent = String(count);
    badge.classList.toggle("hidden", count === 0);
  }

  // Mobile filter drawer + responsive reparenting of #filter-controls-group
  const controlsHost = document.getElementById("filter-controls-host");
  const controlsGroup = document.getElementById("filter-controls-group");
  const drawerEl = document.getElementById("mobile-filter-drawer");
  const drawerBody = document.getElementById("mobile-filter-drawer-body");
  const drawerBackdrop = document.getElementById("mobile-filter-backdrop");
  const mobileFiltersBtn = document.getElementById("btn-mobile-filters");
  const closeDrawerBtn = document.getElementById("btn-close-drawer");
  const applyDrawerBtn = document.getElementById("btn-drawer-apply");

  const mobileMq = window.matchMedia("(max-width: 768px)");

  function syncControlsMount() {
    if (!controlsGroup || !controlsHost || !drawerBody) return;
    if (mobileMq.matches) {
      if (controlsGroup.parentElement !== drawerBody) {
        drawerBody.appendChild(controlsGroup);
      }
    } else {
      closeMobileDrawer();
      if (controlsGroup.parentElement !== controlsHost) {
        controlsHost.appendChild(controlsGroup);
      }
    }
  }

  function openMobileDrawer() {
    if (!drawerEl || !drawerBackdrop) return;
    syncControlsMount();
    drawerBackdrop.classList.remove("hidden");
    drawerEl.classList.remove("hidden");
    requestAnimationFrame(() => {
      drawerBackdrop.classList.add("is-open");
      drawerEl.classList.add("is-open");
    });
    mobileFiltersBtn?.setAttribute("aria-expanded", "true");
    document.body.classList.add("drawer-open");
  }

  function closeMobileDrawer() {
    if (!drawerEl || !drawerBackdrop) return;
    drawerBackdrop.classList.remove("is-open");
    drawerEl.classList.remove("is-open");
    drawerBackdrop.classList.add("hidden");
    drawerEl.classList.add("hidden");
    mobileFiltersBtn?.setAttribute("aria-expanded", "false");
    document.body.classList.remove("drawer-open");
  }

  mobileFiltersBtn?.addEventListener("click", openMobileDrawer);
  closeDrawerBtn?.addEventListener("click", closeMobileDrawer);
  applyDrawerBtn?.addEventListener("click", closeMobileDrawer);
  drawerBackdrop?.addEventListener("click", closeMobileDrawer);

  if (typeof mobileMq.addEventListener === "function") {
    mobileMq.addEventListener("change", syncControlsMount);
  } else if (typeof mobileMq.addListener === "function") {
    mobileMq.addListener(syncControlsMount);
  }
  syncControlsMount();

  function clearAllFilters() {
    state.filters.champions.clear();
    state.filters.traits.clear();
    state.filters.items.clear();
    state.filters.emblems.clear();
    state.filters.augments.clear();
    state.filters.emblemAugments.clear();
    state.filters.playstyle = "";
    state.filters.tier = "";
    state.filters.bookmarksOnly = false;
    state.filters.avoidUnlockables = false;
    state.sidebarMode = "all";
    state.sidebarSort = "match";

    if (inputEl) {
      inputEl.value = "";
      syncClearBtn();
    }
    if (playstyleSelect) playstyleSelect.value = "";
    const sortEl = document.getElementById("sidebar-sort");
    if (sortEl) sortEl.value = "match";

    tierContainer?.querySelectorAll(".tier-pill").forEach((b) => {
      b.classList.toggle("active", (b.dataset.tier || "") === "");
    });
    document.querySelectorAll("#sidebar-type-filter .mode-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === "all");
    });
    document.getElementById("btn-bookmarks-only")?.classList.remove("active");
    if (avoidUnlockBtn) {
      avoidUnlockBtn.classList.remove("active");
      avoidUnlockBtn.setAttribute("aria-pressed", "false");
    }

    updateMobileFilterBadge();
    renderChips();
    if (isOpen) renderDropdown();
    onFilterChange();
  }

  document.getElementById("btn-clear-all")?.addEventListener("click", clearAllFilters);

  function renderChips() {
    const bar = document.getElementById("selected-chips-bar");
    if (!bar) return;

    const chips = [];
    for (const v of state.filters.champions) chips.push({ type: "Tướng", value: v, kind: "champions" });
    for (const v of state.filters.traits) chips.push({ type: "Tộc/Hệ", value: v, kind: "traits" });
    for (const v of state.filters.items) chips.push({ type: "Trang bị", value: v, kind: "items" });
    for (const v of state.filters.emblems) chips.push({ type: "Ấn", value: v, kind: "emblems" });
    for (const v of state.filters.augments) chips.push({ type: "Lõi", value: v, kind: "augments" });

    if (!chips.length) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }

    bar.classList.remove("hidden");
    bar.innerHTML =
      chips
        .map((ch) => {
          const meta = metaIndex.get(`${ch.kind}:${ch.value}`);
          const src = meta?.image_url || "";
          const color = meta?.cost ? costHexColor(meta.cost) : "#272a38";
          const costCls = meta?.cost ? costClass(meta.cost) : "";
          const isUnlock = Boolean(meta?.is_unlockable);
          return `
            <span class="selected-chip ${costCls}">
              ${imgTag({ src, alt: ch.value, fallbackLabel: ch.value, fallbackColor: color })}
              <span class="selected-chip-type">${escapeHtml(ch.type)}</span>
              <span>${escapeHtml(ch.value)}${isUnlock ? " 🔒" : ""}</span>
              <button
                type="button"
                class="selected-chip-remove"
                data-kind="${escapeHtml(ch.kind)}"
                data-value="${escapeHtml(ch.value)}"
                aria-label="Xóa ${escapeHtml(ch.value)}"
              >×</button>
            </span>
          `;
        })
        .join("") +
      `<button type="button" id="chips-clear-inline" class="chips-clear-btn">Xóa tất cả</button>`;

    bar.querySelectorAll(".selected-chip-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.kind;
        const val = btn.dataset.value;
        state.filters[kind]?.delete(val);
        if (kind === "emblems" || kind === "augments") {
          state.filters.emblemAugments.delete(val);
        }
        renderChips();
        if (isOpen) renderDropdown();
        onFilterChange();
      });
    });

    document.getElementById("chips-clear-inline")?.addEventListener("click", clearAllFilters);
  }

  renderChips();
  updateMobileFilterBadge();

  return {
    renderChips,
    clearAllFilters,
    updateMobileFilterBadge,
    closeMobileDrawer,
    refreshPickers: () => {
      if (isOpen) renderDropdown();
    },
  };
}
