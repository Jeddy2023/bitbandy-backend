# Bitbandy API (2024 version)

The first API for [Bitbandy](https://bitbandy.com), an event ticketing platform. It handles events, Paystack payments and emailed tickets.

Built with TypeScript, Express, MongoDB (Mongoose), Paystack, Cloudinary and Nodemailer.

## What it does

- **Events:** admins create, update and delete events with images, and anyone can browse them
- **Payments:** starts a Paystack checkout and handles the signed webhook when payment succeeds
- **Tickets:** issues numbered tickets and emails each one from a Handlebars template
- **Accounts:** registration and sign-in with bcrypt and JWT, plus admin-only routes

## How tickets are issued

1. The client sends the event and quantity. The API works out the price, saves the checkout and starts it with Paystack.
2. Paystack calls the webhook, which checks the request's HMAC SHA-512 signature and the amount paid.
3. One MongoDB transaction checks how many tickets are left, creates the new ones and updates the sold count.
4. Once that commits, each ticket is emailed to the buyer.

If the payment is too small or the event has sold out, no tickets are issued and the payment is marked `needs_refund`.

See [`ticket.service.impl.ts`](src/services/impl/ticket.service.impl.ts).

## Structure

```
src/
  routes/        endpoints
  controllers/   request handling
  services/      interfaces, with implementations in impl/
  models/        Mongoose schemas
  dto/           validated request shapes
  middleware/    sign-in and admin checks, async errors
```

## Run it

You need Node.js and a MongoDB replica set (Atlas works), because tickets use transactions. Create a `.env` file:

| Variable | Purpose |
|---|---|
| `PORT` | Defaults to 3000 |
| `MONGODB_CONNECTION` | Database connection |
| `JWT_KEY` | Signs access tokens |
| `SALT` | bcrypt rounds, for example `10` |
| `PAYSTACK_SECRET_KEY` | Checkout and webhook signature |
| `CLOUDINARY_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_SECRET_KEY` | Event images |
| `EMAIL_USER`, `EMAIL_PASS` | Gmail account that sends tickets |

```bash
npm install
npm run dev
```

Run the tests with `npm test`. They use an in-memory MongoDB, which is downloaded on the first run.

## Credits

Built by Jedidiah Ken - Osuh and Alex Osigeli.
