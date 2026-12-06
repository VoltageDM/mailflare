import { eq } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { licenseSettings } from "@/db/schema";
import { isSelfHostedTeamEnabled } from "@/lib/licenses/self-hosted";

export async function isTeamMailboxSharingEnabled(
	db: AppDatabase,
	env?: Pick<CloudflareEnv, "SELF_HOSTED_TEAM">,
): Promise<boolean> {
	if (isSelfHostedTeamEnabled(env)) return true;
	if (!env) {
		try {
			const { getEnv } = await import("@/lib/cloudflare");
			if (isSelfHostedTeamEnabled(getEnv())) return true;
		} catch {
			// Tests and other callers without a Workers env fall through to the stored license.
		}
	}

	try {
		const [license] = await db
			.select({ plan: licenseSettings.plan, state: licenseSettings.state })
			.from(licenseSettings)
			.where(eq(licenseSettings.id, "default"))
			.limit(1);

		return license?.plan === "team" && license.state === "active";
	} catch {
		return false;
	}
}
