// NewfiesCoreTest/src/permissions/index.js

class Permissions {
    constructor(database) {
        if (!database) {
            throw new Error("A database instance is required.");
        }

        this.database = database;
    }

    // Validate an ID
    validateId(id, name = "ID") {
        if (!Number.isInteger(id) || id < 1) {
            throw new Error(`${name} must be a positive integer.`);
        }
    }

    // Initialize permission tables
    async initialize() {
        await this.database.run(`
            CREATE TABLE IF NOT EXISTS permissions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                description TEXT,
                created_at TEXT NOT NULL
            )
        `);

        await this.database.run(`
            CREATE TABLE IF NOT EXISTS user_permissions (
                user_id INTEGER NOT NULL,
                permission_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (user_id, permission_id)
            )
        `);

        await this.database.run(`
            CREATE TABLE IF NOT EXISTS groups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                description TEXT,
                created_at TEXT NOT NULL
            )
        `);

        await this.database.run(`
            CREATE TABLE IF NOT EXISTS user_groups (
                user_id INTEGER NOT NULL,
                group_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (user_id, group_id)
            )
        `);

        await this.database.run(`
            CREATE TABLE IF NOT EXISTS group_permissions (
                group_id INTEGER NOT NULL,
                permission_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (group_id, permission_id)
            )
        `);

        await this.database.run(`
            CREATE TABLE IF NOT EXISTS group_groups (
                parent_group_id INTEGER NOT NULL,
                child_group_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (parent_group_id, child_group_id)
            )
        `);

        return this;
    }

    // Check whether a user exists
    async validateUser(userId) {
        this.validateId(userId, "User ID");

        const user = await this.database.get(
            "SELECT id FROM users WHERE id = ?",
            [userId]
        );

        if (!user) {
            throw new Error("User does not exist.");
        }
    }

    // Check whether a permission exists
    async validatePermission(permissionId) {
        this.validateId(permissionId, "Permission ID");

        const permission = await this.database.get(
            "SELECT id FROM permissions WHERE id = ?",
            [permissionId]
        );

        if (!permission) {
            throw new Error("Permission does not exist.");
        }
    }

    // Check whether a group exists
    async validateGroup(groupId) {
        this.validateId(groupId, "Group ID");

        const group = await this.database.get(
            "SELECT id FROM groups WHERE id = ?",
            [groupId]
        );

        if (!group) {
            throw new Error("Group does not exist.");
        }
    }

    // ==============================
    // Permission Management
    // ==============================

    // Create a permission
    async create({ name, description = null } = {}) {
        if (typeof name !== "string" || !name.trim()) {
            throw new Error("Permission name must be a non-empty string.");
        }

        if (description !== null && typeof description !== "string") {
            throw new Error("Permission description must be a string or null.");
        }

        name = name.trim();

        const existing = await this.getByName(name);

        if (existing) {
            throw new Error("Permission already exists.");
        }

        const result = await this.database.run(
            `INSERT INTO permissions (name, description, created_at)
             VALUES (?, ?, ?)`,
            [name, description, new Date().toISOString()]
        );

        return this.getById(result.lastID);
    }

    // Retrieve a permission by ID
    async getById(id) {
        this.validateId(id, "Permission ID");

        return this.database.get(
            "SELECT * FROM permissions WHERE id = ?",
            [id]
        );
    }

    // Retrieve a permission by name
    async getByName(name) {
        if (typeof name !== "string") {
            throw new Error("Permission name must be a string.");
        }

        return this.database.get(
            "SELECT * FROM permissions WHERE name = ?",
            [name.trim()]
        );
    }

    // Retrieve all permissions
    async getAll() {
        return this.database.all(
            "SELECT * FROM permissions ORDER BY id"
        );
    }

