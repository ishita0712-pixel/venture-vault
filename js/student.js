/**
 * Student Dashboard controller.
 * Enforces approved-student authentication and wires DataService + GpsSimulator
 * into student.html (without Google Maps integration yet).
 */
import AuthService from "./authService.js";

document.addEventListener("DOMContentLoaded", () => {
  const authGate = document.getElementById("auth-gate");
  const authGateMessage = document.getElementById("auth-gate-message");
  const dashboardContent = document.getElementById("dashboard-content");
  const userBadge = document.getElementById("auth-user-info");
  const logoutBtn = document.getElementById("logout-btn");
  const gateLogoutBtn = document.getElementById("gate-logout-btn");

  const busSelect = document.getElementById("bus-select");
  const busDetailsEmpty = document.getElementById("bus-details-empty");
  const busDetailsList = document.getElementById("bus-details-list");
  const detailBusNumber = document.getElementById("detail-bus-number");
  const detailRouteName = document.getElementById("detail-route-name");
  const detailDriverName = document.getElementById("detail-driver-name");
  const detailDriverPhone = document.getElementById("detail-driver-phone");

  const stopsEmpty = document.getElementById("stops-empty");
  const stopsList = document.getElementById("stops-list");

  const parkingEmpty = document.getElementById("parking-empty");
  const parkingDetails = document.getElementById("parking-details");
  const parkingLabel = document.getElementById("parking-label");
  const parkingCoords = document.getElementById("parking-coords");
  const parkingNotes = document.getElementById("parking-notes");
  const parkingUpdated = document.getElementById("parking-updated");

  const toggleSimBtn = document.getElementById("toggle-sim-btn");
  const restartSimBtn = document.getElementById("restart-sim-btn");
  const liveCoords = document.getElementById("live-coords");
  const liveCurrentStop = document.getElementById("live-current-stop");
  const liveNextStop = document.getElementById("live-next-stop");
  const liveUpdatedAt = document.getElementById("live-updated-at");
  const simStatusText = document.getElementById("sim-status-text");
  const simProgressPct = document.getElementById("sim-progress-pct");
  const simProgressFill = document.getElementById("sim-progress-fill");
  const simRouteCanvas = document.getElementById("sim-route-canvas");
  const mapStatusNote = document.getElementById("map-status-note");

  let activeUserId = null;
  let activeBusId = null;
  let initializedForUid = null;
  let lastSimulationUpdate = null;

  function formatCoords(position) {
    if (
      !position ||
      !Number.isFinite(Number(position.lat)) ||
      !Number.isFinite(Number(position.lng))
    ) {
      return "Coordinates unavailable";
    }
    return `${Number(position.lat).toFixed(5)}, ${Number(position.lng).toFixed(5)}`;
  }

  function formatTimestamp(isoString) {
    if (!isoString) return "Not recorded";
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) return "Not recorded";
    return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function stopSimulationSafely() {
    if (typeof GpsSimulator !== "undefined" && typeof GpsSimulator.stop === "function") {
      GpsSimulator.stop();
    }
  }

  function getSavedBusSelection(uid) {
    try {
      return window.localStorage.getItem(`onroute_student_bus_${uid}`) || "";
    } catch {
      return "";
    }
  }

  function saveBusSelection(uid, busId) {
    if (!uid) return;
    try {
      if (busId) {
        window.localStorage.setItem(`onroute_student_bus_${uid}`, busId);
      } else {
        window.localStorage.removeItem(`onroute_student_bus_${uid}`);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function clearBusDisplay(emptyMessage = "Select a bus to view route and driver details.") {
    stopSimulationSafely();
    activeBusId = null;

    busDetailsEmpty.textContent = emptyMessage;
    busDetailsEmpty.hidden = false;
    busDetailsList.hidden = true;

    stopsEmpty.textContent = "Select a bus to view morning pickup stops.";
    stopsEmpty.hidden = false;
    stopsList.hidden = true;
    stopsList.innerHTML = "";

    parkingEmpty.textContent = "Select a bus to view evening parking information.";
    parkingEmpty.hidden = false;
    parkingDetails.hidden = true;

    liveCoords.textContent = "Waiting for bus selection...";
    liveCurrentStop.textContent = "—";
    liveNextStop.textContent = "—";
    liveUpdatedAt.textContent = "—";
    simStatusText.textContent = "Select a bus to start simulated tracking.";
    simProgressPct.textContent = "0%";
    simProgressFill.style.width = "0%";

    toggleSimBtn.disabled = true;
    toggleSimBtn.textContent = "Pause Simulation";
    restartSimBtn.disabled = true;

    simRouteCanvas.innerHTML = "";
    const msg = document.createElement("p");
    msg.className = "placeholder-text";
    msg.textContent = "Simulated route movement will appear here once a bus is selected.";
    simRouteCanvas.appendChild(msg);

    lastSimulationUpdate = null;
    if (typeof MapService !== "undefined") {
      MapService.clearAll();
    }
  }

  function renderBusDetails(bus) {
    busDetailsEmpty.hidden = true;
    busDetailsList.hidden = false;
    const plate = bus.plateNumber ? ` (${bus.plateNumber})` : "";
    detailBusNumber.textContent = `${bus.busNumber || bus.id || "Unknown"}${plate}`;
    detailRouteName.textContent = bus.routeName || "Route not assigned";
    detailDriverName.textContent = bus.driverName || "Driver not assigned";
    detailDriverPhone.textContent = bus.driverPhone || "Not available";
  }

  function renderStops(stops, activeIndex = 0) {
    stopsList.innerHTML = "";

    if (!Array.isArray(stops) || stops.length === 0) {
      stopsEmpty.textContent = "No morning pickup stops listed for this bus.";
      stopsEmpty.hidden = false;
      stopsList.hidden = true;
      return;
    }

    stopsEmpty.hidden = true;
    stopsList.hidden = false;

    stops.forEach((stop, index) => {
      const li = document.createElement("li");
      li.className = "stop-item";
      li.dataset.stopIndex = String(index);
      if (index < activeIndex) {
        li.classList.add("stop-passed");
      } else if (index === activeIndex) {
        li.classList.add("stop-active");
      }

      const header = document.createElement("div");
      header.className = "stop-header";

      const nameEl = document.createElement("span");
      nameEl.textContent = stop.name || `Stop ${index + 1}`;
      header.appendChild(nameEl);

      const timeEl = document.createElement("span");
      timeEl.className = "stop-time";
      timeEl.textContent = stop.time || "";
      header.appendChild(timeEl);

      const coordsEl = document.createElement("div");
      coordsEl.className = "stop-coords";
      coordsEl.textContent = formatCoords(stop);

      li.appendChild(header);
      li.appendChild(coordsEl);
      stopsList.appendChild(li);
    });
  }

  function updateStopHighlights(activeIndex) {
    const items = stopsList.querySelectorAll(".stop-item");
    items.forEach((item) => {
      const idx = Number(item.dataset.stopIndex);
      item.classList.toggle("stop-passed", idx < activeIndex);
      item.classList.toggle("stop-active", idx === activeIndex);
    });
  }

  function renderEveningParking(bus) {
    const parking = bus?.eveningParking;
    if (!parking || !parking.label) {
      parkingEmpty.textContent = "Evening parking location has not been updated yet.";
      parkingEmpty.hidden = false;
      parkingDetails.hidden = true;
      return;
    }

    parkingEmpty.hidden = true;
    parkingDetails.hidden = false;
    parkingLabel.textContent = parking.label;
    parkingCoords.textContent = `Coordinates: ${formatCoords(parking)}`;

    if (parking.notes) {
      parkingNotes.hidden = false;
      parkingNotes.textContent = `Notes: ${parking.notes}`;
    } else {
      parkingNotes.hidden = true;
      parkingNotes.textContent = "";
    }

    parkingUpdated.textContent = bus.updatedAt
      ? `Last updated: ${formatTimestamp(bus.updatedAt)}`
      : "Updated today";
  }

  function renderSimulatedTrack(stops, activeIndex = 0, busNumber = "Bus") {
    simRouteCanvas.innerHTML = "";

    if (!Array.isArray(stops) || stops.length === 0) {
      const emptyMsg = document.createElement("p");
      emptyMsg.className = "placeholder-text";
      emptyMsg.textContent = "No pickup stops available to display route simulation.";
      simRouteCanvas.appendChild(emptyMsg);
      return;
    }

    const headerNote = document.createElement("p");
    headerNote.className = "placeholder-text";
    headerNote.textContent = "Live simulated morning route progression (Google Maps integration coming next):";
    simRouteCanvas.appendChild(headerNote);

    const nodesRow = document.createElement("div");
    nodesRow.className = "sim-track-nodes";

    stops.forEach((stop, index) => {
      const node = document.createElement("div");
      node.className = "sim-track-node";
      node.dataset.trackIndex = String(index);
      if (index < activeIndex) node.classList.add("passed");
      if (index === activeIndex) node.classList.add("current");

      const title = document.createElement("div");
      title.textContent = stop.name || `Stop ${index + 1}`;
      node.appendChild(title);

      if (stop.time) {
        const time = document.createElement("div");
        time.className = "stop-coords";
        time.textContent = stop.time;
        node.appendChild(time);
      }

      if (index === activeIndex) {
        const badge = document.createElement("span");
        badge.className = "sim-bus-badge";
        badge.textContent = busNumber;
        node.appendChild(badge);
      }

      nodesRow.appendChild(node);
    });

    simRouteCanvas.appendChild(nodesRow);
  }

  function updateSimulatedTrackNodes(activeIndex, busNumber) {
    const nodes = simRouteCanvas.querySelectorAll(".sim-track-node");
    nodes.forEach((node) => {
      const idx = Number(node.dataset.trackIndex);
      node.classList.toggle("passed", idx < activeIndex);
      node.classList.toggle("current", idx === activeIndex);

      const existingBadge = node.querySelector(".sim-bus-badge");
      if (existingBadge) {
        existingBadge.remove();
      }
      if (idx === activeIndex) {
        const badge = document.createElement("span");
        badge.className = "sim-bus-badge";
        badge.textContent = busNumber || "Bus";
        node.appendChild(badge);
      }
    });
  }

  function renderBusOnMap(bus) {
    if (!bus || typeof MapService === "undefined" || !MapService.isReady()) return;

    MapService.renderRoute(bus.stops, { fitBounds: true });
    MapService.showParkingMarker(bus.eveningParking, { busNumber: bus.busNumber });

    const livePos = lastSimulationUpdate?.busId === bus.id
      ? lastSimulationUpdate.position
      : bus.currentLocation;
    MapService.updateBusMarker(livePos, {
      busNumber: bus.busNumber,
      routeName: bus.routeName,
      currentStopName: lastSimulationUpdate?.currentStopName,
      nextStopName: lastSimulationUpdate?.nextStopName
    });
  }

  function handleSimulationUpdate(update) {
    if (!update || update.busId !== activeBusId) return;
    lastSimulationUpdate = update;

    liveCoords.textContent = formatCoords(update.position);
    liveCurrentStop.textContent = update.currentStopName || "—";
    liveNextStop.textContent = update.completed
      ? "Arrived at college campus"
      : update.nextStopName || "—";
    liveUpdatedAt.textContent = formatTimestamp(update.timestamp);

    const pct = Number.isFinite(update.progressPercent) ? update.progressPercent : 0;
    simProgressPct.textContent = `${pct}%`;
    simProgressFill.style.width = `${pct}%`;
    simStatusText.textContent = update.completed
      ? `${update.busNumber} reached destination (looping demo)...`
      : `${update.busNumber} en route to ${update.nextStopName}`;

    updateStopHighlights(update.currentStopIndex);
    updateSimulatedTrackNodes(update.currentStopIndex, update.busNumber);

    if (typeof MapService !== "undefined" && MapService.isReady()) {
      MapService.updateBusMarker(update.position, {
        busNumber: update.busNumber,
        currentStopName: update.currentStopName,
        nextStopName: update.completed ? "Arrived at campus" : update.nextStopName
      });
    }
  }

  function startSimulationForBus(bus) {
    if (typeof GpsSimulator === "undefined") {
      simStatusText.textContent = "GPS simulator module unavailable.";
      toggleSimBtn.disabled = true;
      restartSimBtn.disabled = true;
      return;
    }

    if (!Array.isArray(bus.stops) || bus.stops.length === 0) {
      liveCoords.textContent = formatCoords(bus.currentLocation);
      simStatusText.textContent = "No pickup stops configured for live simulation.";
      toggleSimBtn.disabled = true;
      restartSimBtn.disabled = true;
      return;
    }

    if (bus.stops.length === 1) {
      liveCoords.textContent = formatCoords(bus.stops[0]);
      liveCurrentStop.textContent = bus.stops[0].name || "Stop 1";
      liveNextStop.textContent = "Final stop";
      simProgressPct.textContent = "100%";
      simProgressFill.style.width = "100%";
      simStatusText.textContent = "Single-stop route (no movement to simulate).";
      toggleSimBtn.disabled = true;
      restartSimBtn.disabled = true;
      return;
    }

    try {
      GpsSimulator.start(bus.id, handleSimulationUpdate, { loop: true });
      toggleSimBtn.disabled = false;
      toggleSimBtn.textContent = "Pause Simulation";
      restartSimBtn.disabled = false;
    } catch (error) {
      simStatusText.textContent = error?.message || "Unable to start GPS simulation.";
      toggleSimBtn.disabled = true;
      restartSimBtn.disabled = true;
    }
  }

  function selectBus(busId) {
    stopSimulationSafely();

    if (!busId) {
      clearBusDisplay();
      return;
    }

    if (typeof DataService === "undefined") {
      clearBusDisplay("Bus data service is currently unavailable.");
      return;
    }

    const bus = DataService.getBusById(busId);
    if (!bus) {
      clearBusDisplay(`Selected bus ("${busId}") could not be found.`);
      return;
    }

    activeBusId = bus.id;
    lastSimulationUpdate = null;
    renderBusDetails(bus);
    renderStops(bus.stops, 0);
    renderEveningParking(bus);
    renderSimulatedTrack(bus.stops, 0, bus.busNumber);
    renderBusOnMap(bus);
    startSimulationForBus(bus);
  }

  function populateBusDropdown(user, profile) {
    busSelect.innerHTML = "";

    if (typeof DataService === "undefined") {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Data service unavailable";
      busSelect.appendChild(opt);
      busSelect.disabled = true;
      clearBusDisplay("Unable to load buses because DataService is not available.");
      return;
    }

    let buses = [];
    try {
      buses = DataService.getBuses();
    } catch {
      buses = [];
    }

    if (!Array.isArray(buses) || buses.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "No buses available";
      busSelect.appendChild(opt);
      busSelect.disabled = true;
      clearBusDisplay("No college buses are currently configured.");
      return;
    }

    busSelect.disabled = false;

    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "-- Select a bus --";
    busSelect.appendChild(defaultOpt);

    buses.forEach((bus) => {
      const opt = document.createElement("option");
      opt.value = bus.id;
      opt.textContent = `${bus.busNumber || bus.id} — ${bus.routeName || "Route"}`;
      busSelect.appendChild(opt);
    });

    const preferredId =
      (profile?.assignedBusId && buses.some((b) => b.id === profile.assignedBusId)
        ? profile.assignedBusId
        : "") ||
      (getSavedBusSelection(user.uid) &&
      buses.some((b) => b.id === getSavedBusSelection(user.uid))
        ? getSavedBusSelection(user.uid)
        : "") ||
      buses[0].id;

    busSelect.value = preferredId;
    selectBus(preferredId);
  }

  busSelect.addEventListener("change", () => {
    const selectedId = busSelect.value;
    saveBusSelection(activeUserId, selectedId);
    selectBus(selectedId);
  });

  toggleSimBtn.addEventListener("click", () => {
    if (!activeBusId || typeof GpsSimulator === "undefined" || typeof DataService === "undefined") {
      return;
    }

    if (GpsSimulator.isRunning()) {
      GpsSimulator.stop();
      toggleSimBtn.textContent = "Resume Simulation";
      simStatusText.textContent = "Simulation paused.";
      return;
    }

    const bus = DataService.getBusById(activeBusId);
    if (bus) {
      startSimulationForBus(bus);
    }
  });

  restartSimBtn.addEventListener("click", () => {
    if (!activeBusId || typeof DataService === "undefined") return;
    const bus = DataService.getBusById(activeBusId);
    if (bus) {
      selectBus(bus.id);
    }
  });

  // Refresh bus/parking info automatically if Admin updates localStorage in another tab
  window.addEventListener("storage", (event) => {
    if (event.key === "onroute_buses_v1" && activeBusId && typeof DataService !== "undefined") {
      const updatedBus = DataService.getBusById(activeBusId);
      if (updatedBus) {
        renderBusDetails(updatedBus);
        renderEveningParking(updatedBus);
        renderBusOnMap(updatedBus);
      } else {
        clearBusDisplay("Selected bus is no longer available.");
      }
    }
  });

  async function handleLogout(event) {
    const clickedBtn = event?.currentTarget;
    if (clickedBtn) clickedBtn.disabled = true;
    stopSimulationSafely();
    if (typeof MapService !== "undefined") {
      MapService.clearAll();
    }
    initializedForUid = null;
    activeUserId = null;
    try {
      await AuthService.logout();
      window.location.href = "index.html";
    } catch {
      if (clickedBtn) clickedBtn.disabled = false;
    }
  }

  logoutBtn.addEventListener("click", handleLogout);
  gateLogoutBtn.addEventListener("click", handleLogout);

  AuthService.requireRoleAccess({
    allowedRoles: ["student"],
    onAuthorized: ({ user, profile }) => {
      authGate.hidden = true;
      dashboardContent.hidden = false;
      userBadge.hidden = false;
      logoutBtn.hidden = false;
      userBadge.textContent = `${profile.name || user.email} (${profile.role})`;
      activeUserId = user.uid;

      if (initializedForUid !== user.uid) {
        initializedForUid = user.uid;
        populateBusDropdown(user, profile);

        if (typeof MapService !== "undefined") {
          MapService.initMap("map", {
            onReady: () => {
              if (activeBusId && typeof DataService !== "undefined") {
                renderBusOnMap(DataService.getBusById(activeBusId));
              }
            },
            onFallback: (result) => {
              if (mapStatusNote && result?.message) {
                mapStatusNote.textContent = result.message;
              }
            }
          });
        }
      }
    },
    onUnauthorized: ({ reason, message, user }) => {
      stopSimulationSafely();
      if (typeof MapService !== "undefined") {
        MapService.clearAll();
      }
      initializedForUid = null;
      activeUserId = null;
      dashboardContent.hidden = true;
      authGate.hidden = false;
      userBadge.hidden = true;
      logoutBtn.hidden = true;
      gateLogoutBtn.hidden = !user;

      if (reason === "unauthenticated") {
        authGateMessage.textContent = "Please sign in with an approved Student account to view your bus dashboard.";
      } else {
        authGateMessage.textContent = message || "Access restricted to approved Student accounts.";
      }
    }
  });
});
