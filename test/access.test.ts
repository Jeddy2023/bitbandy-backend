import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { app, request, start, stop } from "./setup";

before(start);
after(stop);

// Every route not listed here must be for admins only.
const PUBLIC = [
  "POST /auth/register",
  "POST /auth/login",
  "GET /events/event/:id",
  "GET /events/",
  "GET /events/latest-event",
  "POST /contacts/send-email",
  "POST /paystack/create-payment-session",
  "POST /paystack/webhook",
  "POST /email/create-emailspam",
];

const allRoutes = () => {
  const prefixes = ["/auth", "/events", "/tickets", "/contacts", "/paystack", "/email"];
  const routers = app._router.stack.filter((layer: any) => layer.name === "router");
  return routers.flatMap((layer: any) => {
    const prefix = prefixes.find((path) => layer.regexp.test(`/api/v1${path}`));
    assert.ok(prefix, `Add the new router to this test: ${layer.regexp}`);
    return layer.handle.stack.map(({ route }: any) => `${Object.keys(route.methods)[0].toUpperCase()} ${prefix}${route.path}`);
  });
};

test("every route is public on purpose or for admins only", async () => {
  const routes: string[] = allRoutes();
  for (const route of PUBLIC) assert.ok(routes.includes(route), `${route} no longer exists`);

  const locked = routes.filter((route) => !PUBLIC.includes(route));
  assert.ok(locked.length > 0);
  const user = jwt.sign({ sub: String(new mongoose.Types.ObjectId()), isAdmin: false }, process.env.JWT_KEY as string);
  const forged = jwt.sign({ sub: String(new mongoose.Types.ObjectId()), isAdmin: true }, "another-key");

  for (const route of locked) {
    const [method, path] = route.replace(":id", String(new mongoose.Types.ObjectId())).split(" ");
    const send = (token?: string) => request(method, path, undefined, token ? { authorization: `Bearer ${token}` } : {});
    assert.equal((await send()).status, 401, `${route} without a token`);
    assert.equal((await send(forged)).status, 401, `${route} with a forged token`);
    assert.equal((await send(user)).status, 403, `${route} as a normal user`);
  }
});

test("nobody can sign up as an admin", async () => {
  const account = { fullName: "Ada Obi", email: "ada@example.com", password: "Secret!1" };
  assert.equal((await request("POST", "/auth/register", { ...account, isAdmin: true })).status, 201);
  const response = await request("POST", "/auth/login", account);
  assert.equal(response.status, 200);
  assert.equal(response.body.user.isAdmin, false);
});
