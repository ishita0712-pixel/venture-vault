/**
 * Google Maps wrapper for ONROUTE.
 * Dynamically loads the Google Maps JavaScript API when a real API key is configured
 * in ONROUTE_CONFIG.GOOGLE_MAPS_API_KEY, and renders routes, pickup stops,
 * moving bus markers, evening parking pins, and the Admin fleet overview.
 */
const MapService = (() => {
  const PLACEHOLDER_KEY = "YOUR_GOOGLE_MAPS_API_KEY";

  let mapInstance = null;
  let activeContainerId = "map";
  let loadPromise = null;
  let authFailed = false;

  let routePolyline = null;
  let stopMarkers = [];
  let busMarker = null;
  let parkingMarker = null;
  let fleetMarkers = [];
  let sharedInfoWindow = null;

  function getApiKey() {
    if (typeof ONROUTE_CONFIG === "undefined") return "";
    return String(ONROUTE_CONFIG.GOOGLE_MAPS_API_KEY || "").trim();
  }

  function isApiKeyConfigured() {
    const key = getApiKey();
    return Boolean(key && key !== PLACEHOLDER_KEY);
  }

  function isValidLatLng(pos) {
    if (!pos || typeof pos !== "object") return false;
    const lat = Number(pos.lat);
    const lng = Number(pos.lng);
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    );
  }

  function toLatLngLiteral(pos) {
    return { lat: Number(pos.lat), lng: Number(pos.lng) };
  }

  function isReady() {
    return Boolean(mapInstance && window.google?.maps);
  }

  function openInfoWindow(anchor, htmlLines) {
    if (!sharedInfoWindow || !mapInstance || !anchor) return;
    const wrapper = document.createElement("div");
    wrapper.style.fontFamily = "system-ui, sans-serif";
    wrapper.style.fontSize = "13px";
    wrapper.style.lineHeight = "1.4";

    htmlLines.forEach((line, index) => {
      const el = document.createElement(index === 0 ? "strong" : "div");
      el.textContent = line;
      wrapper.appendChild(el);
    });

    sharedInfoWindow.setContent(wrapper);
    sharedInfoWindow.open({ anchor, map: mapInstance });
  }

  function loadGoogleMaps() {
    if (window.google?.maps?.Map) {
      return Promise.resolve({ loaded: true });
    }

    if (!isApiKeyConfigured()) {
      return Promise.resolve({
        loaded: false,
        reason: "missing-key",
        message: "Google Maps API key not configured in js/config.js. Simulated tracking continues working."
      });
    }

    if (authFailed) {
      return Promise.resolve({
        loaded: false,
        reason: "auth-failure",
        message: "Google Maps rejected the configured API key. Check Maps JavaScript API permissions in Google Cloud Console."
      });
    }

    if (loadPromise) {
      return loadPromise;
    }

    loadPromise = new Promise((resolve) => {
      const apiKey = getApiKey();

      window.gm_authFailure = () => {
        authFailed = true;
        mapInstance = null;
        resolve({
          loaded: false,
          reason: "auth-failure",
          message: "Google Maps API key authentication failed. Verify billing, API enablement, and HTTP referrer restrictions."
        });
      };

      window.__onrouteMapsLoaded = () => {
        if (authFailed) return;
        resolve({ loaded: true });
      };

      const script = document.createElement("script");
      script.async = true;
      script.defer = true;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&callback=__onrouteMapsLoaded`;
      script.onerror = () => {
        loadPromise = null;
        resolve({
          loaded: false,
          reason: "network-error",
          message: "Unable to load Google Maps JavaScript API. Check your internet connection."
        });
      };

      document.head.appendChild(script);
    });

    return loadPromise;
  }

  function clearStopsAndRoute() {
    if (routePolyline) {
      routePolyline.setMap(null);
      routePolyline = null;
    }
    stopMarkers.forEach((marker) => marker.setMap(null));
    stopMarkers = [];
  }

  function clearBusAndParking() {
    if (busMarker) {
      busMarker.setMap(null);
      busMarker = null;
    }
    if (parkingMarker) {
      parkingMarker.setMap(null);
      parkingMarker = null;
    }
  }

  function clearFleetMarkers() {
    fleetMarkers.forEach((marker) => marker.setMap(null));
    fleetMarkers = [];
  }

  function clearAll() {
    clearStopsAndRoute();
    clearBusAndParking();
    clearFleetMarkers();
    if (sharedInfoWindow) {
      sharedInfoWindow.close();
    }
  }

  function fitMapToPoints(points) {
    if (!isReady() || !Array.isArray(points) || points.length === 0) return;

    const valid = points.filter(isValidLatLng).map(toLatLngLiteral);
    if (valid.length === 0) return;

    if (valid.length === 1) {
      mapInstance.setCenter(valid[0]);
      mapInstance.setZoom(15);
      return;
    }

    const bounds = new window.google.maps.LatLngBounds();
    valid.forEach((pt) => bounds.extend(pt));
    mapInstance.fitBounds(bounds, 48);
  }

  function buildBusIcon() {
    return {
      path: window.google.maps.SymbolPath.CIRCLE,
      scale: 9,
      fillColor: "#2563eb",
      fillOpacity: 1,
      strokeColor: "#ffffff",
      strokeWeight: 3
    };
  }

  function buildParkingIcon() {
    return {
      path: window.google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
      scale: 6,
      fillColor: "#16a34a",
      fillOpacity: 1,
      strokeColor: "#ffffff",
      strokeWeight: 2
    };
  }

  async function initMap(containerId = "map", options = {}) {
    activeContainerId = containerId || "map";
    const container = document.getElementById(activeContainerId);
    if (!container) return null;

    const result = await loadGoogleMaps();
    if (!result.loaded || !window.google?.maps?.Map) {
      if (typeof options.onFallback === "function") {
        options.onFallback(result);
      }
      return null;
    }

    const center =
      typeof ONROUTE_CONFIG !== "undefined" && isValidLatLng(ONROUTE_CONFIG.DEFAULT_CAMPUS_CENTER)
        ? toLatLngLiteral(ONROUTE_CONFIG.DEFAULT_CAMPUS_CENTER)
        : { lat: 12.9716, lng: 77.5946 };
    const zoom =
      typeof ONROUTE_CONFIG !== "undefined" && Number.isFinite(Number(ONROUTE_CONFIG.DEFAULT_ZOOM))
        ? Number(ONROUTE_CONFIG.DEFAULT_ZOOM)
        : 13;

    if (!mapInstance || mapInstance.getDiv() !== container) {
      clearAll();
      container.innerHTML = "";
      container.classList.add("google-map-active");

      mapInstance = new window.google.maps.Map(container, {
        center,
        zoom,
        mapTypeControl: false,
        streetViewControl: false
      });
      sharedInfoWindow = new window.google.maps.InfoWindow();
    } else {
      window.google.maps.event.trigger(mapInstance, "resize");
    }

    if (typeof options.onReady === "function") {
      options.onReady(mapInstance);
    }
    return mapInstance;
  }

  function renderRoute(stops, options = {}) {
    if (!isReady()) return;

    clearStopsAndRoute();
    if (!Array.isArray(stops) || stops.length === 0) return;

    const path = stops.filter(isValidLatLng).map(toLatLngLiteral);
    if (path.length === 0) return;

    routePolyline = new window.google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor: "#2563eb",
      strokeOpacity: 0.9,
      strokeWeight: 4,
      map: mapInstance
    });

    stops.forEach((stop, index) => {
      if (!isValidLatLng(stop)) return;
      const marker = new window.google.maps.Marker({
        position: toLatLngLiteral(stop),
        map: mapInstance,
        label: {
          text: String(index + 1),
          color: "#ffffff",
          fontSize: "12px",
          fontWeight: "700"
        },
        title: stop.name || `Stop ${index + 1}`
      });

      marker.addListener("click", () => {
        openInfoWindow(marker, [
          `${index + 1}. ${stop.name || "Pickup Stop"}`,
          stop.time ? `Morning Pickup: ${stop.time}` : "Scheduled stop"
        ]);
      });

      stopMarkers.push(marker);
    });

    if (options.fitBounds !== false) {
      fitMapToPoints(path);
    }
  }

  function updateBusMarker(position, meta = {}) {
    if (!isReady() || !isValidLatLng(position)) return;

    const coords = toLatLngLiteral(position);
    const title = meta.busNumber ? `Bus ${meta.busNumber}` : "College Bus";

    if (!busMarker) {
      busMarker = new window.google.maps.Marker({
        position: coords,
        map: mapInstance,
        icon: buildBusIcon(),
        title,
        zIndex: 100
      });

      busMarker.addListener("click", () => {
        const info = busMarker.__onrouteMeta || {};
        const lines = [info.busNumber ? `Bus ${info.busNumber}` : "College Bus"];
        if (info.routeName) lines.push(info.routeName);
        if (info.currentStopName) lines.push(`Current: ${info.currentStopName}`);
        if (info.nextStopName) lines.push(`Next: ${info.nextStopName}`);
        openInfoWindow(busMarker, lines);
      });
    } else {
      busMarker.setPosition(coords);
      busMarker.setTitle(title);
    }

    busMarker.__onrouteMeta = meta;

    if (meta.panTo && !mapInstance.getBounds()?.contains(coords)) {
      mapInstance.panTo(coords);
    }
  }

  function showParkingMarker(parkingLocation, meta = {}) {
    if (!isReady()) return;

    if (parkingMarker) {
      parkingMarker.setMap(null);
      parkingMarker = null;
    }

    if (!isValidLatLng(parkingLocation)) return;

    const coords = toLatLngLiteral(parkingLocation);
    parkingMarker = new window.google.maps.Marker({
      position: coords,
      map: mapInstance,
      icon: buildParkingIcon(),
      title: parkingLocation.label || "Evening Parking",
      zIndex: 80
    });

    parkingMarker.addListener("click", () => {
      const lines = [
        meta.busNumber ? `${meta.busNumber} Evening Parking` : "Evening Parking",
        parkingLocation.label || "Assigned Bay"
      ];
      if (parkingLocation.notes) {
        lines.push(parkingLocation.notes);
      }
      openInfoWindow(parkingMarker, lines);
    });
  }

  function renderFleetOverview(buses, options = {}) {
    if (!isReady()) return;

    clearFleetMarkers();
    clearStopsAndRoute();
    clearBusAndParking();

    if (!Array.isArray(buses) || buses.length === 0) return;

    const selectedBus = options.selectedBusId
      ? buses.find((bus) => bus.id === options.selectedBusId)
      : null;

    if (selectedBus && Array.isArray(selectedBus.stops) && selectedBus.stops.length > 0) {
      renderRoute(selectedBus.stops, { fitBounds: false });
    }

    const boundsPoints = [];
    if (selectedBus?.stops) {
      selectedBus.stops.forEach((stop) => {
        if (isValidLatLng(stop)) boundsPoints.push(stop);
      });
    }

    buses.forEach((bus) => {
      const isSelected = selectedBus && bus.id === selectedBus.id;

      if (isValidLatLng(bus.currentLocation)) {
        boundsPoints.push(bus.currentLocation);
        const marker = new window.google.maps.Marker({
          position: toLatLngLiteral(bus.currentLocation),
          map: mapInstance,
          icon: buildBusIcon(),
          label: {
            text: bus.busNumber || "Bus",
            color: "#1e3a8a",
            fontSize: "11px",
            fontWeight: "700"
          },
          title: `${bus.busNumber} (${bus.routeName || "Route"})`,
          zIndex: isSelected ? 110 : 90
        });

        marker.addListener("click", () => {
          openInfoWindow(marker, [
            `${bus.busNumber} — ${bus.routeName || "Route"}`,
            `Driver: ${bus.driverName || "Unassigned"}`,
            bus.eveningParking?.label
              ? `Evening Parking: ${bus.eveningParking.label}`
              : "Evening Parking: Not set"
          ]);
        });
        fleetMarkers.push(marker);
      }

      if (isValidLatLng(bus.eveningParking)) {
        boundsPoints.push(bus.eveningParking);
        const pMarker = new window.google.maps.Marker({
          position: toLatLngLiteral(bus.eveningParking),
          map: mapInstance,
          icon: buildParkingIcon(),
          title: `${bus.busNumber} Parking: ${bus.eveningParking.label || ""}`,
          zIndex: isSelected ? 95 : 70
        });

        pMarker.addListener("click", () => {
          const lines = [
            `${bus.busNumber} Evening Parking`,
            bus.eveningParking.label || "Parking Spot"
          ];
          if (bus.eveningParking.notes) lines.push(bus.eveningParking.notes);
          openInfoWindow(pMarker, lines);
        });
        fleetMarkers.push(pMarker);
      }
    });

    fitMapToPoints(boundsPoints);
  }

  return {
    isApiKeyConfigured,
    isReady,
    initMap,
    renderRoute,
    updateBusMarker,
    showParkingMarker,
    renderFleetOverview,
    clearAll
  };
})();

// Global callback hook compatibility
function initMap() {
  MapService.initMap("map");
}
