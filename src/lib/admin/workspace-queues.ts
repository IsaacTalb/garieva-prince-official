export const stockQueues = [
  { key: "all", title: "All stock" },
  { key: "low", title: "Low stock" },
  { key: "empty", title: "Sold out" },
];

export const fulfillmentQueues = [
  { key: "pack", title: "Pack" },
  { key: "shipped", title: "In transit" },
  { key: "all", title: "All orders" },
];

export function queueKey(queues: typeof stockQueues, value: unknown) {
  return queues.find(({ key }) => key === value)?.key ?? queues[0].key;
}
