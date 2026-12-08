// hexBoard.js — Interactive 4x7 Staggered Hex Board (H1-C1..H4-C7) with Cost Colors, Unlock Pips, Carry-Side Mirror, Drag & Drop + Click-Swap

import {
  costClass,
  costHexColor,
  escapeHtml,
  evaluatePosition,
  imgTag,
  unlockTriggerAttrs,
} from "./api.js";

const ROW_META = [
  { label: "H1", sub: "Tuyến đầu" },
  { label: "H2", sub: "Hàng 2" },
  { label: "H3", sub: "Hàng 3" },
  { label: "H4", sub: "Tuyến sau" },
];

function clonePlacements(list = [], unlockLookup = null) {
  return list.map((u) => {
    const row = Number.isFinite(Number(u.row)) ? Number(u.row) : 0;
    const col = Number.isFinite(Number(u.col)) ? Number(u.col) : 0;
    const ul = unlockLookup?.get(String(u.name || "").trim().toLowerCase()) || null;
    const isUnlockable = Boolean(u.is_unlockable || ul?.is_unlockable);
    const unlockConditions = isUnlockable
      ? Array.isArray(u.unlock_conditions) && u.unlock_conditions.length
        ? u.unlock_conditions
        : ul?.unlock_conditions || []
      : [];
    const unlockLevel = isUnlockable ? u.unlock_level ?? ul?.unlock_level ?? null : null;

    return {
      ...u,
      row,
      col,
      coord: `H${row + 1}-C${col + 1}`,
      items: Array.isArray(u.items) ? [...u.items] : [],
      item_icons: Array.isArray(u.item_icons) ? [...u.item_icons] : [],
      is_unlockable: isUnlockable,
      unlock_level: unlockLevel,
      unlock_conditions: unlockConditions,
    };
  });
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

function renderHexGridHtml(
  placements,
  { mini = false, interactive = true, selectedCoord = null } = {}
) {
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

      const costVal = Math.min(7, Math.max(1, parseInt(unit.cost, 10) || 1));
      const cClass = costClass(costVal);
      const isSelected = selectedCoord === coord;

      const roleBadge = unit.is_primary_carry
        ? `<span class="role-badge role-badge-1st" title="Chủ lực Tấn Công (1st Công)">1st</span>`
        : unit.is_primary_tank
        ? `<span class="role-badge role-badge-2nd" title="Chủ lực Phòng Thủ (2nd Thủ)">2nd</span>`
        : "";
      const starBadge =
        unit.target_3star || Number(unit.star) >= 3
          ? `<span class="star3-badge" title="Ưu tiên lên 3★">3★</span>`
          : "";

      const costPip = `<span class="hex-cost-pip ${cClass}" title="Giá ${costVal} vàng">${costVal}</span>`;
      const lockAttrs = unit.is_unlockable ? unlockTriggerAttrs(unit) : "";
      const lockPip = unit.is_unlockable
        ? `<button type="button" class="hex-lock-pip" ${lockAttrs} title="Tướng mở khóa — Nhấn để xem điều kiện">🔒</button>`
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

      const tooltip = `${unit.name} (${costVal}G · ${coord})${unit.is_unlockable ? " [Tướng mở khóa]" : ""}${unit.reason ? " — " + unit.reason : ""}`;

      return `
        <div
          class="hex-cell occupied ${cClass} ${isSelected ? "is-selected" : ""}"
          draggable="${interactive ? "true" : "false"}"
          data-row="${r}"
          data-col="${c}"
          data-coord="${coord}"
          data-unit="${escapeHtml(unit.name)}"
          title="${escapeHtml(tooltip)}"
        >
          <div class="hex-border-poly ${cClass}"></div>
          <div class="hex-inner-poly">
            ${imgTag({
              src: unit.image_url,
              alt: unit.name,
              className: "hex-portrait",
              fallbackLabel: unit.name,
              fallbackColor: costHexColor(costVal),
            })}
            <span class="hex-coord-label">${coord}</span>
            <span class="hex-unit-name">${escapeHtml(unit.name)}</span>
          </div>
          ${costPip}
          ${lockPip}
          <div class="hex-badges-overlay">
            ${roleBadge}
            ${starBadge}
            ${itemsRowHtml}
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="hex-row ${staggered}">
        <div class="hex-row-label">
          <strong>${rm.label}</strong>
          ${mini ? "" : `<span>${rm.sub}</span>`}
        </div>
        <div class="hex-row-cells">
          ${cellsHtml}
        </div>
      </div>
    `;
  }).join("");

  return `
    <div class="hex-grid-scroll ${mini ? "mini-hex-board" : ""}">
      <div class="hex-board-grid">
        <div class="hex-col-headers">${colHeaders}</div>
        ${rowsHtml}
      </div>
    </div>
  `;
}

