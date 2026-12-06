import type { LicenseEntitlements, LicenseStatus } from "./types";

const ENABLED_VALUES = new Set(["true", "1", "yes", "on"]);

/** Values of `SELF_HOSTED_TEAM` that turn on the Team override. */
export function isSelfHostedTeamEnabled(
	env: Pick<CloudflareEnv, "SELF_HOSTED_TEAM"> | null | undefined,
): boolean {
	if (!env) return false;
	const value = env.SELF_HOSTED_TEAM;
	if (typeof value === "boolean") return value;
	if (typeof value !== "string") return false;
	return ENABLED_VALUES.has(value.trim().toLowerCase());
}

export function selfHostedTeamEntitlements(): LicenseEntitlements {
	return {
		plan: "team",
		canCustomizeBranding: true,
		canManageAccounts: true,
		canShareMailboxes: true,
		accountSeatLimit: null,
		canForwardEmail: true,
	};
}

export function selfHostedTeamStatus(
	settings?: {
		instanceId?: string;
		instanceUrl?: string | null;
		activatedAt?: Date | null;
		validatedAt?: Date | null;
		features?: string[];
	},
): LicenseStatus {
	return {
		plan: "team",
		state: "active",
		features: settings?.features ?? [],
		seatLimit: null,
		instanceId: settings?.instanceId ?? "self-hosted",
		instanceUrl: settings?.instanceUrl ?? null,
		active: true,
		activatedAt: settings?.activatedAt ?? null,
		validatedAt: settings?.validatedAt ?? null,
	};
}
