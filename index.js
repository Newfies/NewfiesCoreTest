// NewfiesCoreTest/index.js

const encryption = require("./src/encryption");
const database = require("./src/database");
const logging = require("./src/logging");
const users = require("./src/users");
const permissions = require("./src/permissions");
const timer = require("./src/timer");

module.exports = {
    encryption,
    database,
    logging,
    users,
    permissions,
    timer
};