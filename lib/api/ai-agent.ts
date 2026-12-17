"use client";

export type AiDocumentSourceType = "TEXT" | "MANUAL" | "PDF" | "DOCX" | "URL" | "CRM_EXPORT";
export type AiDocumentStatus = "PENDING" | "PROCESSING" | "ACTIVE" | "FAILED" | "DELETED";

export interface AiPagedResponse<T> {
	content: T[];
	page: {
		size: number;
		number: number;
		totalElements: number;
		totalPages: number;
	};
}

export interface AiPolicyDocument {
	id: string;
	title: string;
	sourceType: AiDocumentSourceType;
	sourceRef: string | null;
	status: AiDocumentStatus;
	chunkCount: number;
	deduplicated: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface UpsertPolicyTextInput {
	title: string;
	sourceType: "TEXT" | "MANUAL";
	sourceRef?: string | null;
	content: string;
	metadata?: Record<string, unknown>;
}

export interface RagCitation {
	documentId?: string;
	chunkId?: string;
	documentTitle?: string;
	title?: string;
	sourceRef?: string;
	chunkIndex?: number;
	similarityScore?: number;
}

export interface RagRetrievedChunk {
	chunkId: string;
	documentId: string;
	documentTitle: string;
	sourceType: AiDocumentSourceType;
	sourceRef: string | null;
	chunkIndex: number;
	content: string;
	similarityScore: number;
}

export interface RagSearchResponse {
	query: string;
	companyId: number;
	retrievalLatencyMs: number;
	chunks: RagRetrievedChunk[];
	citations: RagCitation[];
	totalEstimatedTokens: number;
	ragTokensUsed: number;
	droppedChunkCount: number;
	injectionWarnings: string[];
	boundedUserPrompt: string;
}

export type AgentRunState =
	| "QUEUED"
	| "PLANNING"
	| "EXECUTING"
	| "WAITING_APPROVAL"
	| "VERIFYING"
	| "COMPLETED"
	| "FAILED"
	| "CANCELLED"
	| "TIMED_OUT";

export type AgentVerificationStatus =
	| "NOT_REQUIRED"
	| "PENDING"
	| "VERIFIED"
	| "FAILED";

export interface EntityReference {
	entityType: string;
	entityId: string;
	label: string;
	dashboardPath: string;
	toolName: string;
}

export interface AgentRunResponse {
	id: string;
	companyId: number;
	conversationId: string | null;
	state: AgentRunState;
	intent: string | null;
	verificationStatus: AgentVerificationStatus;
	iterationCount: number;
	toolCallCount: number;
	idempotencyKey: string | null;
	replayed: boolean;
	pendingApprovalId: string | null;
	answer: string | null;
	provider: string | null;
	model: string | null;
	citations: RagCitation[];
	injectionWarnings: string[];
	toolExecutionIds: string[];
	verificationNote: string | null;
	errorMessage: string | null;
	startedAt: string | null;
	completedAt: string | null;
	createdAt: string;
	traceId: string | null;
	entityReferences: EntityReference[];
}

export interface AgentRunEvent {
	runId: string;
	companyId: number;
	eventType: string;
	state: AgentRunState;
	stepType: string | null;
	message: string | null;
	pendingApprovalId: string | null;
	run: AgentRunResponse | null;
	timestamp: string;
}

export interface UiContextPayload {
	route?: string;
	entityType?: string;
	entityId?: string;
}

export interface SubmitAgentRunPayload {
	query: string;
	conversationId?: string | null;
	idempotencyKey?: string;
	includeRag?: boolean;
	topK?: number;
	createConversation?: boolean;
	confirmScopeChange?: boolean;
	uiContext?: UiContextPayload;
}

export interface ApprovalActionResponse {
	approval: {
		id: string;
		status: string;
		toolName: string;
		decidedBy: number | null;
		decisionReason: string | null;
	};
	runState: AgentRunState;
	verificationStatus: AgentVerificationStatus;
	answer: string | null;
}

export interface AiConversationMessage {
	id: string;
	role: "USER" | "ASSISTANT" | "SYSTEM" | "TOOL";
	content: string;
	createdAt: string;
}

export interface AiConversation {
	id: string;
	companyId: number;
	userId: number;
	title: string | null;
	status: "ACTIVE" | "ARCHIVED";
	createdAt: string;
	updatedAt: string;
	messages: AiConversationMessage[];
}

const AI_PROXY_BASE = "/api/ai";

export class AiAgentError extends Error {
	status: number;
	code?: string;

