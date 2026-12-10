import axios from "axios";

const getApiBaseUrl = () => {
    if (process.env.REACT_APP_API_URL) {
        return process.env.REACT_APP_API_URL.replace(/\/?$/, '/');
    }
    const { protocol, hostname, port, origin } = window.location;
    // During CRA dev server (port 3000), route API calls to Django backend port 8000
    if (port === '3000') {
        const backendPort = process.env.REACT_APP_BACKEND_PORT || '8000';
        return `${protocol}//${hostname}:${backendPort}/api/`;
    }
    // Single-origin production / HTTPS tunnel / Daphne-served build
    return `${origin}/api/`;
};

export const getWsUrl = (path = '/ws/updates/') => {
    if (process.env.REACT_APP_WS_URL) {
        return process.env.REACT_APP_WS_URL;
    }
    if (process.env.REACT_APP_API_URL) {
        try {
            const parsed = new URL(process.env.REACT_APP_API_URL);
            const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
            return `${wsProto}//${parsed.host}${path}`;
        } catch (e) {
            // Fall through to window.location
        }
    }
    const { protocol, hostname, port, host } = window.location;
    const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
    if (port === '3000') {
        const backendPort = process.env.REACT_APP_BACKEND_PORT || '8000';
        return `${wsProto}//${hostname}:${backendPort}${path}`;
    }
    return `${wsProto}//${host}${path}`;
};

const API_BASE_URL = getApiBaseUrl();

const api = axios.create({
    baseURL: API_BASE_URL,
});

// Add token to requests
api.interceptors.request.use((config) => {
    const token = localStorage.getItem("access_token");
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Add response interceptor to handle 401 errors with automatic token refresh
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
    failedQueue.forEach((prom) => {
        if (error) {
            prom.reject(error);
        } else {
            prom.resolve(token);
        }
    });
    failedQueue = [];
};

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        if (
            error.response &&
            error.response.status === 401 &&
            originalRequest &&
            !originalRequest._retry &&
            !originalRequest.url?.includes("auth/login/") &&
            !originalRequest.url?.includes("auth/refresh/")
        ) {
            const refreshToken = localStorage.getItem("refresh_token");
            if (refreshToken) {
                if (isRefreshing) {
                    return new Promise((resolve, reject) => {
                        failedQueue.push({ resolve, reject });
                    })
                        .then((token) => {
                            originalRequest.headers.Authorization = `Bearer ${token}`;
                            return api(originalRequest);
                        })
                        .catch((err) => Promise.reject(err));
                }

                originalRequest._retry = true;
                isRefreshing = true;

                try {
                    const res = await axios.post(`${API_BASE_URL}auth/refresh/`, {
                        refresh: refreshToken,
                    });
                    const newAccess = res.data.access;
                    localStorage.setItem("access_token", newAccess);
                    api.defaults.headers.common.Authorization = `Bearer ${newAccess}`;
                    processQueue(null, newAccess);
                    originalRequest.headers.Authorization = `Bearer ${newAccess}`;
                    return api(originalRequest);
                } catch (refreshError) {
                    processQueue(refreshError, null);
                    localStorage.removeItem("access_token");
                    localStorage.removeItem("refresh_token");
                    if (!window.location.pathname.includes("/login")) {
                        window.location.href = "/login?expired=true";
                    }
                    return Promise.reject(refreshError);
                } finally {
                    isRefreshing = false;
                }
            } else {
                localStorage.removeItem("access_token");
                if (!window.location.pathname.includes("/login")) {
                    window.location.href = "/login?expired=true";
                }
            }
        }
        return Promise.reject(error);
    }
);

export const authApi = {
    login: (credentials) => api.post("auth/login/", credentials),
    register: (userData) => api.post("auth/register/", userData),
    refresh: () => api.post("auth/refresh/", { refresh: localStorage.getItem("refresh_token") }),
    getMe: () => api.get("users/me/"),
    updateMe: (data) => api.patch("users/me/", data),
    changePassword: (data) => api.post("users/change_password/", data),
};

