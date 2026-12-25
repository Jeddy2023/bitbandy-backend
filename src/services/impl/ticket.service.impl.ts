import mongoose, { ClientSession } from "mongoose";
import { Event, IEvent } from "../../models/event.model";
import { ITicket, Ticket } from "../../models/ticket.model";
import { ITransaction, Transaction } from "../../models/transaction.model";
import { CustomError } from "../../utils/customError.utils";
import { TicketOrder, TicketService } from "../ticket.service";
import { SendEmailDto } from "../../dto/email.dto";
import { sendEmail } from "../../utils/email.utills";
import { format } from 'date-fns';

class TicketServiceImpl implements TicketService {

    async issueTickets(order: TicketOrder, session: ClientSession): Promise<{ event: IEvent, tickets: ITicket[] }> {
        const event = await Event.findById(order.eventId).session(session);
        if (!event) {
            throw new CustomError(404, "Event not found");
        }

        if (event.tickets.totalTickets - event.tickets.totalSold < order.quantity) {
            throw new CustomError(400, "Not enough tickets available");
        }

        const tickets: ITicket[] = [];
        for (let i = 0; i < order.quantity; i++) {
            const ticket = new Ticket({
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

    async fulfilPayment(reference: string, amountPaid: number, currency: string): Promise<void> {
        const transaction = await Transaction.findOne({ reference });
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
            } catch (error: any) {
                // The buyer has paid but can't have the tickets: sold out, or the event is gone.
                if (!(error instanceof CustomError)) throw error;
                await this.markForRefund(transaction, error.message);
                return;
            }
        }

        await this.emailUnsentTickets(transaction);
    }

    // Paystack can send the same webhook twice at once. Moving the status on inside the
    // transaction means only one of them issues tickets.
    private async issuePaidTickets(transaction: ITransaction): Promise<void> {
        await mongoose.connection.transaction(async (session) => {
            const claimed = await Transaction.updateOne(
                { _id: transaction._id, status: "pending" },
                { status: "paid" },
                { session }
            );
            if (claimed.modifiedCount === 0) return;

            await this.issueTickets({
                eventId: transaction.event.toString(),
                email: transaction.email,
                quantity: transaction.quantity,
                transactionId: transaction._id.toString()
            }, session);
        });
    }

    private async markForRefund(transaction: ITransaction, reason: string): Promise<void> {
        await Transaction.updateOne({ _id: transaction._id, status: "pending" }, { status: "needs_refund" });
        console.error(`Payment ${transaction.reference} needs a refund: ${reason}`);
    }

    // If an email fails, the webhook fails too, and Paystack's retry sends the ones still missing.
    private async emailUnsentTickets(transaction: ITransaction): Promise<void> {
        const tickets = await Ticket.find({ transaction: transaction._id, emailedAt: { $exists: false } }).sort({ ticketNumber: 1 });
        if (tickets.length === 0) return;

        const event = await Event.findById(transaction.event);
        if (!event) return;

        for (const ticket of tickets) {
            await this.sendEmail({
                ticketNumber: ticket.ticketNumber.toString(),
                eventTitle: event.eventName,
                imageUrl: event.eventImage,
                eventTimeStart: event.time.start,
                eventTimeEnd: event.time.end,
                ticketCode: ticket._id.toString(),
                location: `${event.location.place}, ${event.location.city}, ${event.location.state}`,
                eventDate: format(event.eventDate, "EEEE d MMMM yyyy"),
                email: ticket.email,
            });
            await Ticket.updateOne({ _id: ticket._id }, { emailedAt: new Date() });
        }
    }

    async sendEmail(data: SendEmailDto): Promise<void> {
        const { ticketNumber, eventTitle, imageUrl, eventTimeStart, eventTimeEnd, ticketCode, location, eventDate, email } = data;
        const eventTime = `${eventTimeStart} - ${eventTimeEnd}`
        const templatePath = "../template/eventTicket.handlebars";

        await sendEmail(email, "Your Bitbandy Ticket", { ticketNumber, eventTitle, imageUrl, eventTime, ticketCode, location, eventDate }, templatePath);
    }

    async deleteAllTickets(): Promise<void> {
        await Ticket.deleteMany({});
    }
}

export default TicketServiceImpl;
