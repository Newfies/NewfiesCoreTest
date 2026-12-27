# NewfiesCoreTest
A test build of an upcoming library I intend to use for my NodeJS projects/servers

## Modules

### Encryption — `src/encryption/`
- [x] Argon2id password hashing (`hashPassword`).
- [x] Password verification (`verifyPassword`).
- [x] Cryptographically secure token generation (`generateToken`, hex, 1–1024 bytes).
- [x] Random alphanumeric string generation (`generateRandomString`).
- [x] Timing-safe string comparison (`compareStrings`).

### Database — `src/database/`
- [x] Database manager (adapter system)
- [x] SQLite adapter
- [x] Connection management
- [x] Query execution (run, get, all)
- [x] Transactions
- [x] Transaction rollback
- [ ] MySQL adapter
- [ ] PostgreSQL adapter

### Logging — `src/logging/`
- [x] Configurable logger instances.
- [x] Log levels (debug, info, success, warn, error, none).
- [x] Configurable logging level, including at runtime (`setLevel`).
- [x] Configurable log prefix, including at runtime (`setPrefix`).
- [x] Automatic timestamps.
- [x] Colored console output (can be disabled with `colors: false`).
- [x] Multiple arguments per log message.

### Users — `src/users/`
- [x] User creation.
- [x] User retrieval by ID.
- [x] User retrieval by username (case-insensitive).
- [x] User retrieval by email (normalized to lowercase, nullable).
- [x] User information updates.
- [x] Password hashing and storage.
- [x] Password updates.
- [x] Duplicate username prevention.
- [x] Duplicate email prevention.
- [x] User deletion.
- [x] User existence checking.
- [x] Retrieve all users.
- [x] Internal password-hash retrieval (`getPasswordHash`) — hashes are never exposed through normal user lookups.
- [x] Automatic migration of legacy `users` tables (nullable email).

### Permissions — `src/permissions/`
- [x] Permission creation.
- [x] Permission retrieval by ID.
- [x] Permission retrieval by name.
- [x] Permission updates.
- [x] Permission deletion.
- [x] Retrieve all permissions.
- [x] Direct user permission assignment (by permission ID or name).
- [x] Direct user permission revocation.
- [x] Permission groups.
- [x] Group creation, retrieval (by ID or name), updates, and deletion.
- [x] Retrieve all groups.
- [x] Assign users to multiple groups.
- [x] Remove users from groups.
- [x] Assign permissions to groups (by permission ID or name).
- [x] Remove permissions from groups.
- [x] Nested groups, including retrieving a group's children and parents.
- [x] Inherited permissions.
- [x] Circular group inheritance prevention.
- [x] Effective user permission checking (`has`).
- [x] Retrieve a user's effective permissions.
- [x] Retrieve a user's groups.

### Timer — `src/timer/`
- [x] Timer creation.
- [x] Timer retrieval by ID.
- [x] Retrieve all accessible timers.
- [x] Retrieve remaining timer duration.
- [x] Pause timers.
- [x] Resume paused timers.
- [x] Stop timers.
- [x] Start stopped timers.
- [x] Restart timers.
- [x] Delete timers.
- [x] Automatic timer expiration.
- [x] Timer expiration events (`expired`, plus `timerError` on scheduling failures).
- [x] Flexible durations — milliseconds, relative strings such as `5min` or `2h 30m`, and absolute dates, optionally in an IANA timezone.
- [x] Recovery of running timers on initialization, with overdue timers expired immediately.
- [x] Timer ownership.
- [x] Prevent users from managing other users' timers without permission.
- [x] System timers (timers without an assigned user).
- [x] Permission-controlled system timer creation (`timer.create_system`).
- [x] Permission-controlled system timer viewing and management (`timer.view_system` / `timer.manage_system`).
- [x] Permission-controlled access to all timers (`timer.view_all` / `timer.manage_all`).
- [x] Internal timers for trusted modules (`createInternal` / `cancelInternal`), with no user or permission required.
- [x] Integration with the Users module.
- [x] Integration with the Permissions module.

### Auth — `src/auth/`
- [x] Configurable `Auth` class (an `EventEmitter`) requiring Database, Users, Permissions, and Timer instances, with an optional logger.
- [x] Deep-merged configuration for login, session, password, registration, approval, security, API keys, and logging.
- [x] Initialization (`initialize`) creating the account, session, security, API key, and login-history tables, backfilling account records for pre-existing users, and starting periodic session cleanup.
- [x] Graceful shutdown (`close`).
- [x] **Registration & accounts**
  - [x] User registration with configurable password validation.
  - [x] Optional registration toggle and default group assignment.
  - [x] Optional approval flow — accounts start as `pending` until approved.
  - [x] Account approval, rejection, enabling, and disabling (`approve`, `reject`, `enable`, `disable`).
  - [x] Transactional account deletion (`deleteAccount`) removing the user and all of their Auth, permission, and group records.
  - [x] Account status retrieval (`active` / `pending` / `disabled`).
  - [x] Login history recording and retrieval (`getLoginHistory`).
- [x] **Login**
  - [x] Login by configurable identifier: username, userId, or both.
  - [x] Optional generic error messages (`genericErrors`) to avoid leaking whether a user exists.
  - [x] Rejection of disabled, pending, or unavailable accounts.
  - [x] Session token returned on successful login, with `user:logged-in` / `login:failed` events.
- [x] **Passwords** (`auth.password`)
  - [x] Configurable password policy — min/max length and optional uppercase, lowercase, number, and symbol requirements.
  - [x] Password verification against the stored hash.
  - [x] Password changes requiring the current password, optionally invalidating all sessions afterward (`changeBehavior`), emitting `password:changed`.
- [x] **Sessions** (`auth.sessions`)
  - [x] Session creation with tokens stored only as SHA-256 hashes.
  - [x] Separate inactivity and remember-me durations, each with an absolute maximum lifetime.
  - [x] Sliding expiration on activity, capped by the maximum lifetime.
  - [x] Optional session metadata storage.
  - [x] Per-user session limit with `replace-oldest` or `reject` behaviour.
  - [x] Session verification (`verify`) returning the user with their effective permissions, plus logout (`logout`).
  - [x] List, revoke, revoke-by-token, and revoke-all sessions.
  - [x] Automatic cleanup of expired sessions, on an interval and at startup.
  - [x] Session events (`session:created`, `session:revoked`, `session:replaced`, `session:expired`).
- [x] **Login security** (`auth.security`)
  - [x] Failed-attempt tracking per account and IP, resetting after a configurable period.
  - [x] Progressive delays after repeated failures.
  - [x] Optional account locking after a configurable number of failures (disabled by default).
  - [x] Optional IP blocking, temporary or permanent (disabled by default).
  - [x] Manual IP block/unblock and per-user security reset.
- [x] **API keys** (`auth.apiKeys`) — implemented but disabled by default (`apiKeys.enabled: true` to use)
  - [x] API key creation with a name, optional permission list, and configurable or never-ending expiration.
  - [x] Keys stored only as SHA-256 hashes; the plain token is shown once at creation.
  - [x] Per-user API key limit (default 10) and default 30-day expiration.
  - [x] API key verification, including expiration and account-status checks.
  - [x] List, revoke, and revoke-all API keys.
- [x] Integration with the Database, Users, Permissions, Encryption, and Logging modules.

> [!IMPORTANT]
> This project is being made with the usage of AI and will be recreated later on. This project is also a test build, things may not work properly and is being used to get an understanding of how it will be made. Some of the comments will be explanations or descriptions intended for myself as I learn more about the script.