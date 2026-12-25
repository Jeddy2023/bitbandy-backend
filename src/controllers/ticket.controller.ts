import { Request, Response } from "express";
import { asyncHandler } from "../middleware/asyncHandler.middleware";
import { TicketService } from "../services/ticket.service";
import TicketServiceImpl from "../services/impl/ticket.service.impl";

const ticketService: TicketService = new TicketServiceImpl();

export const deleteAllTicketsController = asyncHandler(async (_req: Request, res: Response) => {
    await ticketService.deleteAllTickets();
    return res.status(200).json({ message: "All tickets have been deleted successfully" });
});
