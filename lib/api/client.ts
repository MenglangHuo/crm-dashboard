// ============================================================
// Axios API client with unified response unwrapping & token refresh.
// Success responses resolve to `.data` directly; error
// responses throw ApiError carrying `.message` and `.error`.
// When accessToken expires, calls /api/auth/refresh-token to
// get a new accessToken. If refreshToken is also expired,
// clears session and redirects to the login/sign-in page.
// ============================================================

import { refreshAuthCookies } from "@/app/actions/auth";
import { env } from "@/lib/config/env";
import type { ApiResponse } from "@/lib/types";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

export class ApiError extends Error {
	code: string;
	status: number;

	constructor(message: string, code: string, status: number) {
		super(message);
		this.name = "ApiError";
		this.code = code;
		this.status = status;
	}
}

function getBaseUrl(): string {
	if (typeof window !== "undefined") {
		// In the browser, use relative path (/api/v1) by default so requests are same-origin.
		// Next.js rewrites and route handlers proxy them to the backend server without browser CORS or mixed-content errors.
		if (env.isDirectApi) {
			return `${env.apiBackendUrl}${env.apiBaseUrl}`;
		}
		return env.apiBaseUrl;
	}

	// On the server side (SSR / Node.js runtime), absolute URL is required
	return `${env.apiBackendUrl}${env.apiBaseUrl}`;
}

const constructedBaseUrl = getBaseUrl();

type RetryableRequestConfig = InternalAxiosRequestConfig & {
	_retry?: boolean;
};

let refreshPromise: Promise<boolean> | null = null;
const AUTH_CHANNEL_NAME = "crm_auth_channel";
let authChannel: BroadcastChannel | null = null;

if (typeof window !== "undefined") {
	if (typeof BroadcastChannel !== "undefined") {
		authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
		authChannel.onmessage = (event) => {
			if (event.data?.type === "SESSION_CLEARED") {
				clearClientSession({ broadcast: false });
				const path = window.location.pathname;
				if (!path.startsWith("/sign-in")) {
					window.location.assign("/sign-in");
				}
			}
		};
	}
	window.addEventListener("storage", (event) => {
		if (event.key === "crm_access_token" && event.newValue === null) {
			const path = window.location.pathname;
			if (!path.startsWith("/sign-in")) {
				window.location.assign("/sign-in");
			}
		}
	});
}

function readCookie(name: string): string | null {
	if (typeof window === "undefined") return null;
	const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const match = document.cookie.match(
		new RegExp(`(?:^|; )${escapedName}=([^;]*)`),
	);
	return match ? decodeURIComponent(match[1]) : null;
}

function writeCookie(name: string, value: string, maxAgeSeconds = 604800) {
	if (typeof window === "undefined") return;
	const secureAttr = window.location.protocol === "https:" ? "; Secure" : "";
	document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${secureAttr}`;
}

function deleteCookie(name: string) {
	if (typeof window === "undefined") return;
	document.cookie = `${name}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

function readStoredValue(key: string): string | null {
	if (typeof window === "undefined") return null;
	try {
		const local = localStorage.getItem(key);
		if (local && local.trim()) return local;
	} catch {}
	return readCookie(key);
}

function storeRefreshedSession(payload: any, fallbackRefreshToken: string): string | null {
	const newAccessToken = payload?.accessToken || payload?.token || null;
	const newRefreshToken = payload?.refreshToken || fallbackRefreshToken;
	const newSessionId = payload?.sessionId;
	const companyId = payload?.company?.id;

	if (!newAccessToken) {
		return null;
	}

	writeCookie("crm_access_token", newAccessToken, 604800);
	if (newRefreshToken) {
		writeCookie("crm_refresh_token", newRefreshToken, 2592000);
	}
	if (newSessionId) {
		writeCookie("crm_session_id", String(newSessionId), 2592000);
	}
	if (companyId != null) {
		writeCookie("crm_company_id", String(companyId), 2592000);
	}

	try {
		localStorage.setItem("crm_access_token", newAccessToken);
		if (newRefreshToken) {
			localStorage.setItem("crm_refresh_token", newRefreshToken);
		}
		if (newSessionId) {
			localStorage.setItem("crm_session_id", String(newSessionId));
		}
		if (companyId != null) {
			localStorage.setItem("crm_company_id", String(companyId));
		}
	} catch {}

	return newAccessToken;
}

export function clearClientSession(options: { broadcast?: boolean } = { broadcast: true }) {
	if (typeof window === "undefined") return;
	deleteCookie("crm_access_token");
	deleteCookie("crm_refresh_token");
	deleteCookie("crm_session_id");
	deleteCookie("crm_company_id");
	deleteCookie("crm_is_system_admin");
	deleteCookie("crm_is_complete_setup");
	try {
		localStorage.removeItem("crm_access_token");
		localStorage.removeItem("crm_refresh_token");
		localStorage.removeItem("crm_session_id");
		localStorage.removeItem("crm_company_id");
		localStorage.removeItem("crm_is_system_admin");
		localStorage.removeItem("crm_user_profile");
		localStorage.removeItem("crm_is_complete_setup");
	} catch {}
	if (options.broadcast !== false && authChannel) {
		try {
			authChannel.postMessage({ type: "SESSION_CLEARED" });
		} catch {}
	}
}

async function callSingleRefreshEndpoint(refreshToken: string): Promise<"ok" | "conflict" | "invalid" | "error"> {
	const endpoint = `${constructedBaseUrl}/auth/refresh-token`;
	try {
		const res = await fetch(endpoint, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ refreshToken }),
			credentials: "include",
		});

		if (res.ok) {
			const json = await res.json().catch(() => null);
			const payload = json?.data || json;
			const savedToken = storeRefreshedSession(payload, refreshToken);
			return savedToken ? "ok" : "invalid";
		}

		if (res.status === 409) {
			return "conflict";
		}

		if (res.status === 401 || res.status === 403) {
			return "invalid";
		}

		return "error";
	} catch {
		return "error";
	}
}

