// Store page parts. Plain regions, no live regions (the StatusAnnouncer speaks); every state is shown
// in text and shape as well as colour (Requirement 12.3).
import type { Product } from "../../shared/catalog";
import { formatDollars } from "../../shared/money";
import type { CartView } from "../../shared/protocol";
import { STAGE_TEXT, type ConversationLine, type Stage } from "./store-session";

const STEPS: { stage: Stage; label: string }[] = [
  { stage: "recording", label: "1. Listening" },
  { stage: "transcribing", label: "2. Speech to text" },
  { stage: "deciding", label: "3. Assistant thinking" },
  { stage: "speaking", label: "4. Speaking" },
];

export function PipelineDisplay({ stage, connected, level, interim }: { stage: Stage; connected: boolean; level: number; interim: string }) {
  return (
    <section aria-labelledby="now-title" className="pipeline">
      <h2 id="now-title">What is happening now</h2>
      <p className="stage" data-stage={stage}>{STAGE_TEXT[stage]}</p>
      <ol className="steps" aria-label="Steps of one request">
        {STEPS.map((s) => (
          <li key={s.stage} data-active={s.stage === stage} aria-current={s.stage === stage ? "step" : undefined}>
            {s.stage === stage ? "▶ " : ""}
            {s.label}
          </li>
        ))}
      </ol>
      <p>
        <strong>Connection:</strong> {connected ? "connected" : "not connected"}
      </p>
      <p>
        <label htmlFor="mic-level">Microphone level (moves only while F is held)</label>
        <meter id="mic-level" min={0} max={100} value={Math.round(level * 100)} />
      </p>
      <p>
        <strong>Hearing right now:</strong> <em>{interim || "nothing"}</em>
      </p>
    </section>
  );
}

export function ProductList({ products }: { products: Product[] }) {
  if (products.length === 0) return null;
  return (
    <section aria-labelledby="products-title">
      <h2 id="products-title">Products</h2>
      <ul className="products">
        {products.map((p) => (
          <li key={p.id}>
            <strong>{p.name}</strong>
            <span>Brand: {p.brand}</span>
            <span>
              Price: {formatDollars(p.priceCents)} {p.unit}
            </span>
            <span>Unit price: {p.unitPrice}</span>
            {p.couponCents > 0 && <span className="tag">Coupon: {formatDollars(p.couponCents)} off</span>}
            {p.allergens.length > 0 && <span className="tag">Contains: {p.allergens.join(", ")}</span>}
            {p.warnings.map((w) => (
              <span key={w} className="tag">Label: {w}</span>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Cart lines in a native list box: Tab reaches it, Up and Down arrows move between lines and screen
 * readers say "2 of 3" (Requirement 12.7, D7). Native, so keyboard and screen reader support is built in.
 */
export function CartList({ cart }: { cart: CartView | null }) {
  return (
    <section aria-labelledby="cart-title">
      <h2 id="cart-title">Your cart</h2>
      {!cart || cart.lines.length === 0 ? (
        <p>Your cart is empty.</p>
      ) : (
        <>
          <p>
            <label htmlFor="cart-lines">Cart lines (use the up and down arrows)</label>
            <select id="cart-lines" className="cart" size={Math.min(Math.max(cart.lines.length, 2), 8)} defaultValue={cart.lines[0]?.productId}>
              {cart.lines.map((l) => (
                <option key={l.productId} value={l.productId}>
                  {l.quantity} × {l.name}: {formatDollars(l.lineTotalCents)}
                </option>
              ))}
            </select>
          </p>
          <p>
            <strong>Total:</strong> {formatDollars(cart.totalCents)} for {cart.itemCount} item{cart.itemCount === 1 ? "" : "s"}
          </p>
        </>
      )}
    </section>
  );
}

export function Conversation({ lines }: { lines: ConversationLine[] }) {
  return (
    <section aria-labelledby="talk-title">
      <h2 id="talk-title">Conversation</h2>
      {lines.length === 0 ? (
        <p>Nothing yet. Hold F and ask for something, for example: do you have tomatoes?</p>
      ) : (
        <ol className="conversation">
          {lines.map((l, i) => (
            // Lines are append-only, so the index is a stable key.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={i} data-role={l.role}>
              <strong>{l.role === "shopper" ? "You" : "Store assistant"}:</strong> {l.text}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