    // Update a permission
    async update(id, updates = {}) {
        this.validateId(id, "Permission ID");

        const allowedFields = ["name", "description"];
        const fields = [];
        const values = [];

        for (const field of allowedFields) {
            if (updates[field] === undefined) {
                continue;
            }

            let value = updates[field];

            if (field === "name") {
                if (typeof value !== "string" || !value.trim()) {
                    throw new Error("Permission name must be a non-empty string.");
                }

                value = value.trim();
            }

            if (field === "description" && value !== null && typeof value !== "string") {
                throw new Error("Permission description must be a string or null.");
            }

            fields.push(`${field} = ?`);
            values.push(value);
        }

        if (fields.length === 0) {
            throw new Error("No valid fields provided to update.");
        }

        values.push(id);

        const result = await this.database.run(
            `UPDATE permissions SET ${fields.join(", ")} WHERE id = ?`,
            values
        );

        if (result.changes === 0) {
            return null;
        }

        return this.getById(id);
    }

    // Delete a permission
    async delete(id) {
        await this.validatePermission(id);

        await this.database.transaction(async (db) => {
            await db.run(
                "DELETE FROM user_permissions WHERE permission_id = ?",
                [id]
            );

            await db.run(
                "DELETE FROM group_permissions WHERE permission_id = ?",
                [id]
            );

            await db.run(
                "DELETE FROM permissions WHERE id = ?",
                [id]
            );
        });

        return true;
    }

    // ==============================
    // Direct User Permissions
    // ==============================

    // Assign a permission directly to a user
    async assign(userId, permission) {
        await this.validateUser(userId);

        let permissionData;

        if (Number.isInteger(permission)) {
            permissionData = await this.getById(permission);
        } else {
            permissionData = await this.getByName(permission);
        }

        if (!permissionData) {
            throw new Error("Permission does not exist.");
        }

        await this.database.run(
            `INSERT OR IGNORE INTO user_permissions
             (user_id, permission_id, created_at)
             VALUES (?, ?, ?)`,
            [userId, permissionData.id, new Date().toISOString()]
        );

        return true;
    }

    // Remove a directly assigned permission
    async revoke(userId, permission) {
        await this.validateUser(userId);

        let permissionData;

        if (Number.isInteger(permission)) {
            permissionData = await this.getById(permission);
        } else {
            permissionData = await this.getByName(permission);
        }

        if (!permissionData) {
            throw new Error("Permission does not exist.");
        }

        const result = await this.database.run(
            `DELETE FROM user_permissions
             WHERE user_id = ? AND permission_id = ?`,
            [userId, permissionData.id]
        );

        return result.changes > 0;
    }

    // ==============================
    // Group Management
    // ==============================

    // Create a group
    async createGroup({ name, description = null } = {}) {
        if (typeof name !== "string" || !name.trim()) {
            throw new Error("Group name must be a non-empty string.");
        }

        if (description !== null && typeof description !== "string") {
            throw new Error("Group description must be a string or null.");
        }

        name = name.trim();

        const existing = await this.getGroupByName(name);

        if (existing) {
            throw new Error("Group already exists.");
        }

        const result = await this.database.run(
            `INSERT INTO groups (name, description, created_at)
             VALUES (?, ?, ?)`,
            [name, description, new Date().toISOString()]
        );

        return this.getGroupById(result.lastID);
    }

    // Retrieve a group by ID
    async getGroupById(id) {
        this.validateId(id, "Group ID");

        return this.database.get(
            "SELECT * FROM groups WHERE id = ?",
            [id]
        );
    }

    // Retrieve a group by name
    async getGroupByName(name) {
        if (typeof name !== "string") {
            throw new Error("Group name must be a string.");
        }

        return this.database.get(
            "SELECT * FROM groups WHERE name = ?",
            [name.trim()]
        );
    }

    // Retrieve all groups
    async getAllGroups() {
        return this.database.all(
            "SELECT * FROM groups ORDER BY id"
        );
    }

