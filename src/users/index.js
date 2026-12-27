// NewfiesCoreTest/src/users/index.js

const encryption = require("../encryption");

class Users {
    constructor(database) {
        if (!database) {
            throw new Error("A database instance is required.");
        }

        this.database = database;
    }

    // Create the users table if it doesn't exist
    async initialize() {
        await this.database.run(`
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                email TEXT UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        `);

        // Check whether the existing database needs migration
        const columns = await this.database.all(
            "PRAGMA table_info(users)"
        );

        const emailColumn = columns.find(
            column => column.name === "email"
        );

        if (emailColumn && emailColumn.notnull === 1) {
            await this.database.transaction(async db => {
                await db.run(`
                    CREATE TABLE users_new (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                        email TEXT UNIQUE,
                        password_hash TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                `);

                await db.run(`
                    INSERT INTO users_new (
                        id,
                        username,
                        email,
                        password_hash,
                        created_at,
                        updated_at
                    )
                    SELECT
                        id,
                        username,
                        email,
                        password_hash,
                        created_at,
                        updated_at
                    FROM users
                `);

                await db.run("DROP TABLE users");
                await db.run("ALTER TABLE users_new RENAME TO users");
            });
        }

        return this;
    }

    // Create a new user
    async create({ username, email = null, password } = {}) {
        if (typeof username !== "string" || !username.trim()) {
            throw new Error("Username must be a non-empty string.");
        }

        if (email !== null && (
            typeof email !== "string" || !email.trim()
        )) {
            throw new Error("Email must be a non-empty string or null.");
        }

        if (typeof password !== "string" || !password) {
            throw new Error("Password must be a non-empty string.");
        }

        username = username.trim();

        if (email !== null) {
            email = email.trim().toLowerCase();
        }

        const existingUsername = await this.getByUsername(username);

        if (existingUsername) {
            throw new Error("Username is already registered.");
        }

        if (email !== null) {
            const existingEmail = await this.getByEmail(email);

            if (existingEmail) {
                throw new Error("Email is already registered.");
            }
        }

        const passwordHash = await encryption.hashPassword(password);
        const timestamp = new Date().toISOString();

        const result = await this.database.run(
            `INSERT INTO users (
                username,
                email,
                password_hash,
                created_at,
                updated_at
            ) VALUES (?, ?, ?, ?, ?)`,
            [username, email, passwordHash, timestamp, timestamp]
        );

        return this.getById(result.lastID);
    }

    // Retrieve a user by ID
    async getById(id) {
        return this.database.get(
            "SELECT id, username, email, created_at, updated_at FROM users WHERE id = ?",
            [id]
        );
    }

    // Retrieve a user by username
    async getByUsername(username) {
        if (typeof username !== "string") {
            return null;
        }

        return this.database.get(
            "SELECT id, username, email, created_at, updated_at FROM users WHERE username = ? COLLATE NOCASE",
            [username.trim()]
        );
    }

    // Retrieve a user by email
    async getByEmail(email) {
        if (typeof email !== "string") {
            return null;
        }

        return this.database.get(
            "SELECT id, username, email, created_at, updated_at FROM users WHERE email = ?",
            [email.trim().toLowerCase()]
        );
    }

    // Internal authentication helper.
    // Never return password hashes through normal user lookups.
    async getPasswordHash(id) {
        const user = await this.database.get(
            "SELECT password_hash FROM users WHERE id = ?",
            [id]
        );

        return user ? user.password_hash : null;
    }

    // Update a user's information
    async update(id, updates = {}) {
        const allowedFields = ["username", "email", "password"];
        const fields = [];
        const values = [];

        for (const field of allowedFields) {
            if (updates[field] === undefined) {
                continue;
            }

            let value = updates[field];

            if (field === "email" && value === null) {
                fields.push("email = ?");
                values.push(null);
                continue;
            }

            if (typeof value !== "string" || !value.trim()) {
                throw new Error(`${field} must be a non-empty string.`);
            }

            if (field === "username") {
                value = value.trim();

                const existing = await this.getByUsername(value);

                if (existing && existing.id !== id) {
                    throw new Error("Username is already registered.");
                }
            }

            if (field === "email") {
                value = value.trim().toLowerCase();

                const existing = await this.getByEmail(value);

                if (existing && existing.id !== id) {
                    throw new Error("Email is already registered.");
                }
            }

            if (field === "password") {
                value = await encryption.hashPassword(value);
                fields.push("password_hash = ?");
            } else {
                fields.push(`${field} = ?`);
            }

            values.push(value);
        }

        if (fields.length === 0) {
            throw new Error("No valid fields provided to update.");
        }

        fields.push("updated_at = ?");
        values.push(new Date().toISOString());

        values.push(id);

        const result = await this.database.run(
            `UPDATE users SET ${fields.join(", ")} WHERE id = ?`,
            values
        );

        if (result.changes === 0) {
            return null;
        }

        return this.getById(id);
    }

    // Delete a user
    async delete(id) {
        const result = await this.database.run(
            "DELETE FROM users WHERE id = ?",
            [id]
        );

        return result.changes > 0;
    }

    // Retrieve all users
    async getAll() {
        return this.database.all(
            "SELECT id, username, email, created_at, updated_at FROM users"
        );
    }

    // Check whether a user exists
    async exists(id) {
        const user = await this.database.get(
            "SELECT id FROM users WHERE id = ?",
            [id]
        );

        return !!user;
    }
}

module.exports = Users;