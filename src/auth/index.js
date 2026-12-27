// NewfiesCoreTest/src/auth/index.js

const EventEmitter = require("events");

const encryption = require("../encryption");

const Sessions = require("./sessions");
const Passwords = require("./passwords");
const Security = require("./security");
const APIKeys = require("./apiKeys");

const DEFAULT_CONFIG = {
    login: {
        identifier: "username",
        genericErrors: false
    },

    session: {
        duration: 1000 * 60 * 60 * 24,
        maxDuration: 1000 * 60 * 60 * 24 * 7,

        rememberMeDuration: 1000 * 60 * 60 * 24 * 7,
        rememberMeMaxDuration: 1000 * 60 * 60 * 24 * 30,

        maxSessions: 5,
        limitBehavior: "replace-oldest",

        storeMetadata: false,
        cleanupInterval: 1000 * 60 * 5
    },

    password: {
        minLength: 8,
        maxLength: 128,

        requireUppercase: false,
        requireLowercase: false,
        requireNumber: false,
        requireSymbol: false,

        changeBehavior: "invalidate-all"
    },

    registration: {
        enabled: true,
        defaultGroups: ["user"]
    },

    approval: {
        enabled: false
    },

    security: {
        enabled: true,
        resetPeriod: 1000 * 60 * 15,

        accountLocking: {
            enabled: false,
            threshold: 10,
            duration: 1000 * 60 * 15
        },

        ipBlocking: {
            enabled: false,
            threshold: 20,
            permanent: false,
            duration: 1000 * 60 * 60
        },

        progressiveDelays: [
            { attempts: 3, delay: 2000 },
            { attempts: 4, delay: 5000 },
            { attempts: 5, delay: 10000 },
            { attempts: 6, delay: 15000 }
        ]
    },

    apiKeys: {
        enabled: false,
        defaultExpiration: 1000 * 60 * 60 * 24 * 30,
        maxKeysPerUser: 10
    },

    logging: {
        enabled: true
    }
};

class Auth extends EventEmitter {
    constructor({
        database,
        users,
        permissions,
        timer,
        logger = null,
        config = {}
    } = {}) {
        super();

        if (!database || !users || !permissions || !timer) {
            throw new Error(
                "Database, Users, Permissions, and Timer instances are required."
            );
        }

        this.database = database;
        this.users = users;
        this.permissions = permissions;
        this.timer = timer;
        this.logger = logger;

        this.encryption = encryption;

        this.config = Auth.mergeConfig(
            DEFAULT_CONFIG,
            config
        );

        this.initialized = false;
        this.closed = false;
        this.cleanupTimer = null;

        this.sessions = new Sessions(this);
        this.password = new Passwords(this);
        this.security = new Security(this);
        this.apiKeys = new APIKeys(this);

        this.session = this.sessions;
        this.passwords = this.password;
        this.apiKeys = this.apiKeys;
    }

    static mergeConfig(defaults, overrides) {
        const result = { ...defaults };

        for (const key of Object.keys(overrides)) {
            if (
                defaults[key] &&
                typeof defaults[key] === "object" &&
                !Array.isArray(defaults[key]) &&
                typeof overrides[key] === "object" &&
                overrides[key] !== null &&
                !Array.isArray(overrides[key])
            ) {
                result[key] = Auth.mergeConfig(
                    defaults[key],
                    overrides[key]
                );
            } else {
                result[key] = overrides[key];
            }
        }

        return result;
    }

    createError(code, message) {
        const error = new Error(message);
        error.code = code;

        return error;
    }

    log(level, ...messages) {
        if (
            this.config.logging.enabled &&
            this.logger &&
            typeof this.logger[level] === "function"
        ) {
            this.logger[level]("[Auth]", ...messages);
        }
    }

    checkInitialized() {
        if (!this.initialized || this.closed) {
            throw this.createError(
                "AUTH_NOT_INITIALIZED",
                "Auth has not been initialized."
            );
        }
    }

    async initialize() {
        if (this.initialized) {
            return this;
        }

        await this.database.run(`
            CREATE TABLE IF NOT EXISTS auth_accounts (
                user_id INTEGER PRIMARY KEY,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        `);

        await this.database.run(`
            CREATE TABLE IF NOT EXISTS auth_login_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                successful INTEGER NOT NULL,
                ip_address TEXT,
                created_at TEXT NOT NULL
            )
        `);

        await this.sessions.initialize();
        await this.security.initialize();
        await this.apiKeys.initialize();

        // Recover account records for users created before Auth.
        const users = await this.users.getAll();

        for (const user of users) {
            await this.database.run(
                `INSERT OR IGNORE INTO auth_accounts (
                    user_id, status, created_at, updated_at
                ) VALUES (?, 'active', ?, ?)`,
                [
                    user.id,
                    user.created_at,
                    user.updated_at
                ]
            );
        }

        this.initialized = true;
        this.closed = false;

        await this.sessions.cleanup();

        this.startCleanup();

        this.log("success", "Auth initialized.");

        return this;
    }

