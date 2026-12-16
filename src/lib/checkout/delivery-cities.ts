export const deliveryCities = ["yangon", "mandalay", "other"] as const;

export type DeliveryCity = (typeof deliveryCities)[number];

export const deliveryCityLabels = { yangon: "Yangon", mandalay: "Mandalay", other: "Other city" } satisfies Record<DeliveryCity, string>;

export function allowsCashOnDelivery(city: unknown): boolean {
  return city === "yangon" || city === "mandalay";
}
