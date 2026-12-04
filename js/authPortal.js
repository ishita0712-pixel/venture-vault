/**
 * Authentication portal controller for index.html.
 * Handles Gmail-verified Student signup (pending admin approval), Student login,
 * separate Driver login, separate Admin/Staff login, and active session states.
 */
import AuthService from "./authService.js";

document.addEventListener("DOMContentLoaded", () => {
  const sessionBanner = document.getElementById("session-banner");
  const sessionSummary = document.getElementById("session-summary");
  const sessionDashboardLink = document.getElementById("session-dashboard-link");
  const sessionLogoutBtn = document.getElementById("session-logout-btn");

  const verifyEmailBanner = document.getElementById("verify-email-banner");
  const verifyEmailMessage = document.getElementById("verify-email-message");
  const checkVerificationBtn = document.getElementById("check-verification-btn");
  const resendVerificationBtn = document.getElementById("resend-verification-btn");
  const verifyLogoutBtn = document.getElementById("verify-logout-btn");

  const approvalBanner = document.getElementById("approval-banner");
  const approvalMessage = document.getElementById("approval-message");
  const checkApprovalBtn = document.getElementById("check-approval-btn");
  const approvalLogoutBtn = document.getElementById("approval-logout-btn");

  const authPortal = document.getElementById("auth-portal");
  const authStatus = document.getElementById("auth-status");

  const tabs = document.querySelectorAll(".auth-tab");
  const panels = document.querySelectorAll(".auth-panel");

  const showStudentLoginBtn = document.getElementById("show-student-login");
  const showStudentSignupBtn = document.getElementById("show-student-signup");
  const studentLoginForm = document.getElementById("student-login-form");
  const studentSignupForm = document.getElementById("student-signup-form");
  const driverLoginForm = document.getElementById("driver-login-form");
  const adminLoginForm = document.getElementById("admin-login-form");

  function setStatus(message, isError = false) {
    if (!message) {
      authStatus.hidden = true;
      authStatus.textContent = "";
      authStatus.classList.remove("error", "success");
      return;
    }
    authStatus.hidden = false;
    authStatus.textContent = message;
    authStatus.classList.toggle("error", isError);
    authStatus.classList.toggle("success", !isError);
  }

  function setButtonLoading(button, isLoading, loadingText) {
    if (!button) return;
    if (!button.dataset.defaultLabel) {
      button.dataset.defaultLabel = button.textContent;
    }
    button.disabled = isLoading;
    button.setAttribute("aria-busy", String(isLoading));
    button.textContent = isLoading ? loadingText : button.dataset.defaultLabel;
  }

  async function runFormSubmit(form, loadingText, action) {
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;

    setButtonLoading(submitBtn, true, loadingText);
    try {
      await action();
    } finally {
      setButtonLoading(submitBtn, false, loadingText);
    }
  }

  function showVerificationPrompt(email) {
    sessionBanner.hidden = true;
    approvalBanner.hidden = true;
    authPortal.hidden = true;
    verifyEmailBanner.hidden = false;
    verifyEmailMessage.textContent =
      `A verification link has been sent to ${email}. Please verify your Gmail address using the link in your inbox, then click "I've Verified My Email" (or refresh this page).`;
  }

  function showApprovalPrompt(email, status) {
    sessionBanner.hidden = true;
    verifyEmailBanner.hidden = true;
    authPortal.hidden = true;
    approvalBanner.hidden = false;

    if (status === "rejected") {
      checkApprovalBtn.hidden = true;
      approvalMessage.textContent =
        `Your student registration (${email}) was rejected by the transport administrator. Please contact the transport office.`;
    } else {
      checkApprovalBtn.hidden = false;
      approvalMessage.textContent =
        `Your Gmail (${email}) is verified. Your student account is pending transport admin approval before you can access bus or route information.`;
    }
  }

  // Switch between Student / Driver / Admin-Staff tabs
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const targetId = tab.dataset.tab;
      tabs.forEach((t) => {
        const isActive = t === tab;
        t.classList.toggle("active", isActive);
        t.setAttribute("aria-selected", String(isActive));
      });
      panels.forEach((panel) => {
        panel.hidden = panel.id !== targetId;
      });
      setStatus("");
    });
  });

  // Switch between Student Login and Student Sign Up
  showStudentLoginBtn.addEventListener("click", () => {
    showStudentLoginBtn.classList.add("active");
    showStudentSignupBtn.classList.remove("active");
    studentLoginForm.hidden = false;
    studentSignupForm.hidden = true;
    setStatus("");
  });

  showStudentSignupBtn.addEventListener("click", () => {
    showStudentSignupBtn.classList.add("active");
    showStudentLoginBtn.classList.remove("active");
    studentSignupForm.hidden = false;
    studentLoginForm.hidden = true;
    setStatus("");
  });

  // Student Login
  studentLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setStatus("Signing in...");
    await runFormSubmit(studentLoginForm, "Signing In...", async () => {
      try {
        const email = document.getElementById("student-login-email").value;
        const password = document.getElementById("student-login-password").value;
        const result = await AuthService.loginWithRole({
          email,
          password,
          allowedRoles: ["student"]
        });

        if (result.needsEmailVerification) {
          setStatus("Please verify your Gmail address first.", true);
          showVerificationPrompt(result.user.email);
          return;
        }

        if (result.approvalStatus !== "approved") {
          setStatus(
            result.approvalStatus === "rejected"
              ? "Student registration rejected."
              : "Account pending admin approval.",
            result.approvalStatus === "rejected"
          );
          showApprovalPrompt(result.user.email, result.approvalStatus);
          return;
        }

        window.location.href = "student.html";
      } catch (error) {
        setStatus(AuthService.formatAuthError(error), true);
      }
    });
  });

  // Student Sign Up (Gmail only; sends verification email; creates pending profile after verification)
  studentSignupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("student-signup-name").value;
    const studentId = document.getElementById("student-signup-id").value;
    const email = document.getElementById("student-signup-email").value;
    const password = document.getElementById("student-signup-password").value;

    if (!AuthService.isGmailAddress(email)) {
      setStatus("Student registration requires a valid @gmail.com email address.", true);
      return;
    }

    setStatus("Creating account and sending verification email...");
    await runFormSubmit(studentSignupForm, "Creating Account...", async () => {
      try {
        const result = await AuthService.registerStudent({ name, studentId, email, password });
        studentSignupForm.reset();
        setStatus("Verification email sent! Please check your Gmail inbox.", false);
        showVerificationPrompt(result.user.email);
      } catch (error) {
        setStatus(AuthService.formatAuthError(error), true);
      }
    });
  });

  // Check Gmail verification and create pending student profile
  checkVerificationBtn.addEventListener("click", async () => {
    setButtonLoading(checkVerificationBtn, true, "Checking...");
    setStatus("Checking email verification status...");
    try {
      const result = await AuthService.completeVerifiedStudentRegistration();
      if (!result.verified) {
        setStatus("Your Gmail is not verified yet. Please click the link in your inbox and try again.", true);
        return;
      }

      const status = result.profile?.status || "pending";
      if (status === "approved") {
        setStatus("Account approved! Redirecting to Student Dashboard...", false);
        window.location.href = "student.html";
        return;
      }

      setStatus("Gmail verified! Your registration is now pending admin approval.", false);
      showApprovalPrompt(result.user.email, status);
    } catch (error) {
      setStatus(AuthService.formatAuthError(error), true);
    } finally {
      setButtonLoading(checkVerificationBtn, false, "Checking...");
    }
  });

  // Resend verification email
  resendVerificationBtn.addEventListener("click", async () => {
    setButtonLoading(resendVerificationBtn, true, "Sending...");
    setStatus("Sending verification email...");
    try {
      const result = await AuthService.resendVerificationEmail();
      if (result.alreadyVerified) {
        const completed = await AuthService.completeVerifiedStudentRegistration();
        const status = completed.profile?.status || "pending";
        if (status === "approved") {
          window.location.href = "student.html";
          return;
        }
        setStatus("Your Gmail is verified and pending admin approval.", false);
        showApprovalPrompt(completed.user.email, status);
        return;
      }
      setStatus("Verification email resent. Please check your Gmail inbox.", false);
    } catch (error) {
      setStatus(AuthService.formatAuthError(error), true);
    } finally {
      setButtonLoading(resendVerificationBtn, false, "Sending...");
    }
  });

  // Check if admin has approved the pending student registration
  checkApprovalBtn.addEventListener("click", async () => {
    setButtonLoading(checkApprovalBtn, true, "Checking...");
    setStatus("Checking approval status...");
    try {
      const { user, profile } = await AuthService.refreshCurrentProfile();
      if (!profile) {
        approvalBanner.hidden = true;
        authPortal.hidden = false;
        setStatus("No registration profile found for your account. Please sign out or contact the transport administrator.", true);
        return;
      }

      const status = profile.status || "pending";

      if (status === "approved") {
        setStatus("Approved! Redirecting to Student Dashboard...", false);
        window.location.href = "student.html";
        return;
      }

      showApprovalPrompt(user.email, status);
      setStatus(
        status === "rejected"
          ? "Your registration was rejected by the administrator."
          : "Still pending admin approval. Please check back later.",
        status === "rejected"
      );
    } catch (error) {
      setStatus(AuthService.formatAuthError(error), true);
    } finally {
      setButtonLoading(checkApprovalBtn, false, "Checking...");
    }
  });

  // Separate Driver Login (preserved)
  driverLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setStatus("Verifying driver credentials...");
    await runFormSubmit(driverLoginForm, "Signing In...", async () => {
      try {
        const email = document.getElementById("driver-login-email").value;
        const password = document.getElementById("driver-login-password").value;
        await AuthService.loginWithRole({
          email,
          password,
          allowedRoles: ["driver"]
        });
        window.location.href = "admin.html";
      } catch (error) {
        setStatus(AuthService.formatAuthError(error), true);
      }
    });
  });

  // Separate Admin / Staff Login (preserved)
  adminLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setStatus("Verifying admin/staff credentials...");
    await runFormSubmit(adminLoginForm, "Signing In...", async () => {
      try {
        const email = document.getElementById("admin-login-email").value;
        const password = document.getElementById("admin-login-password").value;
        await AuthService.loginWithRole({
          email,
          password,
          allowedRoles: ["admin", "staff"]
        });
        window.location.href = "admin.html";
      } catch (error) {
        setStatus(AuthService.formatAuthError(error), true);
      }
    });
  });

  async function handleLogout(button) {
    setButtonLoading(button, true, "Signing Out...");
    try {
      await AuthService.logout();
      setStatus("Signed out.", false);
    } finally {
      setButtonLoading(button, false, "Signing Out...");
    }
  }

  sessionLogoutBtn.addEventListener("click", () => handleLogout(sessionLogoutBtn));
  verifyLogoutBtn.addEventListener("click", () => handleLogout(verifyLogoutBtn));
  approvalLogoutBtn.addEventListener("click", () => handleLogout(approvalLogoutBtn));

  // Auth state listener: reflect active login, verification, or approval state on index.html
  AuthService.observeAuth(({ user, profile, needsEmailVerification, approvalStatus, error }) => {
    if (!user) {
      sessionBanner.hidden = true;
      verifyEmailBanner.hidden = true;
      approvalBanner.hidden = true;
      authPortal.hidden = false;
      return;
    }

    if (needsEmailVerification) {
      showVerificationPrompt(user.email);
      if (error) {
        setStatus(error, true);
      }
      return;
    }

    verifyEmailBanner.hidden = true;

    if (error || !profile?.role) {
      approvalBanner.hidden = true;
      sessionBanner.hidden = false;
      authPortal.hidden = false;
      sessionSummary.textContent = error
        ? `Signed in as ${user.email}, but profile setup failed: ${error}`
        : `Signed in as ${user.email}, but no role profile was found.`;
      sessionDashboardLink.hidden = true;
      return;
    }

    if (profile.role === "student" && approvalStatus !== "approved") {
      showApprovalPrompt(user.email, approvalStatus);
      return;
    }

    approvalBanner.hidden = true;
    sessionBanner.hidden = false;
    authPortal.hidden = true;
    sessionDashboardLink.hidden = false;
    sessionSummary.textContent = `Signed in as ${profile.name || user.email} (${profile.role})`;
    sessionDashboardLink.href = AuthService.getDashboardForRole(profile.role);
  });
});