    startCleanup() {
        if (this.cleanupTimer) {
            clearInterval(this.cleanupTimer);
        }

        this.cleanupTimer = setInterval(async () => {
            try {
                await this.sessions.cleanup();
            } catch (error) {
                this.log("error", "Session cleanup failed:", error);
                this.emit("error", error);
            }
        }, this.config.session.cleanupInterval);

        // Do not keep Node.js alive solely for cleanup.
        if (this.cleanupTimer.unref) {
            this.cleanupTimer.unref();
        }
    }

    async getAccountStatus(userId) {
        return this.database.get(
            "SELECT * FROM auth_accounts WHERE user_id = ?",
            [userId]
        );
    }

    async register({
        username,
        email = null,
        password,
        groups = null
    } = {}) {
        this.checkInitialized();

        if (!this.config.registration.enabled) {
            throw this.createError(
                "REGISTRATION_DISABLED",
                "Registration is disabled."
            );
        }

        if (typeof username !== "string" || !username.trim()) {
            throw this.createError(
                "INVALID_USERNAME",
                "Username is required."
            );
        }

        this.password.validate(password);

        // Resolve and validate every assigned group BEFORE creating the user.
        // This prevents orphaned user and auth_account records if a group
        // does not exist.
        const assignedGroups = groups === null
            ? this.config.registration.defaultGroups
            : groups;

        const resolvedGroups = [];

        for (const groupName of assignedGroups) {
            const group = await this.permissions.getGroupByName(
                groupName
            );

            if (!group) {
                throw this.createError(
                    "GROUP_NOT_FOUND",
                    `Default group '${groupName}' does not exist.`
                );
            }

            resolvedGroups.push(group);
        }

        // All groups are valid, so user creation can safely proceed.
        const user = await this.users.create({
            username,
            email,
            password
        });

        const timestamp = new Date().toISOString();

        const status = this.config.approval.enabled
            ? "pending"
            : "active";

        await this.database.run(
            `INSERT INTO auth_accounts (
                user_id, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?)`,
            [user.id, status, timestamp, timestamp]
        );

        // Use the previously resolved groups instead of looking them up again.
        for (const group of resolvedGroups) {
            await this.permissions.addToGroup(
                user.id,
                group.id
            );
        }

        this.emit("user:registered", user);

        this.log("success", `User registered: ${user.username}`);

        return user;
    }

    async findLoginUser(identifier) {
        switch (this.config.login.identifier) {
            case "username":
                return this.users.getByUsername(identifier);

            case "userId": {
                const id = Number(identifier);

                if (!Number.isInteger(id) || id < 1) {
                    return null;
                }

                return this.users.getById(id);
            }

            case "both": {
                // Await the username lookup before checking the user ID.
                // Async functions return Promises, which are always truthy.
                const byUsername = await this.users.getByUsername(identifier);

                if (byUsername) {
                    return byUsername;
                }

                const id = Number(identifier);

                // Only query the database when the identifier is a valid ID.
                if (!Number.isInteger(id) || id < 1) {
                    return null;
                }

                return this.users.getById(id);
            }

            default:
                throw new Error(
                    "Invalid login identifier configuration."
                );
        }
    }

    async login(identifier, password, options = {}) {
        this.checkInitialized();

        if (typeof identifier !== "string" || !identifier.trim()) {
            throw this.createError(
                "INVALID_IDENTIFIER",
                "A login identifier is required."
            );
        }

        if (typeof password !== "string") {
            throw this.createError(
                "INVALID_PASSWORD",
                "A password is required."
            );
        }

        // Always extract the IP address so security checks can use it,
        // regardless of whether session metadata storage is enabled.
        const ipAddress = options.metadata?.ipAddress || null;

        // Only store the IP address in login history when metadata storage
        // is enabled. This does not affect security checks.
        const loggedIpAddress = this.config.session.storeMetadata
            ? ipAddress
            : null;

        let user = null;

        try {
            user = await this.findLoginUser(identifier.trim());

            await this.security.check(
                user ? user.id : null,
                ipAddress
            );

            if (!user) {
                await this.security.recordFailure(null, ipAddress);

                throw this.createError(
                    "USER_NOT_FOUND",
                    "User does not exist."
                );
            }

            const account = await this.getAccountStatus(user.id);

            if (!account || account.status === "disabled") {
                throw this.createError(
                    "ACCOUNT_DISABLED",
                    "Account is disabled."
                );
            }

            if (account.status === "pending") {
                throw this.createError(
                    "ACCOUNT_PENDING",
                    "Account is awaiting approval."
                );
            }

            if (account.status !== "active") {
                throw this.createError(
                    "ACCOUNT_UNAVAILABLE",
                    "Account is unavailable."
                );
            }

            if (!await this.password.verify(user.id, password)) {
                await this.security.recordFailure(
                    user.id,
                    ipAddress
                );

                throw this.createError(
                    "INCORRECT_PASSWORD",
                    "Incorrect password."
                );
            }

            await this.security.recordSuccess(
                user.id,
                ipAddress
            );

            const session = await this.sessions.create(
                user.id,
                options
            );

            // Wait for the login history write to finish.
            // This prevents an unhandled promise rejection on failure.
            await this.recordLoginHistory(
                user.id,
                true,
                loggedIpAddress
            );

            this.emit("user:logged-in", {
                user,
                session: {
                    expiresAt: session.expiresAt,
                    maxExpiresAt: session.maxExpiresAt
                }
            });

            this.log("success", `User logged in: ${user.username}`);

            return {
                user,
                token: session.token,
                expiresAt: session.expiresAt,
                maxExpiresAt: session.maxExpiresAt
            };
        } catch (error) {
            this.recordLoginHistory(
                user ? user.id : null,
                false,
                loggedIpAddress
            ).catch(() => {});

            this.emit("login:failed", {
                userId: user ? user.id : null,
                code: error.code || "LOGIN_FAILED"
            });

            if (this.config.login.genericErrors) {
                throw this.createError(
                    "LOGIN_FAILED",
                    "Invalid login credentials."
                );
            }

            throw error;
        }
    }