    // Update a group
    async updateGroup(id, updates = {}) {
        this.validateId(id, "Group ID");

        const allowedFields = ["name", "description"];
        const fields = [];
        const values = [];

        for (const field of allowedFields) {
            if (updates[field] === undefined) {
                continue;
            }

            let value = updates[field];

            if (field === "name") {
                if (typeof value !== "string" || !value.trim()) {
                    throw new Error("Group name must be a non-empty string.");
                }

                value = value.trim();
            }

            if (field === "description" && value !== null && typeof value !== "string") {
                throw new Error("Group description must be a string or null.");
            }

            fields.push(`${field} = ?`);
            values.push(value);
        }

        if (fields.length === 0) {
            throw new Error("No valid fields provided to update.");
        }

        values.push(id);

        const result = await this.database.run(
            `UPDATE groups SET ${fields.join(", ")} WHERE id = ?`,
            values
        );

        if (result.changes === 0) {
            return null;
        }

        return this.getGroupById(id);
    }

    // Delete a group
    async deleteGroup(id) {
        await this.validateGroup(id);

        await this.database.transaction(async (db) => {
            await db.run(
                "DELETE FROM user_groups WHERE group_id = ?",
                [id]
            );

            await db.run(
                "DELETE FROM group_permissions WHERE group_id = ?",
                [id]
            );

            await db.run(
                "DELETE FROM group_groups WHERE parent_group_id = ? OR child_group_id = ?",
                [id, id]
            );

            await db.run(
                "DELETE FROM groups WHERE id = ?",
                [id]
            );
        });

        return true;
    }

    // ==============================
    // User Group Membership
    // ==============================

    // Add a user to a group
    async addToGroup(userId, groupId) {
        await this.validateUser(userId);
        await this.validateGroup(groupId);

        await this.database.run(
            `INSERT OR IGNORE INTO user_groups
             (user_id, group_id, created_at)
             VALUES (?, ?, ?)`,
            [userId, groupId, new Date().toISOString()]
        );

        return true;
    }

    // Remove a user from a group
    async removeFromGroup(userId, groupId) {
        await this.validateUser(userId);
        await this.validateGroup(groupId);

        const result = await this.database.run(
            "DELETE FROM user_groups WHERE user_id = ? AND group_id = ?",
            [userId, groupId]
        );

        return result.changes > 0;
    }

    // Retrieve a user's directly assigned groups
    async getUserGroups(userId) {
        await this.validateUser(userId);

        return this.database.all(
            `SELECT groups.*
             FROM groups
             INNER JOIN user_groups
                ON groups.id = user_groups.group_id
             WHERE user_groups.user_id = ?
             ORDER BY groups.id`,
            [userId]
        );
    }

    // ==============================
    // Group Permissions
    // ==============================

    // Assign a permission to a group
    async addGroupPermission(groupId, permission) {
        await this.validateGroup(groupId);

        let permissionData;

        if (Number.isInteger(permission)) {
            permissionData = await this.getById(permission);
        } else {
            permissionData = await this.getByName(permission);
        }

        if (!permissionData) {
            throw new Error("Permission does not exist.");
        }

        await this.database.run(
            `INSERT OR IGNORE INTO group_permissions
             (group_id, permission_id, created_at)
             VALUES (?, ?, ?)`,
            [groupId, permissionData.id, new Date().toISOString()]
        );

        return true;
    }

    // Remove a permission from a group
    async removeGroupPermission(groupId, permission) {
        await this.validateGroup(groupId);

        let permissionData;

        if (Number.isInteger(permission)) {
            permissionData = await this.getById(permission);
        } else {
            permissionData = await this.getByName(permission);
        }

        if (!permissionData) {
            throw new Error("Permission does not exist.");
        }

        const result = await this.database.run(
            `DELETE FROM group_permissions
             WHERE group_id = ? AND permission_id = ?`,
            [groupId, permissionData.id]
        );

        return result.changes > 0;
    }

    // ==============================
    // Nested Groups
    // ==============================

    // Retrieve groups nested directly inside a group
    async getGroupChildren(groupId) {
        await this.validateGroup(groupId);

        return this.database.all(
            `SELECT groups.*
             FROM groups
             INNER JOIN group_groups
                ON groups.id = group_groups.child_group_id
             WHERE group_groups.parent_group_id = ?
             ORDER BY groups.id`,
            [groupId]
        );
    }

