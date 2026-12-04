/**
 * Initial simulated dataset for college routes, buses, morning pickup stops,
 * driver assignments, live coordinates, and evening parking locations.
 */
const MOCK_ROUTES = [
  {
    id: "route-north",
    name: "Route 1 — North Campus Express",
    startTime: "07:15 AM",
    destination: "ONROUTE College Campus",
    stops: [
      { id: "stop-n1", name: "Hebbal Ring Road", time: "07:15 AM", lat: 13.0358, lng: 77.5970 },
      { id: "stop-n2", name: "Mekhri Circle", time: "07:28 AM", lat: 13.0127, lng: 77.5841 },
      { id: "stop-n3", name: "Palace Grounds Gate", time: "07:40 AM", lat: 13.0005, lng: 77.5921 },
      { id: "stop-n4", name: "Vidhana Soudha", time: "07:52 AM", lat: 12.9796, lng: 77.5912 },
      { id: "stop-n5", name: "ONROUTE College Campus", time: "08:10 AM", lat: 12.9716, lng: 77.5946 }
    ]
  },
  {
    id: "route-east",
    name: "Route 2 — East Gate Corridor",
    startTime: "07:20 AM",
    destination: "ONROUTE College Campus",
    stops: [
      { id: "stop-e1", name: "KR Puram Railway Station", time: "07:20 AM", lat: 13.0012, lng: 77.6955 },
      { id: "stop-e2", name: "Indiranagar 100ft Road", time: "07:35 AM", lat: 12.9784, lng: 77.6408 },
      { id: "stop-e3", name: "Ulsoor Lake", time: "07:48 AM", lat: 12.9817, lng: 77.6285 },
      { id: "stop-e4", name: "MG Road Junction", time: "07:58 AM", lat: 12.9756, lng: 77.6066 },
      { id: "stop-e5", name: "ONROUTE College Campus", time: "08:12 AM", lat: 12.9716, lng: 77.5946 }
    ]
  },
  {
    id: "route-south",
    name: "Route 3 — South Hostel Loop",
    startTime: "07:25 AM",
    destination: "ONROUTE College Campus",
    stops: [
      { id: "stop-s1", name: "Jayanagar 4th Block", time: "07:25 AM", lat: 12.9299, lng: 77.5838 },
      { id: "stop-s2", name: "Lalbagh West Gate", time: "07:38 AM", lat: 12.9498, lng: 77.5792 },
      { id: "stop-s3", name: "Town Hall Circle", time: "07:52 AM", lat: 12.9636, lng: 77.5855 },
      { id: "stop-s4", name: "ONROUTE College Campus", time: "08:08 AM", lat: 12.9716, lng: 77.5946 }
    ]
  },
  {
    id: "route-west",
    name: "Route 4 — West Metro Link",
    startTime: "07:10 AM",
    destination: "ONROUTE College Campus",
    stops: [
      { id: "stop-w1", name: "Yeshwanthpur TTMC", time: "07:10 AM", lat: 13.0285, lng: 77.5406 },
      { id: "stop-w2", name: "Malleshwaram 18th Cross", time: "07:25 AM", lat: 13.0068, lng: 77.5698 },
      { id: "stop-w3", name: "Majestic Bus Terminal", time: "07:42 AM", lat: 12.9778, lng: 77.5713 },
      { id: "stop-w4", name: "Cubbon Park Metro", time: "07:56 AM", lat: 12.9810, lng: 77.5975 },
      { id: "stop-w5", name: "ONROUTE College Campus", time: "08:10 AM", lat: 12.9716, lng: 77.5946 }
    ]
  }
];

const MOCK_BUSES = [
  {
    id: "bus-101",
    busNumber: "ONR-101",
    plateNumber: "KA-01-CD-4101",
    capacity: 48,
    routeId: "route-north",
    routeName: "Route 1 — North Campus Express",
    driverUid: "driver-demo-01",
    driverName: "Rajesh Kumar",
    driverPhone: "+91-98000-00101",
    status: "on-route",
    stops: MOCK_ROUTES[0].stops.map((stop) => ({ ...stop })),
    currentLocation: { lat: 13.0358, lng: 77.5970 },
    eveningParking: {
      label: "North Ground — Bay A2",
      lat: 12.9722,
      lng: 77.5949,
      notes: "Parked near Engineering Block A"
    },
    updatedAt: "2026-12-04T07:15:00.000Z",
    updatedBy: "driver-demo-01"
  },
  {
    id: "bus-102",
    busNumber: "ONR-102",
    plateNumber: "KA-01-CD-4102",
    capacity: 45,
    routeId: "route-east",
    routeName: "Route 2 — East Gate Corridor",
    driverUid: "driver-demo-02",
    driverName: "Suresh Babu",
    driverPhone: "+91-98000-00102",
    status: "on-route",
    stops: MOCK_ROUTES[1].stops.map((stop) => ({ ...stop })),
    currentLocation: { lat: 13.0012, lng: 77.6955 },
    eveningParking: {
      label: "East Gate — Bay B1",
      lat: 12.9718,
      lng: 77.5958,
      notes: "Opposite Central Library walkway"
    },
    updatedAt: "2026-12-04T07:20:00.000Z",
    updatedBy: "driver-demo-02"
  },
  {
    id: "bus-103",
    busNumber: "ONR-103",
    plateNumber: "KA-01-CD-4103",
    capacity: 50,
    routeId: "route-south",
    routeName: "Route 3 — South Hostel Loop",
    driverUid: "driver-demo-03",
    driverName: "Mahesh Gowda",
    driverPhone: "+91-98000-00103",
    status: "on-route",
    stops: MOCK_ROUTES[2].stops.map((stop) => ({ ...stop })),
    currentLocation: { lat: 12.9299, lng: 77.5838 },
    eveningParking: {
      label: "South Hostel Lot — Bay C4",
      lat: 12.9709,
      lng: 77.5941,
      notes: "Next to Main Sports Complex"
    },
    updatedAt: "2026-12-04T07:25:00.000Z",
    updatedBy: "driver-demo-03"
  },
  {
    id: "bus-104",
    busNumber: "ONR-104",
    plateNumber: "KA-01-CD-4104",
    capacity: 42,
    routeId: "route-west",
    routeName: "Route 4 — West Metro Link",
    driverUid: "driver-demo-04",
    driverName: "Anil Sharma",
    driverPhone: "+91-98000-00104",
    status: "parked",
    stops: MOCK_ROUTES[3].stops.map((stop) => ({ ...stop })),
    currentLocation: { lat: 13.0285, lng: 77.5406 },
    eveningParking: {
      label: "West Gate — Bay D2",
      lat: 12.9714,
      lng: 77.5934,
      notes: "Shuttle pickup point near Admin Block"
    },
    updatedAt: "2026-12-04T07:10:00.000Z",
    updatedBy: "driver-demo-04"
  }
];
