import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test, { after } from "node:test";
import { build } from "esbuild";
import {
	isSelfHostedTeamEnabled,
	selfHostedTeamEntitlements,
	selfHostedTeamStatus,
} from "../src/lib/licenses/self-hosted.ts";

test("SELF_HOSTED_TEAM is on for true, 1, yes and on, ignoring case and surrounding space", () => {
	for (const value of ["true", "TRUE", " True ", "1", "yes", "YES", "on", "On"]) {
		assert.equal(isSelfHostedTeamEnabled({ SELF_HOSTED_TEAM: value }), true, value);
	}
});

test("SELF_HOSTED_TEAM is off when unset, empty or any other value", () => {
	assert.equal(isSelfHostedTeamEnabled(undefined), false);
	assert.equal(isSelfHostedTeamEnabled(null), false);
	assert.equal(isSelfHostedTeamEnabled({}), false);
	for (const value of ["", "false", "0", "off", "team", "pro"]) {
		assert.equal(isSelfHostedTeamEnabled({ SELF_HOSTED_TEAM: value }), false, value);
	}
});

test("self-hosted entitlements match an active Team license", () => {
	assert.deepEqual(selfHostedTeamEntitlements(), {
		plan: "team",
		canCustomizeBranding: true,
		canManageAccounts: true,
		canShareMailboxes: true,
		accountSeatLimit: null,
		canForwardEmail: true,
	});
});

test("self-hosted status is Team, active and unlimited", () => {
	const status = selfHostedTeamStatus();
	assert.equal(status.plan, "team");
	assert.equal(status.state, "active");
	assert.equal(status.active, true);
	assert.equal(status.seatLimit, null);
	assert.equal(status.instanceId, "self-hosted");
});

const project = join(dirname(fileURLToPath(import.meta.url)), "..");
const temporary = mkdtempSync(join(project, "tests", ".tmp-self-hosted-team-"));
after(() => { rmSync(temporary, { recursive: true, force: true }); });

const mocks = {
	"@/db": `
		let shouldThrow = false;
		let settings = {
			id: "default",
			instanceId: "stored-instance",
			instanceUrl: "https://stored.example",
			plan: "community",
			state: "deactivated",
			features: "[]",
			seatLimit: 1,
			activatedAt: null,
			validatedAt: null,
		};
		export function __setShouldThrow(value) { shouldThrow = value; }
		export function __setSettings(value) { settings = { ...settings, ...value }; }
		export function getDb() {
			if (shouldThrow) throw new Error("database unavailable");
			return {
				select() {
					const rows = [settings];
					return {
						from() {
							return {
								where() {
									return { limit: async () => rows };
								},
							};
						},
					};
				},
				insert() {
					return { values() { return { onConflictDoNothing: async () => {} }; } };
				},
				update() {
					return { set() { return { where: async () => {} }; } };
				},
			};
		}
	`,
	"./paymug": "export async function callPaymugLicenseApi(){ throw new Error('license server must not be called'); }",
	"./constants": "export const LICENSE_PRODUCT_IDS = { pro: 'pro', team: 'team' };",
};

await build({
	stdin: {
		contents: `export { getLicenseStatus, getLicenseEntitlements } from './src/lib/licenses/service.ts';
import * as db from '@/db';
export const setDbShouldThrow = db.__setShouldThrow;
export const setDbSettings = db.__setSettings;
`,
		resolveDir: project,
		loader: "ts",
	},
	outfile: join(temporary, "service-with-hooks.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	packages: "external",
	alias: { "@": join(project, "src") },
	plugins: [{
		name: "self-hosted-team-mocks",
		setup(builder) {
			builder.onResolve({ filter: /.*/ }, (args) => (
				args.path in mocks ? { path: args.path, namespace: "mock" } : undefined
			));
			builder.onLoad({ filter: /.*/, namespace: "mock" }, (args) => ({
				contents: mocks[args.path],
				loader: "js",
			}));
		},
	}],
	logLevel: "silent",
});

const hooked = await import(pathToFileURL(join(temporary, "service-with-hooks.mjs")).href);

test("getLicenseEntitlements returns Team with unlimited seats when SELF_HOSTED_TEAM is set", async () => {
	const entitlements = await hooked.getLicenseEntitlements({ SELF_HOSTED_TEAM: "true" });
	assert.deepEqual(entitlements, selfHostedTeamEntitlements());
});

test("getLicenseStatus is Team/active/unlimited even when the stored license is deactivated", async () => {
	hooked.setDbSettings({ plan: "community", state: "deactivated", seatLimit: 1 });
	const status = await hooked.getLicenseStatus({ SELF_HOSTED_TEAM: "true" });
	assert.equal(status.plan, "team");
	assert.equal(status.state, "active");
	assert.equal(status.active, true);
	assert.equal(status.seatLimit, null);
	assert.equal(status.instanceId, "stored-instance");
});

test("a database failure cannot downgrade self-hosted Team entitlements", async () => {
	hooked.setDbShouldThrow(true);
	try {
		const entitlements = await hooked.getLicenseEntitlements({ SELF_HOSTED_TEAM: "1" });
		assert.deepEqual(entitlements, selfHostedTeamEntitlements());
		const status = await hooked.getLicenseStatus({ SELF_HOSTED_TEAM: "yes" });
		assert.equal(status.plan, "team");
		assert.equal(status.active, true);
		assert.equal(status.seatLimit, null);
	} finally {
		hooked.setDbShouldThrow(false);
	}
});

test("without the flag, a deactivated stored license stays on Community", async () => {
	hooked.setDbSettings({ plan: "community", state: "deactivated", seatLimit: 1, instanceId: "stored-instance" });
	const entitlements = await hooked.getLicenseEntitlements({});
	assert.equal(entitlements.plan, "community");
	assert.equal(entitlements.canManageAccounts, false);
	assert.equal(entitlements.canShareMailboxes, false);
	assert.equal(entitlements.canForwardEmail, false);
	assert.equal(entitlements.accountSeatLimit, null);
});

test("reading status or entitlements under the flag never calls the license server", async () => {
	// The Paymug mock throws if it is called.
	await hooked.getLicenseEntitlements({ SELF_HOSTED_TEAM: "true" });
	await hooked.getLicenseStatus({ SELF_HOSTED_TEAM: "true" });
});
