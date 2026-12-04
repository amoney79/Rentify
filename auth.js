(function () {
    const API_BASE_URL = 'http://localhost:8080/api/auth';
    const USER_STORAGE_KEY = 'rentify_user';
    const TOKEN_STORAGE_KEY = 'rentify_token';

    function getResponseMessage(payload, fallback) {
        return payload && (payload.message || payload.error || payload.detail) || fallback;
    }

    async function readResponse(response) {
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('json')) return null;
        return response.json();
    }

    function getUserFromPayload(payload) {
        if (!payload || typeof payload !== 'object') return null;
        if (payload.user && typeof payload.user === 'object') return payload.user;
        if (payload.data && typeof payload.data === 'object') {
            if (payload.data.user && typeof payload.data.user === 'object') return payload.data.user;
            return payload.data;
        }
        return payload.fullName || payload.name || payload.email ? payload : null;
    }

    function getCurrentUser() {
        const serializedUser = localStorage.getItem(USER_STORAGE_KEY);
        if (!serializedUser) return null;

        try {
            return JSON.parse(serializedUser);
        } catch {
            localStorage.removeItem(USER_STORAGE_KEY);
            return null;
        }
    }

    function saveSession(payload, user) {
        const data = payload && payload.data && typeof payload.data === 'object' ? payload.data : payload;
        const token = data && (data.token || data.accessToken || data.jwt);
        const currentUser = user || getUserFromPayload(payload);

        if (payload) {
            if (token) {
                localStorage.setItem(TOKEN_STORAGE_KEY, token);
                localStorage.setItem('rentify_jwt_token', token);
            } else {
                localStorage.removeItem(TOKEN_STORAGE_KEY);
                localStorage.removeItem('rentify_jwt_token');
            }
        }

        if (currentUser) localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(currentUser));
        return currentUser;
    }

    async function fetchCurrentUser() {
        const token = localStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem('rentify_jwt_token');
        const response = await fetch(`${API_BASE_URL}/me`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            credentials: 'include'
        });
        const payload = await readResponse(response);

        if (!response.ok) {
            const error = new Error(getResponseMessage(payload, 'Unable to load your profile. Please sign in again.'));
            error.status = response.status;
            throw error;
        }

        const user = getUserFromPayload(payload);
        if (!user) throw new Error('The server did not return user information.');

        saveSession(null, user);
        return user;
    }

    async function authenticate(endpoint, credentials) {
        const response = await fetch(`${API_BASE_URL}/${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(credentials)
        });
        const payload = await readResponse(response);

        if (!response.ok) {
            throw new Error(getResponseMessage(payload, 'Unable to sign in. Please check your details and try again.'));
        }

        let user = saveSession(payload);
        if (!user) user = await fetchCurrentUser();
        return user;
    }

    window.RentifyAuth = {
        getCurrentUser,
        fetchCurrentUser,
        signIn: (credentials) => authenticate('login', credentials),
        signUp: (credentials) => authenticate('register', credentials),
        signOut: () => {
            localStorage.removeItem(USER_STORAGE_KEY);
            localStorage.removeItem(TOKEN_STORAGE_KEY);
            localStorage.removeItem('rentify_jwt_token');
        }
    };
})();
