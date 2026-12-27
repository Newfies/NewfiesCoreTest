// NewfiesCoreTest/src/timer/index.js

const EventEmitter = require("events");

class Timer extends EventEmitter {
    constructor({ database, users = null, permissions = null } = {}) {
        super();

        if (!database) {
            throw new Error("A database instance is required.");
        }

        this.database = database;
        this.users = users;
        this.permissions = permissions;

        this.initialized = false;
        this.scheduledTimers = new Map();
        this.internalTimers = new Map();
    }

    // Validate an ID
    validateId(id) {
        if (!Number.isInteger(id) || id < 1) {
            throw new Error("ID must be a positive integer.");
        }
    }

    // Get the current timestamp
    getTimestamp() {
        return new Date().toISOString();
    }

    // Convert a duration string into milliseconds
    parseDuration(duration, timezone = null) {
        if (typeof duration === "number") {
            if (!Number.isFinite(duration) || duration <= 0) {
                throw new Error("Duration must be greater than zero.");
            }

            return duration;
        }

        if (typeof duration !== "string" || !duration.trim()) {
            throw new Error("A valid duration or expiration date is required.");
        }

        duration = duration.trim();

        const units = {
            ms: 1,
            millisecond: 1,
            milliseconds: 1,

            s: 1000,
            sec: 1000,
            second: 1000,
            seconds: 1000,

            m: 60000,
            min: 60000,
            minute: 60000,
            minutes: 60000,

            h: 3600000,
            hr: 3600000,
            hour: 3600000,
            hours: 3600000,

            d: 86400000,
            day: 86400000,
            days: 86400000
        };

        // Check for relative durations, such as 5min or 2h 30m
        const matches = [
            ...duration.matchAll(
                /(\d+(?:\.\d+)?)\s*(milliseconds?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/gi
            )
        ];

        if (matches.length > 0) {
            const matchedText = matches.map(match => match[0]).join("");

            if (
                matchedText.replace(/\s/g, "").toLowerCase() !==
                duration.replace(/\s/g, "").toLowerCase()
            ) {
                throw new Error("Invalid duration format.");
            }

            let total = 0;

            for (const match of matches) {
                const value = Number(match[1]);
                const unit = match[2].toLowerCase();

                const normalizedUnit = {
                    ms: "ms",
                    millisecond: "millisecond",
                    milliseconds: "milliseconds",
                    s: "s",
                    sec: "sec",
                    secs: "sec",
                    second: "second",
                    seconds: "seconds",
                    m: "m",
                    min: "min",
                    minute: "minute",
                    minutes: "minutes",
                    h: "h",
                    hr: "hr",
                    hrs: "hr",
                    hour: "hour",
                    hours: "hours",
                    d: "d",
                    day: "day",
                    days: "days"
                }[unit];

                total += value * units[normalizedUnit];
            }

            if (!Number.isFinite(total) || total <= 0) {
                throw new Error("Duration must be greater than zero.");
            }

            return total;
        }

        // Absolute date/time with an optional timezone
        let timestamp;

        if (timezone) {
            timestamp = this.parseDateInTimezone(duration, timezone);
        } else {
            timestamp = Date.parse(duration);
        }

        if (!Number.isFinite(timestamp)) {
            throw new Error("Invalid duration or expiration date.");
        }

        const remaining = timestamp - Date.now();

        if (remaining <= 0) {
            throw new Error("Expiration date must be in the future.");
        }

        return remaining;
    }

    // Parse a local date/time using an IANA timezone
    parseDateInTimezone(dateString, timezone) {
        const match = dateString.match(
            /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/
        );

        if (!match) {
            throw new Error(
                "Timezone-based dates must use YYYY-MM-DD HH:mm:ss format."
            );
        }

        const [, year, month, day, hour, minute, second = "0"] = match;

        const target = {
            year: Number(year),
            month: Number(month),
            day: Number(day),
            hour: Number(hour),
            minute: Number(minute),
            second: Number(second)
        };

        let timestamp = Date.UTC(
            target.year,
            target.month - 1,
            target.day,
            target.hour,
            target.minute,
            target.second
        );

        const formatter = new Intl.DateTimeFormat("en-US", {
            timeZone: timezone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23"
        });

        // Adjust the UTC timestamp until it matches the requested local time
        for (let i = 0; i < 4; i++) {
            const parts = formatter.formatToParts(new Date(timestamp));

            const values = {};

            for (const part of parts) {
                values[part.type] = Number(part.value);
            }

            const represented = Date.UTC(
                values.year,
                values.month - 1,
                values.day,
                values.hour,
                values.minute,
                values.second
            );

            const desired = Date.UTC(
                target.year,
                target.month - 1,
                target.day,
                target.hour,
                target.minute,
                target.second
            );

            const difference = desired - represented;

            timestamp += difference;

            if (difference === 0) {
                break;
            }
        }

        return timestamp;
    }

    // Initialize the timer database and recover existing timers
    async initialize() {
        await this.database.run(`
            CREATE TABLE IF NOT EXISTS timers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                duration_ms INTEGER NOT NULL,
                remaining_ms INTEGER NOT NULL,
                expires_at INTEGER,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        `);

        this.initialized = true;

        const runningTimers = await this.database.all(
            "SELECT * FROM timers WHERE status = 'running'"
        );

        for (const timer of runningTimers) {
            if (timer.expires_at <= Date.now()) {
                await this.expireTimer(timer.id);
            } else {
                this.scheduleTimer(timer);
            }
        }

        return this;
    }

    // Ensure the module has been initialized
    checkInitialized() {
        if (!this.initialized) {
            throw new Error("Timer module has not been initialized.");
        }
    }

    // Retrieve a timer without checking permissions
    async getTimerById(id) {
        return this.database.get(
            "SELECT * FROM timers WHERE id = ?",
            [id]
        );
    }

    // Check whether a user has a permission
    async hasPermission(userId, permission) {
        if (!this.permissions || !userId) {
            return false;
        }

        return this.permissions.has(userId, permission);
    }

    // Check whether a user can access a timer
    async canAccess(timer, userId, action = "view") {
        if (!timer || !userId) {
            return false;
        }

        // Users can always access their own timers
        if (
            timer.user_id !== null &&
            Number(timer.user_id) === Number(userId)
        ) {
            return true;
        }

        let permission;

        if (timer.user_id === null) {
            permission = action === "view"
                ? "timer.view_system"
                : "timer.manage_system";
        } else {
            permission = action === "view"
                ? "timer.view_all"
                : "timer.manage_all";
        }

        return this.hasPermission(userId, permission);
    }

    // Validate access to a timer
    async validateAccess(id, userId, action = "manage") {
        this.validateId(id);

        if (!Number.isInteger(userId) || userId < 1) {
            throw new Error("A valid requesting user ID is required.");
        }

        const timer = await this.getTimerById(id);

        if (!timer) {
            throw new Error("Timer not found.");
        }

        if (!await this.canAccess(timer, userId, action)) {
            throw new Error("You do not have permission to access this timer.");
        }

        return timer;
    }

    // Create a timer
    async create({
        userId = null,
        requestingUserId = userId,
        duration,
        timezone = null
    } = {}) {
        this.checkInitialized();

        // Validate the requesting user
        if (
            !Number.isInteger(requestingUserId) ||
            requestingUserId < 1
        ) {
            throw new Error(
                "A valid requesting user ID is required."
            );
        }

        // Verify that the requesting user exists
        if (this.users && !await this.users.exists(requestingUserId)) {
            throw new Error("Requesting user does not exist.");
        }

        // Validate timer ownership
        if (userId !== null) {
            if (!Number.isInteger(userId) || userId < 1) {
                throw new Error("User ID must be a positive integer.");
            }

            if (this.users && !await this.users.exists(userId)) {
                throw new Error("User does not exist.");
            }
        } else {
            // System timers require a dedicated permission
            if (!await this.hasPermission(
                requestingUserId,
                "timer.create_system"
            )) {
                throw new Error(
                    "System timer creation requires timer.create_system."
                );
            }
        }

        return this.insertTimer(userId, duration, timezone);
    }

    // Internal timer creation for modules such as Auth.
    // Does not require a user or user permission.
    async createInternal({ duration, timezone = null } = {}) {
        this.checkInitialized();

        const timer = await this.insertTimer(null, duration, timezone);

        this.internalTimers.set(timer.id, true);

        return timer;
    }

    // Insert a timer into the database and schedule it
    async insertTimer(userId, duration, timezone = null) {
        const durationMs = this.parseDuration(duration, timezone);
        const now = Date.now();
        const timestamp = this.getTimestamp();

        const result = await this.database.run(
            `INSERT INTO timers (
                user_id,
                duration_ms,
                remaining_ms,
                expires_at,
                status,
                created_at,
                updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                userId,
                durationMs,
                durationMs,
                now + durationMs,
                "running",
                timestamp,
                timestamp
            ]
        );

        const timer = await this.getTimerById(result.lastID);

        this.scheduleTimer(timer);

        return timer;
    }

    // Start a stopped timer
    async start(id, userId) {
        this.checkInitialized();

        const timer = await this.validateAccess(id, userId);

        if (timer.status !== "stopped") {
            throw new Error("Only stopped timers can be started.");
        }

        const expiresAt = Date.now() + timer.duration_ms;

        await this.database.run(
            `UPDATE timers
             SET remaining_ms = duration_ms,
                 expires_at = ?,
                 status = 'running',
                 updated_at = ?
             WHERE id = ?`,
            [expiresAt, this.getTimestamp(), id]
        );

        const updated = await this.getTimerById(id);

        this.scheduleTimer(updated);

        return updated;
    }

    // Pause a running timer
    async pause(id, userId) {
        this.checkInitialized();

        const timer = await this.validateAccess(id, userId);

        if (timer.status !== "running") {
            throw new Error("Only running timers can be paused.");
        }

        const remaining = timer.expires_at - Date.now();

        if (remaining <= 0) {
            await this.expireTimer(id);
            throw new Error("Timer has already expired.");
        }

        this.clearScheduledTimer(id);

        await this.database.run(
            `UPDATE timers
             SET remaining_ms = ?,
                 expires_at = NULL,
                 status = 'paused',
                 updated_at = ?
             WHERE id = ?`,
            [remaining, this.getTimestamp(), id]
        );

        return this.getTimerById(id);
    }

    // Resume a paused timer
    async resume(id, userId) {
        this.checkInitialized();

        const timer = await this.validateAccess(id, userId);

        if (timer.status !== "paused") {
            throw new Error("Only paused timers can be resumed.");
        }

        if (timer.remaining_ms <= 0) {
            throw new Error("Timer has no remaining time.");
        }

        const expiresAt = Date.now() + timer.remaining_ms;

        await this.database.run(
            `UPDATE timers
             SET expires_at = ?,
                 status = 'running',
                 updated_at = ?
             WHERE id = ?`,
            [expiresAt, this.getTimestamp(), id]
        );

        const updated = await this.getTimerById(id);

        this.scheduleTimer(updated);

        return updated;
    }

    // Stop a timer
    async stop(id, userId) {
        this.checkInitialized();

        const timer = await this.validateAccess(id, userId);

        if (timer.status === "expired") {
            throw new Error("Expired timers cannot be stopped.");
        }

        if (timer.status === "stopped") {
            throw new Error("Timer is already stopped.");
        }

        this.clearScheduledTimer(id);

        await this.database.run(
            `UPDATE timers
             SET remaining_ms = duration_ms,
                 expires_at = NULL,
                 status = 'stopped',
                 updated_at = ?
             WHERE id = ?`,
            [this.getTimestamp(), id]
        );

        return this.getTimerById(id);
    }

    // Restart a timer using its original duration
    async restart(id, userId) {
        this.checkInitialized();

        const timer = await this.validateAccess(id, userId);

        this.clearScheduledTimer(id);

        const expiresAt = Date.now() + timer.duration_ms;

        await this.database.run(
            `UPDATE timers
             SET remaining_ms = duration_ms,
                 expires_at = ?,
                 status = 'running',
                 updated_at = ?
             WHERE id = ?`,
            [expiresAt, this.getTimestamp(), id]
        );

        const updated = await this.getTimerById(id);

        this.scheduleTimer(updated);

        return updated;
    }

    // Delete a timer
    async delete(id, userId) {
        this.checkInitialized();

        await this.validateAccess(id, userId);

        this.clearScheduledTimer(id);
        this.internalTimers.delete(id);

        const result = await this.database.run(
            "DELETE FROM timers WHERE id = ?",
            [id]
        );

        return result.changes > 0;
    }

    // Retrieve a timer
    async get(id, userId) {
        this.checkInitialized();

        return this.validateAccess(id, userId, "view");
    }

    // Retrieve all timers accessible to a user
    async getAll(userId) {
        this.checkInitialized();

        if (!Number.isInteger(userId) || userId < 1) {
            throw new Error("A valid user ID is required.");
        }

        const timers = await this.database.all(
            "SELECT * FROM timers ORDER BY id"
        );

        const accessible = [];

        for (const timer of timers) {
            if (await this.canAccess(timer, userId, "view")) {
                accessible.push(timer);
            }
        }

        return accessible;
    }

    // Get the remaining time on a timer
    async getRemaining(id, userId) {
        this.checkInitialized();

        const timer = await this.validateAccess(id, userId, "view");

        if (timer.status === "running") {
            return Math.max(0, timer.expires_at - Date.now());
        }

        return timer.remaining_ms;
    }

    // Schedule a timer for automatic expiration
    scheduleTimer(timer) {
        this.clearScheduledTimer(timer.id);

        const remaining = timer.expires_at - Date.now();

        const timeout = setTimeout(
            async () => {
                try {
                    const current = await this.getTimerById(timer.id);

                    if (!current || current.status !== "running") {
                        return;
                    }

                    if (current.expires_at > Date.now()) {
                        this.scheduleTimer(current);
                        return;
                    }

                    await this.expireTimer(timer.id);
                } catch (error) {
                    this.emit("timerError", error, timer.id);
                }
            },
            Math.min(Math.max(remaining, 0), 2147483647)
        );

        this.scheduledTimers.set(timer.id, timeout);
    }

    // Clear a scheduled timer
    clearScheduledTimer(id) {
        const timeout = this.scheduledTimers.get(id);

        if (timeout) {
            clearTimeout(timeout);
            this.scheduledTimers.delete(id);
        }
    }

    // Mark a timer as expired and notify the application
    async expireTimer(id) {
        const result = await this.database.run(
            `UPDATE timers
             SET remaining_ms = 0,
                 expires_at = NULL,
                 status = 'expired',
                 updated_at = ?
             WHERE id = ?
               AND status = 'running'
               AND expires_at <= ?`,
            [this.getTimestamp(), id, Date.now()]
        );

        this.clearScheduledTimer(id);

        if (result.changes > 0) {
            const timer = await this.getTimerById(id);

            this.internalTimers.delete(id);

            this.emit("expired", timer);

            return true;
        }

        return false;
    }

    // Cancel an internal timer without requiring user permissions
    async cancelInternal(id) {
        this.validateId(id);

        if (!this.internalTimers.has(id)) {
            return false;
        }

        this.clearScheduledTimer(id);
        this.internalTimers.delete(id);

        const result = await this.database.run(
            "DELETE FROM timers WHERE id = ?",
            [id]
        );

        return result.changes > 0;
    }

    // Stop all scheduled timers without deleting database records
    close() {
        for (const timeout of this.scheduledTimers.values()) {
            clearTimeout(timeout);
        }

        this.scheduledTimers.clear();
        this.internalTimers.clear();

        this.initialized = false;
    }
}

module.exports = Timer;