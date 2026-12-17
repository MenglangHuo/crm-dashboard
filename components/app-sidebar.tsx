"use client";

import { clearClientSession } from "@/lib/api/client";
import {
	ArrowLeftRight,
	Boxes,
	Building,
	Building2,
	ChevronLeft,
	ChevronRight,
	Clock,
	Contact,
	CreditCard,
	FileText,
	KeyRound,
	Layers,
	LayoutDashboard,
	MapPin,
	MessageSquare,
	Package,
	Settings,
	ShieldAlert,
	ShieldCheck,
	ShoppingCart,
	SlidersHorizontal,
	Truck,
	Users,
	Warehouse
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";

import { clearAuthCookies } from "@/app/actions/auth";
import { isUserSystemAdmin } from "@/components/providers/company-context";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSubButton,
	SidebarRail,
	useSidebar
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { usePermissions } from "@/hooks/use-permissions";
import { authApi } from "@/lib/api/endpoints";
import { env } from "@/lib/config/env";
import { useTranslation } from "@/lib/i18n/context";

function SidebarLogo() {
	return (
		<div className="flex size-9 shrink-0 items-center justify-center rounded-xl overflow-hidden shadow-sm shadow-primary/20 ring-2 ring-primary/20 bg-[#345FAD] transition-colors">
			<img
				src="/sakda-assets/sakda-app-icon-fullbleed.svg"
				alt="SAKDA Logo"
				className="size-full object-cover"
				onError={(e) => {
					(e.target as HTMLImageElement).src = "/sakda-assets/sakda-icon-128.png";
				}}
			/>
		</div>
	);
}

interface SubMenuItem {
	title: string;
	url: string;
	icon: React.ComponentType<{ className?: string }>;
}

interface MenuItem {
	title: string;
	url?: string;
	icon: React.ComponentType<{ className?: string }>;
	subItems?: SubMenuItem[];
}

function SidebarCollapsibleGroup({
	item,
	pathname,
}: {
	item: MenuItem;
	pathname: string;
}) {
	const { state } = useSidebar();
	const isCollapsed = state === "collapsed";
	const isChildActive = item.subItems?.some(
		(sub) => pathname === sub.url || pathname.startsWith(`${sub.url}/`),
	);
	const [isOpen, setIsOpen] = React.useState(Boolean(isChildActive));

	React.useEffect(() => {
		if (isChildActive) {
			setIsOpen(true);
		}
	}, [isChildActive]);

	// ==========================================
	// Collapsed Mode Rendering (Icon Rail)
	// ==========================================
	if (isCollapsed) {
		return (
			<SidebarMenuItem className="flex justify-center my-1.5">
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<SidebarMenuButton
								tooltip={item.title}
								isActive={isChildActive}
								className={`size-10 justify-center rounded-xl transition-all duration-200 ${
									isChildActive
										? "bg-primary text-primary-foreground font-bold shadow-md shadow-primary/25"
										: "bg-slate-100/90 text-slate-700 hover:bg-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-700"
								}`}
							/>
						}
					>
						<item.icon
							className={`size-5 ${isChildActive ? "text-primary-foreground" : "text-slate-600 dark:text-slate-400"}`}
						/>
					</DropdownMenuTrigger>

					{/* Floating Submenu Dropdown in Collapsed Mode */}
					<DropdownMenuContent
						side="right"
						align="start"
						sideOffset={12}
						className="w-52 rounded-2xl p-1.5 shadow-xl border border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 space-y-1"
					>
						<div className="px-3 py-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 mb-1">
							{item.title}
						</div>
						{item.subItems?.map((sub) => {
							const active =
								pathname === sub.url || pathname.startsWith(`${sub.url}/`);
							const SubIcon = sub.icon;
							return (
								<DropdownMenuItem
									key={sub.title}
									render={<Link href={sub.url} />}
									className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs cursor-pointer transition-all ${
										active
											? "border-l-[3px] border-primary bg-primary/10 text-primary font-bold shadow-sm shadow-primary/10"
											: "border-l-2 border-transparent bg-slate-100/80 text-slate-700 font-semibold dark:bg-slate-800/60 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
									}`}
								>
									<SubIcon
										className={`size-4 ${active ? "text-primary" : "text-slate-500 dark:text-slate-400"}`}
									/>
									<span>{sub.title}</span>
								</DropdownMenuItem>
							);
						})}
					</DropdownMenuContent>
				</DropdownMenu>
			</SidebarMenuItem>
		);
	}

	// ==========================================
	// Expanded Mode Tree View Rendering
	// ==========================================
	return (
		<Collapsible
			open={isOpen}
			onOpenChange={setIsOpen}
			className="group/collapsible my-1.5"
		>
			<SidebarMenuItem>
				<SidebarMenuButton
					render={<CollapsibleTrigger />}
					className={`h-10.5 rounded-xl px-3.5 transition-all duration-150 border-l-2 ${
						isChildActive
							? "bg-primary/12 border-primary text-primary font-bold dark:bg-primary/20 shadow-2xs"
							: "bg-slate-100/80 border-transparent text-slate-700 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-slate-100 font-medium"
					}`}
				>
					<div className="flex items-center gap-3 w-full">
						<item.icon
							className={`size-4.5 transition-colors ${
								isChildActive
									? "text-primary"
									: "text-slate-500 dark:text-slate-400"
							}`}
						/>
						<span className="text-sm font-semibold flex-1 text-left truncate">
							{item.title}
						</span>
						<ChevronRight
							className={`size-3.5 transition-transform duration-200 group-data-open/collapsible:rotate-90 ${
								isChildActive
									? "text-primary"
									: "text-slate-400 dark:text-slate-500"
							}`}
						/>
					</div>
				</SidebarMenuButton>

				{/* Tree Structure Submenu */}
				<CollapsibleContent className="pb-1">
					<div className="ml-5.5 pl-4 pt-2 space-y-1.5 relative">
						{/* Vertical trunk line from parent bottom to last submenu node */}
						<span
							aria-hidden="true"
							className={`pointer-events-none absolute left-0 top-0 bottom-4.5 w-[1.5px] transition-colors ${
								isChildActive
									? "bg-primary"
									: "bg-slate-300 dark:bg-slate-700"
							}`}
						/>
						{item.subItems?.map((subItem) => {
							const isSubActive =
								pathname === subItem.url ||
								pathname.startsWith(`${subItem.url}/`);
							const SubIcon = subItem.icon;

							return (
								<div key={subItem.title} className="relative flex items-center">
									{/* Tree Branch Node Circle */}
									<span
										aria-hidden="true"
										className={`pointer-events-none absolute -left-[15.25px] top-1/2 -translate-x-1/2 -translate-y-1/2 size-2 rounded-full border-[1.5px] z-10 transition-all ${
											isSubActive
												? "bg-primary border-primary ring-4 ring-primary/20"
												: isChildActive
													? "bg-sidebar border-primary"
													: "bg-sidebar border-slate-300 dark:border-slate-600"
										}`}
									/>
									{/* Tree Branch Horizontal Line Connector */}
									<span
										aria-hidden="true"
										className={`pointer-events-none absolute -left-3 top-1/2 -translate-y-1/2 w-3 h-[1.5px] transition-colors ${
											isSubActive || isChildActive
												? "bg-primary"
												: "bg-slate-300 dark:bg-slate-700"
										}`}
									/>

									{/* Submenu Item Pill */}
									<SidebarMenuSubButton
										render={<Link href={subItem.url} />}
										isActive={isSubActive}
										className={`flex items-center gap-2.5 w-full h-9 rounded-xl px-3 text-xs transition-all ${
											isSubActive
												? "bg-primary text-primary-foreground font-semibold shadow-md shadow-primary/25 hover:bg-primary/95 hover:text-primary-foreground"
												: "border-l-2 border-transparent bg-slate-100/70 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:bg-slate-800/40 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200 font-medium"
										}`}
									>
										<SubIcon
											className={`size-3.5 shrink-0 transition-colors ${
												isSubActive
													? "text-primary-foreground"
													: "text-slate-500 dark:text-slate-400"
											}`}
										/>
										<span className="truncate">{subItem.title}</span>
									</SidebarMenuSubButton>
								</div>
							);
						})}
					</div>
				</CollapsibleContent>
			</SidebarMenuItem>
		</Collapsible>
	);
}

export function AppSidebar() {
	const pathname = usePathname();
	const _router = useRouter();
	const { state, toggleSidebar } = useSidebar();
	const isCollapsed = state === "collapsed";
	const { t } = useTranslation();
	const {
		isMounted,
		userProfile,
		isLoading,
		isAdmin: _isAdmin,
		can,
	} = usePermissions();

	const _handleSignOut = async () => {
		try {
			await authApi.signOut().catch(() => {});
			await clearAuthCookies().catch(() => {});
		} finally {
			clearClientSession();
			window.location.href = "/sign-in";
		}
	};

	// Administrator visible ONLY when user login as ROLE_SYSTEM_ADMIN / platform system admin
	const isSystemAdmin = isUserSystemAdmin(userProfile);

	// Helper to safely evaluate permissions on client while preserving SSR hydration integrity
	const isPermitted = (resource: string, action = "READ") => {
		if (!isMounted) return true;
		return can(resource, action);
	};

	// 1. Sales & Finance Domain: Filter /orders (ORDER:READ), /invoices (INVOICE:READ), /payments (PAYMENT:READ)
	const rawSalesFinanceSubItems = [
		{ title: t("sidebar.order"), url: "/orders", icon: ShoppingCart, allowed: isPermitted("ORDER", "READ") },
		{ title: t("sidebar.invoice"), url: "/invoices", icon: FileText, allowed: isPermitted("INVOICE", "READ") },
		{ title: t("sidebar.payments", "Payments"), url: "/payments", icon: CreditCard, allowed: isPermitted("PAYMENT", "READ") },
	];
	const salesFinanceSubItems: SubMenuItem[] = rawSalesFinanceSubItems.filter((i) => i.allowed);

	const salesFinanceDomain: MenuItem = {
		title: t("sidebar.saleAndFinance"),
		icon: Layers,
		subItems: salesFinanceSubItems,
	};

	// 2. Product & Inventory Domain: Filter /products (PRODUCT:READ), /inventory/stock (STOCK:READ), /inventory/imports (IMPORT:READ)
	const rawProductInventorySubItems = [
		{ title: t("sidebar.allProducts"), url: "/products", icon: Package, allowed: isPermitted("PRODUCT", "READ") },
		{ title: t("sidebar.stock"), url: "/inventory/stock", icon: Warehouse, allowed: isPermitted("STOCK", "READ") },
		{ title: t("sidebar.import"), url: "/inventory/imports", icon: Truck, allowed: isPermitted("IMPORT", "READ") },
	];
	const productInventorySubItems: SubMenuItem[] = rawProductInventorySubItems.filter((i) => i.allowed);

	const productInventoryDomain: MenuItem = {
		title: t("sidebar.productAndInventory"),
		icon: Boxes,
		subItems: productInventorySubItems,
	};

	// 3. Company Domain: Filter /departments (DEPARTMENT:READ), /suppliers (SUPPLIER:READ), /deliveries (DELIVERY:READ), /customers (CUSTOMER:READ), /feedback (FEEDBACK:READ)
	const rawCompanySubItems = [
		{ title: t("sidebar.department"), url: "/departments", icon: Building, allowed: isPermitted("DEPARTMENT", "READ") },
		{ title: t("sidebar.supplier"), url: "/suppliers", icon: Truck, allowed: isPermitted("SUPPLIER", "READ") },
		{ title: t("sidebar.delivery"), url: "/deliveries", icon: MapPin, allowed: isPermitted("DELIVERY", "READ") || isPermitted("LOCATION", "READ") },
		{ title: t("sidebar.customer"), url: "/customers", icon: Contact, allowed: isPermitted("CUSTOMER", "READ") },
		{ title: t("sidebar.feedback"), url: "/feedback", icon: MessageSquare, allowed: isPermitted("FEEDBACK", "READ") || isPermitted("CUSTOMER", "READ") },
	];
	const companySubItems: SubMenuItem[] = rawCompanySubItems.filter((i) => i.allowed);

	const companyDomain: MenuItem = {
		title: t("sidebar.company"),
		icon: Building2,
		subItems: companySubItems,
	};

	// 4. User Management Domain: Filter /users (USER:READ), /roles (ROLE:READ), /permissions (PERMISSION:READ)
	const rawUserManagementSubItems = [
		{ title: t("sidebar.user"), url: "/users", icon: Users, allowed: isPermitted("USER", "READ") },
		{ title: t("sidebar.role"), url: "/roles", icon: ShieldCheck, allowed: isPermitted("ROLE", "READ") },
		{ title: t("sidebar.permission"), url: "/permissions", icon: KeyRound, allowed: isPermitted("PERMISSION", "READ") },
	];
	const userManagementSubItems: SubMenuItem[] = rawUserManagementSubItems.filter((i) => i.allowed);

	const userManagementDomain: MenuItem = {
		title: t("sidebar.userManagement"),
		icon: Users,
		subItems: userManagementSubItems,
	};

	// 5. System Settings Domain: Filter /configurations (COMPANY:READ), /subscriptions (SUBSCRIPTION:READ)
	const rawSystemSettingsSubItems = [
		{
			title: t("sidebar.configurations"),
			url: "/configurations",
			icon: SlidersHorizontal,
			allowed: isPermitted("COMPANY", "READ"),
		},
		{
			title: t("sidebar.paymentTerms", "Payment Terms"),
			url: "/payment-terms",
			icon: Clock,
			allowed: isPermitted("COMPANY", "READ") || isPermitted("INVOICE", "READ"),
		},
		{
			title: t("sidebar.subscription"),
			url: "/subscriptions",
			icon: CreditCard,
			allowed: isPermitted("SUBSCRIPTION", "READ") || isPermitted("COMPANY", "READ"),
		},
	];
	const systemSettingsSubItems: SubMenuItem[] = rawSystemSettingsSubItems.filter((i) => i.allowed);

	const systemSettingsDomain: MenuItem = {
		title: t("sidebar.systemSettings"),
		icon: Settings,
		subItems: systemSettingsSubItems,
	};

	// 6. Administrator Domain (SHOW ONLY FOR PLATFORM SYSTEM ADMIN: system_admin / bronx@dmin)
	const systemAdminDomain: MenuItem = {
		title: t("sidebar.administrator", "Administrator"),
		icon: ShieldAlert,
		subItems: [
			{
				title: t("sidebar.systemAdminUser", "System Admin User"),
				url: "/super-admin/admins",
				icon: ShieldAlert,
			},
			{
				title: t("sidebar.companyManagement", "Company Management"),
				url: "/super-admin/companies",
				icon: Building2,
			},
			{
				title: t("sidebar.locations", "Locations"),
				url: "/locations",
				icon: MapPin,
			},
			{
				title: t("sidebar.dataMigration", "Data Migration"),
				url: "/super-admin/migrations",
				icon: ArrowLeftRight,
			},
			{
				title: t("sidebar.aiPolicies", "AI Policy Documents"),
				url: "/super-admin/ai-policies",
				icon: FileText,
			},
		],
	};

	// Auto-collapse/Hide Empty Groups: If all subItems in a domain group are unauthorized, hide the whole domain group
	const hasAnyManagementDomains =
		salesFinanceSubItems.length > 0 ||
		productInventorySubItems.length > 0 ||
		companySubItems.length > 0 ||
		userManagementSubItems.length > 0 ||
		systemSettingsSubItems.length > 0;

	const canAccessDashboard = isPermitted("DASHBOARD", "READ");

	return (
		<Sidebar
			collapsible="icon"
			variant="inset"
			className="border-r border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950 transition-all duration-300"
		>
			{/* Header with App Logo & Title */}
			<SidebarHeader className="p-3 pb-2 group-data-[collapsible=icon]:p-2 group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
				<SidebarMenu>
					<SidebarMenuItem className="flex items-center group-data-[collapsible=icon]:justify-center">
						<Link
							href="/"
							className="flex items-center gap-3 overflow-hidden rounded-xl p-1 group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:justify-center transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
						>
							<SidebarLogo />
							<div className="flex flex-col leading-none group-data-[collapsible=icon]:hidden">
								<span className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
									SAKDA <span className="text-primary">App</span>
								</span>
								<div
									suppressHydrationWarning
									className="text-[10px] font-medium text-slate-400 dark:text-slate-500 mt-0.5 truncate"
								>
									{!isMounted || (isLoading && !userProfile) ? (
										<Skeleton className="h-2.5 w-24 my-0.5" />
									) : isSystemAdmin ? (
										t("common.systemAdminPortal", "System Admin Portal")
									) : userProfile?.company?.name || userProfile?.companyName ? (
										userProfile?.company?.name || userProfile?.companyName
									) : (
										t("common.operationalPortal", "Operational Portal")
									)}
								</div>
							</div>
						</Link>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarHeader>

			{/* Main Navigation Content */}
			<SidebarContent className="px-3.5 py-2 space-y-4 group-data-[collapsible=icon]:px-2 group-data-[collapsible=icon]:py-1 group-data-[collapsible=icon]:space-y-1">
				{/* Core Menu */}
				{canAccessDashboard && (
					<SidebarGroup className="p-0">
						<SidebarGroupLabel
							suppressHydrationWarning
							className="text-[10px] font-bold tracking-wider text-slate-400 uppercase px-2 mb-1.5 group-data-[collapsible=icon]:hidden"
						>
							{t("sidebar.core")}
						</SidebarGroupLabel>
						<SidebarGroupContent>
							<SidebarMenu className="space-y-1">
								{/* Dashboard Item */}
								<SidebarMenuItem className="flex group-data-[collapsible=icon]:justify-center my-1.5">
									<SidebarMenuButton
										render={<Link href="/" />}
										isActive={pathname === "/"}
										tooltip={t("sidebar.dashboard")}
										className={`flex items-center gap-3 w-full h-10.5 rounded-xl px-3.5 transition-all border-l-2 ${
											pathname === "/"
												? "bg-primary/12 border-primary text-primary font-bold dark:bg-primary/20 shadow-2xs"
												: "bg-slate-100/80 border-transparent text-slate-700 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-slate-100 font-medium"
										} group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-l-0`}
									>
										<LayoutDashboard
											className={`size-4.5 ${pathname === "/" ? "text-primary" : "text-slate-500 dark:text-slate-400"}`}
										/>
										<span className="text-sm font-semibold group-data-[collapsible=icon]:hidden">
											{t("sidebar.dashboard")}
										</span>
									</SidebarMenuButton>
								</SidebarMenuItem>
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				)}

				{/* Management & Domains */}
				{hasAnyManagementDomains && (
					<SidebarGroup className="p-0">
						<SidebarGroupLabel
							suppressHydrationWarning
							className="text-[10px] font-bold tracking-wider text-slate-400 uppercase px-2 mb-1.5 group-data-[collapsible=icon]:hidden"
						>
							{t("sidebar.domainsAndManagement")}
						</SidebarGroupLabel>
						<SidebarGroupContent>
							<SidebarMenu className="space-y-1">
								{salesFinanceSubItems.length > 0 && (
									<SidebarCollapsibleGroup
										item={salesFinanceDomain}
										pathname={pathname}
									/>
								)}
								{productInventorySubItems.length > 0 && (
									<SidebarCollapsibleGroup
										item={productInventoryDomain}
										pathname={pathname}
									/>
								)}
								{companySubItems.length > 0 && (
									<SidebarCollapsibleGroup
										item={companyDomain}
										pathname={pathname}
									/>
								)}
								{userManagementSubItems.length > 0 && (
									<SidebarCollapsibleGroup
										item={userManagementDomain}
										pathname={pathname}
									/>
								)}
								{systemSettingsSubItems.length > 0 && (
									<SidebarCollapsibleGroup
										item={systemSettingsDomain}
										pathname={pathname}
									/>
								)}
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				)}

				{/* Administrator Domain (SHOW ONLY FOR PLATFORM SYSTEM_ADMIN: system_admin / bronx@dmin) */}
				{isSystemAdmin && (
					<SidebarGroup className="p-0">
						<SidebarGroupLabel
							suppressHydrationWarning
							className="text-[10px] font-bold tracking-wider text-amber-600 dark:text-amber-400 uppercase px-2 mb-1.5 group-data-[collapsible=icon]:hidden"
						>
							{t("sidebar.systemAdminOnly", "System Admin Only")}
						</SidebarGroupLabel>
						<SidebarGroupContent>
							<SidebarMenu className="space-y-1">
								<SidebarCollapsibleGroup
									item={systemAdminDomain}
									pathname={pathname}
								/>
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				)}
			</SidebarContent>

			{/* Modern Utility & Status Footer (Replaces redundant profile & company info) */}
			<SidebarFooter className="p-2.5 border-t border-slate-200/80 dark:border-slate-800">
				{isCollapsed ? (
					<div className="flex flex-col items-center gap-2 py-1">
						<Tooltip>
							<TooltipTrigger asChild>
								<button
									onClick={toggleSidebar}
									type="button"
									className="size-9 flex items-center justify-center rounded-xl bg-slate-100/90 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
								>
									<ChevronRight className="size-4" />
								</button>
							</TooltipTrigger>
							<TooltipContent side="right">
								{t("sidebar.expand", "Expand sidebar")}
							</TooltipContent>
						</Tooltip>

						<Tooltip>
							<TooltipTrigger asChild>
								<Link
									href="/configurations"
									className="size-9 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
								>
									<Settings className="size-4" />
								</Link>
							</TooltipTrigger>
							<TooltipContent side="right">
								{t("sidebar.systemSettings", "System Settings")}
							</TooltipContent>
						</Tooltip>

						{/* Live Health Dot in Collapsed */}
						<div
							className="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20 my-1 shrink-0"
							title={`${t("common.systemOnline", "System Online")} (v${env.appVersion})`}
						/>
					</div>
				) : (
					<div className="space-y-2">
						{/* System Status Banner */}
						<div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800/70 text-xs">
							<div className="flex items-center gap-2">
								<span className="relative flex size-2">
									<span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
									<span className="relative inline-flex rounded-full size-2 bg-emerald-500" />
								</span>
								<span className="font-semibold text-[11px] text-slate-700 dark:text-slate-300">
									{t("common.systemOnline", "System Online")}
								</span>
							</div>
							<span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold border border-emerald-200/50 dark:border-emerald-800/50">
								v{env.appVersion}
							</span>
						</div>

						{/* Quick Action Toolbar */}
						<div className="flex items-center justify-between gap-1 px-1">
							<Link
								href="/configurations"
								className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
								title={t("sidebar.systemSettings", "System Settings")}
							>
								<Settings className="size-3.5 text-slate-400" />
								<span>{t("sidebar.settings", "Settings")}</span>
							</Link>

							<button
								onClick={toggleSidebar}
								type="button"
								className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
								title={t("sidebar.collapse", "Collapse sidebar")}
							>
								<ChevronLeft className="size-3.5" />
								<span>{t("sidebar.collapse", "Collapse")}</span>
							</button>
						</div>
					</div>
				)}
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	);
}
