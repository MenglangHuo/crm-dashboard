"use client";

import { AiCopilotDrawer } from "@/components/ai/ai-copilot-drawer";
import { env } from "@/lib/config/env";
import { Bot } from "lucide-react";
import React, { useEffect, useState } from "react";

/**
 * Env-gated floating bottom-right circular CRM AI launcher button with Bot icon and live status dot.
 * Returns null completely when NEXT_PUBLIC_AI_CHATBOT_ENABLED is false.
 */
export function CrmAiLauncher() {
	const [mounted, setMounted] = useState(false);
	const [open, setOpen] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	if (!mounted || !env.aiChatbotEnabled) {
		return null;
	}

	return (
		<>
			<div className="fixed bottom-5 right-5 z-40">
				<button
					type="button"
					onClick={() => setOpen(true)}
					title="CRM AI"
					aria-label="Open CRM AI"
					aria-expanded={open}
					className="group relative flex size-13 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl shadow-primary/30 ring-4 ring-white/80 dark:ring-slate-950/80 transition-all duration-200 hover:scale-105 hover:bg-primary/95 hover:shadow-2xl active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer"
				>
					<Bot className="size-6 transition-transform duration-200 group-hover:scale-110" />
					<span
						aria-hidden="true"
						className="absolute -top-0.5 -right-0.5 flex size-3.5 items-center justify-center"
					>
						<span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
						<span className="relative inline-flex size-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-950" />
					</span>
				</button>
			</div>

			<AiCopilotDrawer open={open} onOpenChange={setOpen} />
		</>
	);
}
