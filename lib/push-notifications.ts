const PUSH_ENABLED = process.env.NEXT_PUBLIC_PUSH_ENABLED !== "false";
const PUSH_SERVICE_URL = (
	process.env.NEXT_PUBLIC_PUSH_SERVICE_URL || ""
).replace(/\/+$/, "");
const PUSH_SDK_KEY = (process.env.NEXT_PUBLIC_PUSH_SDK_KEY || "").trim();

const SW_PATH = "/push-sw.js";
const SESSION_KEY = "crm_webpush_registered";

export function isWebPushSupported(): boolean {
	return (
		typeof window !== "undefined" &&
		"serviceWorker" in navigator &&
		"PushManager" in window &&
		"Notification" in window
	);
}

export function isWebPushConfigured(): boolean {
	return PUSH_ENABLED && Boolean(PUSH_SDK_KEY);
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
	const normalized = base64String.trim().replace(/-/g, "+").replace(/_/g, "/");
	const padding = "=".repeat((4 - (normalized.length % 4)) % 4);
	const rawData = window.atob(normalized + padding);
	const buffer = new ArrayBuffer(rawData.length);
	const outputArray = new Uint8Array(buffer);
	for (let i = 0; i < rawData.length; i++) {
		outputArray[i] = rawData.charCodeAt(i);
	}
	return outputArray;
}

function arrayBufferToBase64(buffer: ArrayBuffer | null): string {
	if (!buffer) return "";
	const bytes = new Uint8Array(buffer);
	let binary = "";
	for (let i = 0; i < bytes.byteLength; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return window.btoa(binary);
}

async function fetchVapidPublicKey(): Promise<string> {
	const res = await fetch(`${PUSH_SERVICE_URL}/push-notifications/sdk/v1/vapid-key`, {
		method: "GET",
		headers: {
			"X-Sdk-Key": PUSH_SDK_KEY,
		},
	});
	if (!res.ok) {
		throw new Error(`Failed to fetch VAPID key (${res.status})`);
	}
	const body = (await res.json()) as { publicKey?: string };
	return (body.publicKey || "").trim();
}

export async function registerWebPushDevice(externalUserId: string): Promise<void> {
	if (!isWebPushSupported() || !isWebPushConfigured() || !externalUserId) {
		return;
	}

	if (Notification.permission === "denied") {
		return;
	}

	if (Notification.permission === "default") {
		const permission = await Notification.requestPermission();
		if (permission !== "granted") {
			return;
		}
	}

	const registration = await navigator.serviceWorker.register(SW_PATH, {
		scope: "/",
	});
	await navigator.serviceWorker.ready;

	let subscription = await registration.pushManager.getSubscription();
	if (!subscription) {
		const vapidPublicKey = await fetchVapidPublicKey();
		if (!vapidPublicKey) {
			return;
		}
		subscription = await registration.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
		});
	}

	const endpoint = subscription.endpoint;
	const webAuthKey = arrayBufferToBase64(subscription.getKey("auth"));
	const webP256dhKey = arrayBufferToBase64(subscription.getKey("p256dh"));

	if (!endpoint || !webAuthKey || !webP256dhKey) {
		return;
	}

	const cacheToken = `${externalUserId}:${endpoint}`;
	if (sessionStorage.getItem(SESSION_KEY) === cacheToken) {
		return;
	}

	const language = (navigator.language || "en").split("-")[0];
	const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

	const res = await fetch(`${PUSH_SERVICE_URL}/push-notifications/sdk/v1/devices`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-Sdk-Key": PUSH_SDK_KEY,
		},
		body: JSON.stringify({
			platform: "WEB",
			pushToken: endpoint,
			webAuthKey,
			webP256dhKey,
			externalUserId,
			language,
			timezone,
		}),
	});

	if (!res.ok) {
		throw new Error(`WebPush device registration failed (${res.status})`);
	}

	sessionStorage.setItem(SESSION_KEY, cacheToken);
}

export async function unregisterWebPushDevice(): Promise<void> {
	if (!isWebPushSupported() || !isWebPushConfigured()) {
		return;
	}

	sessionStorage.removeItem(SESSION_KEY);

	const registration = await navigator.serviceWorker.getRegistration(SW_PATH);
	const subscription = await registration?.pushManager.getSubscription();
	const endpoint = subscription?.endpoint;
	if (!endpoint) {
		return;
	}

	await fetch(`${PUSH_SERVICE_URL}/push-notifications/sdk/v1/devices/unregister`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"X-Sdk-Key": PUSH_SDK_KEY,
		},
		body: JSON.stringify({ pushToken: endpoint }),
	}).catch(() => {});
}
