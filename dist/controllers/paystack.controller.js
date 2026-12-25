"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.webhook = exports.createPaymentSession = void 0;
const paystack_service_impl_1 = require("../services/impl/paystack.service.impl");
const ticket_dto_1 = require("../dto/ticket.dto");
const asyncHandler_middleware_1 = require("../middleware/asyncHandler.middleware");
const crypto_1 = __importDefault(require("crypto"));
const ticket_service_impl_1 = __importDefault(require("../services/impl/ticket.service.impl"));
const validator_utils_1 = require("../utils/validator.utils");
const paystackService = new paystack_service_impl_1.PaystackServiceImpl();
const ticketService = new ticket_service_impl_1.default();
exports.createPaymentSession = (0, asyncHandler_middleware_1.asyncHandler)(async (req, res) => {
    const buyTicketDto = new ticket_dto_1.BuyTicketDto(req.body);
    const errors = (0, validator_utils_1.validator)(ticket_dto_1.BuyTicketDto, buyTicketDto);
    if (errors)
        return res.status(400).json({ message: "Validation Error", errors });
    const { authorizationUrl, reference } = await paystackService.createPaymentSession(buyTicketDto);
    return res.json({ authorizationUrl, reference });
});
exports.webhook = (0, asyncHandler_middleware_1.asyncHandler)(async (req, res) => {
    // validate the request
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    const hash = crypto_1.default.createHmac('sha512', secretKey).update(JSON.stringify(req.body), 'utf8').digest('hex');
    if (hash !== req.headers['x-paystack-signature']) {
        return res.status(400).json({ message: "Invalid signature" });
    }
    const { event, data } = req.body;
    if (event === "charge.success") {
        await ticketService.fulfilPayment(data.reference, data.amount, data.currency);
    }
    // Paystack keeps resending until it gets a 200, so events we don't use are acknowledged too.
    return res.status(200).json({ message: "Received" });
});
