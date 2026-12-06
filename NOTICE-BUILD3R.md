# BUILD3R modifications to Mailflare

This repository is a public fork of [hieunc229/mailflare](https://github.com/hieunc229/mailflare), licensed under the GNU Affero General Public License v3.0. The original copyright and the license text in `LICENSE` are unchanged.

Anyone who uses a network instance of this modified version is entitled to the complete corresponding source, which is published at [https://github.com/BUILD3R-Dev/mailflare](https://github.com/BUILD3R-Dev/mailflare).

## Modification (2026-12-06)

This fork adds an optional environment variable, `SELF_HOSTED_TEAM`. When it is set to `true`, `1`, `yes`, or `on`, the running instance treats itself as having an active Team license:

- unlimited account seats
- shared mailboxes
- email forwarding
- custom branding

The override lives in `src/lib/licenses/self-hosted.ts` and is applied at the start of `getLicenseStatus` and `getLicenseEntitlements` in `src/lib/licenses/service.ts`. Shared-mailbox access in `src/lib/mailboxes/access-utils.ts` honors the same flag. A license-server call is not required, and a stored, validated, expired, or deactivated license cannot downgrade the entitlements while the flag is on.

This is a self-hosted entitlement override for Voltage-managed brand support inboxes. It is not a Paymug-issued license.

The fork's `wrangler.jsonc` sets `SELF_HOSTED_TEAM=true` by default so a deploy of this branch keeps Team entitlements without a separate dashboard step.
