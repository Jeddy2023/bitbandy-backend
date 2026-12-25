"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteAllTicketsController = void 0;
const asyncHandler_middleware_1 = require("../middleware/asyncHandler.middleware");
const ticket_service_impl_1 = __importDefault(require("../services/impl/ticket.service.impl"));
const ticketService = new ticket_service_impl_1.default();
exports.deleteAllTicketsController = (0, asyncHandler_middleware_1.asyncHandler)(async (_req, res) => {
    await ticketService.deleteAllTickets();
    return res.status(200).json({ message: "All tickets have been deleted successfully" });
});
