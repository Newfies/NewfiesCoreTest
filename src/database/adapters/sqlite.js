// NewfiesCoreTest/src/database/adapters/sqlite.js

const sqlite3 = require("sqlite3").verbose();

class SQLite {
    constructor() {
        this.db = null;
    }

    // Connect to a SQLite database
    connect(path) {
        return new Promise((resolve, reject) => {
            if (this.db) {
                return reject(new Error("Database is already connected."));
            }

            this.db = new sqlite3.Database(path, (error) => {
                if (error) {
                    this.db = null;
                    return reject(error);
                }

                resolve(this);
            });
        });
    }

    // Disconnect from the SQLite database
    disconnect() {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                return resolve();
            }

            this.db.close((error) => {
                if (error) {
                    return reject(error);
                }

                this.db = null;
                resolve();
            });
        });
    }

    // Execute a query (INSERT, UPDATE, DELETE, etc.)
    run(query, params = []) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                return reject(new Error("Database is not connected."));
            }

            this.db.run(query, params, function (error) {
                if (error) {
                    return reject(error);
                }

                resolve({
                    lastID: this.lastID,
                    changes: this.changes
                });
            });
        });
    }

    // Retrieve a single record
    get(query, params = []) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                return reject(new Error("Database is not connected."));
            }

            this.db.get(query, params, (error, row) => {
                if (error) {
                    return reject(error);
                }

                resolve(row);
            });
        });
    }

    // Retrieve multiple records
    all(query, params = []) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                return reject(new Error("Database is not connected."));
            }

            this.db.all(query, params, (error, rows) => {
                if (error) {
                    return reject(error);
                }

                resolve(rows);
            });
        });
    }

    // Execute multiple queries inside a transaction
    async transaction(callback) {
        if (!this.db) {
            throw new Error("Database is not connected.");
        }

        await this.run("BEGIN TRANSACTION");

        try {
            const result = await callback(this);

            await this.run("COMMIT");

            return result;
        } catch (error) {
            // Attempt to roll back without masking the original error.
            try {
                await this.run("ROLLBACK");
            } catch {
                // Preserve the original error if rollback also fails.
            }

            throw error;
        }
    }
}

module.exports = SQLite;