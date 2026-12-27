// NewfiesCoreTest/src/auth/sessions.js

const crypto = require("crypto");

class Sessions {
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
        await this.database.run(`
            CREATE TABLE IF NOT EXISTS auth_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                token_hash TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                last_activity_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                max_expires_at TEXT NOT NULL,
                metadata TEXT
            )
        `);

        await this.database.run(`
            CREATE INDEX IF NOT EXISTS idx_auth_sessions_user
            ON auth_sessions(user_id)
        `);

        await this.database.run(`
            CREATE INDEX IF NOT EXISTS idx_auth_sessions_expiry
            ON auth_sessions(expires_at)
        `);

        return this;
    }

    async create(userId, options = {}) {
        const now = Date.now();

        const rememberMe = options.rememberMe === true;

        const inactivityDuration = rememberMe
            ? this.auth.config.session.rememberMeDuration
            : this.auth.config.session.duration;

        const maximumDuration = rememberMe
            ? this.auth.config.session.rememberMeMaxDuration
            : this.auth.config.session.maxDuration;

        const token = this.encryption.generateToken(32);

        const createdAt = new Date(now).toISOString();
        const expiresAt = new Date(
            now + inactivityDuration
        ).toISOString();

        const maxExpiresAt = new Date(
            now + maximumDuration
        ).toISOString();

        const metadata = this.auth.config.session.storeMetadata
            ? JSON.stringify(options.metadata || {})
            : null;

        await this.database.run(
            `INSERT INTO auth_sessions (
                user_id,
                token_hash,
                created_at,
                last_activity_at,
                expires_at,
                max_expires_at,
                metadata
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                userId,
                this.hashToken(token),
                createdAt,
                createdAt,
                expiresAt,
                maxExpiresAt,
                metadata
            ]
        );

        const sessions = await this.list(userId);

        if (
            sessions.length >
            this.auth.config.session.maxSessions
        ) {
            const oldest = sessions.sort(
                (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
            )[0];

            if (
                this.auth.config.session.limitBehavior === "reject"
            ) {
                await this.revokeToken(token);

                throw this.auth.createError(
                    "SESSION_LIMIT_REACHED",
                    "Maximum number of sessions reached."
                );
            }

            await this.revoke(oldest.id, userId);

            this.auth.emit("session:replaced", {
                userId,
                sessionId: oldest.id
            });
        }

        this.auth.emit("session:created", {
            userId,
            expiresAt,
            maxExpiresAt
        });

        return {
            token,
            expiresAt,
            maxExpiresAt
        };
    }

    async verify(token) {
        if (typeof token !== "string" || !token) {
            return null;
        }

        const session = await this.database.get(
            `SELECT * FROM auth_sessions
             WHERE token_hash = ?`,
            [this.hashToken(token)]
        );

        if (!session) {
            return null;
        }

        const now = Date.now();

        if (
            Date.parse(session.expires_at) <= now ||
            Date.parse(session.max_expires_at) <= now
        ) {
            await this.revoke(session.id);

            this.auth.emit("session:expired", {
                userId: session.user_id,
                sessionId: session.id
            });

            return null;
        }

        const user = await this.auth.users.getById(session.user_id);

        if (!user) {
            await this.revoke(session.id);
            return null;
        }

        const account = await this.auth.getAccountStatus(user.id);

        if (!account || account.status !== "active") {
            await this.revokeAll(user.id);
            return null;
        }

        const inactivityDuration =
            Date.parse(session.expires_at) -
            Date.parse(session.last_activity_at);

        const newExpiration = Math.min(
            now + inactivityDuration,
            Date.parse(session.max_expires_at)
        );

        // Calculate the updated timestamps once so the database
        // and returned session object use exactly the same values.
        const updatedLastActivityAt = new Date(now).toISOString();

        const updatedExpiresAt = new Date(newExpiration).toISOString();

        await this.database.run(
            `UPDATE auth_sessions
             SET last_activity_at = ?, expires_at = ?
             WHERE id = ?`,
            [
                updatedLastActivityAt,
                updatedExpiresAt,
                session.id
            ]
        );

        // Keep the in-memory session synchronized with SQLite.
        // Without this, callers receive the old expiration timestamp.
        session.last_activity_at = updatedLastActivityAt;
        session.expires_at = updatedExpiresAt;

        return {
            session,
            user
        };
    }

    async list(userId) {
        return this.database.all(
            `SELECT id, user_id, created_at, last_activity_at,
                    expires_at, max_expires_at, metadata
             FROM auth_sessions
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [userId]
        );
    }

    async revoke(id, userId = null) {
        let query = "DELETE FROM auth_sessions WHERE id = ?";
        const params = [id];

        if (userId !== null) {
            query += " AND user_id = ?";
            params.push(userId);
        }

        const result = await this.database.run(query, params);

        if (result.changes > 0) {
            this.auth.emit("session:revoked", {
                sessionId: id,
                userId
            });
        }

        return result.changes > 0;
    }

    async revokeToken(token) {
        return this.database.run(
            "DELETE FROM auth_sessions WHERE token_hash = ?",
            [this.hashToken(token)]
        );
    }

    async revokeAll(userId) {
        const result = await this.database.run(
            "DELETE FROM auth_sessions WHERE user_id = ?",
            [userId]
        );

        return result.changes;
    }

    async cleanup() {
        const result = await this.database.run(
            `DELETE FROM auth_sessions
             WHERE expires_at <= ?
                OR max_expires_at <= ?`,
            [
                new Date().toISOString(),
                new Date().toISOString()
            ]
        );

        return result.changes;
    }
}

module.exports = Sessions;