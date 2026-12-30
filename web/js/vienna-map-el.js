// vienna-map-el.js — Thin <vienna-map> Web Component wrapping vendored Leaflet + MarkerCluster.
// All filtering, haversine distances, stacking indices, salary colors, and escaped popup HTML
// are computed in Blood WASM and passed via data-map-state.

function emitMapEvent(detail) {
  window.dispatchEvent(new CustomEvent("vienna:map-event", { detail }));
}

function escapeText(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

class ViennaMapElement extends HTMLElement {
  static observedAttributes = ["data-state-rev", "data-action-rev"];

  connectedCallback() {
    this._map = null;
    this._tileLayer = null;
    this._homeMarker = null;
    this._clusterGroup = null;
    this._extraLayers = [];
    this._markersById = new Map();
    this._prevTileUrl = null;
    this._prevHomeKey = null;

    this._canvas = document.createElement("div");
    this._canvas.className = "vr-map-canvas";
    this.appendChild(this._canvas);

    this._render();
  }

  disconnectedCallback() {
    if (this._map) {
      this._map.remove();
      this._map = null;
    }
    this._markersById.clear();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (!newVal || newVal === oldVal || !this.isConnected) return;
    if (name === "data-state-rev") queueMicrotask(() => this._render());
    else if (name === "data-action-rev") queueMicrotask(() => this._handleAction());
  }

  _handleAction() {
    if (!this._map || !window.L) return;
    const raw = this.getAttribute("data-action-json");
    if (!raw) return;
    try {
      const act = JSON.parse(raw);
      if (act.kind === "center_home" && this._state?.home) {
        this._map.setView(this._state.home, 13, { animate: true });
      } else if (act.kind === "fit_all" && this._state?.companies?.length) {
        const pts = this._state.companies.map((c) => [c.lat, c.lng]);
        if (this._state.home) pts.push(this._state.home);
        this._map.fitBounds(window.L.latLngBounds(pts), { padding: [44, 44], maxZoom: 14 });
      } else if (act.kind === "focus_company" && act.id) {
        const m = this._markersById.get(act.id);
        if (m && this._clusterGroup) {
          this._clusterGroup.zoomToShowLayer(m, () => {
            this._map.panTo(m.getLatLng(), { animate: true });
            m.openPopup();
          });
        }
      }
    } catch {}
  }

  _render() {
    const L = window.L;
    if (!L || !L.markerClusterGroup || !this._canvas) return;
    const raw = this.getAttribute("data-map-state");
    if (!raw) return;
    let st;
    try { st = JSON.parse(raw); } catch { return; }
    this._state = st;

    const home = st.home || [48.2082, 16.3738];
    const homeKey = `${home[0]},${home[1]}`;

    this.setAttribute("data-tile-filter", st.tileFilter || "dark-osm");

    if (!this._map) {
      this._map = L.map(this._canvas, { center: home, zoom: 13, zoomControl: true, attributionControl: true });
      this._prevHomeKey = homeKey;
    } else if (this._prevHomeKey !== homeKey) {
      this._map.setView(home, 13);
      this._prevHomeKey = homeKey;
    }

    if (st.tileUrl && st.tileUrl !== this._prevTileUrl) {
      if (this._tileLayer) this._map.removeLayer(this._tileLayer);
      this._tileLayer = L.tileLayer(st.tileUrl, {
        attribution: st.tileAttribution || "",
        maxZoom: 19,
        ...(st.subdomains ? { subdomains: st.subdomains } : {}),
      }).addTo(this._map);
      this._prevTileUrl = st.tileUrl;
    }

    // Clear previous dynamic layers
    if (this._homeMarker) { this._map.removeLayer(this._homeMarker); this._homeMarker = null; }
    if (this._clusterGroup) { this._map.removeLayer(this._clusterGroup); this._clusterGroup = null; }
    for (const layer of this._extraLayers) this._map.removeLayer(layer);
    this._extraLayers = [];
    this._markersById.clear();

    // Commute rings
    if (st.showRings) {
      const rings = [
        { r: 2000, label: "2 km · ~10m bike", color: "#10b981", dash: "5 5" },
        { r: 5000, label: "5 km · ~20m transit", color: "#f59e0b", dash: "8 6" },
        { r: 10000, label: "10 km · ~35m transit", color: "#ef4444", dash: "12 8" },
      ];
      for (const { r, label, color, dash } of rings) {
        this._extraLayers.push(
          L.circle(home, { radius: r, color, fillColor: color, fillOpacity: 0.03, weight: 1.3, dashArray: dash, interactive: false }).addTo(this._map)
        );
        const angle = -0.35;
        const lLat = home[0] + (r / 111320) * Math.cos(angle);
        const lLng = home[1] + (r / (111320 * Math.cos((home[0] * Math.PI) / 180))) * Math.sin(angle);
        this._extraLayers.push(
          L.marker([lLat, lLng], {
            icon: L.divIcon({
              className: "",
              html: `<div style="color:${color};font-size:10px;font-weight:600;font-family:var(--font-mono);white-space:nowrap;background:rgba(9,9,11,0.82);padding:2px 6px;border-radius:4px;border:1px solid ${color}40">${label}</div>`,
              iconSize: [0, 0],
            }),
            interactive: false,
            zIndexOffset: -500,
          }).addTo(this._map)
        );
      }
    }

    // Draggable Home pin
    const homeIcon = L.divIcon({
      className: "",
      html: `<div style="display:flex;flex-direction:column;align-items:center;cursor:grab">
        <div style="background:#ef4444;color:#fff;font-size:12px;font-weight:700;padding:4px 10px;border-radius:7px;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.55);border:1.5px solid #fca5a5">🏠 Home</div>
        <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:5px solid #ef4444;margin-top:-1px"></div>
        <div style="width:8px;height:8px;border-radius:50%;background:#ef4444;margin-top:2px;border:2px solid #09090b"></div>
      </div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 38],
    });
    this._homeMarker = L.marker(home, { icon: homeIcon, zIndexOffset: 1000, draggable: true })
      .addTo(this._map)
      .bindPopup(
        `<div style="padding:4px"><div style="font-size:14px;font-weight:700;color:#fafafa">Home Base</div><div style="font-size:12px;color:#d4d4d8;margin-top:4px">${escapeText(st.homeAddress)}</div><div style="font-size:11px;color:#a1a1aa;margin-top:4px">Drag pin to recalculate commute distances</div></div>`,
        { className: "dark-popup", closeButton: true }
      );
    this._homeMarker.on("dragend", () => {
      const pos = this._homeMarker.getLatLng();
      emitMapEvent({
        kind: "map_home_dragged",
        lat: Math.round(pos.lat * 10000) / 10000,
        lng: Math.round(pos.lng * 10000) / 10000,
      });
    });

    // Clustered company pins
    const clusterGroup = L.markerClusterGroup({
      maxClusterRadius: 48,
      disableClusteringAtZoom: 15,
      spiderfyOnMaxZoom: false,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      iconCreateFunction: (cluster) => {
        const children = cluster.getAllChildMarkers();
        const count = children.length;
        const vals = children.map((m) => m.options._estimate).filter((v) => v > 0);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        const col = avg >= 70 ? "#10b981" : avg >= 60 ? "#f59e0b" : avg >= 55 ? "#fb923c" : avg > 0 ? "#ef4444" : "#6366f1";
        const sz = count < 5 ? 40 : count < 15 ? 48 : 56;
        return L.divIcon({
          className: "",
          html: `<div style="width:${sz}px;height:${sz}px;border-radius:50%;background:${col}28;border:2px solid ${col};color:#fafafa;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.5)">${count}</div>`,
          iconSize: [sz, sz],
          iconAnchor: [sz / 2, sz / 2],
        });
      },
    });

    for (const c of st.companies || []) {
      const stem = c.stemPx || 0;
      const icon = L.divIcon({
        className: "",
        html: `<div style="display:flex;flex-direction:column;align-items:center">
          <div style="background:#141418;color:#f4f4f5;font-size:11px;font-weight:600;padding:3px 7px;border-radius:6px;white-space:nowrap;border:1.5px solid ${c.color};box-shadow:0 3px 10px rgba(0,0,0,.55);display:flex;align-items:center;gap:4px">
            <span style="width:6px;height:6px;border-radius:50%;background:${c.trackColor || c.color};display:inline-block"></span>
            <span>${escapeText(c.name)}</span>
            <span style="color:${c.color};font-family:var(--font-mono);font-size:10px">${escapeText(c.salaryLabel)}</span>
          </div>
          ${stem > 0 ? `<div style="width:1.5px;height:${stem}px;background:${c.color}88"></div>` : ""}
          <div style="width:8px;height:8px;border-radius:50%;background:${c.color};border:2px solid #09090b"></div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 26 + stem],
      });

      const marker = L.marker([c.lat, c.lng], { icon, _estimate: c.estimate || 0 });
      marker.bindPopup(c.popupHtml || "", { className: "dark-popup", maxWidth: 320, closeButton: true });
      marker.on("mouseover", () => {
        if (!marker._homeLine && this._map) {
          marker._homeLine = L.polyline([home, [c.lat, c.lng]], {
            color: c.color, weight: 1.5, dashArray: "5 5", opacity: 0.7, interactive: false,
          }).addTo(this._map);
        }
      });
      marker.on("mouseout", () => {
        if (marker._homeLine && this._map) {
          this._map.removeLayer(marker._homeLine);
          marker._homeLine = null;
        }
      });
      marker.on("popupopen", (ev) => {
        emitMapEvent({ kind: "map_select", id: c.id });
        const btn = ev.popup.getElement()?.querySelector("[data-vr-inspect]");
        if (btn) btn.addEventListener("click", () => emitMapEvent({ kind: "map_inspect", id: c.id }), { once: true });
      });
      marker.on("popupclose", () => emitMapEvent({ kind: "map_select", id: "" }));

      clusterGroup.addLayer(marker);
      this._markersById.set(c.id, marker);
    }

    clusterGroup.addTo(this._map);
    this._clusterGroup = clusterGroup;
  }
}

if (!customElements.get("vienna-map")) customElements.define("vienna-map", ViennaMapElement);
