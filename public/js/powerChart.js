// powerChart.js — Responsive Interactive SVG Power-Curve Chart across Stage 2-6+

import { escapeHtml } from "./api.js";

function buildSmoothPath(coords) {
  if (!coords.length) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function renderPowerCurveTab(containerEl, comp) {
  if (!containerEl) return;
  const pc = comp?.power_curve || {};
  const points =
    Array.isArray(pc.points) && pc.points.length
      ? pc.points
      : [
          {
            stage: "2-1",
            label: "Đầu trận",
            level: 4,
            power_score: 52,
            meta_avg: 50,
            annotation: "Giữ máu cơ bản",
            key_spike: false,
          },
          {
            stage: "3-2",
            label: "Giữa trận",
            level: 6,
            power_score: 65,
            meta_avg: 62,
            annotation: "Kích tộc/hệ chính",
            key_spike: false,
          },
          {
            stage: "4-2",
            label: "Chốt khung",
            level: 8,
            power_score: 86,
            meta_avg: 74,
            annotation: "Roll tìm chủ lực 4 vàng",
            key_spike: true,
          },
          {
            stage: "5-1",
            label: "Hoàn thiện",
            level: 8,
            power_score: 90,
            meta_avg: 80,
            annotation: "Đủ 2★ & BiS",
            key_spike: true,
          },
          {
            stage: "6-1",
            label: "Cuối trận",
            level: 9,
            power_score: 93,
            meta_avg: 86,
            annotation: "Lên 9 kẹp tướng 5 vàng",
            key_spike: false,
          },
        ];

  const W = 820;
  const H = 320;
  const pad = { top: 32, right: 34, bottom: 54, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const xFor = (idx) =>
    points.length === 1
      ? pad.left + plotW / 2
      : pad.left + (idx / (points.length - 1)) * plotW;

  const yFor = (val) => {
    const clamped = Math.min(100, Math.max(0, Number(val) || 0));
    return pad.top + plotH - (clamped / 100) * plotH;
  };

  const compCoords = points.map((p, i) => ({ x: xFor(i), y: yFor(p.power_score), data: p }));
  const metaCoords = points.map((p, i) => ({ x: xFor(i), y: yFor(p.meta_avg ?? 60), data: p }));

  const compLine = buildSmoothPath(compCoords);
  const metaLine = buildSmoothPath(metaCoords);
  const areaPath =
    compCoords.length > 0
      ? `${compLine} L ${compCoords[compCoords.length - 1].x} ${pad.top + plotH} L ${compCoords[0].x} ${pad.top + plotH} Z`
      : "";

  const yTicks = [0, 25, 50, 75, 100];

  containerEl.innerHTML = `
    <div class="section-card">
      <div class="section-header">
        <div>
          <h3 class="section-title">Biểu đồ sức mạnh theo Stage (Stage 2–6+)</h3>
          <div class="section-subtitle">
            ${escapeHtml(pc.summary || "Đường cong sức mạnh so sánh ngưỡng bùng nổ của đội hình với trung bình Meta.")}
          </div>
        </div>
        <div class="power-badges-row">
          ${pc.archetype ? `<span class="playstyle-pill">${escapeHtml(pc.archetype)}</span>` : ""}
          ${pc.peak_stage ? `<span class="difficulty-pill">Đỉnh sức mạnh: ${escapeHtml(pc.peak_stage)}</span>` : ""}
        </div>
      </div>

      <div class="power-chart-container" id="power-chart-box">
        <div class="power-legend-row">
          <span class="power-legend-item">
            <span class="power-legend-line is-comp"></span>
            Sức mạnh đội hình
          </span>
          <span class="power-legend-item">
            <span class="power-legend-line is-meta"></span>
            Trung bình Meta
          </span>
          <span class="power-legend-item">
            <span class="power-legend-dot"></span>
            Ngưỡng đột biến (Power Spike)
          </span>
        </div>

        <svg
          class="power-svg"
          viewBox="0 0 ${W} ${H}"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Biểu đồ sức mạnh đội hình theo Stage"
        >
          <defs>
            <linearGradient id="powerAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.34" />
              <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.02" />
            </linearGradient>
          </defs>

          ${yTicks
            .map((t) => {
              const y = yFor(t);
              return `
                <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="rgba(148,163,184,0.14)" stroke-width="1" />
                <text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" fill="#94a3b8" font-size="12" font-weight="600">${t}</text>
              `;
            })
            .join("")}

          ${compCoords
            .map((c) => {
              const p = c.data;
              return `
                <line x1="${c.x}" y1="${pad.top}" x2="${c.x}" y2="${pad.top + plotH}" stroke="rgba(148,163,184,0.09)" stroke-width="1" />
                <text x="${c.x}" y="${pad.top + plotH + 21}" text-anchor="middle" fill="#e2e8f0" font-size="13" font-weight="700">${escapeHtml(p.stage)}</text>
                <text x="${c.x}" y="${pad.top + plotH + 39}" text-anchor="middle" fill="#94a3b8" font-size="11">Cấp ${escapeHtml(p.level ?? "")}</text>
              `;
            })
            .join("")}

          <path d="${metaLine}" fill="none" stroke="#64748b" stroke-width="2.2" stroke-dasharray="6 5" />
          <path d="${areaPath}" fill="url(#powerAreaGrad)" />
          <path d="${compLine}" fill="none" stroke="#f59e0b" stroke-width="3.2" stroke-linecap="round" />

          <line id="chart-crosshair" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="4 4" opacity="0" />

          ${compCoords
            .map((c, idx) => {
              const p = c.data;
              const spike = Boolean(p.key_spike);
              return `
                <g class="chart-point-group" data-idx="${idx}" tabindex="0" role="button" aria-label="Stage ${escapeHtml(p.stage)}: ${escapeHtml(p.power_score)} điểm">
                  ${
                    spike
                      ? `<circle cx="${c.x}" cy="${c.y}" r="10" fill="rgba(245, 158, 11, 0.24)" stroke="#f59e0b" stroke-width="1.6" />`
                      : ""
                  }
                  <circle cx="${c.x}" cy="${c.y}" r="${spike ? 5.5 : 4.5}" fill="${spike ? "#f59e0b" : "#fbbf24"}" stroke="#090c12" stroke-width="2.2" />
                  ${
                    spike
                      ? `<text x="${c.x}" y="${c.y - 15}" text-anchor="middle" fill="#fde68a" font-size="11.5" font-weight="700">${escapeHtml(p.stage)} ★</text>`
                      : ""
                  }
                  <circle cx="${c.x}" cy="${c.y}" r="20" fill="transparent" />
                </g>
              `;
            })
            .join("")}
        </svg>

        <div id="power-chart-tooltip" class="chart-tooltip hidden"></div>
      </div>

      <div class="power-milestones-grid level-timeline">
        ${points
          .map(
            (p) => `
          <div class="level-step-card ${p.key_spike ? "is-spike" : ""}">
            <div class="level-step-head">
              <span class="level-badge">Stage ${escapeHtml(p.stage)} · Cấp ${escapeHtml(p.level ?? "")}</span>
              <span class="${Number(p.power_score) >= Number(p.meta_avg ?? 50) ? "stat-good" : "stat-warn"}" style="font-weight:800;">
                ${escapeHtml(p.power_score)} điểm
              </span>
            </div>
            <div class="milestone-title">
              ${escapeHtml(p.label || "")} ${p.key_spike ? `<span class="spike-tag">★ Đột biến</span>` : ""}
            </div>
            <div class="milestone-desc">
              ${escapeHtml(p.annotation || "")}
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;

  const box = containerEl.querySelector("#power-chart-box");
  const tooltip = containerEl.querySelector("#power-chart-tooltip");
  const crosshair = containerEl.querySelector("#chart-crosshair");

  containerEl.querySelectorAll(".chart-point-group").forEach((g) => {
    const idx = Number(g.dataset.idx);
    const coord = compCoords[idx];
    const p = coord.data;

    const showTip = () => {
      if (crosshair) {
        crosshair.setAttribute("x1", coord.x);
        crosshair.setAttribute("x2", coord.x);
        crosshair.setAttribute("opacity", "1");
      }
      if (!tooltip || !box) return;
      const diff = Number(p.power_score) - Number(p.meta_avg ?? 0);
      const diffLabel = diff >= 0 ? `+${diff.toFixed(0)}` : diff.toFixed(0);

      tooltip.innerHTML = `
        <div class="chart-tooltip-title">
          Stage ${escapeHtml(p.stage)} — ${escapeHtml(p.label || "")} (Cấp ${escapeHtml(p.level ?? "")})
        </div>
        <div>Sức mạnh: <strong>${escapeHtml(p.power_score)}</strong> / 100 (${diffLabel} so với Meta)</div>
        <div>Meta TB: <strong>${escapeHtml(p.meta_avg ?? "—")}</strong></div>
        <div class="chart-tooltip-note">${escapeHtml(p.annotation || "")}</div>
      `;
      tooltip.classList.remove("hidden");

      const svgEl = box.querySelector("svg");
      if (!svgEl) return;
      const svgRect = svgEl.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();
      const relX = (coord.x / W) * svgRect.width + (svgRect.left - boxRect.left);
      const relY = (coord.y / H) * svgRect.height + (svgRect.top - boxRect.top);
      const tipW = Math.min(230, Math.max(170, boxRect.width * 0.55));
      const left = Math.min(Math.max(8, boxRect.width - tipW - 8), Math.max(8, relX - tipW / 2));
      const top = Math.max(8, relY - 102);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    };

    const hideTip = () => {
      crosshair?.setAttribute("opacity", "0");
      tooltip?.classList.add("hidden");
    };

    g.addEventListener("mouseenter", showTip);
    g.addEventListener("mouseleave", hideTip);
    g.addEventListener("focus", showTip);
    g.addEventListener("blur", hideTip);
    g.addEventListener("click", showTip);
  });
}
