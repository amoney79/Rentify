/**
 * Rentify Landlord & Agent Onboarding / Login Controller
 * Routes verified landlords/agents to the Landlord Dashboard,
 * and routes new or unverified accounts to ID Upload & Face Verification (upload.html).
 */
const LandlordAuthUI = (() => {
    const CONFIG = {
        API_BASE: "http://localhost:8080/api/auth",
        TOKEN_KEY: "rentify_jwt_token",
        USER_KEY: "rentify_user",
        REGISTRY_KEY: "rentify_partner_accounts",
        LANDLORD_DASHBOARD_PAGE: "dashboard.html", // Change to "profile.html" if your landlord page uses that filename
        ID_VERIFICATION_PAGE: "upload.html"
    };

    // Pre-seeded verified landlord account for immediate testing
    const DEFAULT_PARTNERS = [
        {
            id: "user_james_01",
            name: "James Mwangi",
            email: "james.mwangi@rentify.co.ke",
            password: "password123",
            role: "LANDLORD",
            verified: true
        }
    ];

    function getPartnerRegistry() {
        const stored = localStorage.getItem(CONFIG.REGISTRY_KEY);
        if (!stored) {
            localStorage.setItem(CONFIG.REGISTRY_KEY, JSON.stringify(DEFAULT_PARTNERS));
            return DEFAULT_PARTNERS;
        }
        return JSON.parse(stored);
    }

    function savePartnerRegistry(list) {
        localStorage.setItem(CONFIG.REGISTRY_KEY, JSON.stringify(list));
    }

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
        document.getElementById("auth-alert").classList.add("hidden");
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

    // Handle Existing Landlord/Agent Login
    async function handleLogin(event) {
        event.preventDefault();
        hideAlert();

        const email = document.getElementById("login-email").value.trim().toLowerCase();
        const password = document.getElementById("login-password").value;
        const btn = document.getElementById("login-submit-btn");
        btn.disabled = true;

        try {
            // 1. Attempt Spring Boot Backend Authentication
            const response = await fetch(`${CONFIG.API_BASE}/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password })
            });

            if (response.ok) {
                const data = await response.json();
                localStorage.setItem(CONFIG.TOKEN_KEY, data.token);
                localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(data.user));

                if (data.user.verified && (data.user.role === "LANDLORD" || data.user.role === "AGENT")) {
                    window.location.href = CONFIG.LANDLORD_DASHBOARD_PAGE;
                } else {
                    showAlert("warning", "Your account requires ID & face verification before accessing the Landlord Portal.", true);
                    setTimeout(() => { window.location.href = CONFIG.ID_VERIFICATION_PAGE; }, 1200);
                }
                return;
            }
            throw new Error("Fallback to local registry");
        } catch (_) {
            // 2. Local Registry Fallback
            const partners = getPartnerRegistry();
            const matched = partners.find(p => p.email.toLowerCase() === email);

            if (!matched) {
                showAlert("error", "No landlord/agent account found with this email. Switch to 'Create Account' to register.");
                btn.disabled = false;
                return;
            }

            if (matched.password !== password) {
                showAlert("error", "Incorrect password. Please try again.");
                btn.disabled = false;
                return;
            }

            localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(matched));

            if (matched.verified) {
                showAlert("success", `Welcome back, ${matched.name}! Redirecting to your Landlord Portal...`);
                setTimeout(() => {
                    window.location.href = CONFIG.LANDLORD_DASHBOARD_PAGE;
                }, 700);
            } else {
                showAlert("warning", "Your ID and face verification is incomplete. Redirecting to verification...", true);
                setTimeout(() => {
                    window.location.href = CONFIG.ID_VERIFICATION_PAGE;
                }, 1100);
            }
        }
    }

    // Handle New Landlord/Agent Account Creation -> Redirect to ID & Face Verification
    async function handleRegister(event) {
        event.preventDefault();
        hideAlert();

        const name = document.getElementById("reg-name").value.trim();
        const phone = document.getElementById("reg-phone").value.trim();
        const email = document.getElementById("reg-email").value.trim().toLowerCase();
        const password = document.getElementById("reg-password").value;
        const role = document.querySelector('input[name="partner-role"]:checked').value;

        const btn = document.getElementById("register-submit-btn");
        btn.disabled = true;

        const newPartner = {
            id: "user_" + Date.now(),
            name,
            phone,
            email,
            password,
            role,
            verified: false
        };

        try {
            // 1. Attempt Spring Boot Registration
            const response = await fetch(`${CONFIG.API_BASE}/register`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newPartner)
            });

            if (response.ok) {
                const data = await response.json();
                localStorage.setItem(CONFIG.TOKEN_KEY, data.token);
                localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(data.user));
                window.location.href = CONFIG.ID_VERIFICATION_PAGE;
                return;
            }
            throw new Error("Fallback to local storage");
        } catch (_) {
            // 2. Local Registry Fallback
            const partners = getPartnerRegistry();
            if (partners.some(p => p.email.toLowerCase() === email)) {
                showAlert("warning", "An account with this email already exists. Please sign in instead.");
                btn.disabled = false;
                return;
            }

            partners.push(newPartner);
            savePartnerRegistry(partners);
            localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(newPartner));

            showAlert("success", "Account created! Proceeding to ID upload & face verification...");
            setTimeout(() => {
                window.location.href = CONFIG.ID_VERIFICATION_PAGE;
            }, 800);
        }
    }

    function init() {
        // Support ?mode=register in URL to open directly on Create Account
        const params = new URLSearchParams(window.location.search);
        if (params.get("mode") === "register") {
            switchTab("register");
        }

        document.getElementById("landlord-login-form").addEventListener("submit", handleLogin);
        document.getElementById("landlord-register-form").addEventListener("submit", handleRegister);
    }

    document.addEventListener("DOMContentLoaded", init);

    return { switchTab };
})
();