/**
 * Executes token refresh via a single canonical endpoint under a cross-tab lock.
 * Returns true if new accessToken was obtained; false if refreshToken is expired or invalid.
 */
async function performRefreshToken(failedAccessToken?: string): Promise<boolean> {
	if (typeof window === "undefined") return false;

	const runUnderLock = async (): Promise<boolean> => {
		const latestAccessToken = readStoredValue("crm_access_token");
		if (
			failedAccessToken &&
			latestAccessToken &&
			latestAccessToken !== failedAccessToken
		) {
			return true;
		}

		const refreshToken = readStoredValue("crm_refresh_token");
		if (!refreshToken || !refreshToken.trim()) {
			clearClientSession();
			return false;
		}

		const outcome = await callSingleRefreshEndpoint(refreshToken);
		if (outcome === "ok") {
			return true;
		}

		if (outcome === "conflict") {
			await new Promise((resolve) => setTimeout(resolve, 150));
			const updatedAccess = readStoredValue("crm_access_token");
			if (updatedAccess && updatedAccess !== failedAccessToken) {
				return true;
			}
			const updatedRefresh = readStoredValue("crm_refresh_token");
			if (updatedRefresh && updatedRefresh !== refreshToken) {
				const retryOutcome = await callSingleRefreshEndpoint(updatedRefresh);
				if (retryOutcome === "ok") {
					return true;
				}
			}
		}

		if (outcome === "invalid") {
			clearClientSession();
			return false;
		}

		// Only fall back to Next.js server action if browser fetch failed due to transport error
		try {
			const success = await refreshAuthCookies();
			if (success) {
				const cookieAccess = readStoredValue("crm_access_token");
				const cookieRefresh = readStoredValue("crm_refresh_token");
				if (cookieAccess) {
					try {
						localStorage.setItem("crm_access_token", cookieAccess);
						if (cookieRefresh) {
							localStorage.setItem("crm_refresh_token", cookieRefresh);
						}
					} catch {}
				}
				return true;
			}
		} catch {}

		clearClientSession();
		return false;
	};

	if (typeof navigator !== "undefined" && navigator.locks?.request) {
		return navigator.locks.request("crm_token_refresh", runUnderLock);
	}
	return runUnderLock();
}

function getRefreshRequest(failedAccessToken?: string): Promise<boolean> {
	if (!refreshPromise) {
		refreshPromise = performRefreshToken(failedAccessToken).finally(() => {
			refreshPromise = null;
		});
	}
	return refreshPromise;
}

export const api = axios.create({
	baseURL: constructedBaseUrl,
	timeout: env.apiTimeout,
	withCredentials: true,
	headers: { "Content-Type": "application/json" },
});

function isPublicAuthEndpoint(url?: string): boolean {
	if (!url) return false;
	return (
		url.includes("/auth/login") ||
		url.includes("/auth/sign-in") ||
		url.includes("/auth/refresh-token") ||
		url.includes("/auth/forgot-password") ||
		url.includes("/auth/verify-reset-otp") ||
		url.includes("/auth/reset-password") ||
		url.includes("/auth/set-new-password") ||
		url.includes("/auth/register-company") ||
		url.includes("/auth/send-registration-otp") ||
		url.includes("/auth/verify-registration-otp")
	);
}

