/**
 * Firebase Authentication and role-based session helpers for ONROUTE.
 * Supports verified-Gmail student registration with admin approval (Spark free plan compatible),
 * while preserving separate Driver, Staff, and Admin login flows.
 */
import { auth, db } from "./firebaseConfig.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  deleteUser,
  sendEmailVerification,
  reload,
  updateProfile,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const PENDING_STUDENT_ID_PREFIX = "onroute_pending_sid_";

function isGmailAddress(email) {
  return /^[^@\s]+@gmail\.com$/i.test((email || "").trim());
}

/**
 * Translate Firebase Auth / Firestore errors into clear user-facing messages.
 */
function formatAuthError(error) {
  const code = error?.code || "";
  switch (code) {
    case "auth/email-already-in-use":
      return "An account with this Gmail address already exists.";
    case "auth/invalid-email":
      return "Please enter a valid Gmail address.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "Invalid email or password.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "permission-denied":
      return "Firestore denied access. Ensure you are using a verified @gmail.com address and Firestore security rules are published.";
    default:
      return error?.message || "Authentication failed. Please try again.";
  }
}

/**
 * Fetch the Firestore role profile for a signed-in user.
 */
async function fetchUserProfile(uid) {
  const userRef = doc(db, "users", uid);
  const snapshot = await getDoc(userRef);
  if (!snapshot.exists()) {
    return null;
  }
  return { uid, ...snapshot.data() };
}

function savePendingStudentId(uid, studentId) {
  try {
    if (studentId) {
      sessionStorage.setItem(`${PENDING_STUDENT_ID_PREFIX}${uid}`, studentId);
    }
  } catch {
    // Ignore sessionStorage unavailability
  }
}

function consumePendingStudentId(uid) {
  try {
    const key = `${PENDING_STUDENT_ID_PREFIX}${uid}`;
    const value = sessionStorage.getItem(key) || "";
    sessionStorage.removeItem(key);
    return value;
  } catch {
    return "";
  }
}

/**
 * Create the Firestore student profile document strictly with role: "student" and status: "pending".
 * Must only be called after Gmail verification and ID token refresh.
 */
async function createPendingStudentProfile(user, fallbackName = "", fallbackStudentId = "") {
  if (!isGmailAddress(user.email)) {
    throw new Error("Student registration requires a verified @gmail.com address.");
  }

  const resolvedName = (fallbackName || user.displayName || user.email?.split("@")[0] || "Student")
    .trim()
    .slice(0, 100);
  const resolvedStudentId = (fallbackStudentId || consumePendingStudentId(user.uid) || "")
    .trim()
    .slice(0, 40);

  const studentProfile = {
    role: "student",
    status: "pending",
    email: user.email,
    name: resolvedName,
    studentId: resolvedStudentId,
    assignedBusId: null,
    createdAt: serverTimestamp()
  };

  await setDoc(doc(db, "users", user.uid), studentProfile);
  return { uid: user.uid, ...studentProfile };
}

// Synchronizes onAuthStateChanged listeners so they wait for in-flight signup/login/verification steps.
let activeAuthGate = null;

async function runWithAuthGate(operation) {
  if (activeAuthGate) {
    await activeAuthGate;
  }

  let releaseGate;
  const gate = new Promise((resolve) => {
    releaseGate = resolve;
  });
  activeAuthGate = gate;

  try {
    return await operation();
  } finally {
    if (activeAuthGate === gate) {
      activeAuthGate = null;
    }
    releaseGate();
  }
}

