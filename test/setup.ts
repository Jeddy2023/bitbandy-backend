import crypto from "crypto";
import http from "http";
import { AddressInfo } from "net";
import axios from "axios";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";

// Tests use a database in memory, and never reach Paystack or send email.
// These are set before the app loads, so a local .env can't replace them.
const PAYSTACK_SECRET_KEY = "test-paystack-key";
process.env.PAYSTACK_SECRET_KEY = PAYSTACK_SECRET_KEY;
process.env.JWT_KEY = "test-jwt-key";
process.env.SALT = "4";

export const sentEmails: { to: string, html: string }[] = [];
export const checkouts: any[] = [];
export const mailServer = { failNext: false };

(nodemailer as any).createTransport = () => ({
  sendMail: async (mail: any) => {
    if (mailServer.failNext) {
      mailServer.failNext = false;
      throw new Error("Mail server down");
    }
    sentEmails.push(mail);
  },
});
(axios as any).post = async (_url: string, body: any) => {
  checkouts.push(body);
  return { data: { data: { authorization_url: "https://checkout.test/pay", reference: body.reference } } };
};

let database: MongoMemoryReplSet;
let server: http.Server;
export let app: any;

export const start = async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_CONNECTION = database.getUri("bitbandy-test");
  app = require("../src/app/app").default;
  await mongoose.connection.asPromise();
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  server = http.createServer(app).listen(0);
};

export const stop = async () => {
  server.close();
  await mongoose.disconnect();
  await database.stop();
};

export const reset = async () => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
  sentEmails.length = 0;
  checkouts.length = 0;
  mailServer.failNext = false;
};

export const request = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

export const sendWebhook = (payload: unknown, key = PAYSTACK_SECRET_KEY) => {
  const signature = crypto.createHmac("sha512", key).update(JSON.stringify(payload)).digest("hex");
  return request("POST", "/paystack/webhook", payload, { "x-paystack-signature": signature });
};

export const createEvent = (price: number, totalTickets = 10) =>
  mongoose.models.Event.create({
    eventName: "Launch Night",
    eventDetails: "Music",
    eventImage: "https://images.test/launch.png",
    time: { start: "6pm", end: "11pm" },
    location: { place: "Main Hall", state: "Lagos", area: "Yaba", city: "Lagos" },
    tickets: { price, totalTickets },
    eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    isFree: price === 0,
  });
