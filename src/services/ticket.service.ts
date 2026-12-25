import { ClientSession } from "mongoose";
import { SendEmailDto } from "../dto/email.dto";
import { IEvent } from "../models/event.model";
import { ITicket } from "../models/ticket.model";

export interface TicketOrder {
    eventId: string;
    email: string;
    quantity: number;
    transactionId?: string;
}

export interface TicketService {
    /** Creates the tickets and counts them as sold. Call it inside a database transaction. */
    issueTickets(order: TicketOrder, session: ClientSession): Promise<{ event: IEvent, tickets: ITicket[] }>;
    /** Issues the tickets for a payment that Paystack has confirmed. Safe to call again for the same payment. */
    fulfilPayment(reference: string, amountPaid: number, currency: string): Promise<void>;
    sendEmail(data: SendEmailDto): Promise<void>;
    deleteAllTickets(): Promise<void>
}
