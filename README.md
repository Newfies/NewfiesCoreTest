# NewfiesCoreTest
A test build of an upcoming library I intend to use for my NodeJS projects/servers

## Modules

### Encryption
- [x] Argon2id password hashing.
- [x] Password verification.
- [x] Cryptographically secure token generation.
- [x] Random alphanumeric string generation.
- [x] Timing-safe string comparison.

### Database
- [x] Database manager (adapter system)
- [x] SQLite adapter
- [x] Connection management
- [x] Query execution (run, get, all)
- [x] Transactions
- [x] Transaction rollback
- [ ] MySQL adapter
- [ ] PostgreSQL adapter

### Logging
- [x] Configurable logger instances.
- [x] Log levels (debug, info, success, warn, error).
- [x] Configurable logging level.
- [x] Configurable log prefix.
- [x] Automatic timestamps.
- [x] Colored console output.
- [x] Multiple arguments per log message.

### Users
- [x] User creation.
- [x] User retrieval by ID.
- [x] User retrieval by username.
- [x] User retrieval by email.
- [x] User information updates.
- [x] Password hashing and storage.
- [x] Password updates.
- [x] Duplicate username prevention.
- [x] Duplicate email prevention.
- [x] User deletion.
- [x] User existence checking.
- [x] Retrieve all users.

### Permissions
- [x] Permission creation.
- [x] Permission retrieval by ID.
- [x] Permission retrieval by name.
- [x] Permission updates.
- [x] Permission deletion.
- [x] Retrieve all permissions.
- [x] Direct user permission assignment.
- [x] Direct user permission revocation.
- [x] Permission groups.
- [x] Group creation, retrieval, updates, and deletion.
- [x] Assign users to multiple groups.
- [x] Remove users from groups.
- [x] Assign permissions to groups.
- [x] Remove permissions from groups.
- [x] Nested groups.
- [x] Inherited permissions.
- [x] Circular group inheritance prevention.
- [x] Effective user permission checking.
- [x] Retrieve a user's effective permissions.
- [x] Retrieve a user's groups.

### Timers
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
- [x] Timer expiration events.
- [x] Timer ownership.
- [x] Prevent users from managing other users' timers without permission.
- [x] System timers (timers without an assigned user).
- [x] Permission-controlled system timer creation.
- [x] Permission-controlled system timer viewing and management.
- [x] Integration with the Users module.
- [x] Integration with the Permissions module.

> [!IMPORTANT]
> This project is being made with the usage of AI and will be recreated later on. This project is also a test build, things may not work properly and is being used to get an understanding of how it will be made. Some of the comments will be explanations or descriptions intended for myself as I learn more about the script.