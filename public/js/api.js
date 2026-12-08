// api.js — API client & shared resilient UI/formatting utilities

const API_BASE = "";

async function requestJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
  }
  return res.json();
}

export function fetchHealth() {
  return requestJson("/api/health");
}

export function fetchCatalog() {
  return requestJson("/api/catalog");
}

export function recommendComps(payload) {
  return requestJson("/api/recommend", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchCompDetail(compId) {
  return requestJson(`/api/comps/${encodeURIComponent(compId)}`);
}

export function evaluatePosition(payload) {
  return requestJson("/api/position", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// =========================================================
// Shared Utilities
// =========================================================

export function stripAccents(str) {
  if (!str) return "";
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function escapeHtml(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatNum(val, decimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "—";
  return num.toFixed(decimals);
}

export function formatInt(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  return Math.round(num).toLocaleString("vi-VN");
}

export function formatPct(val, decimals = 1) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "—";
  return `${num.toFixed(decimals)}%`;
}

export function placementClass(avg) {
  const n = Number(avg);
  if (!Number.isFinite(n)) return "";
  if (n <= 4.35) return "stat-good";
  if (n <= 4.75) return "stat-warn";
  return "stat-bad";
}

export function costClass(cost) {
  const c = Math.min(7, Math.max(1, parseInt(cost, 10) || 1));
  return `cost-${c}`;
}

export function costHexColor(cost) {
  const map = {
    1: "#94a3b8",
    2: "#22c55e",
    3: "#3b82f6",
    4: "#c026d3",
    5: "#f59e0b",
    6: "#fb7185",
    7: "#fb7185",
  };
  return map[parseInt(cost, 10)] || "#94a3b8";
}

export function costTextClass(cost) {
  const c = Math.min(7, Math.max(1, parseInt(cost, 10) || 1));
  return `cost-text-${c}`;
}

export function costLabel(cost) {
  const c = Math.min(7, Math.max(1, parseInt(cost, 10) || 1));
  return `${c}G`;
}

export function unlockTriggerAttrs(unit) {
  if (!unit || !unit.is_unlockable) return "";
  const conds = Array.isArray(unit.unlock_conditions) ? unit.unlock_conditions : [];
  const lvl =
    unit.unlock_level !== null && unit.unlock_level !== undefined && unit.unlock_level !== ""
      ? String(unit.unlock_level)
      : "";
  const cost = Math.min(7, Math.max(1, parseInt(unit.cost, 10) || 1));
  return [
    `data-unlock-trigger="1"`,
    `data-unlock-name="${escapeHtml(unit.name || "")}"`,
    `data-unlock-cost="${escapeHtml(String(cost))}"`,
    `data-unlock-img="${escapeHtml(unit.image_url || "")}"`,
    `data-unlock-level="${escapeHtml(lvl)}"`,
    `data-unlock-conditions="${escapeHtml(JSON.stringify(conds))}"`,
  ].join(" ");
}

export function traitStyleClass(style) {
  if (typeof style === "string") {
    const s = style.toLowerCase();
    if (s.includes("chrom") || s.includes("prism")) return "style-chromatic";
    if (s.includes("gold")) return "style-gold";
    if (s.includes("silver")) return "style-silver";
    if (s.includes("bronze")) return "style-bronze";
  }
  const n = Number(style);
  if (n >= 4) return "style-chromatic";
  if (n === 3) return "style-gold";
  if (n === 2) return "style-silver";
  if (n === 1) return "style-bronze";
  return "";
}

export function tierBadgeClass(tier, isCustomFlex = false) {
  if (isCustomFlex || String(tier).toUpperCase().includes("FLEX")) return "tier-FLEX";
  const t = String(tier || "B").toUpperCase().charAt(0);
  if (t === "S") return "tier-S";
  if (t === "A") return "tier-A";
  return "tier-B";
}

export function tierDisplayLabel(tier, isCustomFlex = false) {
  if (isCustomFlex || String(tier).toUpperCase().includes("FLEX")) return "FLEX";
  return String(tier || "B").toUpperCase();
}

export function makeFallbackSvgDataUri(label = "?", bgHex = "#272a38") {
  const clean = String(label || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || "?";
  const safeText = clean.replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgHex}"/><stop offset="100%" stop-color="#13151c"/></linearGradient></defs><rect width="64" height="64" rx="10" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#f1f3f8" font-family="system-ui,sans-serif" font-weight="800" font-size="22">${safeText}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

if (typeof window !== "undefined") {
  window.__tftImgFallback = function (imgEl, label, bgHex) {
    if (!imgEl || imgEl.dataset.fallbackApplied === "1") return;
    imgEl.dataset.fallbackApplied = "1";
    imgEl.onerror = null;
    imgEl.src = makeFallbackSvgDataUri(label || imgEl.alt || "?", bgHex || "#272a38");
    imgEl.classList.add("is-fallback");
  };
}

export function imgTag({
  src,
  alt = "",
  className = "",
  title = "",
  fallbackLabel = "",
  fallbackColor = "#272a38",
}) {
  const label = fallbackLabel || alt || "?";
  const safeSrc = src ? escapeHtml(src) : makeFallbackSvgDataUri(label, fallbackColor);
  const safeAlt = escapeHtml(alt);
  const safeTitle = title ? ` title="${escapeHtml(title)}"` : "";
  const safeClass = className ? ` class="${escapeHtml(className)}"` : "";
  const jsLabel = escapeHtml(JSON.stringify(label));
  const jsColor = escapeHtml(JSON.stringify(fallbackColor));
  return `<img src="${safeSrc}" alt="${safeAlt}"${safeClass}${safeTitle} referrerpolicy="no-referrer" loading="lazy" onerror="window.__tftImgFallback(this, ${jsLabel}, ${jsColor})" />`;
}

export function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 2600);
}
