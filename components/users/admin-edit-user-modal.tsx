"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
	ModernModal,
	ModernModalFooter,
	ModernModalCancelButton,
	ModernModalSubmitButton,
} from "@/components/ui-custom/modal";
import {
	ModernInput,
	ModernSelect,
	ModernDatePicker,
	ModernTextarea,
	ModernSwitch,
} from "@/components/ui-custom/form-controls";
import { RoleSelector } from "@/components/ui-custom/role-selector";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { getErrorMessage } from "@/lib/api/client";
import { usersApi, uploadService, fileUrl } from "@/lib/api/endpoints";
import { extractUserRoleIds } from "@/lib/role-utils";
import type { User, Role, Division, Department } from "@/lib/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	UserCog,
	User as UserIcon,
	Users,
	Smile,
	Briefcase,
	BadgeCheck,
	Phone,
	PhoneCall,
	ShieldAlert,
	MapPin,
	Calendar,
	FileText,
	Camera,
	Trash2,
	Loader2,
	Mail,
	AtSign,
	Building2,
	Layers,
	ShieldCheck,
	Tag,
	StickyNote,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

const adminEditUserSchema = z.object({
	username: z.string().min(3, "Username must be at least 3 characters"),
	email: z.string().email("Valid email is required"),
	firstname: z.string().min(1, "First name is required"),
	lastname: z.string().min(1, "Last name is required"),
	nickName: z.string().optional(),
	initial: z.string().optional(),
	gender: z.enum(["MALE", "FEMALE", "OTHER"]),
	dob: z.string().optional(),
	primaryPhone: z.string().min(5, "Primary phone number is required"),
	secondaryPhone: z.string().optional(),
	emergencyPhone: z.string().optional(),
	address: z.string().optional(),
	position: z.string().optional(),
	employeeCode: z.string().optional(),
	employmentDate: z.string().optional(),
	divisionId: z.string().optional(),
	departmentId: z.string().optional(),
	bio: z.string().optional(),
	remark: z.string().optional(),
	imageUrl: z.string().optional(),
	avatarKey: z.string().optional(),
	active: z.boolean(),
	isOrdering: z.boolean(),
	completedSetup: z.boolean(),
	roleIds: z.array(z.string()),
});

type AdminEditFormValues = z.infer<typeof adminEditUserSchema>;

interface AdminEditUserModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	user: User | null;
	roles?: Role[];
	divisions?: Division[];
	departments?: Department[];
	onSuccess?: (updatedUser: User) => void;
}

function normalizeGender(g?: string | null): "MALE" | "FEMALE" | "OTHER" {
	if (!g) return "MALE";
	const upper = String(g).toUpperCase();
	if (upper === "FEMALE") return "FEMALE";
	if (upper === "OTHER") return "OTHER";
	return "MALE";
}

function buildDefaultValues(
	u: User | null,
	roles: Role[] = [],
): AdminEditFormValues {
	const divId = u?.divisionId
		? String(u.divisionId)
		: (u as any)?.division?.id
			? String((u as any).division.id)
			: "";
	const deptId = u?.departmentId
		? String(u.departmentId)
		: (u as any)?.department?.id
			? String((u as any).department.id)
			: "";
	const isActive =
		u?.active !== undefined
			? Boolean(u.active)
			: u?.status
				? u.status.toLowerCase() === "active"
				: true;
	const extractedRoles = u ? extractUserRoleIds(u, roles).map(String) : [];

	return {
		username: u?.username || "",
		email: u?.email || "",
		firstname: u?.firstname || u?.firstName || "",
		lastname: u?.lastname || u?.lastName || "",
		nickName: u?.nickName || "",
		initial: u?.initial || "",
		gender: normalizeGender(u?.gender),
		dob: u?.dob || "",
		primaryPhone: u?.primaryPhone || u?.phone || u?.contact || "",
		secondaryPhone: u?.secondaryPhone || "",
		emergencyPhone: u?.emergencyPhone || "",
		address: u?.address || "",
		position: u?.position || "",
		employeeCode: u?.employeeCode || "",
		employmentDate: u?.employmentDate || "",
		divisionId: divId,
		departmentId: deptId,
		bio: u?.bio || "",
		remark: u?.remark || "",
		imageUrl: u?.imageUrl || u?.avatarUrl || u?.avatarKey || "",
		avatarKey: u?.avatarKey || "",
		active: isActive,
		isOrdering: Boolean(u?.isOrdering),
		completedSetup: Boolean(
			u?.completedSetup ?? u?.isCompletedSetup ?? u?.isCompleteSetup,
		),
		roleIds: extractedRoles,
	};
}

