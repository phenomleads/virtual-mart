// One order as the shopper sees it: on the Checkout confirmation and on the dashboard (D92).
// Every state is in words (waiting, on its way, delivered), not color.
import { formatDollars } from "../../shared/money";
import { DELIVERY_TIME_TEXT, cityTime, type OrderView, type Payment } from "../../shared/orders";
import { cityInfo } from "../../shared/rooms";

const placedDate = (order: OrderView) => {
  const tz = cityInfo(order.delivery.kind === "room" && order.delivery.city ? order.delivery.city : "toronto").timeZone;
  return new Date(order.placedAt).toLocaleString("en-US", { timeZone: tz, month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
};
const paymentText = (p: Payment) => (p === "on_delivery" ? "Pay on delivery" : "Demo card ending 4242 (no real payment)");

function deliveryText(order: OrderView): string {
  const d = order.delivery;
  if (d.kind === "room") {
    const orders = order.roomOrders ?? 1;
    const sharing = `${orders} order${orders === 1 ? "" : "s"} share${orders === 1 ? "" : "s"} the $10.00 delivery`;
    return order.feeFinal
      ? `Shared with your ${d.roomName} neighbors: ${sharing}. Final share: ${formatDollars(order.currentFeeCents)}.`
      : `Shared with your ${d.roomName} neighbors: ${sharing} so far. Tentative share: ${formatDollars(order.currentFeeCents)}. It gets smaller if more neighbors place orders before ${cityTime(d.endsAt, d.city)}, when your share and total become final and you are charged the final price.`;
  }
  if (d.kind === "group") return `Group delivery (older version), your share ${formatDollars(order.currentFeeCents)}.`;
  return `To you alone, ${formatDollars(order.currentFeeCents)}.`;
}

function statusText(order: OrderView): string {
  if (order.status === "waiting" && order.delivery.kind === "room") return `Waiting: goes to the store with your neighbors' orders at ${cityTime(order.delivery.endsAt, order.delivery.city)}, then delivered ${DELIVERY_TIME_TEXT}.`;
  if (order.status === "delivered") return "Delivered.";
  return `On its way, delivered ${DELIVERY_TIME_TEXT}.`;
}

export function OrderSummary({ order }: { order: OrderView }) {
  return (
    <div className="order">
      <p>
        <strong>Placed:</strong> {placedDate(order)} · {order.itemCount} item{order.itemCount === 1 ? "" : "s"} · {paymentText(order.payment)}
      </p>
      <p className="sub">{order.lines.map((l) => `${l.quantity} × ${l.shortName}`).join(", ")}</p>
      {order.address && (
        <p>
          <strong>Delivering to:</strong> {order.address.street}, {order.address.postalCode} ({order.address.hubName})
        </p>
      )}
      <p>
        <strong>Delivery:</strong> {deliveryText(order)}
      </p>
      <p>
        <strong>Status:</strong> {statusText(order)}
      </p>
      <p className="order-total">
        {order.feeFinal ? "Final total" : "Tentative total"} {formatDollars(order.currentTotalCents)} with {formatDollars(order.currentTaxCents)} tax
        {order.savingsCents > 0 ? ` (coupons saved ${formatDollars(order.savingsCents)})` : ""}
      </p>
    </div>
  );
}
