"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaystackServiceImpl = void 0;
const crypto_1 = __importDefault(require("crypto"));
const axios_1 = __importDefault(require("axios"));
const event_model_1 = require("../../models/event.model");
const transaction_model_1 = require("../../models/transaction.model");
const customError_utils_1 = require("../../utils/customError.utils");
class PaystackServiceImpl {
    async createPaymentSession({ email, eventId, quantity }) {
        const event = await event_model_1.Event.findById(eventId);
        if (!event) {
            throw new customError_utils_1.CustomError(404, "Event not found");
        }
        if (event.tickets.price <= 0) {
            throw new customError_utils_1.CustomError(400, "This event is free, so there is nothing to pay");
        }
        if (event.tickets.totalTickets - event.tickets.totalSold < quantity) {
            throw new customError_utils_1.CustomError(400, "Not enough tickets available");
        }
        // The price comes from the event, never from the request. Paystack counts in kobo.
        const amount = Math.round(event.tickets.price * 100) * quantity;
        const reference = crypto_1.default.randomUUID();
        await transaction_model_1.Transaction.create({ reference, email, event: eventId, quantity, amount });
        try {
            const response = await axios_1.default.post("https://api.paystack.co/transaction/initialize", {
                email,
                amount,
                currency: "NGN",
                reference,
                metadata: { eventId, quantity }
            }, {
                headers: {
                    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
                }
            });
            return { authorizationUrl: response.data.data.authorization_url, reference };
        }
        catch (error) {
            throw new customError_utils_1.CustomError(502, "Failed to create payment session");
        }
    }
}
exports.PaystackServiceImpl = PaystackServiceImpl;
