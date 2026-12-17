"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/use-permissions";
import { getNotificationTargetUrl } from "@/lib/notification-routing";
import {
	isWebPushConfigured,
	isWebPushSupported,
	registerWebPushDevice,
	unregisterWebPushDevice,
} from "@/lib/push-notifications";

interface SwPushMessage {
	type?: string;
	payload?: {
		title?: string;
		body?: string;
		url?: string;
		data?: Record<string, unknown>;
	};
}

export function PushNotificationProvider() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { userProfile, isAdminOrSuper } = usePermissions();
	const lastUserIdRef = useRef<string | null>(null);

	// Tenant users (non-system-admin) bind their User.id as externalUserId in sms-java-service
	const isSystemAdmin = Boolean(
		userProfile?.isSystemAdmin ||
			userProfile?.accountType === "SYSTEM_ADMIN" ||
			isAdminOrSuper && userProfile?.isSuperAdmin,
	);
	const tenantUserId =
		!isSystemAdmin && userProfile?.id ? String(userProfile.id) : null;

	useEffect(() => {
		if (!isWebPushSupported() || !isWebPushConfigured()) {
			return;
		}

		if (tenantUserId) {
			lastUserIdRef.current = tenantUserId;
			registerWebPushDevice(tenantUserId).catch((err) => {
				console.warn("[Push] WebPush registration failed:", err);
			});
		} else if (lastUserIdRef.current) {
			lastUserIdRef.current = null;
			unregisterWebPushDevice().catch(() => {});
		}
	}, [tenantUserId]);

	useEffect(() => {
		if (!isWebPushSupported()) return;

		const handleMessage = (event: MessageEvent<SwPushMessage>) => {
			if (event.data?.type !== "CRM_PUSH_RECEIVED") return;

			const payload = event.data.payload || {};
			const data = payload.data || {};
			const targetUrl = getNotificationTargetUrl({
				type: typeof data.notification_type === "string" ? data.notification_type : undefined,
				referenceId:
					typeof data.reference_id === "string" ? data.reference_id : undefined,
				title: payload.title,
				body: payload.body,
				url: payload.url,
			});

			toast(payload.title || "Notification", {
				description: payload.body || undefined,
				action: targetUrl
					? {
							label: "View",
							onClick: () => router.push(targetUrl),
						}
					: undefined,
			});

			queryClient.invalidateQueries({ queryKey: ["notifications-total-unread"] });
			queryClient.invalidateQueries({ queryKey: ["notifications-infinite"] });
			queryClient.invalidateQueries({ queryKey: ["orders"] });
			queryClient.invalidateQueries({ queryKey: ["invoices"] });
			queryClient.invalidateQueries({ queryKey: ["payments"] });
			queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
		};

		navigator.serviceWorker.addEventListener("message", handleMessage);
		return () => {
			navigator.serviceWorker.removeEventListener("message", handleMessage);
		};
	}, [queryClient, router]);

	return null;
}
