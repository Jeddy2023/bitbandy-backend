import crypto from "crypto";
import axios from "axios";
import { PaystackService } from "../paystack.service";
import { BuyTicketDto } from "../../dto/ticket.dto";
import { Event } from "../../models/event.model";
import { Transaction } from "../../models/transaction.model";
import { CustomError } from "../../utils/customError.utils";

export class PaystackServiceImpl implements PaystackService {

  async createPaymentSession({ email, eventId, quantity }: BuyTicketDto): Promise<{ authorizationUrl: string, reference: string }> {
    const event = await Event.findById(eventId);
    if (!event) {
      throw new CustomError(404, "Event not found");
    }
    if (event.tickets.price <= 0) {
      throw new CustomError(400, "This event is free, so there is nothing to pay");
    }
    if (event.tickets.totalTickets - event.tickets.totalSold < quantity) {
      throw new CustomError(400, "Not enough tickets available");
    }

    // The price comes from the event, never from the request. Paystack counts in kobo.
    const amount = Math.round(event.tickets.price * 100) * quantity;
    const reference = crypto.randomUUID();
    await Transaction.create({ reference, email, event: eventId, quantity, amount });

    try {
      const response = await axios.post("https://api.paystack.co/transaction/initialize", {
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
    } catch (error: any) {
      throw new CustomError(502, "Failed to create payment session");
    }
  }
}
