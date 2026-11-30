import { NextRequest, NextResponse } from "next/server";
import { decodeToken, encodeToken } from "@/lib/server/api";
import { resolveProfile } from "@/lib/server/db";
import { env } from "@/lib/config/env";
import { getFetchOptions } from "@/lib/server/fetch-agent";

const ACCESS_COOKIE = "crm_access_token";
const REFRESH_COOKIE = "crm_refresh_token";
const SESSION_COOKIE = "crm_session_id";
const COMPANY_COOKIE = "crm_company_id";
const ACCESS_TTL = 1000 * 60 * 60; // 1 hour

function getBackendRefreshUrl(): string | null {
	const root = env.apiBackendUrl;
	if (!root) return null;
	return `${root}/api/v1/auth/refresh-token`;
}

export async function POST(request: NextRequest) {
	try {
		const isHttps =
			request.nextUrl.protocol === "https:" ||
			request.headers.get("x-forwarded-proto") === "https";
		const authHeader = request.headers.get("authorization");
		const bearerToken = authHeader?.startsWith("Bearer ")
			? authHeader.slice("Bearer ".length).trim()
			: null;
		const body = await request.json().catch(() => null);

		const refreshToken =
			body?.refreshToken ||
			request.cookies.get(REFRESH_COOKIE)?.value ||
			bearerToken;

		if (
			!refreshToken ||
			typeof refreshToken !== "string" ||
			!refreshToken.trim()
		) {
			const res = NextResponse.json(
				{
					success: false,
					message: "Refresh token is required",
					error: "REFRESH_TOKEN_REQUIRED",
				},
				{ status: 401 },
			);
			res.cookies.delete(ACCESS_COOKIE);
			res.cookies.delete(REFRESH_COOKIE);
			return res;
		}

		const backendRefreshUrl = getBackendRefreshUrl();
		let backendSuccess = false;
		let backendStatus = 502;
		let newAccessToken = "";
		let newRefreshToken = refreshToken;
		let newSessionId: string | undefined;
		let companyData: any = null;

		if (backendRefreshUrl) {
			try {
				const backendResponse = await fetch(
					backendRefreshUrl,
					getFetchOptions({
						method: "POST",
						headers: {
							"Content-Type": "application/json",
						},
						body: JSON.stringify({ refreshToken }),
						cache: "no-store",
					}),
				);
				backendStatus = backendResponse.status;

				if (backendResponse.ok) {
					const data = await backendResponse.json().catch(() => null);
					const payload = data?.data || data;
					newAccessToken = payload?.accessToken || payload?.token || "";
					newRefreshToken = payload?.refreshToken || refreshToken;
					newSessionId = payload?.sessionId;
					companyData = payload?.company || null;
					if (newAccessToken) {
						backendSuccess = true;
					}
				} else if (backendStatus === 409) {
					const conflictBody = await backendResponse.json().catch(() => ({
						success: false,
						message: "Refresh token was just rotated. Please retry.",
						error: "REFRESH_IN_PROGRESS",
					}));
					return NextResponse.json(conflictBody, { status: 409 });
				}
			} catch {
				backendStatus = 502;
			}
		}

		// Optional mock fallback ONLY when explicitly enabled in development and backend wasn't rejecting with 401/403
		if (
			!backendSuccess &&
			process.env.NODE_ENV === "development" &&
			process.env.ENABLE_MOCK_AUTH === "true" &&
			backendStatus !== 401 &&
			backendStatus !== 403
		) {
			const payload = decodeToken(refreshToken);
			if (payload && payload.type === "refresh") {
				const profile = resolveProfile(payload.sub);
				if (profile && profile.active) {
					newAccessToken = encodeToken({
						sub: payload.sub,
						username: payload.username,
						type: "access",
						exp: Date.now() + ACCESS_TTL,
					});
					backendSuccess = true;
				}
			}
		}

		// If refresh token is expired or invalid:
		if (!backendSuccess || !newAccessToken) {
			const response = NextResponse.json(
				{
					success: false,
					message:
						"Refresh token has expired or is invalid. Please sign in again.",
					error: "REFRESH_TOKEN_EXPIRED",
				},
				{ status: 401 },
			);
			response.cookies.delete(ACCESS_COOKIE);
			response.cookies.delete(REFRESH_COOKIE);
			response.cookies.delete(SESSION_COOKIE);
			response.cookies.delete(COMPANY_COOKIE);
			return response;
		}

		// Successfully refreshed tokens
		const response = NextResponse.json({
			success: true,
			message: "Token refreshed successfully",
			data: {
				accessToken: newAccessToken,
				refreshToken: newRefreshToken,
				token: newAccessToken,
				sessionId: newSessionId,
				company: companyData,
			},
		});

		response.cookies.set(ACCESS_COOKIE, newAccessToken, {
			httpOnly: false,
			secure: isHttps,
			sameSite: "lax",
			path: "/",
			maxAge: 60 * 60 * 24 * 7,
		});

		if (newRefreshToken) {
			response.cookies.set(REFRESH_COOKIE, newRefreshToken, {
				httpOnly: false,
				secure: isHttps,
				sameSite: "lax",
				path: "/",
				maxAge: 60 * 60 * 24 * 30,
			});
		}

		if (newSessionId) {
			response.cookies.set(SESSION_COOKIE, newSessionId, {
				httpOnly: false,
				secure: isHttps,
				sameSite: "lax",
				path: "/",
				maxAge: 60 * 60 * 24 * 30,
			});
		}

		if (companyData?.id) {
			response.cookies.set(COMPANY_COOKIE, String(companyData.id), {
				httpOnly: false,
				secure: isHttps,
				sameSite: "lax",
				path: "/",
				maxAge: 60 * 60 * 24 * 30,
			});
		}

		return response;
	} catch (error: any) {
		const res = NextResponse.json(
			{
				success: false,
				message: error?.message || "Failed to refresh token",
				error: "INTERNAL_SERVER_ERROR",
			},
			{ status: 500 },
		);
		return res;
	}
}
