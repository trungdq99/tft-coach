// searchBar.js — Visual multi-select autocomplete pickers + Playstyle/Tier filters + Selected chips

import { escapeHtml, imgTag, stripAccents, costHexColor } from "./api.js";

class MultiVisualPicker {
  constructor({
    mountEl,
    idPrefix,
    label,
    placeholder,
    items,
    selectedSet,
    onToggle,
    renderSubtitle,
    renderBadge,
    getColor,
  }) {
    this.mountEl = mountEl;
    this.idPrefix = idPrefix;
    this.label = label;
    this.placeholder = placeholder;
    this.items = items || [];
    this.selectedSet = selectedSet;
    this.onToggle = onToggle;
    this.renderSubtitle = renderSubtitle || (() => "");
    this.renderBadge = renderBadge || (() => "");
    this.getColor = getColor || (() => "#272a38");
    this.highlightIdx = 0;
    this.isOpen = false;
    this.filtered = [];

    this._renderShell();
    this._bindEvents();
  }

  setItems(items) {
    this.items = items || [];
    if (this.isOpen) {
      this._updateDropdown();
    }
  }

  _renderShell() {
    this.mountEl.innerHTML = `
      <div class="filter-control-group">
        <label class="filter-label" for="${this.idPrefix}-input">${escapeHtml(this.label)}</label>
        <div class="picker-input-wrap">
          <input
            id="${this.idPrefix}-input"
            class="picker-input"
            type="text"
            autocomplete="off"
            placeholder="${escapeHtml(this.placeholder)}"
          />
          <span class="picker-caret">▾</span>
          <div id="${this.idPrefix}-dropdown" class="picker-dropdown hidden" role="listbox"></div>
        </div>
      </div>
    `;
    this.inputEl = this.mountEl.querySelector(`#${this.idPrefix}-input`);
    this.dropdownEl = this.mountEl.querySelector(`#${this.idPrefix}-dropdown`);
  }

  _bindEvents() {
    this.inputEl.addEventListener("focus", () => {
      this.open();
    });

    this.inputEl.addEventListener("input", () => {
      this.highlightIdx = 0;
      if (!this.isOpen) this.isOpen = true;
      this._updateDropdown();
    });

    this.inputEl.addEventListener("keydown", (e) => {
      if (!this.isOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
        this.open();
        e.preventDefault();
        return;
      }
      if (!this.isOpen) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (this.filtered.length) {
          this.highlightIdx = (this.highlightIdx + 1) % this.filtered.length;
          this._renderDropdownList();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (this.filtered.length) {
          this.highlightIdx = (this.highlightIdx - 1 + this.filtered.length) % this.filtered.length;
          this._renderDropdownList();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const item = this.filtered[this.highlightIdx];
        if (item) {
          this._selectItem(item);
        }
      } else if (e.key === "Escape") {
        this.close();
        this.inputEl.blur();
      }
    });

    document.addEventListener("click", (e) => {
      if (!this.mountEl.contains(e.target)) {
        this.close();
      }
    });
  }

  open() {
    this.isOpen = true;
    this.highlightIdx = 0;
    this._updateDropdown();
  }

  close() {
    this.isOpen = false;
    this.dropdownEl.classList.add("hidden");
  }

  _updateDropdown() {
    const q = stripAccents(this.inputEl.value);
    const list = !q
      ? this.items
      : this.items.filter((it) => {
          const haystack = stripAccents(
            `${it.name || ""} ${it.name_vi || ""} ${it.search_text || ""} ${it.traits ? it.traits.join(" ") : ""}`
          );
          return haystack.includes(q);
        });

    this.filtered = list.slice(0, 45);
    if (this.highlightIdx >= this.filtered.length) this.highlightIdx = 0;
    this._renderDropdownList();
    this.dropdownEl.classList.remove("hidden");
  }

  _renderDropdownList() {
    if (!this.filtered.length) {
      this.dropdownEl.innerHTML = `<div class="picker-empty">Không tìm thấy kết quả phù hợp</div>`;
      return;
    }

    this.dropdownEl.innerHTML = this.filtered
      .map((item, idx) => {
        const key = item.value;
        const selected = this.selectedSet.has(key);
        const highlighted = idx === this.highlightIdx;
        const sub = this.renderSubtitle(item);
        const badge = this.renderBadge(item);
        const color = this.getColor(item);

        return `
          <button
            type="button"
            class="picker-option ${selected ? "is-selected" : ""} ${highlighted ? "is-highlighted" : ""}"
            data-idx="${idx}"
            role="option"
            aria-selected="${selected ? "true" : "false"}"
          >
            ${imgTag({
              src: item.image_url,
              alt: item.displayName,
              className: "picker-option-img",
              fallbackLabel: item.displayName,
              fallbackColor: color,
            })}
            <span class="picker-option-info">
              <span class="picker-option-name">${escapeHtml(item.displayName)}</span>
              ${sub ? `<span class="picker-option-sub">${escapeHtml(sub)}</span>` : ""}
            </span>
            ${badge ? `<span class="picker-option-badge">${escapeHtml(badge)}</span>` : ""}
            ${selected ? `<span class="picker-option-badge" style="color:#38bdf8">✓</span>` : ""}
          </button>
        `;
      })
      .join("");

    this.dropdownEl.querySelectorAll(".picker-option").forEach((btn) => {
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const idx = Number(btn.dataset.idx);
        const item = this.filtered[idx];
        if (item) this._selectItem(item);
      });
    });
  }

  _selectItem(item) {
    this.onToggle(item);
    this.inputEl.value = "";
    this.highlightIdx = 0;
    this._updateDropdown();
  }
}

