"use client";

import { useCompanyContext } from "@/components/providers/company-context";
import { ModernButton } from "@/components/ui-custom/modern-button";
import {
	DataTable,
	type ColumnDef,
	type RowAction,
} from "@/components/ui-custom/data-table";
import {
	ModernInput,
	ModernSelect,
	ModernTextarea,
} from "@/components/ui-custom/form-controls";
import {
	ModernModal,
	ModernModalBody,
	ModernModalCancelButton,
	ModernModalFooter,
	ModernModalSubmitButton,
} from "@/components/ui-custom/modal";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
	aiPolicyApi,
	type AiPolicyDocument,
	type RagSearchResponse,
} from "@/lib/api/ai-agent";
import { useQuery } from "@tanstack/react-query";
import {
	Building2,
	CheckCircle2,
	FileText,
	FileUp,
	Loader2,
	Pencil,
	Plus,
	Search,
	ShieldAlert,
	Trash2,
	UploadCloud,
} from "lucide-react";
import React, { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";

type PolicyModalState =
	| { kind: "closed" }
	| { kind: "add-text" }
	| { kind: "upload-file" }
	| { kind: "edit-text"; doc: AiPolicyDocument }
	| { kind: "replace-file"; doc: AiPolicyDocument }
	| { kind: "delete"; doc: AiPolicyDocument };

const SOURCE_TYPE_OPTIONS = [
	{
		value: "TEXT",
		label: "TEXT (Standard Policy Text)",
		description: "Structured or plain text company policy rules",
	},
	{
		value: "MANUAL",
		label: "MANUAL (Admin Policy Entry)",
		description: "Operator-curated policy guideline entry",
	},
];

export function PolicyDocumentsManager() {
	const { isSystemAdmin, selectedCompanyId, selectedCompany } = useCompanyContext();
	const searchInputId = useId();
	const fileInputId = useId();

	const [mounted, setMounted] = useState(false);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(10);
	const [tableSearch, setTableSearch] = useState("");

	const [modal, setModal] = useState<PolicyModalState>({ kind: "closed" });
	const [isMutating, setIsMutating] = useState(false);

	// Text / Edit form state
	const [title, setTitle] = useState("");
	const [sourceType, setSourceType] = useState<"TEXT" | "MANUAL">("TEXT");
	const [sourceRef, setSourceRef] = useState("");
	const [content, setContent] = useState("");

	// File Upload / Replace form state
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [fileTitle, setFileTitle] = useState("");
	const [fileSourceRef, setFileSourceRef] = useState("");

	// Retrieval tester state
	const [searchQuery, setSearchQuery] = useState("");
	const [searchResult, setSearchResult] = useState<RagSearchResponse | null>(null);
	const [isSearching, setIsSearching] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	// Reset table page and search preview when the global Company Context changes
	useEffect(() => {
		setPage(1);
		setTableSearch("");
		setSearchResult(null);
	}, [selectedCompanyId]);

	const {
		data: documentsPage,
		isLoading: loadingDocs,
		isError: isDocsError,
		error: docsError,
		refetch: refetchDocs,
	} = useQuery({
		queryKey: ["ai-policy-documents", selectedCompanyId, page, pageSize],
		queryFn: () =>
			aiPolicyApi.list(selectedCompanyId!, {
				page: Math.max(0, page - 1),
				size: pageSize,
			}),
		enabled: mounted && isSystemAdmin && Boolean(selectedCompanyId),
		retry: false,
	});

	const resetTextModal = (doc?: AiPolicyDocument) => {
		setTitle(doc?.title || "");
		setSourceType(doc?.sourceType === "MANUAL" ? "MANUAL" : "TEXT");
		setSourceRef(doc?.sourceRef || "");
		setContent("");
	};

	const resetFileModal = (doc?: AiPolicyDocument) => {
		setSelectedFile(null);
		setFileTitle(doc?.title || "");
		setFileSourceRef(doc?.sourceRef || "");
	};

	const filteredDocs = useMemo(() => {
		const raw = documentsPage?.content || [];
		const q = tableSearch.trim().toLowerCase();
		if (!q) return raw;
		return raw.filter(
			(d) =>
				d.title.toLowerCase().includes(q) ||
				(d.sourceRef || "").toLowerCase().includes(q) ||
				d.sourceType.toLowerCase().includes(q),
		);
	}, [documentsPage?.content, tableSearch]);

	const columns = useMemo<ColumnDef<AiPolicyDocument>[]>(
		() => [
			{
				id: "title",
				header: "Policy Title",
				accessorKey: "title",
				sortable: true,
				cell: ({ row }) => (
					<div className="min-w-0">
						<div className="font-semibold text-slate-900 dark:text-white truncate">
							{row.title}
						</div>
						{row.sourceRef && (
							<div className="text-xs font-mono text-slate-500 truncate">
								{row.sourceRef}
							</div>
						)}
					</div>
				),
			},
			{
				id: "sourceType",
				header: "Format",
				accessorKey: "sourceType",
				sortable: true,
				cell: ({ row }) => (
					<Badge variant="outline" className="text-[11px] font-mono">
						{row.sourceType}
					</Badge>
				),
			},
			{
				id: "chunkCount",
				header: "Chunks",
				accessorKey: "chunkCount",
				sortable: true,
				align: "center",
				cell: ({ row }) => (
					<span className="font-semibold text-slate-700 dark:text-slate-300">
						{row.chunkCount}
					</span>
				),
			},
			{
				id: "status",
				header: "Status",
				accessorKey: "status",
				sortable: true,
				cell: ({ row }) => (
					<Badge
						variant={row.status === "ACTIVE" ? "default" : "secondary"}
						className={
							row.status === "ACTIVE"
								? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
								: ""
						}
					>
						{row.status}
					</Badge>
				),
			},
			{
				id: "updatedAt",
				header: "Last Updated",
				accessorKey: "updatedAt",
				sortable: true,
				cell: ({ row }) => (
					<span className="text-xs text-slate-500 whitespace-nowrap">
						{new Date(row.updatedAt).toLocaleString()}
					</span>
				),
			},
		],
		[],
	);

	const rowActions = useMemo<RowAction<AiPolicyDocument>[]>(
		() => [
			{
				id: "edit-text",
				label: "Edit Policy Text",
				icon: <Pencil className="size-4" />,
				onClick: (doc) => {
					resetTextModal(doc);
					setModal({ kind: "edit-text", doc });
				},
			},
			{
				id: "replace-file",
				label: "Replace with File",
				icon: <FileUp className="size-4" />,
				onClick: (doc) => {
					resetFileModal(doc);
					setModal({ kind: "replace-file", doc });
				},
			},
			{
				id: "delete",
				label: "Delete Policy",
				icon: <Trash2 className="size-4" />,
				variant: "destructive",
				onClick: (doc) => setModal({ kind: "delete", doc }),
			},
		],
		[],
	);

	if (!mounted) {
		return (
			<div className="flex items-center justify-center py-20 text-slate-500">
				<Loader2 className="size-6 animate-spin mr-2" />
				<span>Loading policy management...</span>
			</div>
		);
	}

	if (!isSystemAdmin) {
		return (
			<Card className="max-w-xl mx-auto mt-10 border-rose-200 dark:border-rose-900">
				<CardHeader>
					<div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
						<ShieldAlert className="size-6 shrink-0" />
						<div>
							<CardTitle>System Admin Access Required</CardTitle>
							<CardDescription>
								Only platform accounts with the SYSTEM_ADMIN role can manage AI policy documents across companies.
							</CardDescription>
						</div>
					</div>
				</CardHeader>
			</Card>
		);
	}

	const handleSubmitText = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCompanyId) {
			toast.error("Please select a company from the top-right Company Context selector.");
			return;
		}
		if (!title.trim() || !content.trim()) {
			toast.error("Policy title and content are required.");
			return;
		}
		setIsMutating(true);
		try {
			const payload = {
				title: title.trim(),
				sourceType,
				sourceRef: sourceRef.trim() || undefined,
				content: content.trim(),
			};
			if (modal.kind === "edit-text") {
				await aiPolicyApi.updateText(selectedCompanyId, modal.doc.id, payload);
				toast.success(`Updated policy "${title.trim()}"`);
			} else {
				const created = await aiPolicyApi.ingestText(selectedCompanyId, payload);
				toast.success(
					created.deduplicated
						? `Policy "${created.title}" matched existing active version`
						: `Added policy "${created.title}" (${created.chunkCount} chunks)`,
				);
			}
			setModal({ kind: "closed" });
			await refetchDocs();
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : "Failed to save policy");
		} finally {
			setIsMutating(false);
		}
	};

	const handleSubmitFile = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCompanyId) {
			toast.error("Please select a company from the top-right Company Context selector.");
			return;
		}
		if (!selectedFile) {
			toast.error("Please choose a PDF, DOCX, TXT, or Markdown file.");
			return;
		}
		setIsMutating(true);
		try {
			const payload = {
				file: selectedFile,
				title: fileTitle.trim() || undefined,
				sourceRef: fileSourceRef.trim() || undefined,
			};
			if (modal.kind === "replace-file") {
				await aiPolicyApi.replaceFile(selectedCompanyId, modal.doc.id, payload);
				toast.success(`Replaced policy document with "${selectedFile.name}"`);
			} else {
				const uploaded = await aiPolicyApi.uploadFile(selectedCompanyId, payload);
				toast.success(
					uploaded.deduplicated
						? `File "${uploaded.title}" matched existing active version`
						: `Uploaded "${uploaded.title}" (${uploaded.chunkCount} chunks)`,
				);
			}
			setModal({ kind: "closed" });
			await refetchDocs();
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : "Failed to upload policy file");
		} finally {
			setIsMutating(false);
		}
	};

	const handleConfirmDelete = async () => {
		if (modal.kind !== "delete" || !selectedCompanyId) return;
		setIsMutating(true);
		try {
			await aiPolicyApi.delete(selectedCompanyId, modal.doc.id);
			toast.success(`Deleted policy "${modal.doc.title}"`);
			setModal({ kind: "closed" });
			await refetchDocs();
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : "Failed to delete policy");
		} finally {
			setIsMutating(false);
		}
	};

	const handleSearchTest = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCompanyId || !searchQuery.trim()) return;
		setIsSearching(true);
		try {
			const result = await aiPolicyApi.search(selectedCompanyId, {
				query: searchQuery.trim(),
				topK: 5,
			});
			setSearchResult(result);
		} catch (err: unknown) {
			toast.error(err instanceof Error ? err.message : "Policy search failed");
		} finally {
			setIsSearching(false);
		}
	};

	const totalElements = documentsPage?.page?.totalElements ?? filteredDocs.length;

	return (
		<div className="space-y-6">
			{/* Page Header reflecting global Company Context */}
			<div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
				<div className="space-y-1.5">
					<div className="flex flex-wrap items-center gap-2">
						<Badge
							variant="outline"
							className="border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold"
						>
							SYSTEM_ADMIN
						</Badge>
						<h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
							AI Company Policy Documents
						</h1>
					</div>
					<p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
						<span>Managing indexed RAG policy documents for:</span>
						<span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
							<Building2 className="size-3.5" />
							{selectedCompany?.name
								? `${selectedCompany.name} (#${selectedCompany.id})`
								: selectedCompanyId
									? `Company #${selectedCompanyId}`
									: "No Company Selected (use header Company Context)"}
						</span>
					</p>
				</div>
			</div>

			{!selectedCompanyId ? (
				<Card className="border-amber-200 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/20">
					<CardHeader>
						<CardTitle className="text-base flex items-center gap-2">
							<Building2 className="size-5 text-amber-600" />
							Select a Company Context
						</CardTitle>
						<CardDescription>
							Use the global <strong>Company Context</strong> dropdown in the top header bar to choose which company&apos;s AI policy documents you want to view, upload, update, or delete.
						</CardDescription>
					</CardHeader>
				</Card>
			) : (
				<>
					{/* Custom DataTable */}
					<DataTable<AiPolicyDocument>
						data={filteredDocs}
						columns={columns}
						getRowId={(row) => row.id}
						title={
							selectedCompany?.name
								? `${selectedCompany.name} — Policy Knowledge Base`
								: `Company #${selectedCompanyId} — Policy Knowledge Base`
						}
						titleIcon={<FileText className="size-5 text-primary" />}
						searchable
						searchPlaceholder="Filter policies by title, reference, or format..."
						searchValue={tableSearch}
						onSearchChange={setTableSearch}
						hideImportExport
						manualPagination
						page={page}
						pageSize={pageSize}
						totalCount={totalElements}
						onPageChange={setPage}
						onPageSizeChange={(nextSize) => {
							setPageSize(nextSize);
							setPage(1);
						}}
						isLoading={loadingDocs}
						isError={isDocsError}
						error={docsError}
						onRetry={() => void refetchDocs()}
						onRefresh={() => void refetchDocs()}
						emptyStateTitle="No policies indexed for this company yet"
						emptyStateDescription="Upload a PDF, DOCX, TXT, or Markdown policy file or add a policy text entry to ground CRM AI responses."
						actions={rowActions}
						primaryAction={
							<ModernButton
								type="button"
								variant="primary"
								size="sm"
								rounded="xl"
								leftIcon={<UploadCloud className="size-4" />}
								onClick={() => {
									resetFileModal();
									setModal({ kind: "upload-file" });
								}}
							>
								Upload Policy File
							</ModernButton>
						}
						toolbarActions={
							<ModernButton
								type="button"
								variant="outline"
								size="sm"
								rounded="xl"
								leftIcon={<Plus className="size-4" />}
								onClick={() => {
									resetTextModal();
									setModal({ kind: "add-text" });
								}}
							>
								Add Policy Text
							</ModernButton>
						}
					/>

					{/* Semantic Policy Retrieval Test Card */}
					<Card className="border-slate-200/80 dark:border-slate-800 shadow-xs">
						<CardHeader className="pb-3">
							<CardTitle className="text-base font-bold flex items-center gap-2">
								<Search className="size-4 text-primary" />
								Verify Policy Retrieval (RAG Test)
							</CardTitle>
							<CardDescription>
								Test an employee question against{" "}
								{selectedCompany?.name || `Company #${selectedCompanyId}`}&apos;s indexed policy chunks.
							</CardDescription>
						</CardHeader>
						<CardContent className="space-y-4">
							<search>
								<form
									onSubmit={(e) => void handleSearchTest(e)}
									className="flex flex-col sm:flex-row sm:items-end gap-2.5"
								>
									<ModernInput
										id={searchInputId}
										containerClassName="flex-1"
										value={searchQuery}
										onChange={(e) => setSearchQuery(e.target.value)}
										leftIcon={<Search className="size-4" />}
										clearable
										onClear={() => {
											setSearchQuery("");
											setSearchResult(null);
										}}
										placeholder="e.g., What is the maximum credit discount allowed without manager approval?"
									/>
									<ModernButton
										type="submit"
										variant="primary"
										size="md"
										rounded="xl"
										isLoading={isSearching}
										loadingText="Searching..."
										disabled={!searchQuery.trim()}
									>
										Test Search
									</ModernButton>
								</form>
							</search>

							{searchResult && (
								<div className="space-y-2.5">
									<div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
										<CheckCircle2 className="size-3.5 text-emerald-500" />
										<span>
											{searchResult.chunks.length} chunk(s) retrieved in{" "}
											{searchResult.retrievalLatencyMs} ms (RAG tokens:{" "}
											{searchResult.ragTokensUsed})
										</span>
									</div>
									{searchResult.chunks.length === 0 ? (
										<p className="text-xs text-slate-500">
											No matching policy chunks above similarity threshold.
										</p>
									) : (
										<div className="grid gap-2.5">
											{searchResult.chunks.map((chunk) => (
												<div
													key={chunk.chunkId}
													className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-1"
												>
													<div className="flex items-center justify-between text-xs">
														<span className="font-bold text-slate-900 dark:text-white">
															{chunk.documentTitle} (chunk #{chunk.chunkIndex})
														</span>
														<Badge variant="outline" className="text-[10px] font-mono">
															score {(chunk.similarityScore * 100).toFixed(1)}%
														</Badge>
													</div>
													<p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
														{chunk.content}
													</p>
												</div>
											))}
										</div>
									)}
								</div>
							)}
						</CardContent>
					</Card>
				</>
			)}

			{/* Modal: Add or Edit Text Policy */}
			<ModernModal
				isOpen={modal.kind === "add-text" || modal.kind === "edit-text"}
				onClose={() => setModal({ kind: "closed" })}
				size="lg"
				title={modal.kind === "edit-text" ? "Update Policy Text" : "Add New Company Policy"}
				subtitle={
					selectedCompany?.name
						? `Company: ${selectedCompany.name} (#${selectedCompany.id})`
						: selectedCompanyId
							? `Company #${selectedCompanyId}`
							: undefined
				}
			>
				<form onSubmit={(e) => void handleSubmitText(e)}>
					<ModernModalBody className="space-y-4">
						<div className="grid gap-4 sm:grid-cols-2">
							<ModernInput
								label="Policy Title"
								name="title"
								value={title}
								onChange={(e) => setTitle(e.target.value)}
								placeholder="e.g., Refund & Credit Policy 2026"
								required
							/>

							<ModernSelect
								label="Source Type"
								name="sourceType"
								options={SOURCE_TYPE_OPTIONS}
								value={sourceType}
								onChange={(val) => setSourceType(val === "MANUAL" ? "MANUAL" : "TEXT")}
								required
							/>
						</div>

						<ModernInput
							label="Reference Code / URL (optional)"
							name="sourceRef"
							value={sourceRef}
							onChange={(e) => setSourceRef(e.target.value)}
							placeholder="e.g., POL-FIN-2026-01"
						/>

						<ModernTextarea
							label="Policy Content"
							name="content"
							value={content}
							onChange={(e) => setContent(e.target.value)}
							rows={8}
							placeholder="Write or paste the full company policy text..."
							helperText={
								modal.kind === "edit-text"
									? "Existing active chunks remain searchable if replacement embedding fails."
									: undefined
							}
							required
						/>
					</ModernModalBody>
					<ModernModalFooter>
						<ModernModalCancelButton onClick={() => setModal({ kind: "closed" })} />
						<ModernModalSubmitButton isLoading={isMutating}>
							{modal.kind === "edit-text" ? "Save Updated Policy" : "Create & Index Policy"}
						</ModernModalSubmitButton>
					</ModernModalFooter>
				</form>
			</ModernModal>

			{/* Modal: Upload or Replace File Policy */}
			<ModernModal
				isOpen={modal.kind === "upload-file" || modal.kind === "replace-file"}
				onClose={() => setModal({ kind: "closed" })}
				size="md"
				title={modal.kind === "replace-file" ? "Replace Policy File" : "Upload Policy Document"}
				subtitle="Supported formats: PDF, DOCX, TXT, Markdown"
			>
				<form onSubmit={(e) => void handleSubmitFile(e)}>
					<ModernModalBody className="space-y-4">
						<div className="space-y-1.5">
							<label
								htmlFor={fileInputId}
								className="text-xs font-semibold text-slate-700 dark:text-slate-300 block"
							>
								Select Document File <span className="text-rose-500">*</span>
							</label>
							<input
								id={fileInputId}
								type="file"
								accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
								onChange={(e) => {
									const file = e.target.files?.[0] || null;
									setSelectedFile(file);
									if (file && !fileTitle.trim()) {
										setFileTitle(file.name.replace(/\.[^.]+$/, ""));
									}
								}}
								required
								className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary hover:file:bg-primary/20 cursor-pointer"
							/>
						</div>

						<ModernInput
							label="Policy Title (optional, defaults to filename)"
							value={fileTitle}
							onChange={(e) => setFileTitle(e.target.value)}
							placeholder="e.g., Credit Control Handbook"
						/>

						<ModernInput
							label="Reference Code (optional)"
							value={fileSourceRef}
							onChange={(e) => setFileSourceRef(e.target.value)}
							placeholder="e.g., SOP-OPS-03"
						/>
					</ModernModalBody>
					<ModernModalFooter>
						<ModernModalCancelButton onClick={() => setModal({ kind: "closed" })} />
						<ModernModalSubmitButton isLoading={isMutating}>
							{modal.kind === "replace-file" ? "Upload Replacement" : "Upload & Index"}
						</ModernModalSubmitButton>
					</ModernModalFooter>
				</form>
			</ModernModal>

			{/* Modal: Delete Confirmation */}
			<ModernModal
				isOpen={modal.kind === "delete"}
				onClose={() => setModal({ kind: "closed" })}
				size="sm"
				title="Delete Policy Document"
			>
				<ModernModalBody>
					<p className="text-sm text-slate-600 dark:text-slate-300">
						Are you sure you want to delete{" "}
						<strong className="text-slate-900 dark:text-white">
							{modal.kind === "delete" ? modal.doc.title : ""}
						</strong>{" "}
						for{" "}
						<strong className="text-slate-900 dark:text-white">
							{selectedCompany?.name || `Company #${selectedCompanyId}`}
						</strong>
						? All indexed chunks for this policy will be purged from AI retrieval.
					</p>
				</ModernModalBody>
				<ModernModalFooter>
					<ModernModalCancelButton autoFocus onClick={() => setModal({ kind: "closed" })} />
					<ModernButton
						type="button"
						variant="destructive"
						size="md"
						rounded="xl"
						isLoading={isMutating}
						loadingText="Deleting..."
						onClick={() => void handleConfirmDelete()}
					>
						Delete Policy
					</ModernButton>
				</ModernModalFooter>
			</ModernModal>
		</div>
	);
}
