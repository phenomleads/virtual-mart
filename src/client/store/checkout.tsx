// Checkout and "Your orders" (phase 2 Requirements 8, 9). They take the middle and right columns of the
// Stage; the Talk panel stays on the left so F, J and the microphone buttons keep working. On opening,
// focus moves to the screen's heading (VA-R4). No real payment: pay on delivery or a demo card (D79).
import { useEffect, useRef, useState } from "react";
import { formatDollars } from "../../shared/money";
import { DELIVERY_FEE_CENTS, DELIVERY_TIME_TEXT, totalWithDelivery, torontoTime, type DeliveryRequest, type OrderView, type Payment } from "../../shared/orders";
import { HST_PERCENT } from "../../shared/pricing";
import type { StoreSession, StoreSnapshot } from "./store-session";

const picture = (file: string | null) => (file ? `/products/${file}` : undefined);
const placedDate = (ms: number) => new Date(ms).toLocaleString("en-US", { timeZone: "America/Toronto", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const paymentText = (p: Payment) => (p === "on_delivery" ? "Pay on delivery" : "Demo card ending 4242 (no real payment)");

/** Focus the heading when the screen opens (each screen and the confirmation mount on their own). */
function useHeadingFocus() {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}

export function CheckoutScreen({ snap, session }: { snap: StoreSnapshot; session: StoreSession }) {
  const heading = useHeadingFocus();
  const [delivery, setDelivery] = useState<string>("alone");
  const [payment, setPayment] = useState<Payment>("on_delivery");
  const cart = snap.cart;
  const lines = cart?.lines ?? [];
  const joinable = snap.groups;
  const chosenGroup = joinable.find((g) => `join:${g.id}` === delivery);
  // A group that closed or filled since it was listed falls back to "alone" in the choice.
  const choice = delivery.startsWith("join:") && !chosenGroup ? "alone" : delivery;
  const fee = chosenGroup ? chosenGroup.shareIfJoinCents : DELIVERY_FEE_CENTS;
  const due = totalWithDelivery(cart?.totalCents ?? 0, fee);
  const request: DeliveryRequest = choice === "alone" ? { kind: "alone" } : choice === "new_group" ? { kind: "new_group" } : { kind: "join", groupId: choice.slice(5) };

  if (snap.placed) return <Placed key={snap.placed.id} order={snap.placed} session={session} />;

  return (
    <section className="col wide" aria-labelledby="checkout-title">
      <div className="screen-head">
        <h2 id="checkout-title" ref={heading} tabIndex={-1}>
          Checkout
        </h2>
        <button type="button" onClick={() => session.backToStore()}>
          ← Back to the store
        </button>
      </div>
      {snap.error && (
        <p className="problem-box">
          <strong>Problem:</strong> {snap.error}
        </p>
      )}
      {lines.length === 0 ? (
        <p className="empty-note">Your cart is empty. Go back to the store to add products.</p>
      ) : (
        <div className="checkout-grid">
          <section aria-labelledby="items-title" className="checkout-items">
            <h3 id="items-title">Your items, one last look ({cart?.itemCount ?? 0})</h3>
            <ul className="cart-lines">
              {lines.map((l) => {
                const allergens = session.product(l.productId)?.allergens ?? [];
                return (
                  <li key={l.productId} className="cart-line">
                    <img src={picture(l.image)} alt="" width={76} height={76} loading="lazy" />
                    <div>
                      <p className="name">
                        {l.quantity} × {l.shortName}: {formatDollars(l.lineTotalCents)}
                      </p>
                      <p className="sub">
                        {l.brand} · {l.sizeText} · {formatDollars(l.unitPriceCents)} each
                      </p>
                      {l.savedCents > 0 && <p className="save">🏷 Coupon saved {formatDollars(l.savedCents)}</p>}
                      <p className="sub">{allergens.length ? `⚠ Contains: ${allergens.join(", ")}` : "No priority allergens"}</p>
                    </div>
                    <div className="qty">
                      <button type="button" aria-label={`Remove one ${l.shortName}`} onClick={() => session.setQuantity(l.productId, l.quantity - 1)}>
                        −
                      </button>
                      <span className="n">
                        <span className="visually-hidden">Quantity </span>
                        {l.quantity}
                      </span>
                      <button type="button" aria-label={`Add one ${l.shortName}`} onClick={() => session.setQuantity(l.productId, l.quantity + 1)} disabled={l.quantity >= 20}>
                        +
                      </button>
                    </div>
                    <button type="button" className="remove-btn" onClick={() => session.setQuantity(l.productId, 0)}>
                      Remove {l.shortName}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <div className="checkout-side">
            <fieldset>
              <legend>Delivery</legend>
              <label className="choice">
                <input type="radio" name="delivery" value="alone" checked={choice === "alone"} onChange={() => setDelivery("alone")} />
                Deliver to me alone: $10.00
              </label>
              <label className="choice">
                <input type="radio" name="delivery" value="new_group" checked={choice === "new_group"} onChange={() => setDelivery("new_group")} />
                Start a group delivery and invite neighbors: $10.00 now, less as each neighbor joins (open 30 minutes)
              </label>
              {joinable.map((g) => (
                <label key={g.id} className="choice">
                  <input type="radio" name="delivery" value={`join:${g.id}`} checked={choice === `join:${g.id}`} onChange={() => setDelivery(`join:${g.id}`)} />
                  Join {g.openedBy}'s group: {g.members} of 10 neighbors, open until {torontoTime(g.closesAt)}, your share {formatDollars(g.shareIfJoinCents)}
                </label>
              ))}
              <button type="button" className="link-btn" onClick={() => session.refreshGroups()}>
                Check for new group deliveries ({joinable.length} open)
              </button>
            </fieldset>
            <fieldset>
              <legend>Payment</legend>
              <label className="choice">
                <input type="radio" name="payment" value="on_delivery" checked={payment === "on_delivery"} onChange={() => setPayment("on_delivery")} />
                Pay on delivery
              </label>
              <label className="choice">
                <input type="radio" name="payment" value="fictional_card" checked={payment === "fictional_card"} onChange={() => setPayment("fictional_card")} />
                Demo card ending 4242 (no real payment)
              </label>
            </fieldset>
            <div className="totals">
              <span>Items ({cart?.itemCount ?? 0})</span>
              <span>{formatDollars(cart?.subtotalCents ?? 0)}</span>
              {(cart?.savingsCents ?? 0) > 0 && (
                <>
                  <span className="saved">🏷 Coupons saved</span>
                  <span className="saved">−{formatDollars(cart?.savingsCents ?? 0)}</span>
                </>
              )}
              <span>Delivery{choice === "alone" ? "" : " (your share)"}</span>
              <span>{formatDollars(fee)}</span>
              <span>Ontario HST {HST_PERCENT}%</span>
              <span>{formatDollars(due.taxCents)}</span>
              <span className="big">Total</span>
              <span className="big">{formatDollars(due.totalCents)}</span>
            </div>
            <p className="hearing">Delivered {DELIVERY_TIME_TEXT}.</p>
            <button type="button" className="checkout-btn" disabled={snap.placing} onClick={() => session.placeOrder(request, payment)}>
              {snap.placing ? "Placing your order..." : `Place my order: ${formatDollars(due.totalCents)}`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Placed({ order, session }: { order: OrderView; session: StoreSession }) {
  const heading = useHeadingFocus();
  return (
    <section className="col wide" aria-labelledby="placed-title">
      <h2 id="placed-title" ref={heading} tabIndex={-1}>
        ✓ Order {order.id} is placed
      </h2>
      <OrderSummary order={order} session={null} />
      <div className="cart-actions">
        <button type="button" className="gold-btn" onClick={() => session.backToStore()}>
          Back to the store
        </button>
        <button type="button" onClick={() => session.openOrders()}>
          📦 Your orders
        </button>
      </div>
    </section>
  );
}

function OrderSummary({ order, session }: { order: OrderView; session: StoreSession | null }) {
  const group = order.delivery.kind === "group" ? order.delivery : null;
  return (
    <div className="order">
      <p>
        <strong>Placed:</strong> {placedDate(order.placedAt)} · {order.itemCount} item{order.itemCount === 1 ? "" : "s"} · {paymentText(order.payment)}
      </p>
      <p className="sub">{order.lines.map((l) => `${l.quantity} × ${l.shortName}`).join(", ")}</p>
      <p>
        <strong>Delivery:</strong>{" "}
        {group
          ? `Group delivery, ${order.groupMembers ?? 1} of 10 neighbors. ${order.groupOpen ? `Open until ${torontoTime(group.closesAt)}; your share is ${formatDollars(order.currentFeeCents)} now and gets smaller as neighbors join.` : `Closed; your share is ${formatDollars(order.currentFeeCents)}.`}`
          : `To you alone, ${formatDollars(order.currentFeeCents)}.`}
      </p>
      <p>
        <strong>Status:</strong> {order.onItsWay ? `On its way, delivered ${DELIVERY_TIME_TEXT}.` : "Delivered."}
      </p>
      <p className="order-total">
        Total {formatDollars(order.currentTotalCents)} with {formatDollars(order.currentTaxCents)} HST
        {order.savingsCents > 0 ? ` (coupons saved ${formatDollars(order.savingsCents)})` : ""}
      </p>
      {session && group && order.groupOpen && (
        <button type="button" onClick={() => session.leaveGroup(order.id)}>
          Leave the group delivery for order {order.id}
        </button>
      )}
    </div>
  );
}

export function OrdersScreen({ snap, session }: { snap: StoreSnapshot; session: StoreSession }) {
  const heading = useHeadingFocus();
  return (
    <section className="col wide" aria-labelledby="orders-title">
      <div className="screen-head">
        <h2 id="orders-title" ref={heading} tabIndex={-1}>
          Your orders (last 30 days)
        </h2>
        <button type="button" onClick={() => session.backToStore()}>
          ← Back to the store
        </button>
      </div>
      {snap.orders.length === 0 ? (
        <p className="empty-note">No orders yet.</p>
      ) : (
        <ul className="orders-list">
          {snap.orders.map((o) => (
            <li key={o.id}>
              <h3>Order {o.id}</h3>
              <OrderSummary order={o} session={session} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
