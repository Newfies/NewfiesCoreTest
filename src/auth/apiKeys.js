// NewfiesCoreTest/src/auth/apiKeys.js

const crypto = require("crypto");

class APIKeys {
    constructor(auth) {
        this.auth = auth;
        this.database = auth.database;
        this.encryption = auth.encryption;
    }

    hashToken(token) {
        return crypto
            .createHash("sha256")
            .update(token)
            .digest("hex");
    }

    async initialize() {
        // Always create the API keys table, even when API keys are disabled.
        // Other Auth operations, such as account deletion, may still need
        // to access this table to clean up existing API key records.
        await this.database.run(`
            CREATE TABLE IF NOT EXISTS auth_api_keys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                key_hash TEXT NOT NULL UNIQUE,
                permissions TEXT,
                created_at TEXT NOT NULL,
                expires_at TEXT
            )
        `);

        return this;
    }

    async create(userId, {
        name = "API Key",
        permissions = [],
        expiresIn = this.auth.config.apiKeys.defaultExpiration
    } = {}) {
        if (!this.auth.config.apiKeys.enabled) {
            throw this.auth.createError(
                "API_KEYS_DISABLED",
                "API keys are disabled."
            );
        }

        if (typeof name !== "string" || !name.trim()) {
            throw new Error("API key name is required.");
        }

        if (!Array.isArray(permissions)) {
            throw new Error("Permissions must be an array.");
        }

        const existing = await this.database.get(
            "SELECT COUNT(*) AS count FROM auth_api_keys WHERE user_id = ?",
            [userId]
        );

        if (
            existing.count >=
            this.auth.config.apiKeys.maxKeysPerUser
        ) {
            throw this.auth.createError(
                "API_KEY_LIMIT_REACHED",
                "Maximum API key limit reached."
            );
        }

        const token = this.encryption.generateToken(32);

        const expiresAt = expiresIn === null
            ? null
            : new Date(Date.now() + expiresIn).toISOString();

        const result = await this.database.run(
            `INSERT INTO auth_api_keys (
                user_id,
                name,
                key_hash,
                permissions,
                created_at,
                expires_at
            ) VALUES (?, ?, ?, ?, ?, ?)`,
            [
                userId,
                name.trim(),
                this.hashToken(token),
                JSON.stringify(permissions),
                new Date().toISOString(),
                expiresAt
            ]
        );

        return {
            id: result.lastID,
            token,
            name: name.trim(),
            expiresAt
        };
    }

    async verify(token) {
        if (!this.auth.config.apiKeys.enabled) {
            return null;
        }

        if (typeof token !== "string" || !token) {
            return null;
        }

        const key = await this.database.get(
            `SELECT * FROM auth_api_keys
             WHERE key_hash = ?`,
            [this.hashToken(token)]
        );

        if (!key) {
            return null;
        }

        if (
            key.expires_at &&
            Date.parse(key.expires_at) <= Date.now()
        ) {
            await this.revoke(key.id);
            return null;
        }

        const user = await this.auth.users.getById(key.user_id);

        if (!user) {
            await this.revoke(key.id);
            return null;
        }

        const account = await this.auth.getAccountStatus(user.id);

        if (!account || account.status !== "active") {
            return null;
        }

        return {
            user,
            apiKey: {
                id: key.id,
                name: key.name,
                permissions: JSON.parse(key.permissions || "[]")
            }
        };
    }

    async list(userId) {
        return this.database.all(
            `SELECT id, user_id, name, permissions,
                    created_at, expires_at
             FROM auth_api_keys
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [userId]
        );
    }

    async revoke(id, userId = null) {
        let query = "DELETE FROM auth_api_keys WHERE id = ?";
        const params = [id];

        if (userId !== null) {
            query += " AND user_id = ?";
            params.push(userId);
        }

        const result = await this.database.run(query, params);

        return result.changes > 0;
    }

    async revokeAll(userId) {
        const result = await this.database.run(
            "DELETE FROM auth_api_keys WHERE user_id = ?",
            [userId]
        );

        return result.changes;
    }
}

module.exports = APIKeys;