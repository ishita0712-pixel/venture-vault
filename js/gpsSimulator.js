/**
 * Simulates smooth live GPS movement along a bus's morning route stops.
 */
const GpsSimulator = (() => {
  let timerId = null;
  let state = null;

  function interpolateCoordinate(start, end, fraction) {
    return Number((start + (end - start) * fraction).toFixed(6));
  }

  /**
   * Build ordered waypoints by interpolating stepsPerSegment points between each consecutive stop.
   */
  function buildWaypoints(stops, stepsPerSegment = 5) {
    if (!Array.isArray(stops) || stops.length === 0) {
      return [];
    }

    if (stops.length === 1) {
      return [
        {
          position: { lat: stops[0].lat, lng: stops[0].lng },
          currentStopIndex: 0,
          currentStopName: stops[0].name,
          nextStopName: stops[0].name,
          progressPercent: 100
        }
      ];
    }

    const segments = stops.length - 1;
    const totalTicks = segments * stepsPerSegment;
    const waypoints = [];

    for (let seg = 0; seg < segments; seg += 1) {
      const from = stops[seg];
      const to = stops[seg + 1];

      for (let step = 0; step < stepsPerSegment; step += 1) {
        const fraction = step / stepsPerSegment;
        const tickIndex = seg * stepsPerSegment + step;
        waypoints.push({
          position: {
            lat: interpolateCoordinate(from.lat, to.lat, fraction),
            lng: interpolateCoordinate(from.lng, to.lng, fraction)
          },
          currentStopIndex: seg,
          currentStopName: from.name,
          nextStopName: to.name,
          progressPercent: Math.round((tickIndex / totalTicks) * 100)
        });
      }
    }

    const finalStop = stops[stops.length - 1];
    waypoints.push({
      position: { lat: finalStop.lat, lng: finalStop.lng },
      currentStopIndex: stops.length - 1,
      currentStopName: finalStop.name,
      nextStopName: finalStop.name,
      progressPercent: 100
    });

    return waypoints;
  }

  function emitCurrentWaypoint() {
    if (!state) return null;

    const waypoint = state.waypoints[state.waypointIndex];
    const isFinalWaypoint = state.waypointIndex >= state.waypoints.length - 1;

    if (state.persist && typeof DataService !== "undefined") {
      try {
        DataService.updateLiveLocation(state.busId, waypoint.position, "gps-simulator");
      } catch {
        // Keep simulation running even if persistence fails
      }
    }

    const update = {
      busId: state.busId,
      busNumber: state.busNumber,
      position: { ...waypoint.position },
      currentStopIndex: waypoint.currentStopIndex,
      currentStopName: waypoint.currentStopName,
      nextStopName: waypoint.nextStopName,
      progressPercent: waypoint.progressPercent,
      completed: isFinalWaypoint,
      timestamp: new Date().toISOString()
    };

    if (typeof state.onLocationUpdate === "function") {
      state.onLocationUpdate(update);
    }

    return update;
  }

  function advanceOneStep() {
    if (!state) return null;

    const atLast = state.waypointIndex >= state.waypoints.length - 1;
    if (atLast) {
      if (!state.loop) {
        stop();
        return null;
      }
      state.waypointIndex = 0;
    } else {
      state.waypointIndex += 1;
    }

    return emitCurrentWaypoint();
  }

  function stop() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    state = null;
  }

  return {
    /**
     * Start simulating live GPS updates for a bus along its morning route.
     */
    start(busId, onLocationUpdate, options = {}) {
      stop();

      if (typeof DataService === "undefined") {
        throw new Error("DataService must be loaded before GpsSimulator.");
      }

      const bus = DataService.getBusById(busId);
      if (!bus) {
        throw new Error(`Cannot start simulation: bus "${busId}" was not found.`);
      }

      const stepsPerSegment = Math.max(1, Number(options.stepsPerSegment) || 5);
      const waypoints = buildWaypoints(bus.stops, stepsPerSegment);
      if (waypoints.length === 0) {
        throw new Error(`Bus "${busId}" has no route stops to simulate.`);
      }

      const defaultInterval =
        typeof ONROUTE_CONFIG !== "undefined" && ONROUTE_CONFIG.SIMULATION_INTERVAL_MS
          ? ONROUTE_CONFIG.SIMULATION_INTERVAL_MS
          : 2000;
      const intervalMs = Math.max(200, Number(options.intervalMs) || defaultInterval);

      state = {
        busId: bus.id,
        busNumber: bus.busNumber,
        waypoints,
        waypointIndex: 0,
        loop: options.loop !== false,
        persist: Boolean(options.persist),
        onLocationUpdate
      };

      const initialUpdate = emitCurrentWaypoint();

      if (waypoints.length > 1) {
        timerId = setInterval(advanceOneStep, intervalMs);
      }

      return initialUpdate;
    },

    /**
     * Manually advance the active simulation by one step (useful for demos and tests).
     */
    stepOnce() {
      return advanceOneStep();
    },

    /**
     * Stop any active GPS simulation timer.
     */
    stop,

    /**
     * Return true if a route simulation is currently active.
     */
    isRunning() {
      return timerId !== null;
    },

    /**
     * Return a snapshot of the active simulation state, or null when stopped.
     */
    getState() {
      if (!state) return null;
      return {
        busId: state.busId,
        busNumber: state.busNumber,
        waypointIndex: state.waypointIndex,
        totalWaypoints: state.waypoints.length,
        isRunning: timerId !== null
      };
    }
  };
})();
