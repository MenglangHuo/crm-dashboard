"use client";

import { useCompanyContext } from "@/components/providers/company-context";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ModernButton } from "@/components/ui-custom/modern-button";
import { Badge } from "@/components/ui/badge";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
	aiCopilotApi,
	type AgentRunEvent,
	type AgentRunState,
	type AgentVerificationStatus,
	type AiConversation,
	type EntityReference,
	type RagCitation,
} from "@/lib/api/ai-agent";
import { fileUrl, profileApi } from "@/lib/api/endpoints";
import { getClientAccessToken } from "@/lib/auth-permissions";
import { AiMessageContent } from "@/components/ai/ai-message-content";
import { env } from "@/lib/config/env";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	AlertTriangle,
	ArrowUpRight,
	BarChart3,
	BookOpen,
	Bot,
	Building2,
	Check,
	CheckCircle2,
	ChevronDown,
	Copy,
	Loader2,
	Menu,
	MessageSquarePlus,
	Receipt,
	SendHorizontal,
	ShieldAlert,
	ShoppingBag,
	Sparkles,
	Square,
	TrendingUp,
	User,
	X,
	XCircle,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

const HISTORY_PAGE_SIZE = 10;

interface ChatTurn {
	id: string;
	role: "USER" | "ASSISTANT";
	content: string;
	state?: AgentRunState;
	verificationStatus?: AgentVerificationStatus;
	stepLabel?: string | null;
	pendingApprovalId?: string | null;
	approvalResolved?: "APPROVED" | "REJECTED";
	entityReferences?: EntityReference[];
	citations?: RagCitation[];
	traceId?: string | null;
	error?: boolean;
	needsScopeConfirmation?: boolean;
	originalQuery?: string;
}

interface AiCopilotDrawerProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

interface QuickPromptItem {
	id: string;
	title: string;
	subtitle: string;
	query: string;
	icon: React.ComponentType<{ className?: string }>;
	iconClass: string;
}

const SAMPLE_PROMPTS: QuickPromptItem[] = [
	{
		id: "today-revenue",
		title: "Today's Revenue",
		subtitle: "Net revenue, gross sales & profit",
		query: "What is today's total net revenue, gross sales, and gross profit?",
		icon: TrendingUp,
		iconClass: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
	},
	{
		id: "today-invoices",
		title: "Today's Invoices",
		subtitle: "Total issued & unpaid balance",
		query: "How many total invoices were issued today and what is the unpaid total?",
		icon: Receipt,
		iconClass: "bg-sky-500/12 text-sky-600 dark:text-sky-400",
	},
	{
		id: "low-stock",
		title: "Low Stock Alerts",
		subtitle: "Items near or out of stock",
		query: "Check all products with low stock or out of stock alerts right now",
		icon: AlertTriangle,
		iconClass: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
	},
	{
		id: "today-orders",
		title: "Today's Orders",
		subtitle: "Order count & approval queue",
		query: "Show total orders for today and summarize any draft or pending orders",
		icon: ShoppingBag,
		iconClass: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-400",
	},
	{
		id: "income-comparison",
		title: "Income Comparison",
		subtitle: "Today vs yesterday & month",
		query: "Compare today's income against yesterday, this week, and this month",
		icon: BarChart3,
		iconClass: "bg-violet-500/12 text-violet-600 dark:text-violet-400",
	},
	{
		id: "company-policy",
		title: "Company Policy",
		subtitle: "Refunds, discounts & approvals",
		query: "Summarize our company's refund, discount, and credit approval policy",
		icon: BookOpen,
		iconClass: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
	},
];

function deriveUiContextFromPath(pathname: string): {
	route: string;
	entityType?: string;
	entityId?: string;
} {
	const cleanPath = (pathname || "/").slice(0, 200);
	const match = pathname.match(
		/^\/(orders|invoices|payments|customers|products|suppliers|warehouses)\/([A-Za-z0-9._:-]{1,64})$/,
	);
	if (!match) {
		return { route: cleanPath };
	}
	const entityTypeMap: Record<string, string> = {
		orders: "order",
		invoices: "invoice",
		payments: "payment",
		customers: "customer",
		products: "product",
		suppliers: "supplier",
		warehouses: "warehouse",
	};
	return {
		route: cleanPath,
		entityType: entityTypeMap[match[1]] || match[1],
		entityId: match[2],
	};
}

