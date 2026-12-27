// NewfiesCoreTest/src/logging/index.js

class Logger {
    constructor(options = {}) {
        this.prefix = options.prefix || "NewfiesCore";
        this.level = options.level || "info";
        this.colors = options.colors !== false;

        this.levels = {
            debug: 0,
            info: 1,
            success: 1,
            warn: 2,
            error: 3,
            none: 4
        };

        this.colorsMap = {
            debug: "\x1b[90m",   // Gray
            info: "\x1b[36m",    // Cyan
            success: "\x1b[32m", // Green
            warn: "\x1b[33m",    // Yellow
            error: "\x1b[31m",   // Red
            reset: "\x1b[0m"
        };

        if (!Object.prototype.hasOwnProperty.call(this.levels, this.level)) {
            throw new Error(`Invalid logging level: ${this.level}`);
        }
    }

    // Change the logging level
    setLevel(level) {
        if (!Object.prototype.hasOwnProperty.call(this.levels, level)) {
            throw new Error(`Invalid logging level: ${level}`);
        }

        this.level = level;
    }

    // Change the logger prefix
    setPrefix(prefix) {
        if (typeof prefix !== "string" || prefix.length === 0) {
            throw new Error("Logger prefix must be a non-empty string.");
        }

        this.prefix = prefix;
    }

    // Format the current timestamp
    getTimestamp() {
        const now = new Date();

        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, "0");
        const day = String(now.getDate()).padStart(2, "0");

        const hours = String(now.getHours()).padStart(2, "0");
        const minutes = String(now.getMinutes()).padStart(2, "0");
        const seconds = String(now.getSeconds()).padStart(2, "0");

        return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
    }

    // Determine whether a message should be logged
    shouldLog(level) {
        return this.levels[level] >= this.levels[this.level];
    }

    // Format and output a log message
    log(level, ...messages) {
        if (!this.shouldLog(level)) {
            return;
        }

        const timestamp = this.getTimestamp();
        const color = this.colors ? this.colorsMap[level] : "";
        const reset = this.colors ? this.colorsMap.reset : "";

        const formattedMessage =
            `[${timestamp}] [${this.prefix}] [${level.toUpperCase()}]`;

        const output = `${color}${formattedMessage}${reset}`;

        console.log(output, ...messages);
    }

    // Log an informational message
    info(...messages) {
        this.log("info", ...messages);
    }

    // Log a successful operation
    success(...messages) {
        this.log("success", ...messages);
    }

    // Log a warning
    warn(...messages) {
        this.log("warn", ...messages);
    }

    // Log an error
    error(...messages) {
        this.log("error", ...messages);
    }

    // Log debugging information
    debug(...messages) {
        this.log("debug", ...messages);
    }
}

module.exports = Logger;