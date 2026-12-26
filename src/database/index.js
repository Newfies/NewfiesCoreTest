// NewfiesCoreTest/src/database/index.js

const SQLite = require("./adapters/sqlite");

class Database {
    constructor(options = {}) {
        this.type = options.type || "sqlite";
        this.adapter = null;

        this.options = options;
    }

    // Initialize the appropriate database adapter
    initialize() {
        switch (this.type.toLowerCase()) {
            case "sqlite":
                this.adapter = new SQLite();
                break;

            default:
                throw new Error(`Unsupported database type: ${this.type}`);
        }

        return this;
    }

    // Connect to the database
    async connect() {
        if (!this.adapter) {
            this.initialize();
        }

        if (this.type.toLowerCase() === "sqlite") {
            if (!this.options.path) {
                throw new Error("SQLite requires a database path.");
            }

            await this.adapter.connect(this.options.path);
        }

        return this;
    }

    // Disconnect from the database
    async disconnect() {
        if (!this.adapter) {
            return;
        }

        await this.adapter.disconnect();
    }

    // Execute a query
    async run(query, params = []) {
        if (!this.adapter) {
            throw new Error("Database is not initialized.");
        }

        return this.adapter.run(query, params);
    }

    // Retrieve a single record
    async get(query, params = []) {
        if (!this.adapter) {
            throw new Error("Database is not initialized.");
        }

        return this.adapter.get(query, params);
    }

    // Retrieve multiple records
    async all(query, params = []) {
        if (!this.adapter) {
            throw new Error("Database is not initialized.");
        }

        return this.adapter.all(query, params);
    }

    // Execute a transaction
    async transaction(callback) {
        if (!this.adapter) {
            throw new Error("Database is not initialized.");
        }

        return this.adapter.transaction(callback);
    }
}

module.exports = Database;