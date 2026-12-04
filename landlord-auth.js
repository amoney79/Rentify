/**
 * Rentify Landlord & Agent Onboarding / Login Controller
 * Routes verified landlords/agents to the Landlord Portal (landlord.html),
 * and routes new or unverified accounts to ID Upload & Face Verification (upload.html).
 */
const LandlordAuthUI = (() => {
    const CONFIG = {
        API_BASE: (window.RENTIFY_API_ORIGIN || "http://localhost:8080").replace(/\/$/, "") + "/api/auth",
        TOKEN_KEY: "rentify_token",
        LEGACY_TOKEN_KEY: "rentify_jwt_token",
        USER_KEY: "rentify_user",
        LANDLORD_DASHBOARD_PAGE: "landlord.html",
        ID_VERIFICATION_PAGE: "upload.html"
    };

    function showAlert(type, message, showVerificationLink = false) {
        const alertBox = document.getElementById("auth-alert");
        const iconEl = document.getElementById("auth-alert-icon");
        const textEl = document.getElementById("auth-alert-text");
        const linkEl = document.getElementById("auth-alert-link");

        alertBox.classList.remove("hidden", "bg-red-500/10", "text-red-600", "bg-amber-500/10", "text-amber-600", "bg-green-500/10", "text-green-600");

        if (type === "error") {
            alertBox.classList.add("bg-red-500/10", "text-red-600");
            iconEl.textContent = "error";
        } else if (type === "warning") {
            alertBox.classList.add("bg-amber-500/10", "text-amber-600");
            iconEl.textContent = "warning";
        } else {
            alertBox.classList.add("bg-green-500/10", "text-green-600");
            iconEl.textContent = "check_circle";
        }

        textEl.textContent = message;
        if (showVerificationLink) {
            linkEl.classList.remove("hidden");
        } else {
            linkEl.classList.add("hidden");
        }
    }

    function hideAlert() {
        document.getElementById("auth-alert")?.classList.add("hidden");
    }

    function switchTab(mode) {
        hideAlert();
        const loginTab = document.getElementById("tab-login");
        const registerTab = document.getElementById("tab-register");
        const loginForm = document.getElementById("landlord-login-form");
        const registerForm = document.getElementById("landlord-register-form");

        const activeClasses = ["bg-white", "dark:bg-gray-800", "text-primary", "shadow-sm", "font-extrabold"];
        const inactiveClasses = ["text-gray-500", "hover:text-gray-900", "dark:hover:text-white", "font-bold"];

        if (mode === "login") {
            loginTab.classList.add(...activeClasses);
            loginTab.classList.remove(...inactiveClasses);
            registerTab.classList.remove(...activeClasses);
            registerTab.classList.add(...inactiveClasses);

            loginForm.classList.remove("hidden");
            registerForm.classList.add("hidden");
        } else {
            registerTab.classList.add(...activeClasses);
            registerTab.classList.remove(...inactiveClasses);
            loginTab.classList.remove(...activeClasses);
            loginTab.classList.add(...inactiveClasses);

            registerForm.classList.remove("hidden");
            loginForm.classList.add("hidden");
        }
    }

    function persistSession(data) {
        const token = data && (data.token || data.accessToken || data.jwt);
        if (token) {
            localStorage.setItem(CONFIG.TOKEN_KEY, token);
            localStorage.setItem(CONFIG.LEGACY_TOKEN_KEY, token);
        }
        if (data && data.user) {
            localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(data.user));
        }
    }

    function isPartnerRole(role) {
        const normalized = String(role || "").toUpperCase();
        return normalized.includes("LANDLORD") || normalized.includes("AGENT") || normalized.includes("ADMIN");
    }

    function isIdentityVerified(user) {
        return Boolean(user && (user.verified === true || user.identityStatus === "VERIFIED_IDENTITY"));
    }

    // Handle Existing Landlord/Agent Login
    async function handleLogin(event) {
        event.preventDefault();
        hideAlert();

        const email = document.getElementById("login-email").value.trim().toLowerCase();
        const password = document.getElementById("login-password").value;
        const btn = document.getElementById("login-submit-btn");
        btn.disabled = true;

        try {
            const response = await fetch(`${CONFIG.API_BASE}/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ email, password })
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || data.message || "Invalid email or password.");
            }

            persistSession(data);
            const user = data.user || {};

            if (isIdentityVerified(user) && isPartnerRole(user.role)) {
                showAlert("success", `Welcome back, ${user.fullName || user.email}! Redirecting to your Landlord Portal...`);
                setTimeout(() => { window.location.href = CONFIG.LANDLORD_DASHBOARD_PAGE; }, 600);
            } else if (!isPartnerRole(user.role)) {
                showAlert("warning", "This account is registered as a Tenant. Redirecting to your profile...", false);
                setTimeout(() => { window.location.href = "profile.html"; }, 1000);
            } else {
                showAlert("warning", "Your account requires ID & face verification before accessing the Landlord Portal.", true);
                setTimeout(() => { window.location.href = CONFIG.ID_VERIFICATION_PAGE; }, 1200);
            }
        } catch (err) {
            showAlert("error", err.message || "Unable to connect to Rentify backend. Ensure the server is running on port 8080.");
            btn.disabled = false;
        }
    }

    // Handle New Landlord/Agent Account Creation -> Redirect to ID & Face Verification
    async function handleRegister(event) {
        event.preventDefault();
        hideAlert();

        const fullName = document.getElementById("reg-name").value.trim();
        const phone = document.getElementById("reg-phone").value.trim();
        const email = document.getElementById("reg-email").value.trim().toLowerCase();
        const password = document.getElementById("reg-password").value;
        const role = document.querySelector('input[name="partner-role"]:checked').value;

        const btn = document.getElementById("register-submit-btn");
        btn.disabled = true;

        try {
            const response = await fetch(`${CONFIG.API_BASE}/register`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ fullName, phone, email, password, role })
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || data.message || "Registration failed. Please check your details.");
            }

            persistSession(data);
            showAlert("success", "Account created! Proceeding to ID upload & face verification...");
            setTimeout(() => {
                window.location.href = CONFIG.ID_VERIFICATION_PAGE;
            }, 800);
        } catch (err) {
            showAlert("error", err.message || "Unable to connect to Rentify backend.");
            btn.disabled = false;
        }
    }

    function init() {
        const params = new URLSearchParams(window.location.search);
        if (params.get("mode") === "register") {
            switchTab("register");
        }

        document.getElementById("landlord-login-form")?.addEventListener("submit", handleLogin);
        document.getElementById("landlord-register-form")?.addEventListener("submit", handleRegister);
    }

    document.addEventListener("DOMContentLoaded", init);

    return { switchTab };
})();
