export const recipes = {
  archive: {
    name: "Folder Keeper",
    category: "FILE CARE",
    description:
      "Keep verified versions on your NAS, even after a source file disappears.",
    task: "Preserve a versioned copy of every file in this folder. Retain archived versions when files disappear from the source. Never delete source files.",
    color: "mint",
  },
  orders: {
    name: "Daily Orders",
    category: "BUSINESS",
    description:
      "Turn a folder of orders into a daily report, with line items you can check.",
    task: "Read today's orders, check the line items, and create a daily report with customer, item, quantity and currency subtotals. Flag missing details for review.",
    color: "violet",
  },
  briefing: {
    name: "Folder Briefing",
    category: "RESEARCH",
    description:
      "Give an agent a question and a folder. Come back to a source-backed draft.",
    task: "Summarize the documents in this workspace. Highlight decisions, open questions and suggested next steps. Cite the source filenames.",
    color: "blue",
  },
};
export function scheduleLabel(schedule) {
  if (schedule.kind === "manual") return "When you run it";
  if (schedule.kind === "interval") return `Every ${schedule.minutes} minutes`;
  return `Daily at ${schedule.time} · ${schedule.timezone}`;
}
export function agentInput(agent) {
  const {
    name,
    workspace_id,
    recipe,
    instructions,
    source_id,
    destination_id,
    profile_id,
    cloud_allowed,
    enabled,
    schedule,
  } = agent;
  return {
    name,
    workspace_id,
    recipe,
    instructions,
    source_id,
    destination_id,
    profile_id,
    cloud_allowed,
    enabled,
    schedule,
  };
}
export function calculateDemoOrders(lines) {
  const totals = {},
    accepted = [],
    seen = new Map();
  for (const line of lines) {
    if (
      !/^\d+(?:\.\d{1,3})?$/.test(line.quantity) ||
      !/^\d+(?:\.\d{1,2})?$/.test(line.unit_price)
    )
      throw new Error(
        "Use a positive quantity and a price with up to two decimals.",
      );
    if (!line.order_id || !line.line_id || !line.customer || !line.item)
      throw new Error("Fill in the order ID, line ID, customer and item.");
    if (!/^(USD|CAD|GBP|EUR|AUD|NZD)$/.test(line.currency))
      throw new Error("Choose USD, CAD, GBP, EUR, AUD or NZD.");
    const q =
      BigInt(line.quantity.split(".")[0]) * 1000n +
      BigInt((line.quantity.split(".")[1] || "").padEnd(3, "0"));
    const price =
      BigInt(line.unit_price.split(".")[0]) * 100n +
      BigInt((line.unit_price.split(".")[1] || "").padEnd(2, "0"));
    if (q <= 0n || q > 1000000000n || price > 10000000000n)
      throw new Error("Quantity or price is outside the supported range.");
    const key = `${line.order_id}/${line.line_id}`;
    const signature = JSON.stringify([
      line.date,
      line.customer,
      line.item,
      q.toString(),
      price.toString(),
      line.currency,
    ]);
    if (seen.has(key)) {
      if (seen.get(key) !== signature)
        throw new Error(
          "Conflicting copies of an order line. Correct the duplicate before saving.",
        );
      else continue;
    }
    seen.set(key, signature);
    const cents = (q * price + 500n) / 1000n;
    const money = (value) =>
      `${value / 100n}.${(value % 100n).toString().padStart(2, "0")}`;
    totals[line.currency] = (totals[line.currency] || 0n) + cents;
    accepted.push({ ...line, line_total: money(cents) });
  }
  const currencies = new Map();
  for (const line of accepted) {
    if (
      currencies.has(line.order_id) &&
      currencies.get(line.order_id) !== line.currency
    )
      throw new Error("An order cannot contain mixed currencies.");
    currencies.set(line.order_id, line.currency);
  }
  return {
    lines: accepted,
    orders: new Set(accepted.map((l) => l.order_id)).size,
    totals: Object.fromEntries(
      Object.entries(totals).map(([c, n]) => [
        c,
        `${n / 100n}.${(n % 100n).toString().padStart(2, "0")}`,
      ]),
    ),
  };
}
export function demoOrderMarkdown(result, date) {
  const clean = (v) => String(v).replaceAll("|", "/").replaceAll("\n", " ");
  return `# Daily orders · ${date}\n\nSample report. Validated line subtotals only; tax, shipping, discounts and refunds excluded.\n\n${Object.entries(
    result.totals,
  )
    .map(([c, n]) => `**${c} ${n}**`)
    .join(
      " · ",
    )}\n\n| Order | Customer | Item | Qty | Subtotal |\n|---|---|---|---:|---:|\n${result.lines.map((l) => `| ${[l.order_id, l.customer, l.item, l.quantity, l.currency + " " + l.line_total].map(clean).join(" | ")} |`).join("\n")}\n\n## Document review\n\n${result.candidates.map((c) => `${clean(c.source)}: ${clean(c.item)} — ${c.review}`).join("\n\n")}\n\n${(result.issues || []).map(clean).join("\n\n")}`;
}