	constructor(message: string, status: number, code?: string) {
		super(message);
		this.name = "AiAgentError";
		this.status = status;
		this.code = code;
	}
}

function readTokenOrCookie(key: string): string | null {
	if (typeof window === "undefined") return null;
	try {
		const local = localStorage.getItem(key);
		if (local && local.trim()) return local.trim();
	} catch {}
	const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
	return match ? decodeURIComponent(match[1]).trim() : null;
}

function buildAiHeaders(companyId?: string | number | null, extra?: HeadersInit): Headers {
	const headers = new Headers(extra);
	const token = readTokenOrCookie("crm_access_token");
	if (token && !headers.has("Authorization")) {
		headers.set("Authorization", `Bearer ${token}`);
	}
	const resolvedCompanyId =
		companyId !== undefined && companyId !== null && String(companyId).trim() !== ""
			? String(companyId).trim()
			: readTokenOrCookie("crm_company_id");
	if (resolvedCompanyId) {
		headers.set("X-Company-Id", resolvedCompanyId);
	}
	return headers;
}

async function parseAiError(response: Response): Promise<AiAgentError> {
	const fallback = `AI service request failed (${response.status})`;
	try {
		const contentType = response.headers.get("content-type") || "";
		if (contentType.includes("json")) {
			const payload = await response.json();
			const message =
				payload?.detail ||
				payload?.message ||
				payload?.title ||
				payload?.error ||
				fallback;
			return new AiAgentError(String(message), response.status, payload?.code || payload?.error);
		}
		const text = await response.text();
		return new AiAgentError(text.trim() || fallback, response.status);
	} catch {
		return new AiAgentError(fallback, response.status);
	}
}

async function aiRequest<T>(
	path: string,
	options: {
		method?: string;
		companyId?: string | number | null;
		body?: BodyInit | null;
		json?: unknown;
		headers?: HeadersInit;
		signal?: AbortSignal;
	} = {},
): Promise<T> {
	const headers = buildAiHeaders(options.companyId, options.headers);
	let body = options.body ?? undefined;
	if (options.json !== undefined) {
		if (!headers.has("Content-Type")) {
			headers.set("Content-Type", "application/json");
		}
		body = JSON.stringify(options.json);
	}

	const res = await fetch(`${AI_PROXY_BASE}${path}`, {
		method: options.method || "GET",
		headers,
		body,
		signal: options.signal,
		cache: "no-store",
	});

	if (!res.ok) {
		throw await parseAiError(res);
	}
	if (res.status === 204) {
		return undefined as T;
	}
	return (await res.json()) as T;
}

export const aiPolicyApi = {
	list: (companyId: string | number, params: { page?: number; size?: number } = {}) => {
		const page = params.page ?? 0;
		const size = params.size ?? 20;
		return aiRequest<AiPagedResponse<AiPolicyDocument>>(
			`/documents?page=${page}&size=${size}`,
			{ companyId },
		);
	},

	get: (companyId: string | number, id: string) =>
		aiRequest<AiPolicyDocument>(`/documents/${encodeURIComponent(id)}`, { companyId }),

	ingestText: (companyId: string | number, input: UpsertPolicyTextInput) =>
		aiRequest<AiPolicyDocument>("/documents", {
			method: "POST",
			companyId,
			json: input,
		}),

	uploadFile: (
		companyId: string | number,
		payload: { file: File; title?: string; sourceRef?: string; metadataJson?: string },
	) => {
		const formData = new FormData();
		formData.append("file", payload.file);
		if (payload.title?.trim()) formData.append("title", payload.title.trim());
		if (payload.sourceRef?.trim()) formData.append("sourceRef", payload.sourceRef.trim());
		if (payload.metadataJson?.trim()) formData.append("metadata", payload.metadataJson.trim());
		return aiRequest<AiPolicyDocument>("/documents/upload", {
			method: "POST",
			companyId,
			body: formData,
		});
	},

	updateText: (companyId: string | number, id: string, input: UpsertPolicyTextInput) =>
		aiRequest<AiPolicyDocument>(`/documents/${encodeURIComponent(id)}`, {
			method: "PUT",
			companyId,
			json: input,
		}),

	replaceFile: (
		companyId: string | number,
		id: string,
		payload: { file: File; title?: string; sourceRef?: string; metadataJson?: string },
	) => {
		const formData = new FormData();
		formData.append("file", payload.file);
		if (payload.title?.trim()) formData.append("title", payload.title.trim());
		if (payload.sourceRef?.trim()) formData.append("sourceRef", payload.sourceRef.trim());
		if (payload.metadataJson?.trim()) formData.append("metadata", payload.metadataJson.trim());
		return aiRequest<AiPolicyDocument>(`/documents/${encodeURIComponent(id)}/upload`, {
			method: "PUT",
			companyId,
			body: formData,
		});
	},

	delete: (companyId: string | number, id: string) =>
		aiRequest<void>(`/documents/${encodeURIComponent(id)}`, {
			method: "DELETE",
			companyId,
		}),

	search: (
		companyId: string | number,
		input: { query: string; topK?: number; minSimilarity?: number },
	) =>
		aiRequest<RagSearchResponse>("/documents/search", {
			method: "POST",
			companyId,
			json: input,
		}),
};

export const aiCopilotApi = {
	listConversations: (companyId?: string | number | null, page = 0, size = 15) =>
		aiRequest<AiPagedResponse<AiConversation>>(
			`/conversations?page=${page}&size=${size}`,
			{ companyId },
		),

	getConversation: (id: string, companyId?: string | number | null) =>
		aiRequest<AiConversation>(`/conversations/${encodeURIComponent(id)}`, { companyId }),

	decideApproval: (
		approvalId: string,
		action: "approve" | "reject",
		reason: string,
		companyId?: string | number | null,
	) =>
		aiRequest<ApprovalActionResponse>(
			`/approvals/${encodeURIComponent(approvalId)}/${action}`,
			{
				method: "POST",
				companyId,
				json: { reason },
			},
		),

	async streamRun(
		payload: SubmitAgentRunPayload,
		handlers: {
			companyId?: string | number | null;
			signal?: AbortSignal;
			onEvent: (event: AgentRunEvent) => void;
		},
	): Promise<AgentRunEvent | null> {
		const idempotencyKey =
			payload.idempotencyKey ||
			(typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
				? `ui-${crypto.randomUUID()}`
				: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

		const headers = buildAiHeaders(handlers.companyId, {
			"Content-Type": "application/json",
			Accept: "text/event-stream",
			"Idempotency-Key": idempotencyKey,
		});

		const response = await fetch(`${AI_PROXY_BASE}/agent/runs/stream`, {
			method: "POST",
			headers,
			body: JSON.stringify({ ...payload, idempotencyKey }),
			signal: handlers.signal,
			cache: "no-store",
		});

		if (!response.ok) {
			throw await parseAiError(response);
		}
		if (!response.body) {
			throw new AiAgentError("Streaming response body was empty.", 502);
		}

		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = "";
		let lastEvent: AgentRunEvent | null = null;

		const dispatchFrame = (rawFrame: string) => {
			const lines = rawFrame.split(/\r?\n/);
			const dataLines: string[] = [];
			for (const line of lines) {
				if (line.startsWith("data:")) {
					dataLines.push(line.slice(5).trimStart());
				}
			}
			if (dataLines.length === 0) return;
			const rawJson = dataLines.join("\n").trim();
			if (!rawJson) return;
			try {
				const parsed = JSON.parse(rawJson) as AgentRunEvent;
				lastEvent = parsed;
				handlers.onEvent(parsed);
			} catch {
				// Ignore malformed keepalive/comment frames
			}
		};

		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			const parts = buffer.split(/\r?\n\r?\n/);
			buffer = parts.pop() || "";
			for (const part of parts) {
				if (part.trim()) dispatchFrame(part);
			}
		}

		if (buffer.trim()) {
			dispatchFrame(buffer);
		}

		return lastEvent;
	},
};
