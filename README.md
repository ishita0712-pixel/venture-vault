# ONROUTE — College-Exclusive Bus Tracking System

ONROUTE is a web application built with HTML, CSS, JavaScript, Firebase (CDN modular SDK v13.4.0, Spark free plan compatible), and Google Maps (with a no-key simulated fallback) for tracking college buses, morning pickup routes, and evening parking locations.

## Current Features

- **Authentication & Role-Based Access (`index.html`, `js/authService.js`, `js/authPortal.js`):**
  - **Student Sign Up & Login:** Email/Password authentication restricted to `@gmail.com` addresses with `sendEmailVerification()`, token refresh (`reload()` + `getIdToken(true)`), and deferred `users/{uid}` creation (`role: "student"`, `status: "pending"`).
  - **Admin Approval Workflow:** Pending and rejected students are blocked from bus/route data and the Student Dashboard until approved by a transport administrator in `admin.html`.
  - **Driver & Admin/Staff Login:** Separate login portals and role-gated dashboard access (`admin`, `driver`, `staff`).
- **Student Dashboard (`student.html`, `js/student.js`):**
  - Bus selector dropdown populated via `DataService`.
  - Displays selected bus number, route name, driver contact details, ordered morning pickup stops, and updated evening parking location.
  - Automatic simulated GPS movement (`GpsSimulator`) with coordinates, current/next stop, progress bar, Pause/Resume/Restart controls, and cross-tab `storage` sync.
- **Admin, Driver & Staff Dashboard (`admin.html`, `js/admin.js`):**
  - **Admin-only:** Approve or reject pending student registrations (real-time Firestore listener), add/edit buses and routes, assign `driverUid`, and reset demo data.
  - **Admin, Driver & Staff:** Update live bus coordinates (scoped to assigned `driverUid` for drivers), run live GPS demo steps, update evening parking locations, and view existing fleet details.
- **Google Maps Integration (`js/mapService.js`, `js/config.js`):**
  - Dynamically loads Google Maps JavaScript API when `ONROUTE_CONFIG.GOOGLE_MAPS_API_KEY` is configured to render route polylines, numbered pickup stops, moving bus markers, evening parking pins, and the Admin fleet overview.
  - Falls back cleanly to simulated telemetry without console errors when no API key is configured.
- **Firestore Security Rules (`firestore.rules`):**
  - Draft ruleset enforcing verified Gmail self-registration (`status: "pending"`), approved-student read-only access to `buses`/`routes`, role-escalation protection, `driverUid`-scoped updates, and `updatedAt`/`updatedBy` validation.

## Project Structure

- `index.html` — Role-based login & student registration portal
- `student.html` — Student Dashboard
- `admin.html` — Admin, Driver & Transport Staff Dashboard
- `firestore.rules` — Draft Firestore Security Rules (not yet published)
- `css/` — `common.css`, `student.css`, `admin.css`
- `js/` — `config.js`, `firebaseConfig.js`, `authService.js`, `authPortal.js`, `mockData.js`, `dataService.js`, `mapService.js`, `gpsSimulator.js`, `student.js`, `admin.js`
- `assets/icons/` — Reserved for custom map/UI icons

## Local Setup

1. Serve the `ONROUTE` folder over HTTP (for example, VS Code **Live Server** or `python -m http.server 8000`). Opening via `file://` is not supported because the app uses ES modules (`type="module"`).
2. **Firebase Console Setup (Required for live Auth & Approvals):**
   - Enable **Email/Password** in **Firebase Console → Authentication → Sign-in method**.
   - Publish `firestore.rules` in **Firebase Console → Firestore Database → Rules**.
   - Create an admin account in Authentication and add `users/<Admin UID>` with `{ "role": "admin", "email": "<admin-email>" }` in Firestore.
3. **Google Maps Setup (Optional for live map tiles):**
   - Create a Google Cloud API key with **Maps JavaScript API** enabled and HTTP referrer restrictions configured.
   - Paste your key locally into `js/config.js` (`GOOGLE_MAPS_API_KEY`). Do not commit real Google Maps API keys to public repositories.

## Current Limitations

- **Demo Persistence for Fleet Data:** `DataService` currently stores `buses` and `routes` in `localStorage` (seeded from `js/mockData.js`) for local demonstration and cross-tab sync rather than syncing `buses` and `routes` to live Firestore collections across devices.
- **Unpublished Rules & No Seeded Test Accounts:** `firestore.rules` is stored locally and not yet published to the Firebase project (`onroute-f70cd`), which remains in Production deny-all mode until published.
- **Google Maps Placeholder Key:** `js/config.js` uses `"YOUR_GOOGLE_MAPS_API_KEY"`, so the interactive map shows the simulated fallback until a real key is added locally.
