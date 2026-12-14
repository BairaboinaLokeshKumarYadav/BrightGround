let map;
let reportMarkers;

function coordinatesFor(report) {
  if (report.latitude === null || report.latitude === undefined || report.latitude === "" ||
      report.longitude === null || report.longitude === undefined || report.longitude === "") return null;
  const latitude = Number(report.latitude);
  const longitude = Number(report.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return [latitude, longitude];
}

function showMapFallback(unavailable = false) {
  const mapElement = document.querySelector("#park-map");
  const fallback = document.querySelector("#map-fallback");
  mapElement.hidden = true;
  fallback.hidden = false;
  document.querySelector("#map-fallback-title").textContent = unavailable
    ? "Interactive map unavailable"
    : "No public location pins yet";
  document.querySelector("#map-fallback-copy").textContent = unavailable
    ? "The map library could not be loaded. Reports can still be submitted; try again when online."
    : "The map will focus on locations that reporters explicitly choose to share.";
}

function createPopup(report, latitude, longitude) {
  const popup = document.createElement("div");
  popup.className = "report-pin-popup";

  const title = document.createElement("strong");
  title.textContent = report.type || "Lighting report";
  const status = document.createElement("span");
  status.className = "report-pin-status";
  status.textContent = report.status || "Reported";
  const coordinateLabel = document.createElement("span");
  coordinateLabel.className = "report-pin-coordinate-label";
  coordinateLabel.textContent = "Exact public coordinates";
  const coordinates = document.createElement("code");
  coordinates.textContent = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  popup.append(title, status, coordinateLabel, coordinates);
  return popup;
}

function createMap(coordinates) {
  const mapElement = document.querySelector("#park-map");
  mapElement.hidden = false;
  document.querySelector("#map-fallback").hidden = true;

  map = window.L.map(mapElement, {
    scrollWheelZoom: false,
    zoomControl: true
  }).setView(coordinates, 16);
  reportMarkers = window.L.featureGroup().addTo(map);

  const tiles = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  });
  tiles.on("tileerror", () => {
    const message = document.querySelector("#map-message");
    message.textContent = "Map tiles could not load. Public location markers remain available.";
    message.hidden = false;
  });
  tiles.addTo(map);
}

export function renderReportMap(reports) {
  const publicPins = reports
    .map((report) => ({ report, coordinates: coordinatesFor(report) }))
    .filter(({ coordinates }) => coordinates !== null);

  if (!publicPins.length) {
    if (reportMarkers) reportMarkers.clearLayers();
    showMapFallback(!window.L);
    return;
  }
  if (!window.L) {
    showMapFallback(true);
    return;
  }

  if (!map) createMap(publicPins[0].coordinates);
  document.querySelector("#park-map").hidden = false;
  document.querySelector("#map-fallback").hidden = true;
  reportMarkers.clearLayers();

  const icon = window.L.divIcon({
    className: "public-report-marker",
    html: '<span aria-hidden="true"></span>',
    iconSize: [26, 30],
    iconAnchor: [13, 27]
  });
  for (const { report, coordinates } of publicPins) {
    const [latitude, longitude] = coordinates;
    const marker = window.L.marker(coordinates, {
      icon,
      title: `${report.type || "Lighting report"}: ${report.status || "Reported"}`
    });
    marker.bindPopup(createPopup(report, latitude, longitude));
    reportMarkers.addLayer(marker);
  }

  const bounds = window.L.latLngBounds(publicPins.map(({ coordinates }) => coordinates));
  const southwest = bounds.getSouthWest();
  const northeast = bounds.getNorthEast();
  if (publicPins.length === 1 || southwest.equals(northeast)) {
    map.setView(publicPins[0].coordinates, 16, { animate: false });
  } else {
    map.fitBounds(bounds.pad(0.15), { maxZoom: 16, animate: false });
  }
  window.requestAnimationFrame(() => map.invalidateSize({ pan: false }));
}

export function initParkStatus() {
  showMapFallback(!window.L);
  document.querySelector("#zone-list").innerHTML = `
    <li class="zone-empty">
      <span class="zone-empty-icon" aria-hidden="true"><svg class="icon"><use href="#icon-map-pin"/></svg></span>
      <span>No verified lighting zones configured.</span>
    </li>`;
  document.querySelector("#lit-count").textContent = "0";
  document.querySelector("#zone-count").textContent = "0";
}
