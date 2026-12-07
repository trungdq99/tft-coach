// hexBoard.js — Interactive 4x7 Staggered Hex Board (H1-C1..H4-C7) with Drag & Drop + Click-Swap

import { costClass, costHexColor, escapeHtml, evaluatePosition, imgTag } from "./api.js";

const ROW_META = [
  { label: "H1", sub: "Tuyến đầu" },
  { label: "H2", sub: "Hàng 2" },
  { label: "H3", sub: "Hàng 3" },
  { label: "H4", sub: "Tuyến sau" },
];

function clonePlacements(list = []) {
  return list.map((u) => ({
    ...u,
    row: Number.isFinite(Number(u.row)) ? Number(u.row) : 0,
    col: Number.isFinite(Number(u.col)) ? Number(u.col) : 0,
    coord: `H${(Number(u.row) || 0) + 1}-C${(Number(u.col) || 0) + 1}`,
    items: Array.isArray(u.items) ? [...u.items] : [],
    item_icons: Array.isArray(u.item_icons) ? [...u.item_icons] : [],
  }));
}

function buildCoordMap(placements) {
  const map = new Map();
  for (const unit of placements) {
    const r = Math.min(3, Math.max(0, Number(unit.row) || 0));
    const c = Math.min(6, Math.max(0, Number(unit.col) || 0));
    const key = `${r}-${c}`;
    if (!map.has(key)) {
      map.set(key, unit);
    } else {
      // Find nearest free slot if duplicate coords exist
      let placed = false;
      for (let rr = 0; rr < 4 && !placed; rr++) {
        for (let cc = 0; cc < 7 && !placed; cc++) {
          if (!map.has(`${rr}-${cc}`)) {
            unit.row = rr;
            unit.col = cc;
            unit.coord = `H${rr + 1}-C${cc + 1}`;
            map.set(`${rr}-${cc}`, unit);
            placed = true;
          }
        }
      }
    }
  }
  return map;
}