    async verify(token) {
        this.checkInitialized();

        const result = await this.sessions.verify(token);

        if (!result) {
            return null;
        }

        const permissions = await this.permissions.getUserPermissions(
            result.user.id
        );

        return {
            ...result.user,
            permissions,
            session: {
                id: result.session.id,
                createdAt: result.session.created_at,

                // Use the timestamps updated by sessions.verify().
                // These values now match the session stored in SQLite.
                lastActivityAt: result.session.last_activity_at,
                expiresAt: result.session.expires_at,

                maxExpiresAt: result.session.max_expires_at
            }
        };
    }

    async logout(token) {
        this.checkInitialized();

        const result = await this.sessions.revokeToken(token);

        this.emit("user:logged-out", {});

        return !!result.changes;
    }

    async recordLoginHistory(userId, successful, ipAddress = null) {
        await this.database.run(
            `INSERT INTO auth_login_history (
                user_id, successful, ip_address, created_at
            ) VALUES (?, ?, ?, ?)`,
            [
                userId,
                successful ? 1 : 0,
                ipAddress,
                new Date().toISOString()
            ]
        );
    }

    async getLoginHistory(userId, limit = 50) {
        this.checkInitialized();

        return this.database.all(
            `SELECT * FROM auth_login_history
             WHERE user_id = ?
             ORDER BY created_at DESC
             LIMIT ?`,
            [userId, limit]
        );
    }

    async approve(userId) {
        this.checkInitialized();

        const result = await this.database.run(
            `UPDATE auth_accounts
             SET status = 'active', updated_at = ?
             WHERE user_id = ? AND status = 'pending'`,
            [new Date().toISOString(), userId]
        );

        if (result.changes > 0) {
            this.emit("user:enabled", { userId });
        }

        return result.changes > 0;
    }

    async reject(userId) {
        this.checkInitialized();

        await this.database.transaction(async db => {
            await db.run(
                "DELETE FROM auth_sessions WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_api_keys WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_accounts WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_security WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_login_history WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM user_permissions WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM user_groups WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM users WHERE id = ?",
                [userId]
            );
        });

        return true;
    }

    async disable(userId) {
        this.checkInitialized();

        await this.database.run(
            `UPDATE auth_accounts
             SET status = 'disabled', updated_at = ?
             WHERE user_id = ?`,
            [new Date().toISOString(), userId]
        );

        await this.sessions.revokeAll(userId);

        this.emit("user:disabled", { userId });

        return true;
    }

    async enable(userId) {
        this.checkInitialized();

        const result = await this.database.run(
            `UPDATE auth_accounts
             SET status = 'active', updated_at = ?
             WHERE user_id = ?`,
            [new Date().toISOString(), userId]
        );

        if (result.changes > 0) {
            this.emit("user:enabled", { userId });
        }

        return result.changes > 0;
    }

    async deleteAccount(userId) {
        this.checkInitialized();

        await this.database.transaction(async db => {
            await db.run(
                "DELETE FROM auth_sessions WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_api_keys WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_security WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_login_history WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM auth_accounts WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM user_permissions WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM user_groups WHERE user_id = ?",
                [userId]
            );

            await db.run(
                "DELETE FROM users WHERE id = ?",
                [userId]
            );
        });

        this.emit("user:deleted", { userId });

        return true;
    }

    async close() {
        if (this.cleanupTimer) {
            clearInterval(this.cleanupTimer);
            this.cleanupTimer = null;
        }

        this.initialized = false;
        this.closed = true;

        this.log("info", "Auth closed.");
    }
}

module.exports = Auth;