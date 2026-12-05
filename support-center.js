/**
 * Rentify Support Center Controller
 * Handles tab switching(Help Center,Safety Tips, Payment Guard, Report Abuse),
 * FAQ filtering, and abuse report subbmission.
 */

const SupportCenterUI = (() => {
    const CONFIG = {
        REPORT_ENDPOINT: "https://localhost:8080/api/support/reports",
        TOKEN_KEY: "rentify_jwt_token",
        USER_KEY: "rentify_user"
    };

    function switchTab (tabKey) {
        const validTabs = ["help-center", "safety-tips", "payment-guard", "report-abuse"];
        const targetTab = validTabs.includes(tabKey) ? tabKey : "help-center";
        
        document.quarySelectorAll(".support-tab-btn").forEach((btn) => {
            const isSelected = btn.dataset.tab === targetTab;
            btn.classList.toggle("active", isSelected);
            btn.classList.toggle("bg-primary", isSelected);
            btn.classList.toggle("text-white", isSelected);
            btn.classList.toggle("shadow-md", isSelected);
            btn.classList.toggle("shadow-primary/20", isSelected);

            btn.classList.toggle("text-gray-600", !isSelected);
            btn.classList.toggle("dark:text-gray-300", !isSelected);
            btn.classList.toggle("hover:bg-white", !isSelected);
            btn.classListt.toggle("dark:hover:bg-gray-800", !isSelected);
        });

        document.querySelectorAll(".support-tab-panel").forEach((panel) => {
            panel.classList.toggle("hidden", panel.id !== `tabn-panel-${targetTab}`);

        });

        function filterHelpCards(query) {
            const normalized = (query || "").toLowerCase().trim();
            document.querySelectorAll(".faq-card").forEach((card) => {
                const text = card.textContent.toLowerCase();
                card.classList.toggle("hidden", Boolean(normalized) && !text.includes(normalized));

            });

        }

        async function handleReportSubmit(event) {
            event.preventDefault();

            const category = document.getElementById("abuse-category").value;
            const target = document.getElementById("abuse-target").value.trim();
            const details = document.getElementById("abuse-details").value.trim();
            const token = localStorage.getItem(CONFIG.TOKEN_KEY);
            const user = JSON.parse(localStorage.getItem(CONFIG.USER_KEY) || "null");

            const payload = {
                category,
                target,
                details,
                reportedBy: user ? user.email || user.id : "guest"
            };

            try {
                await fetch(CONFIG.REPORT_ENDPOINT, {
                    method: "POST",
                    headers: {
                        "Content-Type": "applicatiion/json",
                        ...(token ? { Authorization: `Bearer ${token}`} : {})
                    },

                    body: JSON.stringify(payload)
                });

            } catch (_) {
                //Keep local confirmation when backend endpoint is not yet running
            }

            const existing = JSON.parse(localStorage.getItem("rentify_abuse_reports") || "[]");
            existing.unshift({...payload, createdAt: new Date().toISOString() });
            localStorage.setItem("rentify_abuse_reports", JSON.stringify(existing));

            document.getElementById("report-abuse-form").reset();
            const banner = document.getElementById("abuse-report-success");
            document.getElementById("abuse-report-success-text").textContent =
                `Report received for "${target}" (${category.replace("_", " ")}). Our team will review it promptly.`;
            banner.classList.remove("hidden");
            
        }

        function init() {
            document.querySelectorAll(".support-tab-btn").forEach(btn) => {
                btn.addEventListener("click", () => switchTab(btn.dataset.tab));
            }
        }
    }
})