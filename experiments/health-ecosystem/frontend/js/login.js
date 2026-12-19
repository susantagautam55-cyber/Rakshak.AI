import { apiRequest } from "./api.js";

const ROLE_PAGES = {
  patient: "patient.html",
  doctor: "doctor.html",
  hospital: "hospital.html",
  pharmacy: "pharmacy.html"
};

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  const notice = document.getElementById("loginNotice");

  notice.style.color = "#5a6978";
  notice.textContent = "Signing in...";

  try {
    const user = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });

    if (!Object.hasOwn(ROLE_PAGES, user.role)) {
      throw new Error("Unsupported account role.");
    }
    window.location.href = ROLE_PAGES[user.role];
  } catch (err) {
    notice.style.color = "#b3261e";
    notice.textContent = err.message || "Sign in failed.";
  }
});