export function AdminEditUserModal({
	open,
	onOpenChange,
	user,
	roles = [],
	divisions = [],
	departments = [],
	onSuccess,
}: AdminEditUserModalProps) {
	const queryClient = useQueryClient();
	const [previewAvatar, setPreviewAvatar] = useState<string>("");
	const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
	const [isLoadingDetails, setIsLoadingDetails] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const form = useForm<AdminEditFormValues>({
		resolver: zodResolver(adminEditUserSchema),
		defaultValues: buildDefaultValues(user, roles),
	});

	// Sync form when modal opens or user changes, and fetch full user details
	useEffect(() => {
		if (!open || !user) return;
		let cancelled = false;

		form.reset(buildDefaultValues(user, roles));
		setPreviewAvatar("");

		setIsLoadingDetails(true);
		usersApi
			.get(user.id)
			.then((fullUser) => {
				if (cancelled || !fullUser) return;
				form.reset(buildDefaultValues(fullUser, roles));
			})
			.catch((err) => {
				console.warn("Could not fetch full user details for edit:", err);
			})
			.finally(() => {
				if (!cancelled) setIsLoadingDetails(false);
			});

		return () => {
			cancelled = true;
		};
	}, [open, user?.id]);

	const uploadAvatarFile = async (file: File) => {
		if (!file) return;
		if (!file.type.startsWith("image/")) {
			toast.error("Please select a valid image file (JPG, PNG, WEBP, etc.)");
			return;
		}
		if (file.size > 5 * 1024 * 1024) {
			toast.error("Image file size must not exceed 5MB");
			return;
		}

		const localPreview = URL.createObjectURL(file);
		setPreviewAvatar(localPreview);
		setIsUploadingAvatar(true);
		const toastId = toast.loading("Uploading profile image...");

		try {
			const res = await uploadService.uploadSingle(file, {
				isPublic: true,
				folder: "avatars",
			});
			const finalUrl = res.url || res.fileKey || "";
			form.setValue("imageUrl", finalUrl, { shouldDirty: true });
			form.setValue("avatarKey", finalUrl, { shouldDirty: true });

			if (user?.id) {
				try {
					await usersApi.updateUserImageUrl(user.id, finalUrl);
				} catch {
					// Will be saved with main PUT /users/{id} request
				}
			}

			toast.dismiss(toastId);
			toast.success("Profile image uploaded successfully!");
		} catch (error) {
			toast.dismiss(toastId);
			toast.error("Failed to upload profile image: " + getErrorMessage(error));
			setPreviewAvatar("");
		} finally {
			setIsUploadingAvatar(false);
		}
	};

	const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (file) uploadAvatarFile(file);
		if (e.target) e.target.value = "";
	};

	const handleRemoveAvatar = () => {
		setPreviewAvatar("");
		form.setValue("imageUrl", "", { shouldDirty: true });
		form.setValue("avatarKey", "", { shouldDirty: true });
		toast.info("Profile photo removed (save changes to apply)");
	};

	const updateMutation = useMutation({
		mutationFn: async (data: AdminEditFormValues) => {
			if (!user?.id) throw new Error("Missing user ID");
			const finalAvatar = data.imageUrl || data.avatarKey || null;
			const payload: Record<string, any> = {
				username: data.username.trim(),
				email: data.email.trim(),
				firstname: data.firstname.trim(),
				lastname: data.lastname.trim(),
				firstName: data.firstname.trim(),
				lastName: data.lastname.trim(),
				nickName: data.nickName?.trim() || null,
				initial: data.initial?.trim() || null,
				gender: data.gender,
				dob: data.dob || null,
				phone: data.primaryPhone.trim(),
				primaryPhone: data.primaryPhone.trim(),
				secondaryPhone: data.secondaryPhone?.trim() || null,
				emergencyPhone: data.emergencyPhone?.trim() || null,
				address: data.address?.trim() || null,
				position: data.position?.trim() || null,
				employeeCode: data.employeeCode?.trim() || null,
				employmentDate: data.employmentDate || null,
				divisionId: data.divisionId ? Number(data.divisionId) : null,
				departmentId: data.departmentId ? Number(data.departmentId) : null,
				bio: data.bio?.trim() || null,
				remark: data.remark?.trim() || null,
				imageUrl: finalAvatar,
				avatarUrl: finalAvatar,
				avatarKey: finalAvatar,
				active: data.active,
				status: data.active ? "Active" : "Inactive",
				isOrdering: data.isOrdering,
				completedSetup: data.completedSetup,
				isCompletedSetup: data.completedSetup,
				roleIds: data.roleIds.map((r) =>
					isNaN(Number(r)) ? r : Number(r),
				),
			};

			return usersApi.adminUpdate(user.id, payload);
		},
		onSuccess: (updatedUser, variables) => {
			toast.success("User information updated successfully!");
			queryClient.invalidateQueries({ queryKey: ["users"] });
			if (user?.id) {
				queryClient.invalidateQueries({ queryKey: ["user", user.id] });
				queryClient.invalidateQueries({ queryKey: ["user-detail", user.id] });
			}
			queryClient.invalidateQueries({ queryKey: ["profile"] });

			const mergedUser: User = {
				...(user as User),
				...(updatedUser && typeof updatedUser === "object" ? updatedUser : {}),
				username: variables.username.trim(),
				email: variables.email.trim(),
				firstname: variables.firstname.trim(),
				lastname: variables.lastname.trim(),
				firstName: variables.firstname.trim(),
				lastName: variables.lastname.trim(),
				nickName: variables.nickName?.trim() || null,
				initial: variables.initial?.trim() || null,
				gender: variables.gender,
				dob: variables.dob || null,
				phone: variables.primaryPhone.trim(),
				primaryPhone: variables.primaryPhone.trim(),
				secondaryPhone: variables.secondaryPhone?.trim() || null,
				emergencyPhone: variables.emergencyPhone?.trim() || null,
				address: variables.address?.trim() || null,
				position: variables.position?.trim() || null,
				employeeCode: variables.employeeCode?.trim() || null,
				employmentDate: variables.employmentDate || null,
				divisionId: variables.divisionId || null,
				departmentId: variables.departmentId || null,
				bio: variables.bio?.trim() || null,
				remark: variables.remark?.trim() || null,
				imageUrl: variables.imageUrl || variables.avatarKey || null,
				avatarUrl: variables.imageUrl || variables.avatarKey || null,
				avatarKey: variables.avatarKey || variables.imageUrl || null,
				active: variables.active,
				status: variables.active ? "Active" : "Inactive",
				isOrdering: variables.isOrdering,
				completedSetup: variables.completedSetup,
				isCompletedSetup: variables.completedSetup,
				roleIds: variables.roleIds,
			};

			onSuccess?.(mergedUser);
			onOpenChange(false);
		},
		onError: (error) => {
			toast.error(getErrorMessage(error));
		},
	});

	const onSubmit = (data: AdminEditFormValues) => {
		updateMutation.mutate(data);
	};

	const watchedFirst = form.watch("firstname");
	const watchedLast = form.watch("lastname");
	const watchedUsername = form.watch("username");
	const watchedEmail = form.watch("email");
	const watchedImage = form.watch("imageUrl");
	const watchedAvatarKey = form.watch("avatarKey");

	const userDisplayName = useMemo(() => {
		const full = `${watchedFirst || ""} ${watchedLast || ""}`.trim();
		return full || watchedUsername || user?.username || "User Account";
	}, [watchedFirst, watchedLast, watchedUsername, user?.username]);

	const userInitials = useMemo(() => {
		const f = watchedFirst ? watchedFirst[0].toUpperCase() : "";
		const l = watchedLast ? watchedLast[0].toUpperCase() : "";
		if (f || l) return `${f}${l}`;
		if (watchedUsername) return watchedUsername.substring(0, 2).toUpperCase();
		return "U";
	}, [watchedFirst, watchedLast, watchedUsername]);

	const avatarSrc = useMemo(() => {
		if (previewAvatar) return previewAvatar;
		const img = watchedImage || watchedAvatarKey;
		if (img) return fileUrl(img);
		if (user?.avatarKey) return fileUrl(user.avatarKey);
		if (user?.avatarUrl) return user.avatarUrl;
		if (user?.imageUrl) return user.imageUrl;
		return "";
	}, [previewAvatar, watchedImage, watchedAvatarKey, user]);

	const genderOptions = useMemo(
		() => [
			{ value: "MALE", label: "Male" },
			{ value: "FEMALE", label: "Female" },
			{ value: "OTHER", label: "Other" },
		],
		[],
	);

	const divisionOptions = useMemo(
		() => [
			{ value: "", label: "None / Unassigned" },
			...divisions.map((d) => ({
				value: String(d.id),
				label: d.name,
			})),
		],
		[divisions],
	);

	const departmentOptions = useMemo(
		() => [
			{ value: "", label: "None / Unassigned" },
			...departments.map((d) => ({
				value: String(d.id),
				label: d.name,
			})),
		],
		[departments],
	);

	return (
		<ModernModal
			isOpen={open}
			onClose={() => onOpenChange(false)}
			onOpenChange={onOpenChange}
			title={`Edit User Information: ${userDisplayName}`}
			subtitle={`Modify full profile, contact, organization, and account details for @${watchedUsername || user?.username || "user"}.`}
			icon={<UserCog className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />}
			size="2xl"
			draggable
			resizable
			glassmorphism
			isLoading={updateMutation.isPending || isLoadingDetails}
			loadingText={
				isLoadingDetails
					? "Loading user details..."
					: "Updating user information..."
			}
			footer={
				<ModernModalFooter>
					<ModernModalCancelButton
						onClick={() => onOpenChange(false)}
						disabled={updateMutation.isPending}
					/>
					<ModernModalSubmitButton
						form="admin-edit-user-form"
						type="submit"
						isLoading={updateMutation.isPending}
						loadingText="Saving Changes..."
						onClick={form.handleSubmit(onSubmit)}
					>
						Save User Info
					</ModernModalSubmitButton>
				</ModernModalFooter>
			}
		>
			<form
				id="admin-edit-user-form"
				onSubmit={form.handleSubmit(onSubmit)}
				className="space-y-5 max-h-[76vh] overflow-y-auto pr-1"
			>
				{/* Top Identity & Avatar Banner */}
				<div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-indigo-50/70 via-slate-50/50 to-white p-4 dark:border-slate-800 dark:from-indigo-950/20 dark:via-slate-900/40 dark:to-slate-950 shadow-2xs">
					<div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
						<div className="flex items-center gap-3.5">
							<div className="relative group shrink-0">
								<div
									onClick={() =>
										!isUploadingAvatar && fileInputRef.current?.click()
									}
									className="relative cursor-pointer rounded-full"
									title="Click to change profile picture"
								>
									<Avatar className="h-14 w-14 ring-2 ring-indigo-500/30 group-hover:ring-indigo-500/60 shadow-xs transition-all overflow-hidden">
										<AvatarImage
											src={avatarSrc}
											alt={userDisplayName}
											className="object-cover"
										/>
										<AvatarFallback className="bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 font-bold text-sm">
											{userInitials}
										</AvatarFallback>
									</Avatar>
									<div
										className={`absolute inset-0 rounded-full flex items-center justify-center bg-black/40 text-white transition-opacity ${
											isUploadingAvatar
												? "opacity-100"
												: "opacity-0 group-hover:opacity-100"
										}`}
									>
										{isUploadingAvatar ? (
											<Loader2 className="h-5 w-5 animate-spin text-white" />
										) : (
											<Camera className="h-5 w-5 text-white drop-shadow-sm" />
										)}
									</div>
								</div>

								<button
									type="button"
									onClick={(e) => {
										e.stopPropagation();
										fileInputRef.current?.click();
									}}
									disabled={isUploadingAvatar}
									aria-label="Upload profile image"
									className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center shadow-md ring-2 ring-white dark:ring-slate-900 transition-colors cursor-pointer"
									title="Change profile picture"
								>
									<Camera className="h-3 w-3" />
								</button>
							</div>

							<input
								ref={fileInputRef}
								type="file"
								accept="image/*"
								className="hidden"
								onChange={handleAvatarFileChange}
							/>

							<div className="space-y-0.5">
								<div className="flex items-center gap-2 flex-wrap">
									<h4 className="font-bold text-sm text-slate-900 dark:text-white">
										{userDisplayName}
									</h4>
									{user?.id && (
										<Badge
											variant="outline"
											className="text-[10px] font-mono font-semibold border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
										>
											ID #{user.id}
										</Badge>
									)}
								</div>
								<p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
									{watchedUsername && (
										<span className="font-medium">@{watchedUsername}</span>
									)}
									{watchedUsername && watchedEmail && <span>•</span>}
									{watchedEmail && <span>{watchedEmail}</span>}
								</p>
								<div className="flex items-center gap-2.5 pt-0.5">
									<button
										type="button"
										onClick={() => fileInputRef.current?.click()}
										disabled={isUploadingAvatar}
										className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors cursor-pointer"
									>
										<Camera className="h-3 w-3" />
										{avatarSrc ? "Change Photo" : "Upload Photo"}
									</button>
									{avatarSrc && (
										<button
											type="button"
											onClick={handleRemoveAvatar}
											disabled={isUploadingAvatar}
											className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-500 hover:text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
										>
											<Trash2 className="h-3 w-3" />
											Remove
										</button>
									)}
								</div>
							</div>
						</div>

						<div className="flex items-center gap-2 self-stretch sm:self-auto">
							<Badge className="bg-indigo-600/10 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold px-2.5 py-1 rounded-xl gap-1.5">
								<ShieldCheck className="h-3.5 w-3.5" />
								Admin Edit Access
							</Badge>
						</div>
					</div>
				</div>

				{/* Section 1: Account & Identity */}
				<div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 space-y-4 shadow-2xs">
					<div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
						<div className="flex items-center gap-2">
							<div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400">
								<UserIcon className="h-4 w-4" />
							</div>
							<div>
								<h4 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
									Account & Personal Information
								</h4>
								<p className="text-[11px] text-slate-400">
									Core identity, credentials, and personal details
								</p>
							</div>
						</div>
						<span className="text-[11px] font-medium text-slate-400 hidden sm:inline">
							<span className="text-rose-500">*</span> Required
						</span>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<AtSign className="h-3.5 w-3.5 text-indigo-500" />
									Username
								</span>
							}
							required
							placeholder="e.g. bronx"
							leftIcon={<AtSign className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.username?.message}
							{...form.register("username")}
						/>
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Mail className="h-3.5 w-3.5 text-indigo-500" />
									Email Address
								</span>
							}
							type="email"
							required
							placeholder="e.g. bronx@tech.com"
							leftIcon={<Mail className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.email?.message}
							{...form.register("email")}
						/>
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<UserIcon className="h-3.5 w-3.5 text-indigo-500" />
									First Name
								</span>
							}
							required
							placeholder="e.g. Bronx"
							leftIcon={<UserIcon className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.firstname?.message}
							{...form.register("firstname")}
						/>
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<UserIcon className="h-3.5 w-3.5 text-indigo-500" />
									Last Name
								</span>
							}
							required
							placeholder="e.g. Technology"
							leftIcon={<UserIcon className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.lastname?.message}
							{...form.register("lastname")}
						/>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Smile className="h-3.5 w-3.5 text-indigo-500" />
									Nickname
								</span>
							}
							placeholder="e.g. MR.Bronx"
							leftIcon={<Smile className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.nickName?.message}
							{...form.register("nickName")}
						/>
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Tag className="h-3.5 w-3.5 text-indigo-500" />
									Initial
								</span>
							}
							placeholder="e.g. BT"
							leftIcon={<Tag className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.initial?.message}
							{...form.register("initial")}
						/>
						<ModernSelect
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Users className="h-3.5 w-3.5 text-indigo-500" />
									Gender
								</span>
							}
							value={form.watch("gender")}
							onChange={(val) =>
								form.setValue("gender", val as "MALE" | "FEMALE" | "OTHER", {
									shouldValidate: true,
									shouldDirty: true,
								})
							}
							options={genderOptions}
							leftIcon={<Users className="h-4 w-4 text-slate-400" />}
							placeholder="Select gender"
							error={form.formState.errors.gender?.message}
						/>
						<ModernDatePicker
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Calendar className="h-3.5 w-3.5 text-indigo-500" />
									Date of Birth
								</span>
							}
							value={form.watch("dob")}
							onChange={(date) =>
								form.setValue("dob", date, {
									shouldValidate: true,
									shouldDirty: true,
								})
							}
							placeholder="Select date..."
							clearable
							error={form.formState.errors.dob?.message}
						/>
					</div>
				</div>

				{/* Section 2: Contact Details & Address */}
				<div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 space-y-4 shadow-2xs">
					<div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
						<div className="flex items-center gap-2">
							<div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
								<Phone className="h-4 w-4" />
							</div>
							<div>
								<h4 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
									Contact Details & Address
								</h4>
								<p className="text-[11px] text-slate-400">
									Phone numbers and physical address
								</p>
							</div>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Phone className="h-3.5 w-3.5 text-emerald-500" />
									Primary Phone
								</span>
							}
							required
							placeholder="e.g. 012334455"
							leftIcon={<Phone className="h-4 w-4 text-emerald-500" />}
							error={form.formState.errors.primaryPhone?.message}
							{...form.register("primaryPhone")}
						/>
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<PhoneCall className="h-3.5 w-3.5 text-slate-500" />
									Secondary Phone
								</span>
							}
							placeholder="e.g. 09889123"
							leftIcon={<PhoneCall className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.secondaryPhone?.message}
							{...form.register("secondaryPhone")}
						/>
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
									Emergency Phone
								</span>
							}
							placeholder="e.g. 088111222"
							leftIcon={<ShieldAlert className="h-4 w-4 text-amber-500" />}
							error={form.formState.errors.emergencyPhone?.message}
							{...form.register("emergencyPhone")}
						/>
					</div>

					<ModernInput
						label={
							<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
								<MapPin className="h-3.5 w-3.5 text-rose-500" />
								Address
							</span>
						}
						placeholder="e.g. Wat Phnom, Phnom Penh"
						leftIcon={<MapPin className="h-4 w-4 text-rose-500" />}
						error={form.formState.errors.address?.message}
						{...form.register("address")}
					/>
				</div>

				{/* Section 3: Employment & Organization */}
				<div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 space-y-4 shadow-2xs">
					<div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
						<div className="flex items-center gap-2">
							<div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
								<Briefcase className="h-4 w-4" />
							</div>
							<div>
								<h4 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
									Employment & Organization
								</h4>
								<p className="text-[11px] text-slate-400">
									Staff identifier, job title, and organizational assignment
								</p>
							</div>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<BadgeCheck className="h-3.5 w-3.5 text-blue-500" />
									Employee Code
								</span>
							}
							placeholder="e.g. EMP-001"
							leftIcon={<BadgeCheck className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.employeeCode?.message}
							{...form.register("employeeCode")}
						/>
						<ModernInput
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Briefcase className="h-3.5 w-3.5 text-blue-500" />
									Position / Job Title
								</span>
							}
							placeholder="e.g. Senior CRM Specialist"
							leftIcon={<Briefcase className="h-4 w-4 text-slate-400" />}
							error={form.formState.errors.position?.message}
							{...form.register("position")}
						/>
						<ModernDatePicker
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<Calendar className="h-3.5 w-3.5 text-blue-500" />
									Employment Date
								</span>
							}
							value={form.watch("employmentDate")}
							onChange={(date) =>
								form.setValue("employmentDate", date, {
									shouldValidate: true,
									shouldDirty: true,
								})
							}
							placeholder="Select date..."
							clearable
							error={form.formState.errors.employmentDate?.message}
						/>
					</div>

					{(divisions.length > 0 || departments.length > 0) && (
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
							{divisions.length > 0 && (
								<ModernSelect
									label={
										<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
											<Layers className="h-3.5 w-3.5 text-blue-500" />
											Division
										</span>
									}
									value={form.watch("divisionId") || ""}
									onChange={(val) =>
										form.setValue("divisionId", val, {
											shouldDirty: true,
										})
									}
									options={divisionOptions}
									leftIcon={<Layers className="h-4 w-4 text-slate-400" />}
									placeholder="Select division"
								/>
							)}
							{departments.length > 0 && (
								<ModernSelect
									label={
										<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
											<Building2 className="h-3.5 w-3.5 text-blue-500" />
											Department
										</span>
									}
									value={form.watch("departmentId") || ""}
									onChange={(val) =>
										form.setValue("departmentId", val, {
											shouldDirty: true,
										})
									}
									options={departmentOptions}
									leftIcon={<Building2 className="h-4 w-4 text-slate-400" />}
									placeholder="Select department"
								/>
							)}
						</div>
					)}
				</div>

				{/* Section 4: Bio & Administrative Remarks */}
				<div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 space-y-4 shadow-2xs">
					<div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
						<div className="flex items-center gap-2">
							<div className="p-1.5 rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
								<FileText className="h-4 w-4" />
							</div>
							<div>
								<h4 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
									Biography & Administrative Notes
								</h4>
								<p className="text-[11px] text-slate-400">
									Public profile bio and internal administrative remarks
								</p>
							</div>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<ModernTextarea
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<FileText className="h-3.5 w-3.5 text-purple-500" />
									Bio / Notes
								</span>
							}
							placeholder="Provide U best solutions..."
							rows={3}
							maxLength={500}
							showCharCount
							autoResize
							error={form.formState.errors.bio?.message}
							{...form.register("bio")}
						/>
						<ModernTextarea
							label={
								<span className="flex items-center gap-1.5 font-bold text-xs text-slate-700 dark:text-slate-300">
									<StickyNote className="h-3.5 w-3.5 text-slate-500" />
									Administrative Remark
								</span>
							}
							placeholder="Internal administrative notes..."
							rows={3}
							maxLength={500}
							showCharCount
							autoResize
							error={form.formState.errors.remark?.message}
							{...form.register("remark")}
						/>
					</div>
				</div>

				{/* Section 5: Account Status & Roles */}
				<div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 space-y-4 shadow-2xs">
					<div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
						<div className="flex items-center gap-2">
							<div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
								<ShieldCheck className="h-4 w-4" />
							</div>
							<div>
								<h4 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
									Account Status & Roles
								</h4>
								<p className="text-[11px] text-slate-400">
									Manage account activation flags and assigned system roles
								</p>
							</div>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
						<ModernSwitch
							label="Account Active"
							description="Allow user to sign in"
							checked={form.watch("active")}
							onCheckedChange={(val) =>
								form.setValue("active", val, { shouldDirty: true })
							}
						/>
						<ModernSwitch
							label="Setup Completed"
							description="Bypass onboarding prompt"
							checked={form.watch("completedSetup")}
							onCheckedChange={(val) =>
								form.setValue("completedSetup", val, { shouldDirty: true })
							}
						/>
						<ModernSwitch
							label="Ordering Enabled"
							description="Allow order operations"
							checked={form.watch("isOrdering")}
							onCheckedChange={(val) =>
								form.setValue("isOrdering", val, { shouldDirty: true })
							}
						/>
					</div>

					{roles.length > 0 && (
						<div className="pt-2">
							<RoleSelector
								roles={roles}
								selectedRoleIds={form.watch("roleIds")}
								onChange={(ids) =>
									form.setValue("roleIds", ids.map(String), {
										shouldDirty: true,
									})
								}
								title="Assigned Roles"
								description="Select one or more roles for this user."
							/>
						</div>
					)}
				</div>
			</form>
		</ModernModal>
	);
}
