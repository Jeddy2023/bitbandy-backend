import mongoose from "mongoose";
import { IEmailSpam } from "../../models/emailspam.model";
import { EmailSpamService } from "../emailspam.service";
import { CreateEmailSpamDto, UpdateEmailSpamDto } from "../../dto/createEmailSpam.dto";
import { EmailSpam } from "../../models/emailspam.model";
import { CustomError } from "../../utils/customError.utils";
import { Event } from "../../models/event.model";
import { SendEmailDto } from "../../dto/email.dto";
import { format } from 'date-fns';
import TicketServiceImpl from "./ticket.service.impl";

class EmailSpamServiceImpl implements EmailSpamService {
    private ticketService = new TicketServiceImpl();

    async createEmailSpam(dto: CreateEmailSpamDto): Promise<void> {
        const { event, ticket, emailSpam } = await this.issueFreeTicket(dto);

        const emailData: SendEmailDto = {
            ticketNumber: ticket.ticketNumber.toString(),
            email: dto.email,
            eventTitle: event.eventName,
            imageUrl: event.eventImage,
            eventTimeStart: event.time.start,
            eventTimeEnd: event.time.end,
            location: `${event.location.place}, ${event.location.city}, ${event.location.state}`,
            eventDate: format(event.eventDate, "EEEE d MMMM yyyy"),
            ticketCode: emailSpam._id.toString(),
        };

        await this.ticketService.sendEmail(emailData);
    }

    private async issueFreeTicket(dto: CreateEmailSpamDto) {
        try {
            return await mongoose.connection.transaction(async (session) => {
                const event = await Event.findById(dto.eventId).session(session);
                if (!event) {
                    throw new CustomError(404, "Event not found");
                }
                if (event.tickets.price > 0) {
                    throw new CustomError(400, "This event is not free");
                }

                const [emailSpam] = await EmailSpam.create([{
                    event: event._id,
                    email: dto.email,
                    name: dto.name,
                }], { session });
                const issued = await this.ticketService.issueTickets({ eventId: dto.eventId, email: dto.email, quantity: 1 }, session);

                return { event: issued.event, ticket: issued.tickets[0], emailSpam };
            });
        } catch (error: any) {
            // The email column is unique, so a second claim lands here even if both arrive at once.
            if (error.code === 11000) {
                throw new CustomError(400, "A free ticket has already been given to this email");
            }
            throw error;
        }
    }

    async updateEmailSpam(id: string, dto: UpdateEmailSpamDto): Promise<void> {
        await EmailSpam.findByIdAndUpdate(id, dto);
    }

    async deleteEmailSpam(id: string): Promise<void> {
        await EmailSpam.findByIdAndDelete(id);
    }

    async getEmailSpamById(id: string): Promise<IEmailSpam | null> {
        return await EmailSpam.findById(id);
    }

    async getAllEmailSpam(page: number, pageSize: number): Promise<IEmailSpam[]> {
        const skip = (page - 1) * pageSize;
        return await EmailSpam.find().skip(skip).limit(pageSize);
    }
}

export default EmailSpamServiceImpl;