// Attach Authorization header if access token cookie is set, X-Company-Id header, and companyId to request params
api.interceptors.request.use((config) => {
	// If sending FormData, delete Content-Type so browser sets multipart/form-data with proper boundary
	if (typeof FormData !== "undefined" && config.data instanceof FormData) {
		if (typeof config.headers?.delete === "function") {
			config.headers.delete("Content-Type");
			config.headers.delete("content-type");
		} else if (config.headers) {
			delete config.headers["Content-Type"];
			delete config.headers["content-type"];
		}
	}

	if (typeof window !== "undefined") {
		if (!isPublicAuthEndpoint(config.url)) {
			const token = readStoredValue("crm_access_token");
			if (token) {
				config.headers.Authorization = `Bearer ${token}`;
			}
		}
		const locale = readStoredValue("crm_locale") || "en";
		config.headers["Accept-Language"] = locale === "km" ? "km" : "en";
		config.headers["X-Language"] = locale === "km" ? "km" : "en";

		const companyId = readStoredValue("crm_company_id");

		if (companyId) {
			config.headers["X-Company-Id"] = companyId;

			// Enhance tenant API requests with companyId query parameter
			const isAuth = Boolean(
				config.url &&
					(config.url.includes("/auth/") || config.url.startsWith("auth/")),
			);
			if (!isAuth) {
				config.params = config.params || {};
				if (!config.params.companyId && !config.url?.includes("companyId=")) {
					config.params.companyId = companyId;
				}
			}
		}
	}
	return config;
});

// Unwrap `{ success, data }` for successes; handle 401 token refresh and redirect on errors.
api.interceptors.response.use(
	(response) => {
		const body = response.data as ApiResponse<unknown>;
		if (body && typeof body === "object" && "success" in body) {
			if (body.success) {
				response.data = body.data;
				return response;
			}
			throw new ApiError(body.message, body.error, response.status);
		}
		return response;
	},
	async (error: AxiosError) => {
		const originalRequest = error.config as RetryableRequestConfig | undefined;
		const isUnauthorized = error.response?.status === 401;
		const requestUrl = originalRequest?.url ?? "";
		const currentPath =
			typeof window !== "undefined" ? window.location.pathname : "";
		const isAuthPage =
			currentPath.startsWith("/sign-in") ||
			currentPath.startsWith("/forgot-password") ||
			currentPath.startsWith("/reset-password") ||
			currentPath.startsWith("/register-company");

		const isNonRefreshableAuthRequest =
			requestUrl.includes("/auth/login") ||
			requestUrl.includes("/auth/sign-in") ||
			requestUrl.includes("/auth/refresh-token");

		if (
			typeof window !== "undefined" &&
			isUnauthorized &&
			originalRequest &&
			!originalRequest._retry &&
			!isNonRefreshableAuthRequest &&
			!isAuthPage
		) {
			originalRequest._retry = true;

			const authHeader = originalRequest.headers?.Authorization;
			const failedAccessToken =
				typeof authHeader === "string" && authHeader.startsWith("Bearer ")
					? authHeader.slice("Bearer ".length)
					: undefined;

			// Try refreshing the accessToken under cross-tab lock
			const refreshed = await getRefreshRequest(failedAccessToken);

			if (refreshed) {
				const token = readStoredValue("crm_access_token");
				if (token) {
					originalRequest.headers.Authorization = `Bearer ${token}`;
				}
				return api(originalRequest);
			}

			// If refreshToken is also expired or invalid: Clear session & Redirect to login page
			clearClientSession();
			if (!isAuthPage) {
				const from =
					currentPath && currentPath !== "/"
						? `${window.location.pathname}${window.location.search}`
						: "";
				const cleanFrom = from.startsWith("/sign-in") ? "" : from;
				window.location.assign(
					`/sign-in${cleanFrom ? `?from=${encodeURIComponent(cleanFrom)}` : ""}`,
				);
			}

			throw new ApiError(
				"Session expired. Please sign in again.",
				"UNAUTHORIZED",
				401,
			);
		}

		const body = error.response?.data as any;
		if (body && typeof body === "object") {
			const msg =
				body.message ||
				body.error ||
				(typeof body.data === "string" ? body.data : undefined);
			if (msg) {
				throw new ApiError(
					msg,
					body.code || body.error || "REQUEST_FAILED",
					error.response?.status ?? 500,
				);
			}
		}
		throw new ApiError(
			error.message || "Network error, please try again",
			"NETWORK_ERROR",
			error.response?.status ?? 0,
		);
	},
);

export function getErrorMessage(
	error: unknown,
	t?: (path: string, defaultText?: string) => string,
): string {
	if (error instanceof ApiError) {
		if (t && error.code) {
			const translated = t(`apiErrors.${error.code}`, "");
			if (translated && translated !== `apiErrors.${error.code}`) {
				return translated;
			}
		}
		return error.message;
	}
	if (error instanceof Error) {
		const axErr = error as AxiosError<any>;
		if (axErr.response?.data) {
			const data = axErr.response.data;
			if (typeof data === "string") return data;
			if (t && data.code) {
				const translated = t(`apiErrors.${data.code}`, "");
				if (translated && translated !== `apiErrors.${data.code}`) {
					return translated;
				}
			}
			if (data.message) return data.message;
			if (data.error) return data.error;
		}
		return error.message;
	}
	if (typeof error === "string") return error;
	return "Something went wrong, please try again";
}
