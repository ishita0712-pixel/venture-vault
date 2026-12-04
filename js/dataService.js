/**
 * Data access layer for ONROUTE.
 * Uses MOCK_BUSES / MOCK_ROUTES + localStorage initially so Admin updates
 * reflect in the Student dashboard; ready to swap to Firestore in Phase 2.
 */
const DataService = (() => {
  const STORAGE_KEYS = {
    buses: "onroute_buses_v1",
    routes: "onroute_routes_v1"
  };

  const memoryFallback = {
    buses: null,
    routes: null
  };

  function cloneData(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function getDefaultBuses() {
    return typeof MOCK_BUSES !== "undefined" ? cloneData(MOCK_BUSES) : [];
  }

  function getDefaultRoutes() {
    return typeof MOCK_ROUTES !== "undefined" ? cloneData(MOCK_ROUTES) : [];
  }

  function loadCollection(key, getDefaults) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS[key]);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          memoryFallback[key] = parsed;
          return cloneData(parsed);
        }
      }
    } catch {
      // Fall back to in-memory cache when localStorage is unavailable
    }

    if (!memoryFallback[key]) {
      memoryFallback[key] = getDefaults();
      saveCollection(key, memoryFallback[key]);
    }
    return cloneData(memoryFallback[key]);
  }

  function saveCollection(key, items) {
    const cloned = cloneData(items);
    memoryFallback[key] = cloned;
    try {
      window.localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(cloned));
    } catch {
      // Ignore storage quota / security errors; memoryFallback remains active
    }
  }

  function validateCoordinates(coords) {
    if (!coords || typeof coords !== "object") {
      throw new Error("Valid lat/lng coordinates are required.");
    }
    const lat = Number(coords.lat);
    const lng = Number(coords.lng);

    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new Error("Latitude must be a number between -90 and 90.");
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error("Longitude must be a number between -180 and 180.");
    }

    return { lat, lng };
  }

  function resolveActorUid(explicitUid) {
    if (explicitUid) return String(explicitUid);
    return window.ONROUTE_FIREBASE?.auth?.currentUser?.uid || "local-staff";
  }

  function generateId(prefix, label, existingIds) {
    const slug = String(label || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28);
    const base = `${prefix}-${slug || Date.now()}`;
    let candidate = base;
    let suffix = 2;
    while (existingIds.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  function normalizeStops(stops, routeId) {
    if (!Array.isArray(stops) || stops.length === 0) {
      throw new Error("At least one pickup stop is required.");
    }

    return stops.map((stop, index) => {
      const name = String(stop?.name || "").trim().slice(0, 100);
      if (!name) {
        throw new Error(`Stop #${index + 1} is missing a name.`);
      }
      const { lat, lng } = validateCoordinates(stop);
      return {
        id: String(stop?.id || `${routeId}-stop-${index + 1}`),
        name,
        time: String(stop?.time || "").trim().slice(0, 20),
        lat,
        lng
      };
    });
  }

  return {
    /**
     * Return all college buses with routes, stops, driver info, and parking data.
     */
    getBuses() {
      return loadCollection("buses", getDefaultBuses);
    },

    /**
     * Return a single bus record by ID, or null if not found.
     */
    getBusById(busId) {
      if (!busId) return null;
      const buses = loadCollection("buses", getDefaultBuses);
      const match = buses.find((bus) => bus.id === busId);
      return match ? cloneData(match) : null;
    },

    /**
     * Return all morning routes.
     */
    getRoutes() {
      return loadCollection("routes", getDefaultRoutes);
    },

    /**
     * Return a single route by ID, or null if not found.
     */
    getRouteById(routeId) {
      if (!routeId) return null;
      const routes = loadCollection("routes", getDefaultRoutes);
      const match = routes.find((route) => route.id === routeId);
      return match ? cloneData(match) : null;
    },

    /**
     * Persist an updated evening parking location for a bus.
     * Matches the Firestore eveningParking schema: { label, lat, lng, notes? }.
     */
    updateEveningParking(busId, parkingInfo, updatedBy = null) {
      if (!busId) {
        throw new Error("Bus ID is required.");
      }
      if (!parkingInfo || typeof parkingInfo !== "object") {
        throw new Error("Parking details are required.");
      }

      const label = String(parkingInfo.label || "").trim().slice(0, 120);
      if (!label) {
        throw new Error("Evening parking location label is required.");
      }

      const { lat, lng } = validateCoordinates(parkingInfo);
      const notes = parkingInfo.notes ? String(parkingInfo.notes).trim().slice(0, 250) : "";

      const buses = loadCollection("buses", getDefaultBuses);
      const index = buses.findIndex((bus) => bus.id === busId);
      if (index === -1) {
        throw new Error(`Bus "${busId}" not found.`);
      }

      const eveningParking = notes ? { label, lat, lng, notes } : { label, lat, lng };
      buses[index] = {
        ...buses[index],
        eveningParking,
        updatedAt: new Date().toISOString(),
        updatedBy: resolveActorUid(updatedBy)
      };

      saveCollection("buses", buses);
      return cloneData(buses[index]);
    },

    /**
     * Persist updated live GPS coordinates for a bus.
     */
    updateLiveLocation(busId, location, updatedBy = null) {
      if (!busId) {
        throw new Error("Bus ID is required.");
      }

      const { lat, lng } = validateCoordinates(location);
      const buses = loadCollection("buses", getDefaultBuses);
      const index = buses.findIndex((bus) => bus.id === busId);
      if (index === -1) {
        throw new Error(`Bus "${busId}" not found.`);
      }

      buses[index] = {
        ...buses[index],
        currentLocation: { lat, lng },
        updatedAt: new Date().toISOString(),
        updatedBy: resolveActorUid(updatedBy)
      };

      saveCollection("buses", buses);
      return cloneData(buses[index]);
    },

    /**
     * Create or update a morning route and sync linked buses' routeName/stops.
     */
    saveRoute(routeInput) {
      if (!routeInput || typeof routeInput !== "object") {
        throw new Error("Route details are required.");
      }

      const name = String(routeInput.name || "").trim().slice(0, 120);
      if (!name) {
        throw new Error("Route name is required.");
      }

      const routes = loadCollection("routes", getDefaultRoutes);
      const existingIndex = routeInput.id
        ? routes.findIndex((route) => route.id === routeInput.id)
        : -1;

      const existingIds = new Set(routes.map((r) => r.id));
      const routeId =
        existingIndex >= 0
          ? routes[existingIndex].id
          : routeInput.id
            ? String(routeInput.id).trim()
            : generateId("route", name, existingIds);

      const stops = normalizeStops(routeInput.stops, routeId);
      const savedRoute = {
        id: routeId,
        name,
        startTime: String(routeInput.startTime || stops[0]?.time || "07:30 AM").trim().slice(0, 20),
        destination: String(routeInput.destination || "ONROUTE College Campus").trim().slice(0, 120),
        stops
      };

      if (existingIndex >= 0) {
        routes[existingIndex] = savedRoute;
      } else {
        routes.push(savedRoute);
      }
      saveCollection("routes", routes);

      // Keep buses assigned to this route synchronized
      const buses = loadCollection("buses", getDefaultBuses);
      let busesChanged = false;
      const updatedBuses = buses.map((bus) => {
        if (bus.routeId !== routeId) return bus;
        busesChanged = true;
        return {
          ...bus,
          routeName: savedRoute.name,
          stops: cloneData(savedRoute.stops)
        };
      });
      if (busesChanged) {
        saveCollection("buses", updatedBuses);
      }

      return cloneData(savedRoute);
    },

    /**
     * Create or update a college bus, its assigned route, and driver assignment.
     */
    saveBus(busInput, updatedBy = null) {
      if (!busInput || typeof busInput !== "object") {
        throw new Error("Bus details are required.");
      }

      const busNumber = String(busInput.busNumber || "").trim().slice(0, 30);
      if (!busNumber) {
        throw new Error("Bus number is required.");
      }

      const buses = loadCollection("buses", getDefaultBuses);
      const existingIndex = busInput.id
        ? buses.findIndex((bus) => bus.id === busInput.id)
        : -1;

      const duplicate = buses.find(
        (bus, idx) =>
          idx !== existingIndex &&
          String(bus.busNumber || "").toLowerCase() === busNumber.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`Bus number "${busNumber}" already exists.`);
      }

      const routes = loadCollection("routes", getDefaultRoutes);
      const selectedRoute = routes.find((route) => route.id === busInput.routeId) || null;
      if (busInput.routeId && !selectedRoute) {
        throw new Error(`Selected route "${busInput.routeId}" was not found.`);
      }

      const existingIds = new Set(buses.map((b) => b.id));
      const busId =
        existingIndex >= 0
          ? buses[existingIndex].id
          : busInput.id
            ? String(busInput.id).trim()
            : generateId("bus", busNumber, existingIds);

      const previous = existingIndex >= 0 ? buses[existingIndex] : null;
      const capacityNum = Number(busInput.capacity);
      const capacity =
        Number.isFinite(capacityNum) && capacityNum > 0
          ? Math.round(capacityNum)
          : previous?.capacity || 45;

      const stops = selectedRoute
        ? cloneData(selectedRoute.stops)
        : previous?.stops || [];
      const fallbackLoc = stops[0]
        ? { lat: stops[0].lat, lng: stops[0].lng }
        : { lat: 0, lng: 0 };

      const savedBus = {
        id: busId,
        busNumber,
        plateNumber: String(busInput.plateNumber || previous?.plateNumber || "").trim().slice(0, 30),
        capacity,
        routeId: selectedRoute ? selectedRoute.id : previous?.routeId || "",
        routeName: selectedRoute ? selectedRoute.name : previous?.routeName || "Unassigned Route",
        driverUid: String(busInput.driverUid ?? previous?.driverUid ?? "").trim(),
        driverName: String(busInput.driverName ?? previous?.driverName ?? "").trim().slice(0, 100),
        driverPhone: String(busInput.driverPhone ?? previous?.driverPhone ?? "").trim().slice(0, 30),
        status: String(busInput.status || previous?.status || "on-route"),
        stops,
        currentLocation: previous?.currentLocation ? cloneData(previous.currentLocation) : fallbackLoc,
        eveningParking: previous?.eveningParking ? cloneData(previous.eveningParking) : null,
        updatedAt: new Date().toISOString(),
        updatedBy: resolveActorUid(updatedBy)
      };

      if (existingIndex >= 0) {
        buses[existingIndex] = savedBus;
      } else {
        buses.push(savedBus);
      }

      saveCollection("buses", buses);
      return cloneData(savedBus);
    },

    /**
     * Reset local demo buses and routes back to initial mock data.
     */
    resetDemoData() {
      const buses = getDefaultBuses();
      const routes = getDefaultRoutes();
      saveCollection("buses", buses);
      saveCollection("routes", routes);
      return { buses: cloneData(buses), routes: cloneData(routes) };
    }
  };
})();
