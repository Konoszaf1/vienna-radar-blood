// vienna-bridge.js — Thin host bridge (~110 LOC) for blood-web v4 static GitHub Pages.
// Bridges localStorage (5 keys), initial URL query + popstate, wall clock + tz,
// visibilitychange, JSON export download, WCAG Tab focus trapping, and WASM trap recovery.

const STORAGE_KEYS = [
  "vienna-set-dashboard-profile",
  "vienna-set-dashboard-pipeline",
  "vienna-set-dashboard-reviews",
  "vienna-radar-company-intel",
  "sdet-first-seen",
];

function readStorageSnapshot() {
  const out = {};
  for (const key of STORAGE_KEYS) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw != null) out[key] = raw;
    } catch {}
  }
  return out;
}

function sendToBlood(el, payload) {
  const island = el.closest("[data-bw-island]");
  const inbox = island?.querySelector("input[data-vienna-inbox]");
  if (!inbox) return false;
  inbox.value = JSON.stringify(payload);
  inbox.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

class ViennaBridge extends HTMLElement {
  static observedAttributes = ["data-persist-rev", "data-download-rev"];

  connectedCallback() {
    this._booted = false;
    this._onPop = () => sendToBlood(this, { kind: "query", search: window.location.search });
    this._onVis = () => {
      if (document.visibilityState === "visible") {
        sendToBlood(this, {
          kind: "visible",
          nowMs: Date.now(),
          tzOffsetMin: new Date().getTimezoneOffset(),
        });
      }
    };
    this._onMapEv = (e) => {
      if (e.detail) sendToBlood(this, e.detail);
    };

    window.addEventListener("popstate", this._onPop);
    document.addEventListener("visibilitychange", this._onVis);
    window.addEventListener("vienna:map-event", this._onMapEv);

    const island = this.closest("[data-bw-island]");
    const tryBoot = () => {
      if (this._booted) return;
      if (island && island.getAttribute("data-bw-hydrated") !== "1") return;
      const ok = sendToBlood(this, {
        kind: "boot",
        search: window.location.search,
        nowMs: Date.now(),
        tzOffsetMin: new Date().getTimezoneOffset(),
        storage: readStorageSnapshot(),
      });
      if (ok) this._booted = true;
    };

    if (island && island.getAttribute("data-bw-hydrated") !== "1") {
      this._mo = new MutationObserver(() => {
        if (island.getAttribute("data-bw-hydrated") === "1") {
          this._mo?.disconnect();
          queueMicrotask(tryBoot);
        }
      });
      this._mo.observe(island, { attributes: true, attributeFilter: ["data-bw-hydrated"] });
    } else {
      queueMicrotask(tryBoot);
    }
  }

  disconnectedCallback() {
    this._mo?.disconnect();
    window.removeEventListener("popstate", this._onPop);
    document.removeEventListener("visibilitychange", this._onVis);
    window.removeEventListener("vienna:map-event", this._onMapEv);
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (!newVal || newVal === oldVal) return;
    if (name === "data-persist-rev") {
      queueMicrotask(() => {
        const raw = this.getAttribute("data-persist-json");
        if (!raw) return;
        try {
          const ops = JSON.parse(raw);
          for (const [k, v] of Object.entries(ops)) {
            if (!STORAGE_KEYS.includes(k)) continue;
            if (v == null || v === "") window.localStorage.removeItem(k);
            else window.localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
          }
        } catch {}
      });
    } else if (name === "data-download-rev") {
      queueMicrotask(() => {
        const raw = this.getAttribute("data-download-json");
        if (!raw) return;
        try {
          const blob = new Blob([raw], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `vienna-radar-backup-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {}
      });
    }
  }
}

class ViennaDialog extends HTMLElement {
  connectedCallback() {
    this._prevFocus = document.activeElement;
    queueMicrotask(() => {
      const target = this.querySelector('[role="dialog"]') || this;
      if (target && typeof target.focus === "function") target.focus();
    });
    this._onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        sendToBlood(this, { kind: "escape" });
        return;
      }
      if (e.key !== "Tab") return;
      const focusable = this.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === this.querySelector('[role="dialog"]'))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", this._onKeyDown);
  }

  disconnectedCallback() {
    document.removeEventListener("keydown", this._onKeyDown);
    if (this._prevFocus && typeof this._prevFocus.focus === "function" && document.contains(this._prevFocus)) {
      this._prevFocus.focus();
    }
  }
}

if (!customElements.get("vienna-bridge")) customElements.define("vienna-bridge", ViennaBridge);
if (!customElements.get("vienna-dialog")) customElements.define("vienna-dialog", ViennaDialog);

// WASM trap error boundary matching ErrorBoundary.jsx recovery contract
function showTrapRecovery(message) {
  if (document.getElementById("vr-trap-boundary")) return;
  const wrap = document.createElement("div");
  wrap.id = "vr-trap-boundary";
  wrap.setAttribute("role", "alert");
  wrap.style.cssText = "position:fixed;inset:0;z-index:9999;background:#09090b;color:#f4f4f5;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,sans-serif;";
  wrap.innerHTML = `<div style="max-width:460px;background:#141418;border:1px solid #26262e;border-radius:12px;padding:24px">
    <h1 style="margin:0 0 8px;font-size:18px">Dashboard runtime error</h1>
    <p style="margin:0 0 16px;font-size:13px;color:#a1a1aa">${String(message || "Unexpected WASM error").replace(/[<>&]/g, "")}</p>
    <button id="vr-trap-reset" type="button" style="background:#4f46e5;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:13px;font-weight:600;cursor:pointer">Reset saved state & reload</button>
  </div>`;
  document.body.appendChild(wrap);
  wrap.querySelector("#vr-trap-reset")?.addEventListener("click", () => {
    try {
      window.localStorage.removeItem("vienna-set-dashboard-profile");
      window.localStorage.removeItem("sdet-first-seen");
    } catch {}
    window.location.reload();
  });
}

window.addEventListener("error", (e) => {
  if (String(e?.message || "").includes("WASM trap")) showTrapRecovery(e.message);
});
window.addEventListener("unhandledrejection", (e) => {
  const msg = String(e?.reason?.message || e?.reason || "");
  if (msg.includes("WASM trap")) showTrapRecovery(msg);
});
