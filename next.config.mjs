// Bypass certificate verification so backend API SSL expiration/renewals never break proxy rewrites
if (
	process.env.ALLOW_INSECURE_TLS !== "false" &&
	process.env.NEXT_PUBLIC_ALLOW_INSECURE_TLS !== "false"
) {
	process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}

const DEFAULT_PRODUCTION_BACKEND_URL = "https://crmapi.bronxtechnology.site";
const DEFAULT_DEVELOPMENT_BACKEND_URL = "http://localhost:8091";

function resolveBackendUrl() {
	let raw = (
		process.env.NEXT_PUBLIC_API_BACKEND_URL ||
		process.env.API_BACKEND_URL ||
		process.env.BACKEND_URL ||
		""
	).trim();

	if (!raw) {
		raw =
			process.env.NODE_ENV === "production"
				? DEFAULT_PRODUCTION_BACKEND_URL
				: DEFAULT_DEVELOPMENT_BACKEND_URL;
	}
	if (!raw) return "";

	let url = raw;
	if (!url.startsWith("http://") && !url.startsWith("https://")) {
		url =
			url.includes("localhost") || url.includes("127.0.0.1")
				? `http://${url}`
				: `https://${url}`;
	}
	// Strip trailing slashes and any trailing /api/v1 or /api
	return url.replace(/\/+(api(\/v1)?)?\/?$/, "");
}

/** @type {import('next').NextConfig} */
const nextConfig = {
	reactStrictMode: true,
	poweredByHeader: false,
	typescript: {
		ignoreBuildErrors: false,
	},
	compiler: {
		removeConsole:
			process.env.NODE_ENV === "production"
				? { exclude: ["error", "warn"] }
				: false,
	},
	experimental: {
		optimizePackageImports: ["lucide-react", "@tanstack/react-query"],
	},
	images: {
		unoptimized: true,
	},
	async rewrites() {
		const apiBackend = resolveBackendUrl();
		if (!apiBackend) return [];

		const rules = [
			{
				// Proxy all /api/v1/* calls to the Spring Boot backend
				source: "/api/v1/:path*",
				destination: `${apiBackend}/api/v1/:path*`,
			},
			{
				// Proxy /api/auth/* calls to the Spring Boot backend
				source: "/api/auth/:path*",
				destination: `${apiBackend}/api/auth/:path*`,
			},
			{
				// Proxy /api/public/* calls to the Spring Boot backend
				source: "/api/public/:path*",
				destination: `${apiBackend}/api/public/:path*`,
			},
		];

		const pushBackend = (
			process.env.PUSH_SERVICE_BACKEND_URL ||
			process.env.NEXT_PUBLIC_PUSH_SERVICE_URL ||
			""
		)
			.trim()
			.replace(/\/+$/, "");
		if (pushBackend) {
			rules.push({
				source: "/push-notifications/:path*",
				destination: `${pushBackend}/push-notifications/:path*`,
			});
		}

		const aiAgentBackend = (
			process.env.AI_AGENT_BACKEND_URL ||
			process.env.NEXT_PUBLIC_AI_AGENT_URL ||
			(process.env.NODE_ENV === "production" ? "" : "http://localhost:8095")
		)
			.trim()
			.replace(/\/+(api(\/v1)?)?\/?$/, "");
		if (aiAgentBackend) {
			rules.push({
				source: "/api/ai/:path*",
				destination: `${aiAgentBackend}/api/v1/:path*`,
			});
		}

		return {
			fallback: rules,
		};
	},
};

export default nextConfig;
