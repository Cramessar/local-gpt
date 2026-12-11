import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateDemoOrders,
  agentInput,
  scheduleLabel,
  demoOrderMarkdown,
} from "../src/lib/station/logic.mjs";
const row = {
  order_id: "1",
  line_id: "1",
  date: "2026-12-11",
  customer: "Nora",
  item: "Card",
  quantity: "3",
  unit_price: "0.10",
  currency: "USD",
  source: "orders.csv",
};
test("exact fractional money, duplicate lines and separate currencies", () => {
  const r = calculateDemoOrders([
    row,
    row,
    {
      ...row,
      order_id: "2",
      currency: "EUR",
      quantity: "1.5",
      unit_price: "1.11",
    },
  ]);
  assert.deepEqual(r.totals, { USD: "0.30", EUR: "1.67" });
  assert.equal(r.lines.length, 2);
});
test("conflicting duplicates, negative or nonfinite values cannot enter totals", () => {
  for (const quantity of ["-1", "NaN", "Infinity", "1e9", "0", "1000001"])
    assert.throws(() => calculateDemoOrders([{ ...row, quantity }]));
  assert.throws(() =>
    calculateDemoOrders([row, { ...row, unit_price: "5.00" }]),
  );
  assert.throws(() =>
    calculateDemoOrders([row, { ...row, line_id: "2", currency: "EUR" }]),
  );
  assert.throws(() => calculateDemoOrders([{ ...row, unit_price: "1.111" }]));
});
test("agent update strips runtime metadata and preserves explicit cloud permission", () => {
  const input = {
    name: "Orders",
    workspace_id: "w",
    recipe: "orders",
    instructions: "Read",
    source_id: "a",
    destination_id: "b",
    profile_id: "p",
    cloud_allowed: false,
    enabled: true,
    schedule: {
      kind: "daily",
      time: "17:00",
      minutes: 60,
      timezone: "America/New_York",
    },
  };
  assert.deepEqual(
    agentInput({ ...input, id: "x", revision: 4, secret: "never sent" }),
    input,
  );
  assert.match(scheduleLabel(input.schedule), /17:00.*America\/New_York/);
  assert.equal(scheduleLabel({ kind: "manual" }), "When you run it");
});
test("sample report totals include only reviewed lines and stay labelled", () => {
  const result = {
    ...calculateDemoOrders([row]),
    candidates: [
      { source: "order.pdf", item: "Unconfirmed", review: "pending" },
    ],
    issues: [],
  };
  const report = demoOrderMarkdown(result, "2026-12-11");
  assert.match(report, /USD 0.30/);
  assert.match(report, /pending/);
  assert.match(report, /Sample report/);
});
