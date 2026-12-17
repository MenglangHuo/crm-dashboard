"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	inventoryImportsApi,
	warehousesApi,
} from "@/lib/api/endpoints";
import { getErrorMessage } from "@/lib/api/client";
import type { InventoryImport, ReceiveImportItemInput } from "@/lib/types";
import {
	ModernModal,
	ModernModalFooter,
	ModernModalCancelButton,
	ModernModalSubmitButton,
} from "@/components/ui-custom/modal";
import {
	ModernSelect,
	ModernTextarea,
} from "@/components/ui-custom/form-controls";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PackageCheck, Building2, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface ReceiveImportModalProps {
	importData: InventoryImport | null;
	open: boolean;
	onClose: () => void;
	onSuccess?: () => void;
}

interface ReceiveLineState {
	importItemId: number | string;
	productName: string;
	variantName?: string;
	variantSku: string;
	unitName: string;
	orderedQty: number;
	receivedQuantity: number;
	damagedQuantity: number;
	notes: string;
}

export function ReceiveImportModal({
	importData,
	open,
	onClose,
	onSuccess,
}: ReceiveImportModalProps) {
	const queryClient = useQueryClient();
	const [warehouseId, setWarehouseId] = useState<string>("");
	const [notes, setNotes] = useState<string>("");
	const [lines, setLines] = useState<ReceiveLineState[]>([]);

	const { data: fullImport, isLoading: isLoadingDetail } = useQuery({
		queryKey: ["inventory-import-detail", importData?.id],
		queryFn: () => inventoryImportsApi.get(importData!.id),
		enabled: open && Boolean(importData?.id),
	});

	const { data: warehousesData } = useQuery({
		queryKey: ["warehouses-all"],
		queryFn: () => warehousesApi.list({ limit: 100 }),
		enabled: open,
	});

	const effectiveImport = fullImport || importData;

	useEffect(() => {
		if (!open || !effectiveImport) return;
		const defaultWh =
			effectiveImport.warehouseId ||
			warehousesData?.items?.find((w) => w.isDefault)?.id ||
			warehousesData?.items?.[0]?.id;
		setWarehouseId(defaultWh ? String(defaultWh) : "");
		setNotes("");

		const itemRows = effectiveImport.items || [];
		setLines(
			itemRows.map((it) => ({
				importItemId: it.id || 0,
				productName: it.productName || "Item",
				variantName: it.variantName,
				variantSku: it.sku || "",
				unitName: it.unitName || "Pcs",
				orderedQty: Number(it.quantity) || 0,
				receivedQuantity: Number(it.quantity) || 0,
				damagedQuantity: 0,
				notes: "",
			})),
		);
	}, [open, effectiveImport, warehousesData]);

	const receiveMutation = useMutation({
		mutationFn: async () => {
			if (!effectiveImport?.id) throw new Error("Missing import ID");
			const items: ReceiveImportItemInput[] = lines.map((l) => ({
				importItemId: Number(l.importItemId),
				variantSku: l.variantSku || undefined,
				receivedQuantity: Math.max(0, Number(l.receivedQuantity) || 0),
				damagedQuantity: Math.max(0, Number(l.damagedQuantity) || 0),
				notes: l.notes.trim() || undefined,
			}));
			return inventoryImportsApi.receive(effectiveImport.id, {
				warehouseId: warehouseId ? Number(warehouseId) : undefined,
				notes: notes.trim() || undefined,
				items,
			});
		},
		onSuccess: () => {
			const refNo =
				effectiveImport?.referenceNo ||
				effectiveImport?.importNo ||
				`IMP-${effectiveImport?.id}`;
			toast.success(`Import ${refNo} received into warehouse stock!`);
			queryClient.invalidateQueries({ queryKey: ["inventory-imports"] });
			queryClient.invalidateQueries({ queryKey: ["inventory-import-detail"] });
			queryClient.invalidateQueries({ queryKey: ["stocks"] });
			queryClient.invalidateQueries({ queryKey: ["stocks-search-v1"] });
			queryClient.invalidateQueries({ queryKey: ["stock-movements"] });
			onClose();
			onSuccess?.();
		},
		onError: (err) => toast.error(getErrorMessage(err)),
	});

	if (!open || !importData) return null;

	const refNo =
		effectiveImport?.referenceNo ||
		effectiveImport?.importNo ||
		`IMP-${effectiveImport?.id}`;

	return (
		<ModernModal
			isOpen={open}
			onClose={onClose}
			title={`Receive Import: ${refNo}`}
			subtitle="Confirm received quantities and damaged units to post draft shipment into warehouse stock."
			icon={
				<div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/60">
					<PackageCheck className="h-5 w-5" />
				</div>
			}
			size="lg"
			isLoading={receiveMutation.isPending}
			footer={
				<ModernModalFooter>
					<ModernModalCancelButton onClick={onClose} label="Cancel" />
					<ModernModalSubmitButton
						onClick={() => receiveMutation.mutate()}
						disabled={
							receiveMutation.isPending ||
							isLoadingDetail ||
							lines.length === 0 ||
							!warehouseId
						}
						isLoading={receiveMutation.isPending}
						loadingText="Receiving..."
						label="Confirm & Receive Stock"
						icon={<PackageCheck className="h-4 w-4 shrink-0" />}
						className="bg-emerald-600 hover:bg-emerald-700 text-white"
					/>
				</ModernModalFooter>
			}
		>
			{isLoadingDetail && lines.length === 0 ? (
				<div className="flex items-center justify-center py-12 gap-2 text-xs text-muted-foreground">
					<Loader2 className="h-4 w-4 animate-spin" />
					<span>Loading shipment manifest...</span>
				</div>
			) : (
				<div className="space-y-4">
					<div className="space-y-1.5">
						<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
							<Building2 className="h-3.5 w-3.5 text-emerald-600" />
							Receiving Warehouse
						</label>
						<ModernSelect
							value={warehouseId}
							onChange={setWarehouseId}
							placeholder="Select receiving warehouse"
							options={(warehousesData?.items || []).map((w) => ({
								value: String(w.id),
								label: w.name,
							}))}
							className="h-9 text-xs"
						/>
					</div>

					<div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
						<table className="w-full text-xs">
							<thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500">
								<tr>
									<th className="py-2 px-3 text-left">Item</th>
									<th className="py-2 px-3 text-right">Expected</th>
									<th className="py-2 px-3 text-right w-28">Received</th>
									<th className="py-2 px-3 text-right w-24">Damaged</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100 dark:divide-slate-800">
								{lines.map((line, idx) => (
									<tr key={`${line.importItemId}-${idx}`}>
										<td className="py-2.5 px-3">
											<div className="font-semibold text-slate-900 dark:text-slate-100">
												{line.productName}
											</div>
											<div className="flex items-center gap-1.5 mt-0.5">
												{line.variantSku && (
													<Badge
														variant="outline"
														className="text-[10px] font-mono px-1.5 py-0"
													>
														{line.variantSku}
													</Badge>
												)}
												<span className="text-[10px] text-muted-foreground">
													Unit: {line.unitName}
												</span>
											</div>
										</td>
										<td className="py-2.5 px-3 text-right font-mono font-semibold">
											{line.orderedQty}
										</td>
										<td className="py-2.5 px-3 text-right">
											<Input
												type="number"
												min={0}
												value={line.receivedQuantity}
												onChange={(e) => {
													const val = Math.max(0, Number(e.target.value) || 0);
													setLines((prev) =>
														prev.map((p, i) =>
															i === idx ? { ...p, receivedQuantity: val } : p,
														),
													);
												}}
												className="h-8 text-right font-mono text-xs"
											/>
										</td>
										<td className="py-2.5 px-3 text-right">
											<Input
												type="number"
												min={0}
												value={line.damagedQuantity}
												onChange={(e) => {
													const val = Math.max(0, Number(e.target.value) || 0);
													setLines((prev) =>
														prev.map((p, i) =>
															i === idx ? { ...p, damagedQuantity: val } : p,
														),
													);
												}}
												className="h-8 text-right font-mono text-xs"
											/>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<ModernTextarea
						label="Receiving Notes (Optional)"
						placeholder="Condition on arrival, seal check, or discrepancy notes..."
						rows={2}
						value={notes}
						onChange={(e) => setNotes(e.target.value)}
						className="text-xs"
					/>
				</div>
			)}
		</ModernModal>
	);
}