function renderHexGridHtml(placements, { mini = false, interactive = true, selectedCoord = null } = {}) {
  const map = buildCoordMap(placements);
  const colHeaders = Array.from({ length: 7 }, (_, c) => `<div class="hex-col-header">C${c + 1}</div>`).join("");

  const rowsHtml = ROW_META.map((rm, r) => {
    const staggered = r % 2 === 1 ? "is-staggered" : "";
    const cellsHtml = Array.from({ length: 7 }, (_, c) => {
      const coord = `H${r + 1}-C${c + 1}`;
      const unit = map.get(`${r}-${c}`);
      if (!unit) {
        return `
          <div
            class="hex-cell empty"
            data-row="${r}"
            data-col="${c}"
            data-coord="${coord}"
            title="Ô trống ${coord}"
          >
            <div class="hex-border-poly"></div>
            <div class="hex-inner-poly">
              <span class="hex-coord-label">${coord}</span>
            </div>
          </div>
        `;
      }

      const cClass = costClass(unit.cost);
      const isSelected = selectedCoord === coord ? "style=\"filter: drop-shadow(0 0 6px #38bdf8);\"" : "";
      const roleBadge = unit.is_primary_carry
        ? `<span class="role-badge role-badge-1st" title="Chủ lực Tấn Công (1st)">1st</span>`
        : unit.is_primary_tank
        ? `<span class="role-badge role-badge-2nd" title="Chủ lực Phòng Thủ (2nd)">2nd</span>`
        : "";
      const starBadge =
        unit.target_3star || Number(unit.star) >= 3
          ? `<span class="star3-badge" title="Ưu tiên lên 3★">3★</span>`
          : "";

      const itemIcons = (unit.item_icons || []).slice(0, 3);
      const itemNames = (unit.items || []).slice(0, 3);
      const itemsRowHtml =
        itemIcons.length || itemNames.length
          ? `<div class="bis-items-row">
              ${(itemIcons.length ? itemIcons : itemNames.map((n) => ({ name: n, image_url: "" })))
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

      const tooltip = `${unit.name} (${coord})${unit.reason ? " — " + unit.reason : ""}`;

      return `
        <div
          class="hex-cell occupied ${cClass}"
          draggable="${interactive ? "true" : "false"}"
          data-row="${r}"
          data-col="${c}"
          data-coord="${coord}"
          data-unit="${escapeHtml(unit.name)}"
          title="${escapeHtml(tooltip)}"
          ${isSelected}
        >
          <div class="hex-border-poly"></div>
          <div class="hex-inner-poly">
            ${imgTag({
              src: unit.image_url,
              alt: unit.name,
              className: "hex-portrait",
              fallbackLabel: unit.name,
              fallbackColor: costHexColor(unit.cost),
            })}
            <span class="hex-coord-label">${coord}</span>
            <span class="hex-unit-name">${escapeHtml(unit.name)}</span>
          </div>
          <div class="hex-badges-overlay">
            ${roleBadge}
            ${starBadge}
            ${itemsRowHtml}
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="hex-row-container">
        <div class="hex-row-label">
          ${rm.label}
          ${mini ? "" : `<span>${rm.sub}</span>`}
        </div>
        <div class="hex-row-cells ${staggered}">
          ${cellsHtml}
        </div>
      </div>
    `;
  }).join("");

  return `
    <div class="hex-board-scroll ${mini ? "mini-hex-board" : ""}">
      <div class="hex-col-headers">${colHeaders}</div>
      <div class="hex-rows">${rowsHtml}</div>
    </div>
  `;
}

/**
 * Renders a static mini 4x7 hex board (used in Tab 2 Early/Mid/Final boards).
 */
export function renderMiniHexBoardHtml(units = []) {
  const normalized = clonePlacements(units);
  return renderHexGridHtml(normalized, { mini: true, interactive: false });
}

/**
 * Mounts an interactive 4x7 hex board with Drag-and-Drop + Click-to-Swap + /api/position live validation.
 */
export function mountInteractiveHexBoard({
  containerEl,
  initialPlacements = [],
  initialTips = [],
  onBoardChanged,
}) {
  if (!containerEl) return;

  const original = clonePlacements(initialPlacements);
  let current = clonePlacements(initialPlacements);
  let selectedCoord = null;
  let dragSource = null;
  let warnings = [];
  let tips = Array.isArray(initialTips) ? [...initialTips] : [];
  let isChecking = false;

  function render() {
    const isModified =
      JSON.stringify(current.map((u) => [u.name, u.row, u.col])) !==
      JSON.stringify(original.map((u) => [u.name, u.row, u.col]));

    const rulesList = [
      ...warnings.map((w) => ({
        isWarning: true,
        title: w.trait || w.code || "Cảnh báo xếp bài",
        coord: w.coord ? `[${w.coord}] ` : "",
        text: w.message_vi || w.rule_vi || "",
      })),
      ...tips.map((t) => ({
        isWarning: t.severity === "warning",
        title: t.trait || "Quy tắc Set 19",
        coord: "",
        text: t.message_vi || t.rule_vi || "",
      })),
    ];

    containerEl.innerHTML = `
      <div class="hex-board-wrapper">
        <div class="hex-board-toolbar">
          <div class="section-title">
            Xếp vị trí (4×7)
            <span class="help-dot" title="Kéo thả hoặc nhấn 2 ô để đổi vị trí tướng. Hệ thống kiểm tra quy tắc Set 19 tự động.">?</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            ${isChecking ? `<span style="font-size:11px; color:#38bdf8;">Đang kiểm tra Set 19...</span>` : ""}
            <button
              type="button"
              class="btn-ghost"
              data-action="reset-board"
              ${isModified ? "" : "style=\"opacity:0.75;\""}
            >
              ↺ Khôi phục vị trí chuẩn
            </button>
          </div>
        </div>

        <div style="font-size:11px; color:var(--text-muted);">
          Kéo thả tướng giữa các ô H1-C1 → H4-C7 (hoặc nhấn chọn tướng rồi nhấn ô đích để di chuyển/đổi chỗ).
        </div>

        ${renderHexGridHtml(current, { mini: false, interactive: true, selectedCoord })}

        <div class="pos-rules-panel" data-testid="positioning-rules-panel">
          <div style="font-size:11.5px; font-weight:700; color:var(--text-secondary);">
            Kiểm tra quy tắc xếp bài Set 19 (${current.length} tướng trên sân)
          </div>
          ${
            rulesList.length
              ? rulesList
                  .map(
                    (r) => `
                <div class="pos-tip-item ${r.isWarning ? "is-warning" : "is-ok"}">
                  <span>${r.isWarning ? "⚠" : "✓"}</span>
                  <span><strong>${escapeHtml(r.title)}:</strong> ${escapeHtml(r.coord)}${escapeHtml(r.text)}</span>
                </div>
              `
                  )
                  .join("")
              : `<div class="pos-tip-item is-ok"><span>✓</span><span>Đội hình đạt chuẩn vị trí Set 19 (không phát hiện lỗi đứng sai hàng).</span></div>`
          }
        </div>
      </div>
    `;

    bindEvents();
  }

  async function moveOrSwap(fromRow, fromCol, toRow, toCol) {
    if (fromRow === toRow && fromCol === toCol) return;
    const moving = current.find((u) => u.row === fromRow && u.col === fromCol);
    if (!moving) return;
    const target = current.find((u) => u.row === toRow && u.col === toCol);

    if (target) {
      target.row = fromRow;
      target.col = fromCol;
      target.coord = `H${fromRow + 1}-C${fromCol + 1}`;
    }
    moving.row = toRow;
    moving.col = toCol;
    moving.coord = `H${toRow + 1}-C${toCol + 1}`;
    selectedCoord = null;
    isChecking = true;
    render();

    try {
      const res = await evaluatePosition({
        units: current.map((u) => ({
          name: u.name,
          row: u.row,
          col: u.col,
          items: u.items || [],
        })),
        auto_fill_missing: false,
      });
      if (Array.isArray(res.placements) && res.placements.length) {
        // Preserve image/badges/items while syncing coord/reason
        const byName = new Map(res.placements.map((p) => [p.name, p]));
        for (const u of current) {
          const p = byName.get(u.name);
          if (p) {
            u.row = p.row;
            u.col = p.col;
            u.coord = p.coord || `H${p.row + 1}-C${p.col + 1}`;
            u.reason = p.reason || u.reason;
          }
        }
      }
      warnings = Array.isArray(res.warnings) ? res.warnings : [];
      tips = Array.isArray(res.tips) && res.tips.length ? res.tips : initialTips;
      onBoardChanged?.(current, res);
    } catch (err) {
      warnings = [
        {
          code: "NET_ERR",
          severity: "warning",
          trait: "Kết nối",
          message_vi: `Không thể kiểm tra vị trí từ máy chủ (${err.message}).`,
        },
      ];
    } finally {
      isChecking = false;
      render();
    }
  }

  function bindEvents() {
    const resetBtn = containerEl.querySelector('[data-action="reset-board"]');
    resetBtn?.addEventListener("click", async () => {
      current = clonePlacements(original);
      selectedCoord = null;
      warnings = [];
      tips = Array.isArray(initialTips) ? [...initialTips] : [];
      isChecking = true;
      render();
      try {
        const res = await evaluatePosition({
          units: current.map((u) => ({ name: u.name, row: u.row, col: u.col, items: u.items || [] })),
          auto_fill_missing: false,
        });
        warnings = Array.isArray(res.warnings) ? res.warnings : [];
        tips = Array.isArray(res.tips) && res.tips.length ? res.tips : initialTips;
      } catch {
        // Keep initial tips on fallback
      } finally {
        isChecking = false;
        render();
      }
    });

    containerEl.querySelectorAll(".hex-cell").forEach((cell) => {
      const row = Number(cell.dataset.row);
      const col = Number(cell.dataset.col);
      const coord = cell.dataset.coord;
      const isOccupied = cell.classList.contains("occupied");

      if (isOccupied) {
        cell.addEventListener("dragstart", (e) => {
          dragSource = { row, col };
          cell.classList.add("is-dragging");
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", coord);
          }
        });
        cell.addEventListener("dragend", () => {
          cell.classList.remove("is-dragging");
          dragSource = null;
          containerEl.querySelectorAll(".hex-cell.drag-over").forEach((el) => el.classList.remove("drag-over"));
        });
      }

      cell.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        cell.classList.add("drag-over");
      });

      cell.addEventListener("dragleave", () => {
        cell.classList.remove("drag-over");
      });

      cell.addEventListener("drop", (e) => {
        e.preventDefault();
        cell.classList.remove("drag-over");
        if (dragSource) {
          const { row: fr, col: fc } = dragSource;
          dragSource = null;
          moveOrSwap(fr, fc, row, col);
        }
      });

      // Click-to-select & click-to-move/swap (accessibility & easy testing)
      cell.addEventListener("click", () => {
        if (!selectedCoord) {
          if (isOccupied) {
            selectedCoord = coord;
            render();
          }
          return;
        }
        if (selectedCoord === coord) {
          selectedCoord = null;
          render();
          return;
        }
        const match = selectedCoord.match(/^H(\d)-C(\d)$/);
        if (match) {
          const fr = Number(match[1]) - 1;
          const fc = Number(match[2]) - 1;
          moveOrSwap(fr, fc, row, col);
        }
      });
    });
  }

  render();

  return {
    updateFromVariant(newPlacements, newTips) {
      current = clonePlacements(newPlacements);
      selectedCoord = null;
      warnings = [];
      tips = Array.isArray(newTips) ? [...newTips] : [];
      render();
    },
  };
}
