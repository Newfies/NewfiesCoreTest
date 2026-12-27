// NewfiesCoreTest/src/auth/passwords.js

class Passwords {
    constructor(auth) {
        this.auth = auth;
        this.users = auth.users;
        this.encryption = auth.encryption;
    }

    validate(password) {
        const config = this.auth.config.password;

        if (typeof password !== "string") {
            throw this.auth.createError(
                "INVALID_PASSWORD",
                "Password must be a string."
            );
        }

        if (password.length < config.minLength) {
            throw this.auth.createError(
                "PASSWORD_TOO_SHORT",
                `Password must contain at least ${config.minLength} characters.`
            );
        }

        if (password.length > config.maxLength) {
            throw this.auth.createError(
                "PASSWORD_TOO_LONG",
                `Password cannot exceed ${config.maxLength} characters.`
            );
        }

        if (config.requireUppercase && !/[A-Z]/.test(password)) {
            throw this.auth.createError(
                "PASSWORD_UPPERCASE_REQUIRED",
                "Password must contain an uppercase letter."
            );
        }

        if (config.requireLowercase && !/[a-z]/.test(password)) {
            throw this.auth.createError(
                "PASSWORD_LOWERCASE_REQUIRED",
                "Password must contain a lowercase letter."
            );
        }

        if (config.requireNumber && !/[0-9]/.test(password)) {
            throw this.auth.createError(
                "PASSWORD_NUMBER_REQUIRED",
                "Password must contain a number."
            );
        }

        if (
            config.requireSymbol &&
            !/[^A-Za-z0-9]/.test(password)
        ) {
            throw this.auth.createError(
                "PASSWORD_SYMBOL_REQUIRED",
                "Password must contain a symbol."
            );
        }

        return true;
    }

    async verify(userId, password) {
        const hash = await this.users.getPasswordHash(userId);

        if (!hash) {
            return false;
        }

        return this.encryption.verifyPassword(password, hash);
    }

    async change(userId, currentPassword, newPassword) {
        const user = await this.users.getById(userId);

        if (!user) {
            throw this.auth.createError(
                "USER_NOT_FOUND",
                "User does not exist."
            );
        }

        if (!await this.verify(userId, currentPassword)) {
            throw this.auth.createError(
                "INCORRECT_PASSWORD",
                "Current password is incorrect."
            );
        }

        this.validate(newPassword);

        await this.users.update(userId, {
            password: newPassword
        });

        if (
            this.auth.config.password.changeBehavior ===
            "invalidate-all"
        ) {
            await this.auth.sessions.revokeAll(userId);
        }

        this.auth.emit("password:changed", {
            userId
        });

        this.auth.log("info", `Password changed for user ${userId}.`);

        return true;
    }
}

module.exports = Passwords;