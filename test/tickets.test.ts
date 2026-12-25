import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import mongoose from "mongoose";
import { checkouts, createEvent, mailServer, request, reset, sendWebhook, sentEmails, start, stop } from "./setup";

before(start);
after(stop);
beforeEach(reset);

const email = "buyer@example.com";
const countTickets = () => mongoose.models.Ticket.countDocuments();
const soldFor = async (id: unknown) => (await mongoose.models.Event.findById(id)).tickets.totalSold;
const statusOf = async (reference: string) => (await mongoose.models.Transaction.findOne({ reference })).status;

const checkout = async (event: any, quantity: number) => {
  const response = await request("POST", "/paystack/create-payment-session", { email, eventId: event._id, quantity });
  assert.equal(response.status, 200);
  return response.body.reference as string;
};
const paid = (reference: string, amount: number, currency = "NGN") =>
  ({ event: "charge.success", data: { reference, amount, currency, customer: { email } } });

test("tickets can't be requested without paying", async () => {
  const event = await createEvent(5000);
  const response = await request("POST", "/tickets/buy-ticket", { email, eventId: event._id, quantity: 2 });
  assert.equal(response.status, 404);
  assert.equal(await countTickets(), 0);
});

test("the price comes from the event, not the request", async () => {
  const event = await createEvent(5000);
  await request("POST", "/paystack/create-payment-session", { email, eventId: event._id, quantity: 2, amount: 1 });
  assert.equal(checkouts[0].amount, 1_000_000);
  assert.equal(await countTickets(), 0);
});

test("bad checkouts are refused before Paystack is called", async () => {
  const event = await createEvent(5000, 3);
  const free = await createEvent(0);
  const send = (body: object) => request("POST", "/paystack/create-payment-session", { email, eventId: event._id, quantity: 1, ...body });
  assert.equal((await send({ quantity: 0 })).status, 400);
  assert.equal((await send({ quantity: 1.5 })).status, 400);
  assert.equal((await send({ quantity: 4 })).status, 400);
  assert.equal((await send({ eventId: "nope" })).status, 400);
  assert.equal((await send({ eventId: new mongoose.Types.ObjectId() })).status, 404);
  assert.equal((await send({ eventId: free._id })).status, 400);
  assert.equal(checkouts.length, 0);
});

test("a full payment issues and emails numbered tickets", async () => {
  const event = await createEvent(5000);
  const reference = await checkout(event, 2);
  assert.equal((await sendWebhook(paid(reference, 1_000_000))).status, 200);

  const tickets = await mongoose.models.Ticket.find().sort({ ticketNumber: 1 });
  assert.deepEqual(tickets.map((ticket) => ticket.ticketNumber), [1, 2]);
  assert.equal(await soldFor(event._id), 2);
  assert.equal(await statusOf(reference), "paid");
  assert.deepEqual(sentEmails.map((mail) => mail.to), [email, email]);
  assert.match(sentEmails[0].html, /6pm - 11pm/);
});

test("a price change after checkout doesn't affect the buyer", async () => {
  const event = await createEvent(5000);
  const reference = await checkout(event, 1);
  await mongoose.models.Event.updateOne({ _id: event._id }, { "tickets.price": 9000 });
  await sendWebhook(paid(reference, 500_000));
  assert.equal(await countTickets(), 1);
});

test("an underpaid or wrong-currency payment gets no tickets", async () => {
  const event = await createEvent(5000);
  for (const [amount, currency] of [[499_999, "NGN"], [500_000, "GHS"]] as const) {
    const reference = await checkout(event, 1);
    assert.equal((await sendWebhook(paid(reference, amount, currency))).status, 200);
    assert.equal(await statusOf(reference), "needs_refund");
  }
  assert.equal(await countTickets(), 0);
  assert.equal(sentEmails.length, 0);
});

test("a payment this API didn't start gets no tickets", async () => {
  const event = await createEvent(5000);
  const payload = paid("made-elsewhere", 100);
  await sendWebhook({ ...payload, data: { ...payload.data, metadata: { eventId: event._id, quantity: 5 } } });
  assert.equal(await countTickets(), 0);
});

test("a webhook with a wrong signature is refused", async () => {
  const event = await createEvent(5000);
  const reference = await checkout(event, 1);
  assert.equal((await sendWebhook(paid(reference, 500_000), "wrong-key")).status, 400);
  assert.equal(await countTickets(), 0);
});

test("events other than a successful charge issue nothing", async () => {
  const event = await createEvent(5000);
  const reference = await checkout(event, 1);
  for (const name of ["transfer.success", "charge.failed"]) {
    assert.equal((await sendWebhook({ ...paid(reference, 500_000), event: name })).status, 200);
  }
  assert.equal(await countTickets(), 0);
});

test("the same webhook sent several times issues tickets once", async () => {
  const event = await createEvent(5000);
  const reference = await checkout(event, 2);
  const payload = paid(reference, 1_000_000);
  await Promise.all([sendWebhook(payload), sendWebhook(payload), sendWebhook(payload)]);
  await sendWebhook(payload);
  assert.equal(await countTickets(), 2);
  assert.equal(await soldFor(event._id), 2);
});

test("two buyers paying for the last ticket can't both get it", async () => {
  const event = await createEvent(5000, 1);
  const references = [await checkout(event, 1), await checkout(event, 1)];
  const responses = await Promise.all(references.map((reference) => sendWebhook(paid(reference, 500_000))));
  assert.deepEqual(responses.map((response) => response.status), [200, 200]);
  assert.equal(await countTickets(), 1);
  assert.equal(await soldFor(event._id), 1);
  assert.deepEqual((await Promise.all(references.map(statusOf))).sort(), ["needs_refund", "paid"]);
});

test("if an email fails, the retry sends only the missing ones", async () => {
  const event = await createEvent(5000);
  const reference = await checkout(event, 2);
  mailServer.failNext = true;
  const failed = await sendWebhook(paid(reference, 1_000_000));
  assert.equal(failed.status, 500);
  assert.deepEqual(failed.body, { message: "Something went wrong" });

  assert.equal((await sendWebhook(paid(reference, 1_000_000))).status, 200);
  assert.equal(await countTickets(), 2);
  assert.equal(sentEmails.length, 2);
});

test("free tickets are for free events only, one per email", async () => {
  const paidEvent = await createEvent(5000);
  const freeEvent = await createEvent(0);
  const claim = (event: any) => request("POST", "/email/create-emailspam", { email, name: "Ada", eventId: event._id });

  assert.equal((await claim(paidEvent)).status, 400);
  assert.equal(await countTickets(), 0);

  const responses = await Promise.all([claim(freeEvent), claim(freeEvent)]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 400]);
  assert.equal(await countTickets(), 1);
  assert.equal(await soldFor(freeEvent._id), 1);
});

test("a contact message doesn't change the ticket email", async () => {
  await request("POST", "/contacts/send-email", { email, firstName: "Ada", lastName: "Obi", message: "Hello" });
  const event = await createEvent(5000);
  await sendWebhook(paid(await checkout(event, 1), 500_000));
  assert.match(sentEmails[1].html, /Ticket No\. 1/);
});
