"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	productsApi,
	stocksApi,
	warehousesApi,
} from "@/lib/api/endpoints";
import { getErrorMessage } from "@/lib/api/client";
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
import { ClipboardCheck } from "lucide-react";
import { toast } from "sonner";

interface StockTakeModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSuccess?: () => void;
}

export function StockTakeModal({
	open,
	onOpenChange,
	onSuccess,
}: StockTakeModalProps) {
	const queryClient = useQueryClient();
	const [warehouseId, setWarehouseId] = useState<string>("");
	const [selectedVariantId, setSelectedVariantId] = useState<string>("");
	const [unitId, setUnitId] = useState<string>("");
	const [countedQuantity, setCountedQuantity] = useState<string>("0");
	const [notes, setNotes] = useState<string>("");

	const { data: warehousesData } = useQuery({
		queryKey: ["warehouses-all"],
		queryFn: () => warehousesApi.list({ limit: 100 }),
		enabled: open,
	});

	const { data: productsData } = useQuery({
		queryKey: ["products-all-stock"],
		queryFn: () => productsApi.list({ limit: 500 }),
		enabled: open,
	});

	const variantOptions = useMemo(() => {
		const list: Array<{ value: string; label: string }> = [];
		(productsData?.items || []).forEach((p: any) => {
			if (Array.isArray(p.variants) && p.variants.length > 0) {
				p.variants.forEach((v: any) => {
					list.push({
						value: String(v.id || v.variantId),
						label: `${p.name} — ${v.name || "Default"} (${v.sku || "No SKU"})`,
					});
				});
			}
		});
		return list;
	}, [productsData]);

	const { data: variantUnits = [] } = useQuery({
		queryKey: ["variant-units-stocktake", selectedVariantId],
		queryFn: () => productsApi.getVariantUnits(selectedVariantId),
		enabled: open && Boolean(selectedVariantId),
	});

	const unitOptions = useMemo(() => {
		return (variantUnits || []).map((u: any) => ({
			value: String(u.unitId ?? u.id),
			label: `${u.unitName || u.name || "Unit"} (${u.baseQuantity ?? 1}× base)`,
			isBase: Boolean(u.isBase),
		}));
	}, [variantUnits]);

	useEffect(() => {
		if (!open) return;
		const whs = warehousesData?.items || [];
		if (whs.length > 0 && !warehouseId) {
			const def = whs.find((w) => w.isDefault) || whs[0];
			setWarehouseId(String(def.id));
		}
	}, [open, warehousesData, warehouseId]);

	useEffect(() => {
		if (unitOptions.length > 0 && !unitOptions.some((u) => u.value === unitId)) {
			const base = unitOptions.find((u) => u.isBase) || unitOptions[0];
			setUnitId(base.value);
		}
	}, [unitOptions, unitId]);

	const stockTakeMutation = useMutation({
		mutationFn: async () => {
			const qty = Number(countedQuantity);
			if (!warehouseId) throw new Error("Select a warehouse");
			if (!selectedVariantId || !unitId) throw new Error("Select a product variant and unit");
			if (!Number.isFinite(qty) || qty < 0) throw new Error("Counted quantity cannot be negative");

			return stocksApi.stockTake({
				warehouseId: Number(warehouseId),
				items: [
					{
						variantId: Number(selectedVariantId),
						unitId: Number(unitId),
						countedQuantity: qty,
						notes: notes.trim() || undefined,
					},
				],
			});
		},
		onSuccess: () => {
			toast.success("Physical stock-take reconciled successfully!");
			queryClient.invalidateQueries({ queryKey: ["stocks"] });
			queryClient.invalidateQueries({ queryKey: ["stocks-search-v1"] });
			queryClient.invalidateQueries({ queryKey: ["stocks-low-stock-v1"] });
			queryClient.invalidateQueries({ queryKey: ["stocks-out-of-stock-v1"] });
			queryClient.invalidateQueries({ queryKey: ["stock-movements"] });
			onOpenChange(false);
			setNotes("");
			onSuccess?.();
		},
		onError: (err) => toast.error(getErrorMessage(err)),
	});

	return (
		<ModernModal
			isOpen={open}
			onClose={() => onOpenChange(false)}
			title="Physical Stock-Take"
			subtitle="Record actual physical count in a warehouse to reconcile any stock discrepancy."
			icon={
				<div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/60">
					<ClipboardCheck className="h-5 w-5" />
				</div>
			}
			size="md"
			isLoading={stockTakeMutation.isPending}
			footer={
				<ModernModalFooter>
					<ModernModalCancelButton onClick={() => onOpenChange(false)} label="Cancel" />
					<ModernModalSubmitButton
						onClick={() => stockTakeMutation.mutate()}
						disabled={stockTakeMutation.isPending || !warehouseId || !selectedVariantId || !unitId}
						isLoading={stockTakeMutation.isPending}
						loadingText="Reconciling..."
						label="Submit Stock-Take"
						icon={<ClipboardCheck className="h-4 w-4 shrink-0" />}
						className="bg-amber-600 hover:bg-amber-700 text-white"
					/>
				</ModernModalFooter>
			}
		>
			<div className="space-y-3.5">
				<div className="space-y-1">
					<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
						Warehouse
					</label>
					<ModernSelect
						value={warehouseId}
						onChange={setWarehouseId}
						placeholder="Select warehouse"
						options={(warehousesData?.items || []).map((w) => ({
							value: String(w.id),
							label: w.name,
						}))}
						className="h-9 text-xs"
					/>
				</div>

				<div className="space-y-1">
					<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
						Product Variant
					</label>
					<ModernSelect
						value={selectedVariantId}
						onChange={(val) => {
							setSelectedVariantId(val);
							setUnitId("");
						}}
						placeholder="Select product variant"
						options={variantOptions}
						className="h-9 text-xs"
					/>
				</div>

				<div className="grid grid-cols-2 gap-3">
					<div className="space-y-1">
						<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
							Unit
						</label>
						<ModernSelect
							value={unitId}
							onChange={setUnitId}
							placeholder="Select unit"
							options={unitOptions}
							className="h-9 text-xs"
						/>
					</div>

					<div className="space-y-1">
						<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
							Actual Counted Quantity
						</label>
						<Input
							type="number"
							min={0}
							value={countedQuantity}
							onChange={(e) => setCountedQuantity(e.target.value)}
							className="h-9 font-mono text-xs"
						/>
					</div>
				</div>

				<ModernTextarea
					label="Audit Notes (Optional)"
					placeholder="Shelf count verification or variance reason..."
					rows={2}
					value={notes}
					onChange={(e) => setNotes(e.target.value)}
					className="text-xs"
				/>
			</div>
		</ModernModal>
	);
}