const AuthService = {
  isGmailAddress,

  /**
   * Register a new student in Firebase Auth using a @gmail.com address and send a verification email.
   * Does NOT create users/{uid} until the student verifies their Gmail address.
   */
  async registerStudent({ name, studentId = "", email, password }) {
    const trimmedName = (name || "").trim().slice(0, 100);
    const trimmedStudentId = (studentId || "").trim().slice(0, 40);
    const trimmedEmail = (email || "").trim();

    if (!trimmedName) {
      throw new Error("Please enter your full name.");
    }
    if (!isGmailAddress(trimmedEmail)) {
      throw new Error("Student registration requires a valid @gmail.com email address.");
    }
    if (!password) {
      throw new Error("Please enter a password.");
    }

    return runWithAuthGate(async () => {
      const credential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      const user = credential.user;

      savePendingStudentId(user.uid, trimmedStudentId);

      try {
        await updateProfile(user, { displayName: trimmedName });
      } catch {
        // Non-fatal: fallback name will be used when profile is created after verification
      }

      try {
        await sendEmailVerification(user);
      } catch (verifyError) {
        consumePendingStudentId(user.uid);
        try {
          await deleteUser(user);
        } catch {
          try {
            await signOut(auth);
          } catch {
            // Ignore secondary cleanup error
          }
        }
        throw new Error(
          `Could not send verification email (${formatAuthError(verifyError)}). Please try again.`
        );
      }

      return { user, verificationSent: true };
    });
  },

  /**
   * Reload the current Firebase user, refresh their ID token, and create users/{uid}
   * with role: "student" and status: "pending" once Gmail verification is complete.
   */
  async completeVerifiedStudentRegistration() {
    return runWithAuthGate(async () => {
      const user = auth.currentUser;
      if (!user) {
        throw new Error("No active session found. Please sign in again.");
      }

      await reload(user);
      const refreshedUser = auth.currentUser;

      if (!refreshedUser?.emailVerified) {
        return { verified: false, user: refreshedUser, profile: null };
      }

      await refreshedUser.getIdToken(true);

      let profile = null;
      try {
        profile = await fetchUserProfile(refreshedUser.uid);
      } catch (fetchError) {
        throw new Error(
          `Email verified, but checking your profile failed (${formatAuthError(fetchError)}).`
        );
      }

      if (profile) {
        if (profile.role !== "student") {
          await signOut(auth);
          throw new Error(
            `Access denied for Student portal. Your account role is "${profile.role}".`
          );
        }
        return { verified: true, user: refreshedUser, profile };
      }

      try {
        const createdProfile = await createPendingStudentProfile(refreshedUser);
        return { verified: true, user: refreshedUser, profile: createdProfile };
      } catch (firestoreError) {
        throw new Error(
          `Email verified, but saving your pending student profile failed (${formatAuthError(firestoreError)}).`
        );
      }
    });
  },

  /**
   * Refresh the current signed-in user's Firestore profile (for checking admin approval status).
   */
  async refreshCurrentProfile() {
    const user = auth.currentUser;
    if (!user) {
      throw new Error("No active session found. Please sign in again.");
    }
    const profile = await fetchUserProfile(user.uid);
    return { user, profile };
  },

  /**
   * Resend verification email to the currently signed-in unverified user.
   */
  async resendVerificationEmail() {
    const user = auth.currentUser;
    if (!user) {
      throw new Error("Please sign in first to resend the verification email.");
    }

    await reload(user);
    const refreshedUser = auth.currentUser;

    if (refreshedUser?.emailVerified) {
      return { alreadyVerified: true };
    }

    await sendEmailVerification(refreshedUser);
    return { alreadyVerified: false, sent: true };
  },

  /**
   * Sign in with Email/Password and verify role + student approval status.
   */
  async loginWithRole({ email, password, allowedRoles }) {
    const trimmedEmail = (email || "").trim();
    if (!trimmedEmail || !password) {
      throw new Error("Please enter both email and password.");
    }

    return runWithAuthGate(async () => {
      const credential = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const user = credential.user;

      const isStudentLogin =
        allowedRoles.includes("student") &&
        !allowedRoles.includes("admin") &&
        !allowedRoles.includes("driver") &&
        !allowedRoles.includes("staff");

      if (isStudentLogin) {
        await reload(user);
        const refreshedUser = auth.currentUser || user;

        if (!refreshedUser.emailVerified) {
          return {
            user: refreshedUser,
            profile: null,
            needsEmailVerification: true,
            approvalStatus: null
          };
        }

        await refreshedUser.getIdToken(true);

        let profile = null;
        try {
          profile = await fetchUserProfile(refreshedUser.uid);
        } catch (firestoreError) {
          await signOut(auth);
          throw new Error(formatAuthError(firestoreError));
        }

        if (!profile) {
          try {
            profile = await createPendingStudentProfile(refreshedUser);
          } catch (firestoreError) {
            throw new Error(
              `Email verified, but saving your pending student profile failed (${formatAuthError(firestoreError)}).`
            );
          }
        } else if (profile.role !== "student") {
          const actualRole = profile.role;
          await signOut(auth);
          throw new Error(
            `Access denied for this login portal. Your account role is "${actualRole}".`
          );
        }

        return {
          user: refreshedUser,
          profile,
          needsEmailVerification: false,
          approvalStatus: profile.status || "pending"
        };
      }

      // Driver / Staff / Admin login flow (preserved)
      let profile = null;
      try {
        profile = await fetchUserProfile(user.uid);
      } catch (firestoreError) {
        await signOut(auth);
        throw new Error(formatAuthError(firestoreError));
      }

      if (!profile || !profile.role) {
        await signOut(auth);
        throw new Error("No role profile found for this account. Contact the transport administrator.");
      }

      if (!allowedRoles.includes(profile.role)) {
        const actualRole = profile.role;
        await signOut(auth);
        throw new Error(
          `Access denied for this login portal. Your account role is "${actualRole}".`
        );
      }

      return {
        user,
        profile,
        needsEmailVerification: false,
        approvalStatus: profile.status || "approved"
      };
    });
  },

  /**
   * Sign out the current user.
   */
  async logout() {
    await signOut(auth);
  },

  /**
   * Subscribe to Firebase Auth state changes, verify Gmail when returning,
   * create pending student profile once verified, and report approval status.
   */
  observeAuth(callback) {
    return onAuthStateChanged(auth, async () => {
      if (activeAuthGate) {
        await activeAuthGate;
      }

      const currentUser = auth.currentUser;
      if (!currentUser) {
        callback({
          user: null,
          profile: null,
          needsEmailVerification: false,
          approvalStatus: null,
          error: null
        });
        return;
      }

      if (!currentUser.emailVerified) {
        try {
          await reload(currentUser);
          if (auth.currentUser?.emailVerified) {
            await auth.currentUser.getIdToken(true);
          }
        } catch {
          // Proceed with current state if reload fails transiently
        }
      }

      const user = auth.currentUser;
      if (!user) {
        callback({
          user: null,
          profile: null,
          needsEmailVerification: false,
          approvalStatus: null,
          error: null
        });
        return;
      }

      let profile = null;
      try {
        profile = await fetchUserProfile(user.uid);
      } catch (error) {
        callback({
          user,
          profile: null,
          needsEmailVerification: !user.emailVerified,
          approvalStatus: null,
          error: formatAuthError(error)
        });
        return;
      }

      if (!profile) {
        if (!user.emailVerified) {
          callback({
            user,
            profile: null,
            needsEmailVerification: true,
            approvalStatus: null,
            error: null
          });
          return;
        }

        try {
          await user.getIdToken(true);
          profile = await createPendingStudentProfile(user);
        } catch (error) {
          callback({
            user,
            profile: null,
            needsEmailVerification: false,
            approvalStatus: null,
            error: `Email verified, but saving your pending student profile failed (${formatAuthError(error)}).`
          });
          return;
        }
      }

      const approvalStatus =
        profile.role === "student" ? profile.status || "pending" : profile.status || "approved";

      callback({
        user,
        profile,
        needsEmailVerification: false,
        approvalStatus,
        error: null
      });
    });
  },

  /**
   * Enforce role-based and student-approval-based access on a protected dashboard page.
   */
  requireRoleAccess({ allowedRoles, onAuthorized, onUnauthorized }) {
    return this.observeAuth(({ user, profile, needsEmailVerification, approvalStatus, error }) => {
      if (!user) {
        onUnauthorized({ reason: "unauthenticated", user: null, profile: null });
        return;
      }

      if (needsEmailVerification) {
        onUnauthorized({
          reason: "unverified",
          message: `Please verify your Gmail address (${user.email}) via the link sent to your inbox, then return to Sign In.`,
          user,
          profile: null
        });
        return;
      }

      if (error) {
        onUnauthorized({ reason: "profile-error", message: error, user, profile: null });
        return;
      }

      if (!profile || !allowedRoles.includes(profile.role)) {
        onUnauthorized({
          reason: "forbidden",
          message: profile?.role
            ? `Your account role ("${profile.role}") does not have access to this dashboard.`
            : "No role profile found for your account.",
          user,
          profile
        });
        return;
      }

      if (profile.role === "student") {
        if (approvalStatus === "rejected") {
          onUnauthorized({
            reason: "rejected",
            message: "Your student registration was rejected by the transport administrator.",
            user,
            profile
          });
          return;
        }

        if (approvalStatus !== "approved") {
          onUnauthorized({
            reason: "pending-approval",
            message: "Your Gmail is verified, and your student account is awaiting admin approval before you can access bus or route data.",
            user,
            profile
          });
          return;
        }
      }

      onAuthorized({ user, profile });
    });
  },

  /**
   * Admin helper: subscribe to student registration documents in real time.
   * Queries single field (role == "student") to avoid needing a composite Firestore index.
   */
  subscribeStudentRegistrations(onUpdate, onError) {
    const studentsQuery = query(collection(db, "users"), where("role", "==", "student"));
    return onSnapshot(
      studentsQuery,
      (snapshot) => {
        const students = snapshot.docs.map((docSnap) => ({
          uid: docSnap.id,
          ...docSnap.data()
        }));
        onUpdate(students);
      },
      (error) => {
        if (onError) {
          onError(formatAuthError(error));
        }
      }
    );
  },

  /**
   * Admin helper: approve or reject a pending student registration.
   */
  async reviewStudentRegistration(studentUid, decision) {
    if (!auth.currentUser) {
      throw new Error("Admin session required.");
    }
    if (decision !== "approved" && decision !== "rejected") {
      throw new Error("Invalid approval decision.");
    }

    await updateDoc(doc(db, "users", studentUid), {
      status: decision,
      reviewedBy: auth.currentUser.uid,
      reviewedAt: serverTimestamp()
    });
  },

  /**
   * Return the default dashboard path for a given role.
   */
  getDashboardForRole(role) {
    if (role === "student") return "student.html";
    if (role === "driver" || role === "staff" || role === "admin") return "admin.html";
    return "index.html";
  },

  formatAuthError
};

window.ONROUTE_AUTH = AuthService;

export default AuthService;
