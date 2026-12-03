// Checkout (phase 2 Requirement 8, Addendum A). It takes the middle and right columns of the Stage; the
// Talk panel stays on the left so F, J and the microphone buttons keep working. On opening, focus moves to
// the screen's heading (VA-R4). No real payment: pay on delivery or a demo card (D79). Past orders are on
// the dashboard (D92).
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { formatDollars } from "../../shared/money";
import { DELIVERY_FEE_CENTS, DELIVERY_TIME_TEXT, cityTime, totalWithDelivery, type DeliveryRequest, type OrderView, type Payment } from "../../shared/orders";
import { TAX_PERCENT } from "../../shared/pricing";
import { OrderSummary } from "../orders/OrderSummary";
import type { StoreSession, StoreSnapshot } from "./store-session";

const picture = (file: string | null) => (file ? `/products/${file}` : undefined);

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
  // null: not chosen yet, so the room's shared delivery when the shopper can share one (Addendum A).
  const [delivery, setDelivery] = useState<DeliveryRequest["kind"] | null>(null);
  const [payment, setPayment] = useState<Payment>("on_delivery");
  const cart = snap.cart;
  const lines = cart?.lines ?? [];
  const room = snap.myRoom;
  const canShare = room !== null && !room.room.checkedOut;
  const choice = canShare ? (delivery ?? "room") : "alone";
  // A room delivery is tentative: shown at its most ($10.00) and split at the room's hour end among the
  // orders placed in that hour, so this page needs no live updates (user, 2026-12-01).
  const fee = DELIVERY_FEE_CENTS;
  const due = totalWithDelivery(cart?.totalCents ?? 0, fee);
  const request: DeliveryRequest = { kind: choice };

  if (snap.placed) return <Placed key={snap.placed.id} order={snap.placed} session={session} />;

  return (
    <section className="col wide" aria-labelledby="checkout-title">
      <div className="screen-head">
        <h2 id="checkout-title" ref={heading} tabIndex={-1}>
          Checkout
        </h2>
        <button type="button" onClick={() => session.backToStore()}>
          <span aria-hidden="true">← </span>Back to the store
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
                      {l.savedCents > 0 && (
                        <p className="save">
                          <span aria-hidden="true">🏷 </span>Coupon saved {formatDollars(l.savedCents)}
                        </p>
                      )}
                      <p className="sub">
                        {allergens.length ? (
                          <>
                            <span aria-hidden="true">⚠ </span>Contains: {allergens.join(", ")}
                          </>
                        ) : (
                          "No priority allergens"
                        )}
                      </p>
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
              {room && canShare && (
                <label className="choice">
                  <input type="radio" name="delivery" value="room" checked={choice === "room"} onChange={() => setDelivery("room")} />
                  Share the delivery with your {room.room.name} neighbors: up to $10.00, tentative. The $10.00 is split among the orders placed in this room by {cityTime(room.room.endsAt, room.room.area.city)}; you are charged your final share then.
                </label>
              )}
              <label className="choice">
                <input type="radio" name="delivery" value="alone" checked={choice === "alone"} onChange={() => setDelivery("alone")} />
                Deliver to me alone: $10.00
              </label>
              {!room && (
                <p className="hearing">
                  To share the $10.00 delivery with neighbors, enter a room on your <Link to="/dashboard">dashboard</Link> first.
                </p>
              )}
              {room?.room.checkedOut && <p className="hearing">You already placed an order in {room.room.name} this hour, so this order is delivered to you alone.</p>}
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
                  <span className="saved">
                    <span aria-hidden="true">🏷 </span>Coupons saved
                  </span>
                  <span className="saved">−{formatDollars(cart?.savingsCents ?? 0)}</span>
                </>
              )}
              <span>{choice === "room" ? "Delivery (tentative, up to)" : "Delivery"}</span>
              <span>{formatDollars(fee)}</span>
              <span>Tax ({TAX_PERCENT}%)</span>
              <span>{formatDollars(due.taxCents)}</span>
              <span className="big">{choice === "room" ? "Tentative total" : "Total"}</span>
              <span className="big">{formatDollars(due.totalCents)}</span>
            </div>
            <p className="hearing">
              {choice === "room" && room
                ? `Your delivery share is final at ${cityTime(room.room.endsAt, room.room.area.city)}, when the room's orders go to the store; it may be lower if more neighbors place orders before then. You are charged the final price at that time. Then delivered ${DELIVERY_TIME_TEXT}. Orders are final once placed.`
                : `Delivered ${DELIVERY_TIME_TEXT}. Orders are final once placed.`}
            </p>
            <button type="button" className="checkout-btn" disabled={snap.placing} onClick={() => session.placeOrder(request, payment)}>
              {snap.placing ? "Placing your order..." : `Place my order: ${choice === "room" ? "up to " : ""}${formatDollars(due.totalCents)}`}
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
        <span aria-hidden="true">✓ </span>Order {order.id} is placed
      </h2>
      <OrderSummary order={order} />
      <div className="cart-actions">
        <button type="button" className="gold-btn" onClick={() => session.backToStore()}>
          Back to the store
        </button>
        <Link to="/dashboard" className="button-link">
          <span aria-hidden="true">📦 </span>Your orders on the dashboard
        </Link>
      </div>
    </section>
  );
}