export function initSearchStudio({ state, onFilterChange }) {
  const catalog = state.catalog;

  const champItems = (catalog?.champions || []).map((c) => ({
    ...c,
    value: c.name,
    displayName: c.name,
    chipType: "Tướng",
  }));

  const traitItems = (catalog?.traits || []).map((t) => ({
    ...t,
    value: t.name_vi || t.name,
    displayName: t.name_vi || t.name,
    chipType: "Tộc/Hệ",
  }));

  const rawItems = catalog?.items || {};
  const combinedAndComponents = [
    ...(rawItems.components || []).map((x) => ({ ...x, _group: "Mảnh" })),
    ...(rawItems.combined || []).map((x) => ({ ...x, _group: "Trang bị" })),
    ...(rawItems.other || []).map((x) => ({ ...x, _group: "Tạo tác/Khác" })),
  ].map((it) => ({
    ...it,
    value: it.name_vi || it.name,
    displayName: it.name_vi || it.name,
    chipType: "Trang bị",
  }));

  const emblemList = (rawItems.emblems || []).map((e) => ({
    ...e,
    value: e.name_vi || e.name,
    displayName: e.name_vi || e.name,
    _kind: "emblem",
    chipType: "Ấn",
  }));

  const augmentList = (catalog?.augments || []).map((a) => ({
    ...a,
    value: a.name_vi || a.name,
    displayName: a.name_vi || a.name,
    _kind: "augment",
    chipType: "Lõi",
  }));

  const emblemAugmentItems = [...emblemList, ...augmentList];

  // Lookup maps for chip rendering
  const metaIndex = new Map();
  for (const it of [...champItems, ...traitItems, ...combinedAndComponents, ...emblemAugmentItems]) {
    metaIndex.set(`${it.chipType}:${it.value}`, it);
  }

  const toggleInSet = (set, val) => {
    if (set.has(val)) set.delete(val);
    else set.add(val);
    renderChips();
    onFilterChange();
  };

  const champPicker = new MultiVisualPicker({
    mountEl: document.getElementById("picker-champions"),
    idPrefix: "champ",
    label: "Tướng (Champions)",
    placeholder: "Tìm tướng (vd: Jhin, Vayne, Amumu...)",
    items: champItems,
    selectedSet: state.filters.champions,
    onToggle: (it) => toggleInSet(state.filters.champions, it.value),
    renderSubtitle: (it) => (it.traits || []).join(" · "),
    renderBadge: (it) => (it.cost ? `${it.cost} vàng` : ""),
    getColor: (it) => costHexColor(it.cost),
  });

  const traitPicker = new MultiVisualPicker({
    mountEl: document.getElementById("picker-traits"),
    idPrefix: "trait",
    label: "Tộc / Hệ (Traits)",
    placeholder: "Tìm tộc/hệ (vd: K/DA, Pháp Sư...)",
    items: traitItems,
    selectedSet: state.filters.traits,
    onToggle: (it) => toggleInSet(state.filters.traits, it.value),
    renderSubtitle: (it) =>
      it.breakpoints?.length
        ? `Mốc: ${it.breakpoints.map((b) => (typeof b === "object" ? b.count : b)).join("/")}`
        : it.category || "",
    renderBadge: (it) => (it.champions?.length ? `${it.champions.length} tướng` : ""),
  });

  const itemPicker = new MultiVisualPicker({
    mountEl: document.getElementById("picker-items"),
    idPrefix: "item",
    label: "Mảnh / Trang bị (Tùy chọn)",
    placeholder: "Tìm mảnh hoặc đồ (vd: Kiếm B.F, Vô Cực...)",
    items: combinedAndComponents,
    selectedSet: state.filters.items,
    onToggle: (it) => toggleInSet(state.filters.items, it.value),
    renderSubtitle: (it) => it._group || "",
    renderBadge: (it) => it.tier || "",
  });

  const augPicker = new MultiVisualPicker({
    mountEl: document.getElementById("picker-augments"),
    idPrefix: "aug",
    label: "Ấn / Lõi nâng cấp (Tùy chọn)",
    placeholder: "Tìm Ấn tộc/hệ hoặc Lõi...",
    items: emblemAugmentItems,
    selectedSet: state.filters.emblemAugments,
    onToggle: (it) => {
      if (it._kind === "emblem") {
        if (state.filters.emblems.has(it.value)) state.filters.emblems.delete(it.value);
        else state.filters.emblems.add(it.value);
      } else {
        if (state.filters.augments.has(it.value)) state.filters.augments.delete(it.value);
        else state.filters.augments.add(it.value);
      }
      toggleInSet(state.filters.emblemAugments, it.value);
    },
    renderSubtitle: (it) => (it._kind === "emblem" ? "Ấn Tộc/Hệ" : `Lõi ${it.tier || ""}`),
    renderBadge: (it) => it.op_tier || (it._kind === "emblem" ? "Ấn" : "Lõi"),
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
    onFilterChange();
  });

  // Tier pills
  const tierContainer = document.getElementById("filter-tier");
  tierContainer?.querySelectorAll(".tier-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      tierContainer.querySelectorAll(".tier-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.filters.tier = btn.dataset.tier || "";
      onFilterChange();
    });
  });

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
    if (playstyleSelect) playstyleSelect.value = "";
    tierContainer?.querySelectorAll(".tier-pill").forEach((b) => {
      b.classList.toggle("active", (b.dataset.tier || "") === "");
    });
    document.getElementById("btn-bookmarks-only")?.classList.remove("active");
    renderChips();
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
          const meta = metaIndex.get(`${ch.type}:${ch.value}`);
          const src = meta?.image_url || "";
          const color = meta?.cost ? costHexColor(meta.cost) : "#272a38";
          return `
            <span class="selected-chip">
              ${imgTag({ src, alt: ch.value, fallbackLabel: ch.value, fallbackColor: color })}
              <span class="selected-chip-type">${escapeHtml(ch.type)}</span>
              <span>${escapeHtml(ch.value)}</span>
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
        onFilterChange();
      });
    });

    document.getElementById("chips-clear-inline")?.addEventListener("click", clearAllFilters);
  }

  renderChips();

  return {
    renderChips,
    clearAllFilters,
    refreshPickers: () => {
      champPicker.setItems(champItems);
      traitPicker.setItems(traitItems);
      itemPicker.setItems(combinedAndComponents);
      augPicker.setItems(emblemAugmentItems);
    },
  };
}
