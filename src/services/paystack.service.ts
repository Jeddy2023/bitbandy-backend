import { BuyTicketDto } from "../dto/ticket.dto";

export interface PaystackService {
  createPaymentSession(dto: BuyTicketDto): Promise<{ authorizationUrl: string, reference: string }>;
}
