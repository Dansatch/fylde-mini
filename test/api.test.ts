import { beforeEach, describe, expect, it } from "vitest";
import { app, WEBHOOK_SECRET } from "../src/app";
import { resetDb, db } from "../src/db";

beforeEach(() => resetDb());

const post = (
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

describe("API", () => {
  it("lists products", async () => {
    const res = await app.request("/products");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: unknown[] };
    expect(json.data.length).toBe(4);
  });

  it("refuses to place an order without a user", async () => {
    const res = await post("/orders", {
      lines: [{ productId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(401);
  });

  it("places an order at the standard price for a first-time customer", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 1, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      data: { total: string; status: string };
    };
    expect(json.data.status).toBe("pending");
    expect(json.data.total).toBe("153.99");
  });

  it("rejects an unknown product", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 999, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(400);
  });

  it("does not show another customer's order", async () => {
    const created = await post(
      "/orders",
      { lines: [{ productId: 1, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    const { data: order } = (await created.json()) as { data: { id: number } };

    const res = await app.request(`/orders/${order.id}`, {
      headers: { "x-user-id": "u_bob" },
    });

    expect(res.status).toBe(404);
  });

  it("awards referral credit only once when a paid webhook is retried", async () => {
    const created = await post(
      "/orders",
      { lines: [{ productId: 1, quantity: 1 }] },
      { "x-user-id": "u_bob" },
    );
    const { data: order } = (await created.json()) as { data: { id: number } };

    const payment = {
      orderId: order.id,
      paymentId: "pay_1",
      status: "paid",
    };
    const headers = { "x-webhook-secret": WEBHOOK_SECRET };

    expect((await post("/webhooks/payment", payment, headers)).status).toBe(
      200,
    );
    expect((await post("/webhooks/payment", payment, headers)).status).toBe(
      200,
    );
    expect(db.users.find((u) => u.id === "u_alice")?.credit).toBe("5.00");
  });

  it("does not award referral credit for a later order", async () => {
    const headers = { "x-user-id": "u_bob" };
    const body = { lines: [{ productId: 1, quantity: 1 }] };

    await post("/orders", body, headers);
    const second = await post("/orders", body, headers);
    const { data: order } = (await second.json()) as { data: { id: number } };

    await post(
      "/webhooks/payment",
      { orderId: order.id, paymentId: "pay_2", status: "paid" },
      { "x-webhook-secret": WEBHOOK_SECRET },
    );

    expect(db.users.find((u) => u.id === "u_alice")?.credit).toBe("0.00");
  });
});