/**
 * Renders a static mini 4x7 hex board (used in Tab 2 Early/Mid/Final boards and Tab 3 Winning Comps).
 */
export function renderMiniHexBoardHtml(units = [], unlockLookup = null) {
  const normalized = clonePlacements(units, unlockLookup);
  return renderHexGridHtml(normalized, { mini: true, interactive: false });
}

/**
 * Mounts an interactive 4x7 hex board with Carry-Side Mirror, Drag-and-Drop + Click-to-Swap + /api/position live validation.
 */
export function mountInteractiveHexBoard({
  containerEl,
  initialPlacements = [],
  initialTips = [],
  unlockLookup = null,
  onBoardChanged,
}) {
  if (!containerEl) return;

  let original = clonePlacements(initialPlacements, unlockLookup);
  let current = clonePlacements(initialPlacements, unlockLookup);
  let selectedCoord = null;
  let dragSource = null;
  let warnings = [];
  let tips = Array.isArray(initialTips) ? [...initialTips] : [];
  let isChecking = false;
  let isMirrored = false;

  async function syncServerEvaluation() {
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
      <div class="hex-board-shell">
        <div class="hex-board-toolbar">
          <div>
            <h3 class="section-title">
              Bàn cờ chiến thuật 4×7
              <span class="help-dot" title="Kéo thả hoặc nhấn 2 ô để đổi vị trí tướng. Hệ thống kiểm tra quy tắc Set 19 tự động.">?</span>
            </h3>
            <div class="hex-toolbar-hint">
              Kéo thả hoặc nhấn chọn 2 ô (H1-C1 → H4-C7) để đổi chỗ · Nhấn 🔒 trên tướng mở khóa để xem nhiệm vụ
            </div>
          </div>
          <div class="hex-toolbar-actions">
            ${isChecking ? `<span class="hex-checking-status">Đang kiểm tra Set 19...</span>` : ""}
            <button
              type="button"
              class="btn-ghost hex-side-toggle ${isMirrored ? "active" : ""}"
              data-action="mirror-board"
              title="Lật đối xứng đội hình sang cánh đối diện (Trái ↔ Phải)"
            >
              ⇄ Đổi cánh ${isMirrored ? "(Phải)" : "(Trái)"}
            </button>
            <button
              type="button"
              class="btn-ghost"
              data-action="reset-board"
              ${isModified ? "" : 'style="opacity:0.78;"'}
            >
              ↺ Khôi phục chuẩn
            </button>
          </div>
        </div>

        ${renderHexGridHtml(current, { mini: false, interactive: true, selectedCoord })}

        <div class="pos-rules-panel" data-testid="positioning-rules-panel">
          <div class="pos-rules-heading">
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
    await syncServerEvaluation();
  }

  function bindEvents() {
    const mirrorBtn = containerEl.querySelector('[data-action="mirror-board"]');
    mirrorBtn?.addEventListener("click", async () => {
      isMirrored = !isMirrored;
      for (const u of current) {
        const nextCol = 6 - Math.min(6, Math.max(0, Number(u.col) || 0));
        u.col = nextCol;
        u.coord = `H${u.row + 1}-C${nextCol + 1}`;
      }
      selectedCoord = null;
      await syncServerEvaluation();
    });

    const resetBtn = containerEl.querySelector('[data-action="reset-board"]');
    resetBtn?.addEventListener("click", async () => {
      current = clonePlacements(original, unlockLookup);
      selectedCoord = null;
      isMirrored = false;
      warnings = [];
      tips = Array.isArray(initialTips) ? [...initialTips] : [];
      await syncServerEvaluation();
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

      cell.addEventListener("click", (e) => {
        // Keep lock-pip unlock popover clicks independent of click-swap
        if (e.target.closest("[data-unlock-trigger]")) return;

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
      original = clonePlacements(newPlacements, unlockLookup);
      current = clonePlacements(newPlacements, unlockLookup);
      selectedCoord = null;
      isMirrored = false;
      warnings = [];
      tips = Array.isArray(newTips) ? [...newTips] : [];
      render();
    },
  };
}
