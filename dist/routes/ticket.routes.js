"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const ticket_controller_1 = require("../controllers/ticket.controller");
const isLoggedIn_middleware_1 = require("../middleware/isLoggedIn.middleware");
const isAdmin_middleware_1 = require("../middleware/isAdmin.middleware");
const router = (0, express_1.Router)();
router.delete("/delete-all-tickets", isLoggedIn_middleware_1.isLoggedIn, isAdmin_middleware_1.isAdmin, ticket_controller_1.deleteAllTicketsController);
exports.default = router;