export const userApi = {
    getAll: () => api.get("users/"),
    create: (data) => api.post("users/", data),
    update: (id, data) => api.patch(`users/${id}/`, data),
    revealPassword: (id, passcode) => api.post(`users/${id}/reveal_password/`, { passcode }),
    getPasscodeStatus: () => api.get("users/passcode_status/"),
    updatePasscode: (data) => api.post("users/update_passcode/", data),
};

export const getUserRole = () => {
    const token = localStorage.getItem("access_token");
    if (!token) return null;
    try {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        return JSON.parse(jsonPayload).role;
    } catch (e) {
        return null;
    }
};

export const getRoleHomePath = (role) => {
    switch (role) {
        case 'admin':
            return '/dashboard';
        case 'staff':
            return '/data-entry';
        case 'retailer':
            return '/my-stall';
        case 'supplier':
            return '/my-stall';
        default:
            return '/dashboard';
    }
};

export const fishApi = {
    getAll: () => api.get("fish/"),
    getOne: (id) => api.get(`fish/${id}/`),
    create: (data) => api.post("fish/", data, { headers: { "Content-Type": "multipart/form-data" } }),
    update: (id, data) => api.put(`fish/${id}/`, data, { headers: { "Content-Type": "multipart/form-data" } }),
    delete: (id) => api.delete(`fish/${id}/`),
    getForecast: (id) => api.get(`forecast/${id}/`),
};

export const retailerApi = {
    getAll: () => api.get("retailers/"),
    getMe: () => api.get("retailers/me/"),
    updateMe: (data) => api.patch("retailers/me/", data),
    create: (data) => api.post("retailers/", data),
    update: (id, data) => api.put(`retailers/${id}/`, data),
    delete: (id) => api.delete(`retailers/${id}/`),
};

export const priceApi = {
    getAll: () => api.get("fish-prices/"),
    getMine: () => api.get("fish-prices/?mine=true"),
    getByRetailer: (retailerId) => api.get(`fish-prices/?retailer=${retailerId}&all_dates=true`),
    create: (data) => api.post("fish-prices/", data),
    update: (id, data) => api.put(`fish-prices/${id}/`, data),
    delete: (id) => api.delete(`fish-prices/${id}/`),
};

export const supplyApi = {
    getAll: () => api.get("supply-sources/"),
    getOne: (id) => api.get(`supply-sources/${id}/`),
    getMe: () => api.get("supply-sources/me/"),
    updateMe: (data) => api.patch("supply-sources/me/", data),
    create: (data) => api.post("supply-sources/", data),
    update: (id, data) => api.patch(`supply-sources/${id}/`, data),
    updateLocation: (id, data) => api.post(`supply-sources/${id}/update_location/`, data),
    stopLocation: (id) => api.post(`supply-sources/${id}/update_location/`, { action: 'stop', is_live: false }),
    getLiveSessions: () => api.get("supply-sources/live_sessions/"),
    delete: (id) => api.delete(`supply-sources/${id}/`),
};

export const deliveryApi = {
    getAll: (params = {}) => api.get("deliveries/", { params }),
    getDailySummary: (params = {}) => api.get("deliveries/daily-summary/", { params }),
    create: (data) => api.post("deliveries/", data),
    update: (id, data) => api.patch(`deliveries/${id}/`, data),
    delete: (id) => api.delete(`deliveries/${id}/`),
    downloadReport: (params = {}) => api.get("supply-report/", { params, responseType: "blob" }),
};

export const appointmentSlotApi = {
    getAll: () => api.get("appointment-slots/?upcoming=true"),
    getAvailable: () => api.get("appointment-slots/available/"),
    create: (data) => api.post("appointment-slots/", data),
    update: (id, data) => api.patch(`appointment-slots/${id}/`, data),
    toggle: (id) => api.post(`appointment-slots/${id}/toggle/`),
    openNextWeekdays: (data) => api.post("appointment-slots/open_next_weekdays/", data),
    delete: (id) => api.delete(`appointment-slots/${id}/`),
};

export const applicationInstructionsApi = {
    get: () => api.get("application-instructions/"),
    update: (data) => api.patch("application-instructions/", data),
    reset: () => api.patch("application-instructions/", { reset: true }),
};

export default api;