function formatRunErrorMessage(raw?: string | null): string {
	const trimmed = raw?.trim();
	if (!trimmed) {
		return "The AI request failed. Check your AI provider API key and try again.";
	}
	const jsonStart = trimmed.search(/[\[{]/);
	if (jsonStart >= 0) {
		try {
			const parsed = JSON.parse(trimmed.slice(jsonStart)) as
				| { error?: { message?: string }; message?: string; detail?: string }
				| Array<{ error?: { message?: string }; message?: string }>;
			const first = Array.isArray(parsed) ? parsed[0] : parsed;
			const extracted =
				first?.error?.message ||
				first?.message ||
				(!Array.isArray(parsed) ? parsed.detail : undefined);
			if (extracted && extracted.trim()) {
				return extracted.trim();
			}
		} catch {
			// Preserve raw error text when payload isn't JSON
		}
	}
	return trimmed;
}

const ENTITY_TYPE_LABELS: Record<string, string> = {
	order: "Order",
	invoice: "Invoice",
	payment: "Payment",
	customer: "Customer",
	product: "Product",
};

function formatPolicyTitle(cit: RagCitation): string {
	const raw = (cit.documentTitle || cit.title || "").trim();
	if (!raw) return "Company Policy";
	return raw
		.replace(/\.(pdf|docx?|txt|md)$/i, "")
		.replace(/^\d+[-_\s]*/, "")
		.replace(/[-_]+/g, " ")
		.trim();
}

function getVisibleEntityReferences(
	refs?: EntityReference[],
	answerText?: string,
): EntityReference[] {
	if (!refs?.length) return [];
	const seen = new Set<string>();
	const unique: EntityReference[] = [];
	for (const ref of refs) {
		const dedupKey = `${ref.entityType}:${ref.label.trim().toLowerCase()}`;
		if (seen.has(dedupKey)) continue;
		seen.add(dedupKey);
		unique.push(ref);
	}
	const lowerAnswer = (answerText || "").toLowerCase();
	if (lowerAnswer) {
		const mentioned = unique.filter(
			(ref) =>
				lowerAnswer.includes(ref.label.toLowerCase()) ||
				lowerAnswer.includes(`#${ref.entityId.toLowerCase()}`),
		);
		if (mentioned.length > 0) {
			return mentioned.slice(0, 5);
		}
	}
	return unique.slice(0, 5);
}

function getUniquePolicyCitations(
	citations?: RagCitation[],
	answerText?: string,
	hasEntityRefs = false,
): Array<{ key: string; title: string }> {
	if (!citations?.length) return [];
	const rawText = answerText || "";
	const lowerText = rawText.toLowerCase();
	const citedDocIds = new Set<string>();
	for (const match of rawText.matchAll(/doc:([0-9a-fA-F-]{8,})/gi)) {
		if (match[1]) citedDocIds.add(match[1].toLowerCase());
	}

	const byDoc = new Map<string, { key: string; title: string }>();
	for (const cit of citations) {
		const docId = cit.documentId?.toLowerCase();
		const title = formatPolicyTitle(cit);
		const titleMentioned =
			title.length > 0 && lowerText.includes(title.toLowerCase());
		const explicitlyCited =
			(docId && citedDocIds.has(docId)) || titleMentioned;
		if ((citedDocIds.size > 0 || hasEntityRefs) && !explicitlyCited) {
			continue;
		}
		const key = docId || title.toLowerCase();
		if (!byDoc.has(key)) {
			byDoc.set(key, { key, title });
		}
	}

	return Array.from(byDoc.values()).slice(0, 3);
}

export function AiCopilotDrawer({ open, onOpenChange }: AiCopilotDrawerProps) {
	if (!env.aiChatbotEnabled) {
		return null;
	}
	return <AiCopilotDrawerContent open={open} onOpenChange={onOpenChange} />;
}

function AiCopilotDrawerContent({ open, onOpenChange }: AiCopilotDrawerProps) {
	const pathname = usePathname();
	const router = useRouter();
	const { selectedCompanyId, selectedCompany } = useCompanyContext();

	const hasToken =
		typeof window !== "undefined" && Boolean(getClientAccessToken());
	const { data: userProfile } = useQuery({
		queryKey: ["profile"],
		queryFn: profileApi.me,
		enabled: open && hasToken,
		staleTime: 5 * 60 * 1000,
	});

	const userDisplayName = userProfile?.firstName
		? `${userProfile.firstName} ${userProfile.lastName || ""}`.trim()
		: userProfile?.displayName || userProfile?.username || "You";
	const userInitial = (
		userProfile?.firstName?.[0] ||
		userProfile?.displayName?.[0] ||
		userProfile?.username?.[0] ||
		""
	).toUpperCase();
	const userAvatarSrc =
		userProfile?.avatarUrl ||
		userProfile?.imageUrl ||
		fileUrl(userProfile?.avatarKey) ||
		"";
	const resolvedCompanyName =
		selectedCompany?.name ||
		userProfile?.company?.name ||
		userProfile?.companyName ||
		(selectedCompanyId ? `Company #${selectedCompanyId}` : "Operations & Policy Assistant");

	const inputId = useId();
	const historySidebarId = useId();

	const [turns, setTurns] = useState<ChatTurn[]>([]);
	const [conversationId, setConversationId] = useState<string | null>(null);
	const [conversations, setConversations] = useState<AiConversation[]>([]);
	const [historyPage, setHistoryPage] = useState(0);
	const [historyTotalPages, setHistoryTotalPages] = useState(1);
	const [historyTotalElements, setHistoryTotalElements] = useState(0);
	const [showHistory, setShowHistory] = useState(true);
	const [loadingHistory, setLoadingHistory] = useState(false);
	const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);

	const [prompt, setPrompt] = useState("");
	const [isStreaming, setIsStreaming] = useState(false);
	const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
	const [approvalReasons, setApprovalReasons] = useState<Record<string, string>>({});
	const [decidingApprovalId, setDecidingApprovalId] = useState<string | null>(null);

	const abortRef = useRef<AbortController | null>(null);
	const scrollBottomRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		scrollBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
	}, [turns, open]);

	useEffect(() => {
		return () => {
			abortRef.current?.abort();
		};
	}, []);

	const loadConversations = useCallback(
		async (pageToLoad = 0, append = false) => {
			if (append) {
				setLoadingMoreHistory(true);
			} else {
				setLoadingHistory(true);
			}
			try {
				const pageRes = await aiCopilotApi.listConversations(
					selectedCompanyId,
					pageToLoad,
					HISTORY_PAGE_SIZE,
				);
				const items = pageRes.content || [];
				setConversations((prev) => {
					if (!append) return items;
					const seen = new Set(prev.map((c) => c.id));
					return [...prev, ...items.filter((c) => !seen.has(c.id))];
				});
				setHistoryPage(pageRes.page?.number ?? pageToLoad);
				setHistoryTotalPages(Math.max(1, pageRes.page?.totalPages ?? 1));
				setHistoryTotalElements(pageRes.page?.totalElements ?? items.length);
			} catch (err: unknown) {
				toast.error(err instanceof Error ? err.message : "Unable to load thread history");
			} finally {
				setLoadingHistory(false);
				setLoadingMoreHistory(false);
			}
		},
		[selectedCompanyId],
	);

	useEffect(() => {
		if (open) {
			void loadConversations(0, false);
		}
	}, [open, loadConversations]);

	const openConversation = async (id: string) => {
		try {
			const conv = await aiCopilotApi.getConversation(id, selectedCompanyId);
			setConversationId(conv.id);
			setTurns(
				(conv.messages || [])
					.filter((m) => m.role === "USER" || m.role === "ASSISTANT")
					.map((m) => ({
						id: m.id,
						role: m.role === "USER" ? "USER" : "ASSISTANT",
						content: m.content,
					})),
			);
			if (typeof window !== "undefined" && window.innerWidth < 768) {
				setShowHistory(false);
			}
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : "Failed to load conversation");
		}
	};

	const handleNewChat = () => {
		abortRef.current?.abort();
		setIsStreaming(false);
		setConversationId(null);
		setTurns([]);
		if (typeof window !== "undefined" && window.innerWidth < 768) {
			setShowHistory(false);
		}
	};

	const handleCopy = async (turnId: string, text: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setCopiedTurnId(turnId);
			setTimeout(() => setCopiedTurnId((curr) => (curr === turnId ? null : curr)), 1500);
		} catch {
			toast.error("Unable to copy text");
		}
	};

	const executeQuery = async (queryText: string, confirmScopeChange = false) => {
		const trimmed = queryText.trim();
		if (!trimmed || isStreaming) return;

		const userTurnId = `user-${Date.now()}`;
		const assistantTurnId = `assistant-${Date.now() + 1}`;
		const currentConversationId = conversationId;

		setTurns((prev) => [
			...prev,
			{ id: userTurnId, role: "USER", content: trimmed },
			{
				id: assistantTurnId,
				role: "ASSISTANT",
				content: "",
				state: "PLANNING",
				stepLabel: "Planning request & verifying permissions...",
			},
		]);

		setPrompt("");
		setIsStreaming(true);
		const controller = new AbortController();
		abortRef.current = controller;

		try {
			const applyEvent = (evt: AgentRunEvent) => {
				if (evt.run?.conversationId) {
					setConversationId(evt.run.conversationId);
				}
				setTurns((prev) =>
					prev.map((turn) => {
						if (turn.id !== assistantTurnId) return turn;
						const run = evt.run;
						const isTerminalError =
							evt.state === "FAILED" ||
							evt.state === "CANCELLED" ||
							evt.state === "TIMED_OUT";
						const nextContent =
							run?.answer ||
							(isTerminalError
								? formatRunErrorMessage(run?.errorMessage || evt.message)
								: run?.errorMessage ||
									(evt.state === "WAITING_APPROVAL"
										? evt.message ||
											"Human approval is required before executing this financial or high-risk action."
										: turn.content));

						const rawFailureText = run?.errorMessage || evt.message;
						const needsScope =
							(run?.state === "FAILED" || evt.state === "FAILED") &&
							typeof rawFailureText === "string" &&
							rawFailureText.includes("confirmScopeChange");

						return {
							...turn,
							state: evt.state,
							verificationStatus: run?.verificationStatus || turn.verificationStatus,
							stepLabel:
								evt.state === "COMPLETED" ||
								evt.state === "FAILED" ||
								evt.state === "WAITING_APPROVAL"
									? null
									: evt.message || evt.stepType || evt.state,
							content: nextContent,
							pendingApprovalId:
								evt.pendingApprovalId || run?.pendingApprovalId || turn.pendingApprovalId,
							entityReferences: run?.entityReferences || turn.entityReferences,
							citations: run?.citations || turn.citations,
							traceId: run?.traceId || turn.traceId,
							error:
								evt.state === "FAILED" ||
								evt.state === "CANCELLED" ||
								evt.state === "TIMED_OUT",
							needsScopeConfirmation: needsScope,
							originalQuery: trimmed,
						};
					}),
				);
			};

			await aiCopilotApi.streamRun(
				{
					query: trimmed,
					conversationId: currentConversationId,
					createConversation: !currentConversationId,
					includeRag: true,
					topK: 5,
					confirmScopeChange,
					uiContext: deriveUiContextFromPath(pathname),
				},
				{
					companyId: selectedCompanyId,
					signal: controller.signal,
					onEvent: applyEvent,
				},
			);
			void loadConversations(0, false);
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === "AbortError") {
				setTurns((prev) =>
					prev.map((turn) =>
						turn.id === assistantTurnId
							? {
									...turn,
									state: "CANCELLED",
									stepLabel: null,
									content: turn.content || "Stopped streaming response.",
								}
							: turn,
					),
				);
			} else {
				const message =
					err instanceof Error ? err.message : "Failed to communicate with CRM AI.";
				setTurns((prev) =>
					prev.map((turn) =>
						turn.id === assistantTurnId
							? {
									...turn,
									state: "FAILED",
									stepLabel: null,
									error: true,
									content: message,
								}
							: turn,
					),
				);
			}
		} finally {
			setIsStreaming(false);
			abortRef.current = null;
		}
	};

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		void executeQuery(prompt, false);
	};

	const handleApprovalDecision = async (
		turnId: string,
		approvalId: string,
		action: "approve" | "reject",
	) => {
		setDecidingApprovalId(approvalId);
		const reason =
			approvalReasons[approvalId]?.trim() ||
			(action === "approve"
				? "Approved by operator in CRM Dashboard"
				: "Rejected by operator in CRM Dashboard");
		try {
			const result = await aiCopilotApi.decideApproval(
				approvalId,
				action,
				reason,
				selectedCompanyId,
			);
			setTurns((prev) =>
				prev.map((turn) =>
					turn.id === turnId
						? {
								...turn,
								state: result.runState,
								verificationStatus: result.verificationStatus,
								approvalResolved: action === "approve" ? "APPROVED" : "REJECTED",
								content:
									result.answer ||
									`Action ${action === "approve" ? "approved" : "rejected"} (${result.runState}).`,
								error: result.runState === "FAILED",
							}
						: turn,
				),
			);
			toast.success(
				action === "approve" ? "Approved & executed cleanly" : "Approval request rejected",
			);
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : "Approval decision failed");
		} finally {
			setDecidingApprovalId(null);
		}
	};

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent
				side="right"
				showCloseButton={false}
				className={cn(
					"flex w-full data-[side=right]:w-full flex-col gap-0 p-0 border-l border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl transition-[max-width] duration-200",
					showHistory
						? "sm:max-w-[94vw] md:max-w-[880px] lg:max-w-[1020px] xl:max-w-[1080px]"
						: "sm:max-w-[94vw] md:max-w-[720px] lg:max-w-[800px]",
				)}
			>
				{/* Branded Header */}
				<SheetHeader className="shrink-0 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 px-4 sm:px-5 py-3">
					<div className="flex items-center justify-between gap-3">
						<div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
							<button
								type="button"
								onClick={() => {
									const next = !showHistory;
									setShowHistory(next);
									if (next && conversations.length === 0) {
										void loadConversations(0, false);
									}
								}}
								aria-label={
									showHistory
										? "Hide conversation history"
										: "Show conversation history"
								}
								aria-expanded={showHistory}
								aria-controls={historySidebarId}
								title={
									showHistory
										? "Hide conversation history"
										: "Show conversation history"
								}
								className={cn(
									"inline-flex size-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer",
									showHistory
										? "bg-primary/10 border-primary/25 text-primary hover:bg-primary/15"
										: "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800",
								)}
							>
								<Menu className="size-4" />
							</button>

							<div className="relative flex size-9 sm:size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 via-primary/10 to-transparent text-primary ring-1 ring-primary/25 shadow-2xs">
								<Bot className="size-4.5 sm:size-5" />
								<span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-950" />
							</div>

							<div className="min-w-0">
								<div className="flex items-center gap-2">
									<SheetTitle className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
										CRM AI
									</SheetTitle>
									<span className="inline-flex items-center rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
										Live
									</span>
								</div>
								<SheetDescription className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate mt-0.5">
									<Building2 className="size-3 shrink-0 text-primary/70" />
									<span className="truncate font-medium">
										{resolvedCompanyName}
									</span>
								</SheetDescription>
							</div>
						</div>

						<div className="flex items-center gap-2 shrink-0">
							<ModernButton
								type="button"
								variant="outline"
								size="xs"
								rounded="lg"
								title="Start a New Conversation"
								aria-label="New Chat"
								leftIcon={<MessageSquarePlus className="size-3.5" />}
								onClick={handleNewChat}
							>
								<span className="hidden sm:inline">New Chat</span>
							</ModernButton>
							<SheetClose
								aria-label="Close CRM AI"
								title="Close"
								className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
							>
								<X className="size-4" />
							</SheetClose>
						</div>
					</div>
				</SheetHeader>

				{/* Two-Pane Body: Left History Sidebar + Right Chat Workspace */}
				<div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
					{showHistory && (
						<aside
							id={historySidebarId}
							aria-label="Conversation History"
							className="w-full md:w-[260px] lg:w-[280px] shrink-0 border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/45 flex flex-col max-h-60 md:max-h-none overflow-hidden"
						>
							<div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/80">
								<span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
									Recent Threads
								</span>
								<div className="flex items-center gap-1.5">
									{historyTotalElements > 0 && (
										<span className="text-[10px] font-semibold text-slate-400 tabular-nums">
											{conversations.length}/{historyTotalElements}
										</span>
									)}
									{loadingHistory && (
										<Loader2 className="size-3.5 animate-spin text-primary" />
									)}
								</div>
							</div>

							<div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
								{conversations.length === 0 && !loadingHistory ? (
									<p className="text-xs text-slate-500 dark:text-slate-400 px-2 py-4 text-center">
										No previous conversations yet.
									</p>
								) : (
									conversations.map((conv) => (
										<button
											key={conv.id}
											type="button"
											onClick={() => void openConversation(conv.id)}
											className={cn(
												"w-full text-left px-3 py-2 rounded-xl text-xs transition-colors border cursor-pointer",
												conv.id === conversationId
													? "bg-primary/10 border-primary/30 text-primary font-semibold shadow-2xs"
													: "bg-white/90 dark:bg-slate-950/70 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200",
											)}
										>
											<div className="truncate font-semibold">
												{conv.title || `Thread ${conv.id.slice(0, 8)}`}
											</div>
											<div className="text-[10px] text-slate-400 mt-0.5 truncate">
												{new Date(conv.updatedAt).toLocaleString()}
											</div>
										</button>
									))
								)}
							</div>

							{historyPage + 1 < historyTotalPages && (
								<div className="p-2.5 border-t border-slate-200/70 dark:border-slate-800/80 bg-white/60 dark:bg-slate-950/40">
									<ModernButton
										type="button"
										variant="outline"
										size="xs"
										rounded="xl"
										className="w-full justify-center"
										isLoading={loadingMoreHistory}
										leftIcon={
											!loadingMoreHistory ? (
												<ChevronDown className="size-3.5" />
											) : undefined
										}
										onClick={() => void loadConversations(historyPage + 1, true)}
									>
										Load next {Math.min(HISTORY_PAGE_SIZE, Math.max(1, historyTotalElements - conversations.length))}
									</ModernButton>
								</div>
							)}
						</aside>
					)}

					<div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
						{/* Scrollable Conversation Area */}
						<div
							role="log"
							aria-live="polite"
							aria-label="CRM AI Messages"
							className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 bg-gradient-to-b from-slate-50/40 via-white to-white dark:from-slate-950 dark:via-slate-950 dark:to-slate-950"
						>
							{turns.length === 0 && (
								<div className="py-5 px-1 space-y-5 max-w-2xl mx-auto">
									{/* Empty State Intro */}
									<div className="flex flex-col items-center text-center space-y-2.5 pt-2">
										<div className="size-12 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary ring-1 ring-primary/20 flex items-center justify-center shadow-xs">
											<Sparkles className="size-6" />
										</div>
										<div className="space-y-1">
											<h3 className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
												How can CRM AI help today?
											</h3>
											<p className="text-xs text-slate-500 dark:text-slate-400 max-w-md leading-relaxed">
												Ask real-time questions about revenue, invoices, orders, warehouse stock, or company policies—backed by verified CRM data.
											</p>
										</div>
									</div>

									{/* Structured Quick Prompts Grid */}
									<div className="space-y-2">
										<div className="flex items-center justify-between px-1">
											<span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
												Common Today &amp; Operations Prompts
											</span>
										</div>

										<div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
											{SAMPLE_PROMPTS.map((item) => {
												const Icon = item.icon;
												return (
													<button
														key={item.id}
														type="button"
														onClick={() => void executeQuery(item.query, false)}
														className="group flex items-start gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 text-left shadow-2xs transition-all duration-150 hover:border-primary/40 hover:bg-primary/[0.03] hover:shadow-xs active:scale-[0.99] cursor-pointer"
													>
														<div
															className={cn(
																"flex size-8 shrink-0 items-center justify-center rounded-lg mt-0.5",
																item.iconClass,
															)}
														>
															<Icon className="size-4" />
														</div>
														<div className="min-w-0 flex-1">
															<div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-primary transition-colors truncate">
																{item.title}
															</div>
															<div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2 mt-0.5">
																{item.subtitle}
															</div>
														</div>
													</button>
												);
											})}
										</div>
									</div>
								</div>
							)}

							{turns.map((turn) => (
								<div
									key={turn.id}
									className={cn(
										"flex gap-2.5",
										turn.role === "USER" ? "justify-end" : "justify-start",
									)}
								>
									{turn.role === "ASSISTANT" && (
										<div className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary mt-0.5 ring-1 ring-primary/20">
											<Bot className="size-3.5" />
										</div>
									)}

									<div
										className={cn(
											"max-w-[88%] rounded-2xl px-4 py-3 text-sm shadow-2xs",
											turn.role === "USER"
												? "bg-primary text-primary-foreground rounded-br-sm whitespace-pre-wrap leading-relaxed"
												: turn.error
													? "bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 rounded-bl-sm"
													: "bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm",
										)}
									>
										{turn.stepLabel && (
											<div className="flex items-center gap-2 text-xs text-primary font-semibold mb-1.5">
												<Loader2 className="size-3.5 animate-spin shrink-0" />
												<span>{turn.stepLabel}</span>
											</div>
										)}

										{(turn.content || (turn.error && !turn.stepLabel)) &&
											(turn.role === "USER" ? (
												<div className="text-[13px] leading-relaxed">{turn.content}</div>
											) : (
												<AiMessageContent
													content={
														turn.content ||
														"The AI request failed. Please check your AI provider configuration and try again."
													}
													citations={turn.citations}
												/>
											))}

								{/* Verified Badge + Copy Row for Completed Assistant Responses */}
								{turn.role === "ASSISTANT" && turn.content && !turn.stepLabel && (
									<div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
										<div className="flex items-center gap-1.5">
											{turn.verificationStatus === "VERIFIED" && (
												<Badge
													variant="outline"
													className="text-[10px] font-bold border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
												>
													Verified Write
												</Badge>
											)}
										</div>
										<button
											type="button"
											onClick={() => void handleCopy(turn.id, turn.content)}
											className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
											aria-label="Copy response"
										>
											{copiedTurnId === turn.id ? (
												<>
													<Check className="size-3 text-emerald-500" />
													<span>Copied</span>
												</>
											) : (
												<>
													<Copy className="size-3" />
													<span>Copy</span>
												</>
											)}
										</button>
									</div>
								)}

								{turn.needsScopeConfirmation && turn.originalQuery && (
									<div className="mt-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-700">
										<ModernButton
											type="button"
											variant="primary"
											size="xs"
											rounded="lg"
											onClick={() => void executeQuery(turn.originalQuery!, true)}
										>
											Confirm &amp; Execute Write
										</ModernButton>
									</div>
								)}

								{turn.pendingApprovalId && !turn.approvalResolved && (
									<div className="mt-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/90 dark:bg-amber-950/40 p-3 space-y-2.5 text-slate-900 dark:text-slate-100">
										<div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
											<ShieldAlert className="size-4 shrink-0" />
											<span>Human-in-the-Loop Approval Required</span>
										</div>
										<Input
											value={approvalReasons[turn.pendingApprovalId] || ""}
											onChange={(e) =>
												setApprovalReasons((prev) => ({
													...prev,
													[turn.pendingApprovalId!]: e.target.value,
												}))
											}
											placeholder="Optional decision reason..."
											className="h-8 text-xs bg-white dark:bg-slate-950"
										/>
										<div className="flex items-center gap-2">
											<ModernButton
												type="button"
												variant="primary"
												size="xs"
												rounded="lg"
												isLoading={decidingApprovalId === turn.pendingApprovalId}
												leftIcon={<CheckCircle2 className="size-3.5" />}
												onClick={() =>
													void handleApprovalDecision(
														turn.id,
														turn.pendingApprovalId!,
														"approve",
													)
												}
											>
												Approve
											</ModernButton>
											<ModernButton
												type="button"
												variant="outline"
												size="xs"
												rounded="lg"
												disabled={decidingApprovalId === turn.pendingApprovalId}
												leftIcon={<XCircle className="size-3.5" />}
												onClick={() =>
													void handleApprovalDecision(
														turn.id,
														turn.pendingApprovalId!,
														"reject",
													)
												}
											>
												Reject
											</ModernButton>
										</div>
									</div>
								)}

								{(() => {
									const visibleRefs = getVisibleEntityReferences(
										turn.entityReferences,
										turn.content,
									);
									const visibleCitations = getUniquePolicyCitations(
										turn.citations,
										turn.content,
										visibleRefs.length > 0,
									);
									if (visibleRefs.length === 0 && visibleCitations.length === 0) {
										return null;
									}
									return (
										<div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
											{visibleRefs.length > 0 && (
												<div className="flex flex-wrap items-center gap-1.5">
													<span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-0.5">
														Related
													</span>
													{visibleRefs.map((ref) => (
														<button
															key={`${ref.entityType}:${ref.entityId}`}
															type="button"
															title={`Open ${ENTITY_TYPE_LABELS[ref.entityType] || ref.entityType}: ${ref.label}`}
															onClick={() => {
																router.push(ref.dashboardPath);
																onOpenChange(false);
															}}
															className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
														>
															<span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
																{ENTITY_TYPE_LABELS[ref.entityType] ||
																	ref.entityType}
															</span>
															<span className="font-semibold text-primary">
																{ref.label}
															</span>
															<ArrowUpRight className="size-3 text-slate-400" />
														</button>
													))}
												</div>
											)}

											{visibleCitations.length > 0 && (
												<div className="flex flex-wrap items-center gap-1.5">
													<span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-0.5">
														Policies
													</span>
													{visibleCitations.map((cit) => (
														<Badge
															key={cit.key}
															variant="secondary"
															className="text-[11px] font-medium gap-1 bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300"
														>
															<BookOpen className="size-3 text-primary/70" />
															{cit.title}
														</Badge>
													))}
												</div>
											)}
										</div>
									);
								})()}
							</div>

							{turn.role === "USER" && (
								<Avatar className="size-8 shrink-0 rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 shadow-2xs mt-0.5">
									<AvatarImage
										src={userAvatarSrc}
										alt={userDisplayName}
										className="object-cover"
									/>
									<AvatarFallback className="rounded-xl bg-primary/12 text-primary text-xs font-bold">
										{userInitial || <User className="size-3.5" />}
									</AvatarFallback>
								</Avatar>
							)}
						</div>
					))}
					<div ref={scrollBottomRef} />
				</div>

						{/* Composer */}
						<form
							onSubmit={handleSubmit}
							className="shrink-0 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-4 sm:px-5 py-3.5 space-y-2.5"
						>
							<div className="space-y-2">
								<label htmlFor={inputId} className="sr-only">
									Message CRM AI
								</label>
								<Textarea
									id={inputId}
									name="copilot_query"
									value={prompt}
									onChange={(e) => setPrompt(e.target.value)}
									onKeyDown={(e) => {
										if (
											e.key === "Enter" &&
											!e.shiftKey &&
											!e.nativeEvent.isComposing
										) {
											e.preventDefault();
											void executeQuery(prompt, false);
										}
									}}
									placeholder="Ask about today's revenue, invoices, stock alerts, company rules, or CRM actions..."
									rows={2}
									disabled={isStreaming}
									className="resize-none rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus-visible:ring-primary/30"
								/>
								<div className="flex items-center justify-between gap-2">
									<div className="flex items-center gap-2 min-w-0">
										<span className="text-[11px] text-slate-400 shrink-0">
											<kbd className="font-mono font-semibold">Enter</kbd> to send &middot;{" "}
											<kbd className="font-mono font-semibold">Shift+Enter</kbd> new line
										</span>
										<span className="hidden sm:inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 text-[10px] font-mono text-slate-500 truncate max-w-[200px]">
											{pathname}
										</span>
									</div>
									{isStreaming ? (
										<ModernButton
											type="button"
											variant="outline"
											size="sm"
											rounded="xl"
											leftIcon={<Square className="size-3.5" />}
											onClick={() => abortRef.current?.abort()}
										>
											Stop
										</ModernButton>
									) : (
										<ModernButton
											type="submit"
											variant="primary"
											size="sm"
											rounded="xl"
											disabled={!prompt.trim()}
											rightIcon={<SendHorizontal className="size-3.5" />}
										>
											Send
										</ModernButton>
									)}
								</div>
							</div>
						</form>
					</div>
				</div>
			</SheetContent>
		</Sheet>
	);
}
