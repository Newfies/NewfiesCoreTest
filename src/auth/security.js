// NewfiesCoreTest/src/auth/security.js

class Security {
    constructor(auth) {
        this.auth = auth;
        this.database = auth.database;
    }

    async initialize() {
        await this.database.run(`
            CREATE TABLE IF NOT EXISTS auth_security (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                ip_address TEXT,
                failed_attempts INTEGER NOT NULL DEFAULT 0,
                first_attempt_at TEXT,
                locked_until TEXT,
                blocked_until TEXT,
                permanently_blocked INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            )
        `);

        await this.database.run(`
            CREATE INDEX IF NOT EXISTS idx_auth_security_user
            ON auth_security(user_id)
        `);

        await this.database.run(`
            CREATE INDEX IF NOT EXISTS idx_auth_security_ip
            ON auth_security(ip_address)
        `);

        return this;
    }

    async getRecord(userId, ipAddress = null) {
        if (userId !== null) {
            return this.database.get(
                `SELECT * FROM auth_security
                 WHERE user_id = ?`,
                [userId]
            );
        }

        if (ipAddress) {
            return this.database.get(
                `SELECT * FROM auth_security
                 WHERE ip_address = ?`,
                [ipAddress]
            );
        }

        return null;
    }

    async check(userId, ipAddress = null) {
        const config = this.auth.config.security;

        if (!config.enabled) {
            return true;
        }

        const records = await this.database.all(
            `SELECT * FROM auth_security
             WHERE (user_id = ? OR (? IS NOT NULL AND ip_address = ?))`,
            [userId, ipAddress, ipAddress]
        );

        const now = Date.now();

        for (const record of records) {
            if (record.permanently_blocked) {
                throw this.auth.createError(
                    "IP_BLOCKED",
                    "Access from this IP address is blocked."
                );
            }

            if (
                record.blocked_until &&
                Date.parse(record.blocked_until) > now
            ) {
                throw this.auth.createError(
                    "IP_BLOCKED",
                    "Access from this IP address is temporarily blocked."
                );
            }

            if (
                record.locked_until &&
                Date.parse(record.locked_until) > now
            ) {
                throw this.auth.createError(
                    "ACCOUNT_LOCKED",
                    "Account is temporarily locked."
                );
            }
        }

        return true;
    }

    getProgressiveDelay(attempts) {
        const delays = this.auth.config.security.progressiveDelays;

        let delay = 0;

        for (const entry of delays) {
            if (attempts >= entry.attempts) {
                delay = entry.delay;
            }
        }

        return delay;
    }

    async recordFailure(userId, ipAddress = null) {
        const config = this.auth.config.security;

        if (!config.enabled) {
            return;
        }

        const now = Date.now();
        const timestamp = new Date(now).toISOString();

        let record = await this.getRecord(userId, ipAddress);

        let attempts = record
            ? record.failed_attempts + 1
            : 1;

        if (
            record &&
            record.first_attempt_at &&
            now - Date.parse(record.first_attempt_at) >
            config.resetPeriod
        ) {
            attempts = 1;
        }

        const firstAttempt = attempts === 1
            ? timestamp
            : record.first_attempt_at;

        let lockedUntil = null;
        let blockedUntil = null;
        let permanentlyBlocked = 0;

        if (
            config.accountLocking.enabled &&
            attempts >= config.accountLocking.threshold
        ) {
            lockedUntil = new Date(
                now + config.accountLocking.duration
            ).toISOString();
        }

        if (
            config.ipBlocking.enabled &&
            ipAddress &&
            attempts >= config.ipBlocking.threshold
        ) {
            if (config.ipBlocking.permanent) {
                permanentlyBlocked = 1;
            } else {
                blockedUntil = new Date(
                    now + config.ipBlocking.duration
                ).toISOString();
            }
        }

        if (record) {
            await this.database.run(
                `UPDATE auth_security
                 SET failed_attempts = ?,
                     first_attempt_at = ?,
                     locked_until = ?,
                     blocked_until = ?,
                     permanently_blocked = ?,
                     updated_at = ?
                 WHERE id = ?`,
                [
                    attempts,
                    firstAttempt,
                    lockedUntil,
                    blockedUntil,
                    permanentlyBlocked,
                    timestamp,
                    record.id
                ]
            );
        } else {
            await this.database.run(
                `INSERT INTO auth_security (
                    user_id,
                    ip_address,
                    failed_attempts,
                    first_attempt_at,
                    locked_until,
                    blocked_until,
                    permanently_blocked,
                    updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    userId,
                    ipAddress,
                    attempts,
                    firstAttempt,
                    lockedUntil,
                    blockedUntil,
                    permanentlyBlocked,
                    timestamp
                ]
            );
        }

        const delay = this.getProgressiveDelay(attempts);

        if (delay > 0) {
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }

    async recordSuccess(userId, ipAddress = null) {
        // Only clear IP records that are not permanently or actively blocked.
        // Expired temporary blocks are safe to remove.
        const timestamp = new Date().toISOString();

        await this.database.run(
            `DELETE FROM auth_security
             WHERE user_id = ?
                OR (
                    ? IS NOT NULL
                    AND ip_address = ?
                    AND permanently_blocked = 0
                    AND (blocked_until IS NULL OR blocked_until <= ?)
                )`,
            [userId, ipAddress, ipAddress, timestamp]
        );
    }

    async clear(userId) {
        await this.database.run(
            "DELETE FROM auth_security WHERE user_id = ?",
            [userId]
        );
    }

    async blockIP(ipAddress, duration = null) {
        if (typeof ipAddress !== "string" || !ipAddress.trim()) {
            throw new Error("A valid IP address is required.");
        }

        const permanent = duration === null;

        const timestamp = new Date().toISOString();

        const blockedUntil = permanent
            ? null
            : new Date(Date.now() + duration).toISOString();

        await this.database.run(
            `INSERT INTO auth_security (
                user_id,
                ip_address,
                failed_attempts,
                permanently_blocked,
                blocked_until,
                updated_at
            ) VALUES (NULL, ?, 0, ?, ?, ?)`,
            [
                ipAddress,
                permanent ? 1 : 0,
                blockedUntil,
                timestamp
            ]
        );

        return true;
    }

    async unblockIP(ipAddress) {
        const result = await this.database.run(
            "DELETE FROM auth_security WHERE ip_address = ?",
            [ipAddress]
        );

        return result.changes > 0;
    }
}

module.exports = Security;