    // Retrieve groups that directly contain a group
    async getGroupParents(groupId) {
        await this.validateGroup(groupId);

        return this.database.all(
            `SELECT groups.*
             FROM groups
             INNER JOIN group_groups
                ON groups.id = group_groups.parent_group_id
             WHERE group_groups.child_group_id = ?
             ORDER BY groups.id`,
            [groupId]
        );
    }

    // Check whether adding a child would create circular inheritance
    async wouldCreateCycle(parentGroupId, childGroupId) {
        const visited = new Set();
        const pending = [childGroupId];

        while (pending.length > 0) {
            const currentId = pending.pop();

            if (currentId === parentGroupId) {
                return true;
            }

            if (visited.has(currentId)) {
                continue;
            }

            visited.add(currentId);

            const children = await this.getGroupChildren(currentId);

            for (const child of children) {
                pending.push(child.id);
            }
        }

        return false;
    }

    // Add a nested group
    async addGroup(parentGroupId, childGroupId) {
        await this.validateGroup(parentGroupId);
        await this.validateGroup(childGroupId);

        if (parentGroupId === childGroupId) {
            throw new Error("A group cannot contain itself.");
        }

        if (await this.wouldCreateCycle(parentGroupId, childGroupId)) {
            throw new Error("Circular group inheritance is not allowed.");
        }

        await this.database.run(
            `INSERT OR IGNORE INTO group_groups
             (parent_group_id, child_group_id, created_at)
             VALUES (?, ?, ?)`,
            [parentGroupId, childGroupId, new Date().toISOString()]
        );

        return true;
    }

    // Remove a nested group
    async removeGroup(parentGroupId, childGroupId) {
        await this.validateGroup(parentGroupId);
        await this.validateGroup(childGroupId);

        const result = await this.database.run(
            `DELETE FROM group_groups
             WHERE parent_group_id = ? AND child_group_id = ?`,
            [parentGroupId, childGroupId]
        );

        return result.changes > 0;
    }

    // ==============================
    // Permission Checking
    // ==============================

    // Retrieve all effective permissions for a user
    async getUserPermissions(userId) {
        await this.validateUser(userId);

        const permissions = new Map();

        // Retrieve directly assigned permissions
        const directPermissions = await this.database.all(
            `SELECT permissions.*
             FROM permissions
             INNER JOIN user_permissions
                ON permissions.id = user_permissions.permission_id
             WHERE user_permissions.user_id = ?`,
            [userId]
        );

        for (const permission of directPermissions) {
            permissions.set(permission.id, permission);
        }

        // Retrieve directly assigned groups
        const userGroups = await this.getUserGroups(userId);

        const visitedGroups = new Set();
        const pendingGroups = userGroups.map(group => group.id);

        // Traverse groups and all nested groups
        while (pendingGroups.length > 0) {
            const groupId = pendingGroups.pop();

            if (visitedGroups.has(groupId)) {
                continue;
            }

            visitedGroups.add(groupId);

            // Retrieve permissions belonging to this group
            const groupPermissions = await this.database.all(
                `SELECT permissions.*
                 FROM permissions
                 INNER JOIN group_permissions
                    ON permissions.id = group_permissions.permission_id
                 WHERE group_permissions.group_id = ?`,
                [groupId]
            );

            for (const permission of groupPermissions) {
                permissions.set(permission.id, permission);
            }

            // Retrieve nested groups
            const children = await this.getGroupChildren(groupId);

            for (const child of children) {
                pendingGroups.push(child.id);
            }
        }

        return Array.from(permissions.values());
    }

    // Check whether a user has a permission
    async has(userId, permission) {
        let permissionData;

        if (Number.isInteger(permission)) {
            permissionData = await this.getById(permission);
        } else {
            permissionData = await this.getByName(permission);
        }

        if (!permissionData) {
            return false;
        }

        const userPermissions = await this.getUserPermissions(userId);

        return userPermissions.some(
            userPermission => userPermission.id === permissionData.id
        );
    }
}

module.exports = Permissions;