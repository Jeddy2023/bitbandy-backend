import { PaystackService } from "../services/paystack.service";
import { PaystackServiceImpl } from "../services/impl/paystack.service.impl";
import { Request, Response } from "express";
import { BuyTicketDto } from "../dto/ticket.dto";
import { asyncHandler } from "../middleware/asyncHandler.middleware";
import crypto from "crypto";
import { TicketService } from "../services/ticket.service";
import TicketServiceImpl from "../services/impl/ticket.service.impl";
import { validator } from "../utils/validator.utils";

const paystackService: PaystackService = new PaystackServiceImpl();
const ticketService: TicketService = new TicketServiceImpl();

export const createPaymentSession = asyncHandler(async (req: Request, res: Response) => {
  const buyTicketDto = new BuyTicketDto(req.body);

  const errors = validator(BuyTicketDto, buyTicketDto);
  if (errors) return res.status(400).json({ message: "Validation Error", errors });

  const { authorizationUrl, reference } = await paystackService.createPaymentSession(buyTicketDto);
  return res.json({ authorizationUrl, reference });
});

export const webhook = asyncHandler(async (req: Request, res: Response) => {

  // validate the request
  const secretKey = process.env.PAYSTACK_SECRET_KEY as string;
  const hash = crypto.createHmac('sha512', secretKey).update(JSON.stringify(req.body), 'utf8').digest('hex');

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
