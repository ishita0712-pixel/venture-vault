/**
 * Admin & Transport Staff Dashboard controller.
 * Enforces role-based access (admin, driver, staff), manages admin-only pending student approvals
 * and bus/route management, and wires DataService controls for live locations and evening parking.
 */
import AuthService from "./authService.js";

document.addEventListener("DOMContentLoaded", () => {
  const authGate = document.getElementById("auth-gate");
  const authGateMessage = document.getElementById("auth-gate-message");
  const dashboardContent = document.getElementById("dashboard-content");
  const userBadge = document.getElementById("auth-user-info");
  const logoutBtn = document.getElementById("logout-btn");
  const gateLogoutBtn = document.getElementById("gate-logout-btn");
  const driverPanelNote = document.getElementById("driver-panel-note");
  const rolePanels = document.querySelectorAll("[data-roles]");

  // Pending student approvals (Admin-only)
  const approvalAdminStatus = document.getElementById("approval-admin-status");
  const pendingStudentsList = document.getElementById("pending-students-list");

  // Manage Buses & Routes (Admin-only)
  const showBusManageBtn = document.getElementById("show-bus-manage-btn");
  const showRouteManageBtn = document.getElementById("show-route-manage-btn");
  const busManageStatus = document.getElementById("bus-manage-status");
  const busManageForm = document.getElementById("bus-manage-form");
  const manageBusSelect = document.getElementById("manage-bus-select");
  const manageBusNumber = document.getElementById("manage-bus-number");
  const manageBusPlate = document.getElementById("manage-bus-plate");
  const manageBusCapacity = document.getElementById("manage-bus-capacity");
  const manageBusRoute = document.getElementById("manage-bus-route");
  const manageDriverUid = document.getElementById("manage-driver-uid");
  const manageDriverName = document.getElementById("manage-driver-name");
  const manageDriverPhone = document.getElementById("manage-driver-phone");
  const resetBusFormBtn = document.getElementById("reset-bus-form-btn");

  const routeManageForm = document.getElementById("route-manage-form");
  const manageRouteSelect = document.getElementById("manage-route-select");
  const manageRouteName = document.getElementById("manage-route-name");
  const manageRouteStartTime = document.getElementById("manage-route-start-time");
  const manageRouteStops = document.getElementById("manage-route-stops");
  const resetRouteFormBtn = document.getElementById("reset-route-form-btn");

  // Driver & Staff Location Updates
  const locationUpdateStatus = document.getElementById("location-update-status");
  const locationUpdateForm = document.getElementById("location-update-form");
  const locationBusSelect = document.getElementById("location-bus-select");
  const locationLatInput = document.getElementById("location-lat");
  const locationLngInput = document.getElementById("location-lng");
  const locationSubmitBtn = document.getElementById("location-submit-btn");
  const simulateStepBtn = document.getElementById("simulate-step-btn");
  const adminToggleSimBtn = document.getElementById("admin-toggle-sim-btn");

  // Evening Parking Update
  const parkingUpdateStatus = document.getElementById("parking-update-status");
  const parkingUpdateForm = document.getElementById("parking-update-form");
  const parkingBusSelect = document.getElementById("parking-bus-select");
  const parkingLabelInput = document.getElementById("parking-label-input");
  const parkingLatInput = document.getElementById("parking-lat-input");
  const parkingLngInput = document.getElementById("parking-lng-input");
  const parkingNotesInput = document.getElementById("parking-notes-input");
  const parkingSubmitBtn = document.getElementById("parking-submit-btn");

  // Existing Buses & Demo Reset
  const resetDemoBtn = document.getElementById("reset-demo-btn");
  const fleetOverviewSummary = document.getElementById("fleet-overview-summary");
  const fleetList = document.getElementById("fleet-list");
  const mapPreviewNote = document.getElementById("map-preview-note");

  let currentUser = null;
  let currentProfile = null;
  let unsubscribeStudents = null;
  let mapFallbackMessage = "";
  const demoStepByBus = new Map();

  function stopAdminSimulation() {
    if (typeof GpsSimulator !== "undefined" && typeof GpsSimulator.stop === "function") {
      GpsSimulator.stop();
    }
    if (adminToggleSimBtn) {
      adminToggleSimBtn.textContent = "Start Live Demo";
    }
  }

  function renderFleetOnMap(selectedBusId = "") {
    if (typeof MapService === "undefined" || typeof DataService === "undefined") return;
    if (!MapService.isReady()) return;

    const allBuses = DataService.getBuses();
    const targetId = selectedBusId || locationBusSelect.value || parkingBusSelect.value || allBuses[0]?.id || "";
    MapService.renderFleetOverview(allBuses, { selectedBusId: targetId });
  }

  function setStatus(el, message, isError = false) {
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = "";
      el.classList.remove("error", "success");
      return;
    }
    el.hidden = false;
    el.textContent = message;
    el.classList.toggle("error", isError);
    el.classList.toggle("success", !isError);
  }

  function formatCoords(coords) {
    if (!coords || !Number.isFinite(Number(coords.lat)) || !Number.isFinite(Number(coords.lng))) {
      return "Not set";
    }
    return `${Number(coords.lat).toFixed(5)}, ${Number(coords.lng).toFixed(5)}`;
  }

  function formatTimestamp(isoString) {
    if (!isoString) return "Not recorded";
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) return "Not recorded";
    return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function stopStudentSubscription() {
    if (unsubscribeStudents) {
      unsubscribeStudents();
      unsubscribeStudents = null;
    }
    if (pendingStudentsList) {
      pendingStudentsList.innerHTML = "";
    }
  }

  // ---------- Pending Student Approvals (Admin-only) ----------
  function renderPendingStudents(students) {
    if (!pendingStudentsList || !approvalAdminStatus) return;

    const pending = students.filter((student) => (student.status || "pending") === "pending");
    pendingStudentsList.innerHTML = "";

    if (pending.length === 0) {
      approvalAdminStatus.textContent = "No pending student registrations.";
      return;
    }

    approvalAdminStatus.textContent = `${pending.length} student registration(s) awaiting approval:`;

    pending.forEach((student) => {
      const item = document.createElement("li");
      item.className = "approval-item";

      const meta = document.createElement("div");
      meta.className = "approval-meta";

      const nameEl = document.createElement("strong");
      nameEl.textContent = student.name || "Unnamed Student";
      meta.appendChild(nameEl);

      const emailEl = document.createElement("span");
      emailEl.textContent = student.email || "";
      meta.appendChild(emailEl);

      if (student.studentId) {
        const idEl = document.createElement("span");
        idEl.textContent = `Student ID: ${student.studentId}`;
        meta.appendChild(idEl);
      }

      const actions = document.createElement("div");
      actions.className = "approval-actions";

      const approveBtn = document.createElement("button");
      approveBtn.type = "button";
      approveBtn.className = "btn btn-primary btn-small";
      approveBtn.textContent = "Approve";

      const rejectBtn = document.createElement("button");
      rejectBtn.type = "button";
      rejectBtn.className = "btn btn-secondary btn-small";
      rejectBtn.textContent = "Reject";

      async function handleDecision(decision, activeButton) {
        approveBtn.disabled = true;
        rejectBtn.disabled = true;
        activeButton.textContent = decision === "approved" ? "Approving..." : "Rejecting...";
        try {
          await AuthService.reviewStudentRegistration(student.uid, decision);
          approvalAdminStatus.textContent = `Student "${student.name || student.email}" marked as ${decision}.`;
        } catch (error) {
          approveBtn.disabled = false;
          rejectBtn.disabled = false;
          approveBtn.textContent = "Approve";
          rejectBtn.textContent = "Reject";
          approvalAdminStatus.textContent = AuthService.formatAuthError(error);
        }
      }

      approveBtn.addEventListener("click", () => handleDecision("approved", approveBtn));
      rejectBtn.addEventListener("click", () => handleDecision("rejected", rejectBtn));

      actions.appendChild(approveBtn);
      actions.appendChild(rejectBtn);

      item.appendChild(meta);
      item.appendChild(actions);
      pendingStudentsList.appendChild(item);
    });
  }

  // ---------- DataService Helpers ----------
  function getControllableBuses(allBuses) {
    if (!currentProfile || !currentUser) return [];
    if (currentProfile.role === "driver") {
      return allBuses.filter((bus) => bus.driverUid === currentUser.uid);
    }
    return allBuses;
  }

  function populateBusFormFields(bus) {
    if (!bus) {
      manageBusSelect.value = "";
      manageBusNumber.value = "";
      manageBusPlate.value = "";
      manageBusCapacity.value = "45";
      manageBusRoute.value = "";
      manageDriverUid.value = "";
      manageDriverName.value = "";
      manageDriverPhone.value = "";
      return;
    }

    manageBusSelect.value = bus.id;
    manageBusNumber.value = bus.busNumber || "";
    manageBusPlate.value = bus.plateNumber || "";
    manageBusCapacity.value = String(bus.capacity || 45);
    manageBusRoute.value = bus.routeId || "";
    manageDriverUid.value = bus.driverUid || "";
    manageDriverName.value = bus.driverName || "";
    manageDriverPhone.value = bus.driverPhone || "";
  }

  function formatStopsForTextarea(stops) {
    if (!Array.isArray(stops) || stops.length === 0) return "";
    return stops
      .map((s) => `${s.name} | ${s.time || ""} | ${s.lat} | ${s.lng}`)
      .join("\n");
  }

  function parseStopsFromTextarea(text) {
    const lines = String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      throw new Error("Please enter at least one pickup stop.");
    }

    return lines.map((line, index) => {
      const parts = line.split("|").map((part) => part.trim());
      if (parts.length !== 4) {
        throw new Error(
          `Stop line #${index + 1} must use format: Name | Time | Lat | Lng`
        );
      }
      const [name, time, latRaw, lngRaw] = parts;
      const lat = Number(latRaw);
      const lng = Number(lngRaw);
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error(`Stop line #${index + 1} has an invalid name or coordinates.`);
      }
      return { name, time, lat, lng };
    });
  }

  function populateRouteFormFields(route) {
    if (!route) {
      manageRouteSelect.value = "";
      manageRouteName.value = "";
      manageRouteStartTime.value = "";
      manageRouteStops.value = "";
      return;
    }

    manageRouteSelect.value = route.id;
    manageRouteName.value = route.name || "";
    manageRouteStartTime.value = route.startTime || "";
    manageRouteStops.value = formatStopsForTextarea(route.stops);
  }

  function syncLocationInputs(bus) {
    if (!bus?.currentLocation) {
      locationLatInput.value = "";
      locationLngInput.value = "";
      return;
    }
    locationLatInput.value = String(bus.currentLocation.lat ?? "");
    locationLngInput.value = String(bus.currentLocation.lng ?? "");
  }

  function syncParkingInputs(bus) {
    const parking = bus?.eveningParking;
    if (!parking) {
      parkingLabelInput.value = "";
      parkingLatInput.value = "";
      parkingLngInput.value = "";
      parkingNotesInput.value = "";
      return;
    }
    parkingLabelInput.value = parking.label || "";
    parkingLatInput.value = parking.lat != null ? String(parking.lat) : "";
    parkingLngInput.value = parking.lng != null ? String(parking.lng) : "";
    parkingNotesInput.value = parking.notes || "";
  }

  function populateScopedBusSelect(selectEl, buses, preferredId) {
    const previous = preferredId || selectEl.value;
    selectEl.innerHTML = "";

    if (buses.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent =
        currentProfile?.role === "driver"
          ? "No bus assigned to your UID"
          : "No buses available";
      selectEl.appendChild(opt);
      selectEl.disabled = true;
      return "";
    }

    selectEl.disabled = false;
    buses.forEach((bus) => {
      const opt = document.createElement("option");
      opt.value = bus.id;
      opt.textContent = `${bus.busNumber} — ${bus.routeName || "Route"}`;
      selectEl.appendChild(opt);
    });

    const chosen = buses.some((b) => b.id === previous) ? previous : buses[0].id;
    selectEl.value = chosen;
    return chosen;
  }

  function renderFleetList(allBuses) {
    fleetList.innerHTML = "";

    if (allBuses.length === 0) {
      fleetOverviewSummary.textContent = "No buses configured yet.";
      if (mapPreviewNote && !MapService?.isReady?.()) {
        mapPreviewNote.textContent = mapFallbackMessage || "No buses to preview.";
      }
      return;
    }

    fleetOverviewSummary.textContent = `Showing ${allBuses.length} bus(es) from DataService:`;
    if (mapPreviewNote && !MapService?.isReady?.()) {
      mapPreviewNote.textContent = mapFallbackMessage
        ? `${allBuses.length} bus(es) active in DataService. ${mapFallbackMessage}`
        : `${allBuses.length} bus(es) active in DataService.`;
    }

    allBuses.forEach((bus) => {
      const card = document.createElement("article");
      card.className = "fleet-card";

      const header = document.createElement("div");
      header.className = "fleet-card-header";

      const title = document.createElement("strong");
      title.textContent = `${bus.busNumber || bus.id}${bus.plateNumber ? ` (${bus.plateNumber})` : ""}`;
      header.appendChild(title);

      const tag = document.createElement("span");
      tag.className = "fleet-tag";
      const isAssignedDriver = currentUser && bus.driverUid === currentUser.uid;
      tag.textContent = isAssignedDriver
        ? "Assigned to You"
        : `${bus.capacity || 45} seats`;
      header.appendChild(tag);
      card.appendChild(header);

      const details = [
        ["Route", `${bus.routeName || "Unassigned"} (${Array.isArray(bus.stops) ? bus.stops.length : 0} stops)`],
        ["Driver", `${bus.driverName || "Unassigned"} • UID: ${bus.driverUid || "None"}${bus.driverPhone ? ` • ${bus.driverPhone}` : ""}`],
        ["Live Location", `${formatCoords(bus.currentLocation)} (updated ${formatTimestamp(bus.updatedAt)})`],
        [
          "Evening Parking",
          bus.eveningParking?.label
            ? `${bus.eveningParking.label} (${formatCoords(bus.eveningParking)})${bus.eveningParking.notes ? ` — ${bus.eveningParking.notes}` : ""}`
            : "Not updated yet"
        ]
      ];

      details.forEach(([label, value]) => {
        const p = document.createElement("p");
        p.className = "fleet-detail";
        const strong = document.createElement("strong");
        strong.textContent = `${label}: `;
        p.appendChild(strong);
        p.appendChild(document.createTextNode(value));
        card.appendChild(p);
      });

      if (currentProfile?.role === "admin") {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "btn btn-secondary btn-small";
        editBtn.textContent = "Edit Bus / Driver";
        editBtn.addEventListener("click", () => {
          showBusManageBtn.click();
          populateBusFormFields(bus);
          busManageForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
        card.appendChild(editBtn);
      }

      fleetList.appendChild(card);
    });
  }

  function refreshDashboardData(options = {}) {
    if (typeof DataService === "undefined") {
      fleetOverviewSummary.textContent = "DataService module is unavailable.";
      return;
    }

    const {
      preferredLocationBusId = "",
      preferredParkingBusId = "",
      preserveParkingInputs = false,
      preserveLocationInputs = false
    } = typeof options === "string"
      ? { preferredLocationBusId: options, preferredParkingBusId: options }
      : options;

    const allBuses = DataService.getBuses();
    const allRoutes = DataService.getRoutes();
    const controllableBuses = getControllableBuses(allBuses);

    // Populate admin-only selectors
    if (currentProfile?.role === "admin") {
      const prevManageBus = manageBusSelect.value;
      manageBusSelect.innerHTML = '<option value="">+ Create New Bus</option>';
      allBuses.forEach((bus) => {
        const opt = document.createElement("option");
        opt.value = bus.id;
        opt.textContent = `${bus.busNumber} — ${bus.routeName || "Route"}`;
        manageBusSelect.appendChild(opt);
      });
      if (allBuses.some((b) => b.id === prevManageBus)) {
        manageBusSelect.value = prevManageBus;
      }

      const prevBusRoute = manageBusRoute.value;
      manageBusRoute.innerHTML = '<option value="">-- Select route --</option>';
      allRoutes.forEach((route) => {
        const opt = document.createElement("option");
        opt.value = route.id;
        opt.textContent = route.name;
        manageBusRoute.appendChild(opt);
      });
      if (allRoutes.some((r) => r.id === prevBusRoute)) {
        manageBusRoute.value = prevBusRoute;
      }

      const prevManageRoute = manageRouteSelect.value;
      manageRouteSelect.innerHTML = '<option value="">+ Create New Route</option>';
      allRoutes.forEach((route) => {
        const opt = document.createElement("option");
        opt.value = route.id;
        opt.textContent = `${route.name} (${route.stops?.length || 0} stops)`;
        manageRouteSelect.appendChild(opt);
      });
      if (allRoutes.some((r) => r.id === prevManageRoute)) {
        manageRouteSelect.value = prevManageRoute;
      }
    }

    // Populate location & parking selectors (scoped for drivers)
    const chosenLocId = populateScopedBusSelect(
      locationBusSelect,
      controllableBuses,
      preferredLocationBusId
    );
    const chosenParkId = populateScopedBusSelect(
      parkingBusSelect,
      controllableBuses,
      preferredParkingBusId
    );

    const noDriverBus = currentProfile?.role === "driver" && controllableBuses.length === 0;
    locationSubmitBtn.disabled = controllableBuses.length === 0;
    simulateStepBtn.disabled = controllableBuses.length === 0;
    if (adminToggleSimBtn) {
      adminToggleSimBtn.disabled = controllableBuses.length === 0;
    }
    parkingSubmitBtn.disabled = controllableBuses.length === 0;

    if (noDriverBus) {
      const msg = `No bus is assigned to your Driver UID (${currentUser.uid}). Ask an admin to assign your UID.`;
      setStatus(locationUpdateStatus, msg, true);
      setStatus(parkingUpdateStatus, msg, true);
    } else {
      if (!preserveLocationInputs) {
        syncLocationInputs(DataService.getBusById(chosenLocId));
      }
      if (!preserveParkingInputs) {
        syncParkingInputs(DataService.getBusById(chosenParkId));
      }
    }

    renderFleetList(allBuses);
    renderFleetOnMap(preferredLocationBusId || preferredParkingBusId || chosenLocId || chosenParkId);
  }

  // ---------- Admin Management Event Handlers ----------
  showBusManageBtn.addEventListener("click", () => {
    showBusManageBtn.classList.add("active");
    showRouteManageBtn.classList.remove("active");
    busManageForm.hidden = false;
    routeManageForm.hidden = true;
    setStatus(busManageStatus, "");
  });

  showRouteManageBtn.addEventListener("click", () => {
    showRouteManageBtn.classList.add("active");
    showBusManageBtn.classList.remove("active");
    routeManageForm.hidden = false;
    busManageForm.hidden = true;
    setStatus(busManageStatus, "");
  });

  manageBusSelect.addEventListener("change", () => {
    const bus = DataService.getBusById(manageBusSelect.value);
    populateBusFormFields(bus);
    setStatus(busManageStatus, "");
  });

  resetBusFormBtn.addEventListener("click", () => {
    populateBusFormFields(null);
    setStatus(busManageStatus, "");
  });

  busManageForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (currentProfile?.role !== "admin") return;

    try {
      const saved = DataService.saveBus(
        {
          id: manageBusSelect.value || undefined,
          busNumber: manageBusNumber.value,
          plateNumber: manageBusPlate.value,
          capacity: manageBusCapacity.value,
          routeId: manageBusRoute.value,
          driverUid: manageDriverUid.value,
          driverName: manageDriverName.value,
          driverPhone: manageDriverPhone.value
        },
        currentUser?.uid
      );

      refreshDashboardData(saved.id);
      populateBusFormFields(saved);
      setStatus(busManageStatus, `Saved bus ${saved.busNumber} (${saved.routeName}).`, false);
    } catch (error) {
      setStatus(busManageStatus, error?.message || "Failed to save bus.", true);
    }
  });

  manageRouteSelect.addEventListener("change", () => {
    const route = DataService.getRouteById(manageRouteSelect.value);
    populateRouteFormFields(route);
    setStatus(busManageStatus, "");
  });

  resetRouteFormBtn.addEventListener("click", () => {
    populateRouteFormFields(null);
    setStatus(busManageStatus, "");
  });

  routeManageForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (currentProfile?.role !== "admin") return;

    try {
      const stops = parseStopsFromTextarea(manageRouteStops.value);
      const saved = DataService.saveRoute({
        id: manageRouteSelect.value || undefined,
        name: manageRouteName.value,
        startTime: manageRouteStartTime.value,
        stops
      });

      refreshDashboardData();
      populateRouteFormFields(saved);
      setStatus(busManageStatus, `Saved route "${saved.name}" with ${saved.stops.length} stop(s).`, false);
    } catch (error) {
      setStatus(busManageStatus, error?.message || "Failed to save route.", true);
    }
  });

  // ---------- Location & Evening Parking Handlers ----------
  locationBusSelect.addEventListener("change", () => {
    stopAdminSimulation();
    const bus = DataService.getBusById(locationBusSelect.value);
    syncLocationInputs(bus);
    renderFleetOnMap(locationBusSelect.value);
    setStatus(locationUpdateStatus, "");
  });

  locationUpdateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const busId = locationBusSelect.value;
    if (!busId) return;

    try {
      const bus = DataService.getBusById(busId);
      if (currentProfile?.role === "driver" && bus?.driverUid !== currentUser?.uid) {
        throw new Error("Drivers can only update their assigned bus.");
      }

      const updated = DataService.updateLiveLocation(
        busId,
        { lat: locationLatInput.value, lng: locationLngInput.value },
        currentUser?.uid
      );

      refreshDashboardData({
        preferredLocationBusId: updated.id,
        preserveParkingInputs: true
      });
      setStatus(
        locationUpdateStatus,
        `Updated live coordinates for ${updated.busNumber}: ${formatCoords(updated.currentLocation)}.`,
        false
      );
    } catch (error) {
      setStatus(locationUpdateStatus, error?.message || "Failed to update live location.", true);
    }
  });

  simulateStepBtn.addEventListener("click", () => {
    const busId = locationBusSelect.value;
    if (!busId) return;

    try {
      const bus = DataService.getBusById(busId);
      if (!bus) throw new Error("Selected bus not found.");
      if (currentProfile?.role === "driver" && bus.driverUid !== currentUser?.uid) {
        throw new Error("Drivers can only update their assigned bus.");
      }
      if (!Array.isArray(bus.stops) || bus.stops.length === 0) {
        throw new Error("Selected bus has no route stops to simulate.");
      }

      const nextIdx = ((demoStepByBus.get(busId) ?? 0) + 1) % bus.stops.length;
      demoStepByBus.set(busId, nextIdx);
      const stop = bus.stops[nextIdx];

      const updated = DataService.updateLiveLocation(
        busId,
        { lat: stop.lat, lng: stop.lng },
        currentUser?.uid
      );

      refreshDashboardData({
        preferredLocationBusId: updated.id,
        preserveParkingInputs: true
      });
      setStatus(
        locationUpdateStatus,
        `Moved ${updated.busNumber} to stop "${stop.name}" (${formatCoords(updated.currentLocation)}).`,
        false
      );
    } catch (error) {
      setStatus(locationUpdateStatus, error?.message || "Failed to advance demo step.", true);
    }
  });

  if (adminToggleSimBtn) {
    adminToggleSimBtn.addEventListener("click", () => {
      if (typeof GpsSimulator === "undefined" || typeof DataService === "undefined") return;

      if (GpsSimulator.isRunning()) {
        stopAdminSimulation();
        setStatus(locationUpdateStatus, "Live GPS demo stopped.", false);
        return;
      }

      const busId = locationBusSelect.value;
      if (!busId) return;

      try {
        const bus = DataService.getBusById(busId);
        if (!bus) throw new Error("Selected bus not found.");
        if (currentProfile?.role === "driver" && bus.driverUid !== currentUser?.uid) {
          throw new Error("Drivers can only update their assigned bus.");
        }

        GpsSimulator.start(
          busId,
          (update) => {
            refreshDashboardData({
              preferredLocationBusId: update.busId,
              preserveParkingInputs: true
            });
            setStatus(
              locationUpdateStatus,
              `Simulating ${update.busNumber}: ${formatCoords(update.position)} (next: ${update.nextStopName})`,
              false
            );
          },
          { loop: true, persist: true }
        );
        adminToggleSimBtn.textContent = "Stop Live Demo";
      } catch (error) {
        stopAdminSimulation();
        setStatus(locationUpdateStatus, error?.message || "Unable to start live GPS demo.", true);
      }
    });
  }

  parkingBusSelect.addEventListener("change", () => {
    const bus = DataService.getBusById(parkingBusSelect.value);
    syncParkingInputs(bus);
    renderFleetOnMap(parkingBusSelect.value);
    setStatus(parkingUpdateStatus, "");
  });

  parkingUpdateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const busId = parkingBusSelect.value;
    if (!busId) return;

    try {
      const bus = DataService.getBusById(busId);
      if (currentProfile?.role === "driver" && bus?.driverUid !== currentUser?.uid) {
        throw new Error("Drivers can only update their assigned bus.");
      }

      const updated = DataService.updateEveningParking(
        busId,
        {
          label: parkingLabelInput.value,
          lat: parkingLatInput.value,
          lng: parkingLngInput.value,
          notes: parkingNotesInput.value
        },
        currentUser?.uid
      );

      refreshDashboardData({
        preferredParkingBusId: updated.id,
        preserveLocationInputs: true
      });
      setStatus(
        parkingUpdateStatus,
        `Evening parking saved for ${updated.busNumber}: ${updated.eveningParking.label}.`,
        false
      );
    } catch (error) {
      setStatus(parkingUpdateStatus, error?.message || "Failed to save evening parking.", true);
    }
  });

  resetDemoBtn.addEventListener("click", () => {
    if (currentProfile?.role !== "admin" || typeof DataService === "undefined") return;
    DataService.resetDemoData();
    demoStepByBus.clear();
    populateBusFormFields(null);
    populateRouteFormFields(null);
    refreshDashboardData();
    setStatus(busManageStatus, "Reset buses and routes to initial demo data.", false);
    setStatus(locationUpdateStatus, "");
    setStatus(parkingUpdateStatus, "");
  });

  window.addEventListener("storage", (event) => {
    if ((event.key === "onroute_buses_v1" || event.key === "onroute_routes_v1") && currentProfile) {
      refreshDashboardData();
    }
  });

  async function handleLogout(event) {
    const clickedBtn = event?.currentTarget;
    if (clickedBtn) clickedBtn.disabled = true;
    stopAdminSimulation();
    stopStudentSubscription();
    if (typeof MapService !== "undefined") {
      MapService.clearAll();
    }
    currentUser = null;
    currentProfile = null;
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
    allowedRoles: ["admin", "driver", "staff"],
    onAuthorized: ({ user, profile }) => {
      currentUser = user;
      currentProfile = profile;

      authGate.hidden = true;
      dashboardContent.hidden = false;
      userBadge.hidden = false;
      logoutBtn.hidden = false;
      userBadge.textContent = `${profile.name || user.email} (${profile.role})`;

      rolePanels.forEach((panel) => {
        const allowed = (panel.dataset.roles || "").split(",").map((r) => r.trim());
        panel.hidden = !allowed.includes(profile.role);
      });

      if (driverPanelNote) {
        if (profile.role === "driver") {
          driverPanelNote.textContent = "Driver mode: update live GPS coordinates for your assigned bus.";
        } else if (profile.role === "staff") {
          driverPanelNote.textContent = "Staff mode: coordinate live bus locations and evening parking.";
        } else {
          driverPanelNote.textContent = "Admin mode: full bus, route, and location coordination controls.";
        }
      }

      stopStudentSubscription();
      if (profile.role === "admin") {
        if (approvalAdminStatus) {
          approvalAdminStatus.textContent = "Loading pending student registrations...";
        }
        unsubscribeStudents = AuthService.subscribeStudentRegistrations(
          renderPendingStudents,
          (errorMessage) => {
            if (approvalAdminStatus) {
              approvalAdminStatus.textContent = errorMessage;
            }
          }
        );
      }

      refreshDashboardData();

      if (typeof MapService !== "undefined") {
        MapService.initMap("map", {
          onReady: () => renderFleetOnMap(),
          onFallback: (result) => {
            mapFallbackMessage = result?.message || "";
            if (mapPreviewNote && mapFallbackMessage) {
              mapPreviewNote.textContent = `${DataService.getBuses().length} bus(es) active in DataService. ${mapFallbackMessage}`;
            }
          }
        });
      }
    },
    onUnauthorized: ({ reason, message, user }) => {
      stopAdminSimulation();
      stopStudentSubscription();
      if (typeof MapService !== "undefined") {
        MapService.clearAll();
      }
      currentUser = null;
      currentProfile = null;
      dashboardContent.hidden = true;
      authGate.hidden = false;
      userBadge.hidden = true;
      logoutBtn.hidden = true;
      gateLogoutBtn.hidden = !user;

      if (reason === "unauthenticated") {
        authGateMessage.textContent = "Please sign in with a Driver, Staff, or Admin account to continue.";
      } else {
        authGateMessage.textContent = message || "Access restricted to Driver, Staff, and Admin accounts.";
      }
    }
  });
});
