"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const mongoose_1 = __importDefault(require("mongoose"));
const event_model_1 = require("../../models/event.model");
const ticket_model_1 = require("../../models/ticket.model");
const transaction_model_1 = require("../../models/transaction.model");
const customError_utils_1 = require("../../utils/customError.utils");
const email_utills_1 = require("../../utils/email.utills");
const date_fns_1 = require("date-fns");
class TicketServiceImpl {
    async issueTickets(order, session) {
        const event = await event_model_1.Event.findById(order.eventId).session(session);
        if (!event) {
            throw new customError_utils_1.CustomError(404, "Event not found");
        }
        if (event.tickets.totalTickets - event.tickets.totalSold < order.quantity) {
            throw new customError_utils_1.CustomError(400, "Not enough tickets available");
        }
        const tickets = [];
        for (let i = 0; i < order.quantity; i++) {
            const ticket = new ticket_model_1.Ticket({
                email: order.email,
                event: order.eventId,
                status: "paid",
                ticketNumber: event.tickets.totalSold + 1 + i,
                transaction: order.transactionId
            });
            await ticket.save({ session });
            tickets.push(ticket);
        }
        event.tickets.totalSold += order.quantity;
        await event.save({ session });
        return { event, tickets };
    }
    async fulfilPayment(reference, amountPaid, currency) {
        const transaction = await transaction_model_1.Transaction.findOne({ reference });
        if (!transaction) {
            console.error(`Payment ${reference} did not start from this API, so no tickets were issued`);
            return;
        }
        if (transaction.status === "pending") {
            if (currency !== "NGN" || !(amountPaid >= transaction.amount)) {
                await this.markForRefund(transaction, `paid ${amountPaid} ${currency}, expected ${transaction.amount} NGN`);
                return;
            }
            try {
                await this.issuePaidTickets(transaction);
            }
            catch (error) {
                // The buyer has paid but can't have the tickets: sold out, or the event is gone.
                if (!(error instanceof customError_utils_1.CustomError))
                    throw error;
                await this.markForRefund(transaction, error.message);
                return;
            }
        }
        await this.emailUnsentTickets(transaction);
    }
    // Paystack can send the same webhook twice at once. Moving the status on inside the
    // transaction means only one of them issues tickets.
    async issuePaidTickets(transaction) {
        await mongoose_1.default.connection.transaction(async (session) => {
            const claimed = await transaction_model_1.Transaction.updateOne({ _id: transaction._id, status: "pending" }, { status: "paid" }, { session });
            if (claimed.modifiedCount === 0)
                return;
            await this.issueTickets({
                eventId: transaction.event.toString(),
                email: transaction.email,
                quantity: transaction.quantity,
                transactionId: transaction._id.toString()
            }, session);
        });
    }
    async markForRefund(transaction, reason) {
        await transaction_model_1.Transaction.updateOne({ _id: transaction._id, status: "pending" }, { status: "needs_refund" });
        console.error(`Payment ${transaction.reference} needs a refund: ${reason}`);
    }
    // If an email fails, the webhook fails too, and Paystack's retry sends the ones still missing.
    async emailUnsentTickets(transaction) {
        const tickets = await ticket_model_1.Ticket.find({ transaction: transaction._id, emailedAt: { $exists: false } }).sort({ ticketNumber: 1 });
        if (tickets.length === 0)
            return;
        const event = await event_model_1.Event.findById(transaction.event);
        if (!event)
            return;
        for (const ticket of tickets) {
            await this.sendEmail({
                ticketNumber: ticket.ticketNumber.toString(),
                eventTitle: event.eventName,
                imageUrl: event.eventImage,
                eventTimeStart: event.time.start,
                eventTimeEnd: event.time.end,
                ticketCode: ticket._id.toString(),
                location: `${event.location.place}, ${event.location.city}, ${event.location.state}`,
                eventDate: (0, date_fns_1.format)(event.eventDate, "EEEE d MMMM yyyy"),
                email: ticket.email,
            });
            await ticket_model_1.Ticket.updateOne({ _id: ticket._id }, { emailedAt: new Date() });
        }
    }
    async sendEmail(data) {
        const { ticketNumber, eventTitle, imageUrl, eventTimeStart, eventTimeEnd, ticketCode, location, eventDate, email } = data;
        const eventTime = `${eventTimeStart} - ${eventTimeEnd}`;
        const templatePath = "../template/eventTicket.handlebars";
        await (0, email_utills_1.sendEmail)(email, "Your Bitbandy Ticket", { ticketNumber, eventTitle, imageUrl, eventTime, ticketCode, location, eventDate }, templatePath);
    }
    async deleteAllTickets() {
        await ticket_model_1.Ticket.deleteMany({});
    }
}
exports.default = TicketServiceImpl;
