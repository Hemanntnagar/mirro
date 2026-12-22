# Access and privacy

Use HTTPS and an encrypted, private database connection. Disable evaluation outside disposable test environments. It issues test identities. Keep evaluation URL tokens out of normal use and access logs.

New browser sessions use an HttpOnly, SameSite=Strict cookie scoped to /api with Secure on HTTPS. A public marker stored locally must accompany the cookie in the Authorization header. Browser auth operations require a matching Origin. API clients still use bearer tokens. Earlier browser bearer sessions and evaluation links retain the legacy storage path. The server stores digests of new sessions. Existing untimed guest credentials remain valid to preserve access. Plan a migration with owners before disabling them.

Registered sessions last seven days and guests last 365 days. Guest registration preserves the account ID and boards. Signing out or losing guest credentials can permanently remove access. Logout clears synchronized caches for that user on this device and leaves pending queues intact. Offline data is local and unencrypted. Avoid shared devices.

The migrated PostgreSQL runtime uses Better Auth for credential hashing and verification. It upgrades previous PBKDF2 credentials after successful verification. Standalone SQLite and D1 retain their original password format. Generate a recovery code after registration by confirming the current password. Store it privately. Only a digest is persisted. Regeneration replaces the prior code. Successful reset consumes it and revokes account sessions. There is no email recovery or verified identity fallback.

Shared SQL counters enforce fixed one-minute windows across instances using the same database. Auth and evaluation share 60 requests per address, AI allows ten per account. Unknown addresses share a fallback bucket. Old counters are pruned during new bucket creation. Session and invite creation prune expired timestamped records. Untimed invites are rejected. Existing grants remain.

Model credentials should remain unset unless sharing prompts, selections and limited board context with the provider is approved. Review speech processing separately. Define customer retention and deletion rules for persisted documents, jobs, backups, legacy sessions and browser caches before public use.
