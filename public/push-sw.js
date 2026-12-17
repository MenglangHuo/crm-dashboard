// Service Worker for Web Push notifications via sms-java-service (VAPID / WebPush)

self.addEventListener("install", () => {
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
	if (!event.data) return;

	let payload = {};
	try {
		payload = event.data.json();
	} catch {
		payload = { title: "Bronx CRM", body: event.data.text() };
	}

	const title = payload.title || "Bronx CRM";
	const data = payload.data && typeof payload.data === "object" ? payload.data : {};
	const targetUrl = payload.url || data.route || "/";

	const options = {
		body: payload.body || "",
		icon: payload.icon || "/icon.svg",
		badge: "/icon.svg",
		...(payload.image ? { image: payload.image } : {}),
		data: {
			...data,
			url: targetUrl,
		},
	};

	event.waitUntil(
		Promise.all([
			self.registration.showNotification(title, options),
			self.clients
				.matchAll({ type: "window", includeUncontrolled: true })
				.then((clients) => {
					for (const client of clients) {
						client.postMessage({
							type: "CRM_PUSH_RECEIVED",
							payload: {
								title,
								body: payload.body || "",
								url: targetUrl,
								data,
							},
						});
					}
				}),
		]),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();

	const data = event.notification.data || {};
	const targetUrl = data.url || data.route || "/";

	event.waitUntil(
		self.clients
			.matchAll({ type: "window", includeUncontrolled: true })
			.then((clients) => {
				for (const client of clients) {
					if ("focus" in client) {
						client.focus();
						if ("navigate" in client && targetUrl) {
							return client.navigate(targetUrl);
						}
						return client;
					}
				}
				if (self.clients.openWindow) {
					return self.clients.openWindow(targetUrl);
				}
			}),
	);
});
