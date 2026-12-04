/**
 * Rentify Unified API & WebSocket Client
 * Connects the Rentify frontend pages to the Spring Boot backend (http://localhost:8080).
 */
(function () {
    const API_ORIGIN = (window.RENTIFY_API_ORIGIN || "http://localhost:8080").replace(/\/$/, "");
    const API_BASE = `${API_ORIGIN}/api`;
    const TOKEN_KEY = "rentify_token";
    const LEGACY_TOKEN_KEY = "rentify_jwt_token";
    const USER_KEY = "rentify_user";

    function getToken() {
        return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY) || null;
    }

    function setToken(token) {
        if (token) {
            localStorage.setItem(TOKEN_KEY, token);
            localStorage.setItem(LEGACY_TOKEN_KEY, token);
        } else {
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(LEGACY_TOKEN_KEY);
        }
    }

    function getStoredUser() {
        const raw = localStorage.getItem(USER_KEY);
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch {
            localStorage.removeItem(USER_KEY);
            return null;
        }
    }

    function setStoredUser(user) {
        if (user) {
            localStorage.setItem(USER_KEY, JSON.stringify(user));
        } else {
            localStorage.removeItem(USER_KEY);
        }
    }

    function resolveUrl(url) {
        if (!url) return "";
        if (/^https?:\/\//i.test(url) || url.startsWith("data:") || url.startsWith("blob:")) {
            return url;
        }
        return url.startsWith("/") ? `${API_ORIGIN}${url}` : `${API_ORIGIN}/${url}`;
    }

    async function apiFetch(path, options = {}) {
        const url = path.startsWith("http") ? path : `${API_BASE}${path.startsWith("/") ? path : "/" + path}`;
        const headers = new Headers(options.headers || {});
        const token = getToken();

        if (token && !headers.has("Authorization")) {
            headers.set("Authorization", `Bearer ${token}`);
        }

        const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
        if (!isFormData && options.body && typeof options.body === "object" && !(options.body instanceof Blob)) {
            if (!headers.has("Content-Type")) {
                headers.set("Content-Type", "application/json");
            }
            options.body = JSON.stringify(options.body);
        }

        const response = await fetch(url, {
            ...options,
            headers,
            credentials: options.credentials || "include"
        });

        const contentType = response.headers.get("content-type") || "";
        let payload = null;
        if (contentType.includes("json")) {
            payload = await response.json().catch(() => null);
        } else {
            const text = await response.text().catch(() => "");
            payload = text || null;
        }

        if (!response.ok) {
            const msg = (payload && typeof payload === "object" && (payload.error || payload.message || payload.detail))
                || (typeof payload === "string" && payload)
                || `Request failed (${response.status})`;
            const err = new Error(msg);
            err.status = response.status;
            err.payload = payload;
            throw err;
        }

        return payload;
    }

    function buildQuery(params = {}) {
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined && v !== null && String(v).trim() !== "") {
                qs.set(k, String(v));
            }
        });
        const str = qs.toString();
        return str ? `?${str}` : "";
    }

    const auth = {
        getToken,
        setToken,
        getUser: getStoredUser,
        setUser: setStoredUser,
        async login(credentials) {
            const data = await apiFetch("/auth/login", { method: "POST", body: credentials });
            const token = data && (data.token || data.accessToken || data.jwt);
            if (token) setToken(token);
            if (data && data.user) setStoredUser(data.user);
            return data;
        },
        async register(details) {
            const data = await apiFetch("/auth/register", { method: "POST", body: details });
            const token = data && (data.token || data.accessToken || data.jwt);
            if (token) setToken(token);
            if (data && data.user) setStoredUser(data.user);
            return data;
        },
        async me() {
            const user = await apiFetch("/auth/me");
            if (user) setStoredUser(user);
            return user;
        },
        logout() {
            setToken(null);
            setStoredUser(null);
        }
    };

    const users = {
        getById: (id) => apiFetch(`/users/${encodeURIComponent(id)}`),
        async updateMe(data) {
            const updated = await apiFetch("/users/me", { method: "PATCH", body: data });
            if (updated) setStoredUser(updated);
            return updated;
        },
        updatePassword: (currentPassword, newPassword) =>
            apiFetch("/users/me/password", { method: "PATCH", body: { currentPassword, newPassword } }),
        getFavorites: () => apiFetch("/users/me/favorites"),
        addFavorite: (propertyId) => apiFetch(`/users/me/favorites/${encodeURIComponent(propertyId)}`, { method: "PUT" }),
        removeFavorite: (propertyId) => apiFetch(`/users/me/favorites/${encodeURIComponent(propertyId)}`, { method: "DELETE" })
    };

    const properties = {
        getPublic: (filters = {}) => apiFetch(`/properties/public${buildQuery(filters)}`),
        getAll: (filters = {}) => apiFetch(`/properties${buildQuery(filters)}`),
        getById: (id) => apiFetch(`/properties/${encodeURIComponent(id)}`),
        getMine: () => apiFetch("/properties/mine"),
        create: (data) => apiFetch("/properties", { method: "POST", body: data }),
        toggleAvailability: (id, availability) =>
            apiFetch(`/properties/${encodeURIComponent(id)}/availability`, {
                method: "PATCH",
                body: availability ? { availability } : {}
            }),
        uploadImage(file) {
            const formData = new FormData();
            formData.append("file", file);
            return apiFetch("/properties/upload-image", { method: "POST", body: formData });
        },
        promote: (id, days) => apiFetch(`/properties/${encodeURIComponent(id)}/promote`, { method: "POST", body: { days } }),
        getReviews: (id) => apiFetch(`/properties/${encodeURIComponent(id)}/reviews`),
        addReview: (id, rating, comment) =>
            apiFetch(`/properties/${encodeURIComponent(id)}/reviews`, { method: "POST", body: { rating, comment } })
    };

    const viewings = {
        schedule: (payload) => apiFetch("/viewings/schedule", { method: "POST", body: payload }),
        getMyRequests: (scope) => apiFetch(`/viewings/my-requests${buildQuery({ scope })}`),
        getById: (id) => apiFetch(`/viewings/${encodeURIComponent(id)}`),
        respond: (id, status, comment = "") =>
            apiFetch(`/viewings/${encodeURIComponent(id)}/respond`, { method: "POST", body: { status, comment } })
    };

    const payments = {
        initiateMpesa: (payload) => apiFetch("/payments/pay", { method: "POST", body: payload }),
        getStatus: (reference) => apiFetch(`/payments/status/${encodeURIComponent(reference)}`)
    };

    const verification = {
        uploadId({ frontFile, backFile, idNumber, documentType = "NATIONAL_ID_FRONT" }) {
            const fd = new FormData();
            fd.append("frontFile", frontFile);
            if (backFile) fd.append("backFile", backFile);
            if (idNumber) fd.append("idNumber", idNumber);
            if (documentType) fd.append("documentType", documentType);
            return apiFetch("/verification/identity/upload-id", { method: "POST", body: fd });
        },
        biometricCheck(selfieFile) {
            const fd = new FormData();
            fd.append("selfieFile", selfieFile);
            return apiFetch("/verification/identity/biometric-check", { method: "POST", body: fd });
        },
        getIdentityStatus: () => apiFetch("/verification/identity/status"),
        submitPropertyOwnership({ propertyId, ownershipType = "INDIVIDUAL", titleDeed, corporateDoc, authorizationLetter, notes }) {
            const fd = new FormData();
            fd.append("propertyId", String(propertyId));
            fd.append("ownershipType", ownershipType);
            fd.append("titleDeed", titleDeed);
            if (corporateDoc) fd.append("corporateDoc", corporateDoc);
            if (authorizationLetter) fd.append("authorizationLetter", authorizationLetter);
            if (notes) fd.append("notes", notes);
            return apiFetch("/verification/property/submit", { method: "POST", body: fd });
        },
        getPropertyStatus: (propertyId) => apiFetch(`/verification/property/status/${encodeURIComponent(propertyId)}`)
    };

    const chat = {
        getConversations: () => apiFetch("/chat/conversations"),
        getMessages: (conversationId) => apiFetch(`/chat/conversations/${encodeURIComponent(conversationId)}/messages`),
        sendMessage: (recipientId, content, messageType = "CHAT", mediaUrl = null, viewingRequestId = null) =>
            apiFetch("/chat/messages", {
                method: "POST",
                body: { recipientId, content, messageType, mediaUrl, viewingRequestId }
            }),
        uploadAttachment(file) {
            const fd = new FormData();
            fd.append("file", file);
            return apiFetch("/chat/messages/upload", { method: "POST", body: fd });
        },
        markRead: (conversationId) => apiFetch(`/chat/conversations/${encodeURIComponent(conversationId)}/read`, { method: "POST" }),
        getIceServers: () => apiFetch("/chat/webrtc/ice-servers"),
        getSockJsUrl() {
            const token = getToken();
            return token ? `${API_ORIGIN}/ws-sockjs?token=${encodeURIComponent(token)}` : `${API_ORIGIN}/ws-sockjs`;
        }
    };

    const admin = {
        getMetrics: () => apiFetch("/admin/metrics"),
        getVerifications: (role = "all", search = "") => apiFetch(`/admin/verifications${buildQuery({ role, search })}`),
        getVerificationDossier: (id) => apiFetch(`/admin/verifications/${encodeURIComponent(id)}`),
        actOnVerification: (id, action, remarks = "", requestedDocs = "") =>
            apiFetch(`/admin/verifications/${encodeURIComponent(id)}/action`, {
                method: "POST",
                body: { action, remarks, requestedDocs }
            }),
        getIdentityVerifications: () => apiFetch("/admin/identity-verifications"),
        actOnIdentityVerification: (id, action, remarks = "") =>
            apiFetch(`/admin/identity-verifications/${encodeURIComponent(id)}/action`, {
                method: "POST",
                body: { action, remarks }
            }),
        getUsers: (q = "", role = "all") => apiFetch(`/admin/users${buildQuery({ q, role })}`),
        updateUser: (id, payload) => apiFetch(`/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }),
        toggleUserBadge: (id, verified) =>
            apiFetch(`/admin/users/${encodeURIComponent(id)}/badge`, {
                method: "POST",
                body: verified !== undefined ? { verified } : {}
            }),
        getAuditLogs: () => apiFetch("/admin/audit-logs")
    };

    window.RentifyAPI = {
        API_ORIGIN,
        API_BASE,
        apiFetch,
        resolveUrl,
        auth,
        users,
        properties,
        viewings,
        payments,
        verification,
        chat,
        admin,
        // Convenience aliases
        getCurrentUser: () => auth.me(),
        getUserById: (id) => users.getById(id),
        sendChatMessage: (...args) => chat.sendMessage(...args),
        uploadChatAttachment: (file) => chat.uploadAttachment(file)
    };
})();
