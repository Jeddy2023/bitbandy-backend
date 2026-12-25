"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const mongoose_1 = __importDefault(require("mongoose"));
const emailspam_model_1 = require("../../models/emailspam.model");
const customError_utils_1 = require("../../utils/customError.utils");
const event_model_1 = require("../../models/event.model");
const date_fns_1 = require("date-fns");
const ticket_service_impl_1 = __importDefault(require("./ticket.service.impl"));
class EmailSpamServiceImpl {
    constructor() {
        this.ticketService = new ticket_service_impl_1.default();
    }
    async createEmailSpam(dto) {
        const { event, ticket, emailSpam } = await this.issueFreeTicket(dto);
        const emailData = {
            ticketNumber: ticket.ticketNumber.toString(),
            email: dto.email,
            eventTitle: event.eventName,
            imageUrl: event.eventImage,
            eventTimeStart: event.time.start,
            eventTimeEnd: event.time.end,
            location: `${event.location.place}, ${event.location.city}, ${event.location.state}`,
            eventDate: (0, date_fns_1.format)(event.eventDate, "EEEE d MMMM yyyy"),
            ticketCode: emailSpam._id.toString(),
        };
        await this.ticketService.sendEmail(emailData);
    }
    async issueFreeTicket(dto) {
        try {
            return await mongoose_1.default.connection.transaction(async (session) => {
                const event = await event_model_1.Event.findById(dto.eventId).session(session);
                if (!event) {
                    throw new customError_utils_1.CustomError(404, "Event not found");
                }
                if (event.tickets.price > 0) {
                    throw new customError_utils_1.CustomError(400, "This event is not free");
                }
                const [emailSpam] = await emailspam_model_1.EmailSpam.create([{
                        event: event._id,
                        email: dto.email,
                        name: dto.name,
                    }], { session });
                const issued = await this.ticketService.issueTickets({ eventId: dto.eventId, email: dto.email, quantity: 1 }, session);
                return { event: issued.event, ticket: issued.tickets[0], emailSpam };
            });
        }
        catch (error) {
            // The email column is unique, so a second claim lands here even if both arrive at once.
            if (error.code === 11000) {
                throw new customError_utils_1.CustomError(400, "A free ticket has already been given to this email");
            }
            throw error;
        }
    }
    async updateEmailSpam(id, dto) {
        await emailspam_model_1.EmailSpam.findByIdAndUpdate(id, dto);
    }
    async deleteEmailSpam(id) {
        await emailspam_model_1.EmailSpam.findByIdAndDelete(id);
    }
    async getEmailSpamById(id) {
        return await emailspam_model_1.EmailSpam.findById(id);
    }
    async getAllEmailSpam(page, pageSize) {
        const skip = (page - 1) * pageSize;
        return await emailspam_model_1.EmailSpam.find().skip(skip).limit(pageSize);
    }
}
exports.default = EmailSpamServiceImpl;
