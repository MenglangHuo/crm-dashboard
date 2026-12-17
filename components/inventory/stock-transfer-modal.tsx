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
import { ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";

interface StockTransferModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSuccess?: () => void;
}

export function StockTransferModal({
	open,
	onOpenChange,
	onSuccess,
}: StockTransferModalProps) {
	const queryClient = useQueryClient();
	const [selectedVariantId, setSelectedVariantId] = useState<string>("");
	const [unitId, setUnitId] = useState<string>("");
	const [fromWarehouseId, setFromWarehouseId] = useState<string>("");
	const [toWarehouseId, setToWarehouseId] = useState<string>("");
	const [quantity, setQuantity] = useState<string>("1");
	const [reason, setReason] = useState<string>("REBALANCE");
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
		const list: Array<{ value: string; label: string; productId: number | string }> = [];
		(productsData?.items || []).forEach((p: any) => {
			if (Array.isArray(p.variants) && p.variants.length > 0) {
				p.variants.forEach((v: any) => {
					list.push({
						value: String(v.id || v.variantId),
						label: `${p.name} — ${v.name || "Default"} (${v.sku || "No SKU"})`,
						productId: p.id,
					});
				});
			}
		});
		return list;
	}, [productsData]);

	const { data: variantUnits = [] } = useQuery({
		queryKey: ["variant-units-transfer", selectedVariantId],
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
		if (whs.length >= 1 && !fromWarehouseId) {
			const def = whs.find((w) => w.isDefault) || whs[0];
			setFromWarehouseId(String(def.id));
		}
		if (whs.length >= 2 && !toWarehouseId) {
			const other = whs.find((w) => String(w.id) !== fromWarehouseId) || whs[1];
			if (other) setToWarehouseId(String(other.id));
		}
	}, [open, warehousesData, fromWarehouseId, toWarehouseId]);

	useEffect(() => {
		if (unitOptions.length > 0 && !unitOptions.some((u) => u.value === unitId)) {
			const base = unitOptions.find((u) => u.isBase) || unitOptions[0];
			setUnitId(base.value);
		}
	}, [unitOptions, unitId]);

	const transferMutation = useMutation({
		mutationFn: async () => {
			const qty = Number(quantity);
			if (!selectedVariantId || !unitId) throw new Error("Select a product variant and unit");
			if (!fromWarehouseId || !toWarehouseId) throw new Error("Select source and destination warehouses");
			if (fromWarehouseId === toWarehouseId) throw new Error("Source and destination warehouses must differ");
			if (!Number.isFinite(qty) || qty < 1) throw new Error("Quantity must be at least 1");

			return stocksApi.transfer({
				variantId: Number(selectedVariantId),
				unitId: Number(unitId),
				fromWarehouseId: Number(fromWarehouseId),
				toWarehouseId: Number(toWarehouseId),
				quantity: qty,
				reason: reason || "REBALANCE",
				notes: notes.trim() || undefined,
			});
		},
		onSuccess: () => {
			toast.success("Stock transferred between warehouses successfully!");
			queryClient.invalidateQueries({ queryKey: ["stocks"] });
			queryClient.invalidateQueries({ queryKey: ["stocks-search-v1"] });
			queryClient.invalidateQueries({ queryKey: ["stocks-low-stock-v1"] });
			queryClient.invalidateQueries({ queryKey: ["stocks-out-of-stock-v1"] });
			queryClient.invalidateQueries({ queryKey: ["stock-movements"] });
			onOpenChange(false);
			setNotes("");
			setQuantity("1");
			onSuccess?.();
		},
		onError: (err) => toast.error(getErrorMessage(err)),
	});

	const warehouses = warehousesData?.items || [];

	return (
		<ModernModal
			isOpen={open}
			onClose={() => onOpenChange(false)}
			title="Inter-Warehouse Stock Transfer"
			subtitle="Move available physical stock atomically from one warehouse to another."
			icon={
				<div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/60">
					<ArrowLeftRight className="h-5 w-5" />
				</div>
			}
			size="md"
			isLoading={transferMutation.isPending}
			footer={
				<ModernModalFooter>
					<ModernModalCancelButton onClick={() => onOpenChange(false)} label="Cancel" />
					<ModernModalSubmitButton
						onClick={() => transferMutation.mutate()}
						disabled={transferMutation.isPending || !selectedVariantId || !unitId || !fromWarehouseId || !toWarehouseId}
						isLoading={transferMutation.isPending}
						loadingText="Transferring..."
						label="Transfer Stock"
						icon={<ArrowLeftRight className="h-4 w-4 shrink-0" />}
						className="bg-sky-600 hover:bg-sky-700 text-white"
					/>
				</ModernModalFooter>
			}
		>
			<div className="space-y-3.5">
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
							Quantity
						</label>
						<Input
							type="number"
							min={1}
							value={quantity}
							onChange={(e) => setQuantity(e.target.value)}
							className="h-9 font-mono text-xs"
						/>
					</div>
				</div>

				<div className="grid grid-cols-2 gap-3">
					<div className="space-y-1">
						<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
							From Warehouse
						</label>
						<ModernSelect
							value={fromWarehouseId}
							onChange={setFromWarehouseId}
							placeholder="Source warehouse"
							options={warehouses.map((w) => ({
								value: String(w.id),
								label: w.name,
							}))}
							className="h-9 text-xs"
						/>
					</div>

					<div className="space-y-1">
						<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
							To Warehouse
						</label>
						<ModernSelect
							value={toWarehouseId}
							onChange={setToWarehouseId}
							placeholder="Destination warehouse"
							options={warehouses.map((w) => ({
								value: String(w.id),
								label: w.name,
							}))}
							className="h-9 text-xs"
						/>
					</div>
				</div>

				<div className="space-y-1">
					<label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
						Reason
					</label>
					<ModernSelect
						value={reason}
						onChange={setReason}
						options={[
							{ value: "REBALANCE", label: "Warehouse Rebalance" },
							{ value: "DEMAND", label: "Regional Demand" },
							{ value: "OVERFLOW", label: "Storage Overflow" },
							{ value: "FULFILLMENT", label: "Order Fulfillment" },
						]}
						className="h-9 text-xs"
					/>
				</div>

				<ModernTextarea
					label="Transfer Notes (Optional)"
					placeholder="Driver, seal number, or internal transfer notes..."
					rows={2}
					value={notes}
					onChange={(e) => setNotes(e.target.value)}
					className="text-xs"
				/>
			</div>
		</ModernModal>
	);
}
