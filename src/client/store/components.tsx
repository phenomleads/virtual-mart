// Store screen panels (phase 2): Talk, Products, Cart. Plain regions with headings, no live regions (only
// StatusAnnouncer speaks); every state is shown in text and shape as well as color. Pictures are decoration
// (alt=""): the text on each card already says everything (Requirement 4.3).
import { Link } from "@tanstack/react-router";
import { useRef, useState, type KeyboardEvent } from "react";
import { longDate, type Product } from "../../shared/catalog";
import { formatDollars } from "../../shared/money";
import { torontoTime } from "../../shared/orders";
import { HST_PERCENT, unitPriceCents } from "../../shared/pricing";
import { minutesLeftText, ROOM_MAX_PEOPLE, type RoomDetail } from "../../shared/rooms";
import type { PttKey } from "../push-to-talk/ptt-machine";
import type { RoomSnapshot } from "../room/room-controller";
import { OPENING_MESSAGE, STAGE_TEXT, type Stage, type StoreSession, type StoreSnapshot, type Tab } from "./store-session";

const STEPS: { stage: Stage; label: string }[] = [
  { stage: "recording", label: "1. Listening" },
  { stage: "transcribing", label: "2. Speech to text" },
  { stage: "deciding", label: "3. Thinking" },
  { stage: "speaking", label: "4. Speaking" },
];
const PAGE_SIZE = 6;
const unitText = (unit: string) => (unit === "each" ? "" : unit === "per lb" ? " /lb" : ` ${unit}`);
const picture = (file: string | null) => (file ? `/products/${file}` : undefined);

// ---- Talk panel (Requirement 3) -------------------------------------------------------------------
export function TalkPanel({ snap, room, session }: { snap: StoreSnapshot; room: RoomSnapshot; session: StoreSession }) {
  const tabRefs = { assistant: useRef<HTMLButtonElement>(null), room: useRef<HTMLButtonElement>(null) };
  const go = (tab: Tab) => {
    session.selectTab(tab);
    tabRefs[tab].current?.focus();
  };
  // ARIA tabs pattern: arrow keys, Home and End move between the two tabs.
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      go(e.key === "Home" ? "assistant" : e.key === "End" ? "room" : snap.tab === "assistant" ? "room" : "assistant");
    }
  };
  const tab = (id: Tab, key: PttKey, label: string) => (
    <button ref={tabRefs[id]} id={`tab-${id}`} type="button" role="tab" aria-selected={snap.tab === id} aria-controls="talk-panel" tabIndex={snap.tab === id ? 0 : -1} onClick={() => go(id)} onKeyDown={onTabKey}>
      <span className="key" aria-hidden="true">
        {key}
      </span>
      {label}
    </button>
  );
  const now = STEPS.findIndex((s) => s.stage === snap.stage);
  return (
    <section className="col" aria-labelledby="talk-title">
      <h2 id="talk-title">Talk</h2>
      <div className="tabs" role="tablist" aria-label="Who you talk to">
        {tab("assistant", "F", "Store assistant")}
        {tab("room", "J", "Block party")}
      </div>
      {snap.error && (
        <p className="problem-box">
          <strong>Problem:</strong> {snap.error}
        </p>
      )}
      <div id="talk-panel" role="tabpanel" aria-labelledby={`tab-${snap.tab}`} className="talk-scroll">
        {snap.tab === "assistant" ? <AssistantTalk snap={snap} /> : <RoomTalk room={room} detail={snap.myRoom} clock={snap.clock} />}
      </div>
      <ol className="steps-row" aria-label="Steps of one request">
        {STEPS.map((s, i) => (
          <li key={s.stage} aria-current={i === now ? "step" : undefined}>
            {i === now ? "▶ " : ""}
            {s.label}
          </li>
        ))}
      </ol>
      <p className="hearing">
        {STAGE_TEXT[snap.stage]} {snap.interim && <em>Hearing: {snap.interim}</em>}
      </p>
      {!snap.started ? (
        <div className="start-box">
          <button type="button" className="start-btn" onClick={() => void session.start()} disabled={!snap.connected}>
            {snap.connected ? "Start shopping" : "Connecting..."}
          </button>
          <p className="hearing">{OPENING_MESSAGE}</p>
        </div>
      ) : (
        <div className="mics">
          <MicButton on={snap.buttonTalk === "F"} label="Talk to the store assistant" name="Store assistant" blue={false} onPress={() => session.toggleTalk("F")} />
          <MicButton on={snap.buttonTalk === "J"} label="Talk at the block party" name="Block party" blue onPress={() => session.toggleTalk("J")} />
          <p className="keys-hint">Or hold F (store assistant) or J (block party) on the keyboard.</p>
        </div>
      )}
    </section>
  );
}

function MicButton({ on, label, name, blue, onPress }: { on: boolean; label: string; name: string; blue: boolean; onPress: () => void }) {
  return (
    <div className="mic-box">
      <button type="button" className={blue ? "mic blue" : "mic"} aria-pressed={on} aria-label={label} onClick={onPress}>
        <span aria-hidden="true">🎙</span>
      </button>
      <p className="mic-label">
        <strong>{name}</strong>
        <br />
        {on ? <span className="live">● Listening. Press again to send.</span> : "Press to talk"}
      </p>
    </div>
  );
}

function AssistantTalk({ snap }: { snap: StoreSnapshot }) {
  return (
    <div>
      {snap.conversation.length === 0 ? (
        <p className="hearing">Nothing yet. Press the gold microphone or hold F and ask, for example: do you have tomatoes?</p>
      ) : (
        <ol className="talk-list" aria-label="Conversation with the store assistant">
          {snap.conversation.map((l, i) => (
            // Lines are append-only, so the index is a stable key.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={i}>
              <span className={l.role === "shopper" ? "badge me" : "badge"} aria-hidden="true">
                {l.role === "shopper" ? "🙂" : "🛒"}
              </span>
              <div>
                <div className={l.role === "shopper" ? "who me" : "who"}>{l.role === "shopper" ? "You" : "Store assistant"}</div>
                <div className={l.role === "shopper" ? "bubble me" : "bubble"}>{l.text}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {snap.question && (
        <p className="question-box">
          <strong>Waiting for your answer:</strong> {snap.question}
        </p>
      )}
    </div>
  );
}

function RoomTalk({ room, detail, clock }: { room: RoomSnapshot; detail: RoomDetail | null; clock: number }) {
  if (!detail)
    return (
      <div>
        <p className="hearing">
          You are not in a neighborhood room. Each room has its own block party, and neighbors in a room share one $10.00 delivery. Choose a room on your <Link to="/dashboard">dashboard</Link>.
        </p>
      </div>
    );
  const status = { out: "You are not in the voice chat. Hold J or press the blue microphone to join it.", joining: "Joining the block party...", in: room.talking ? "You are talking and listening." : "You are in the voice chat. Hold J or press the blue microphone to talk and listen." }[room.status];
  const r = detail.room;
  return (
    <div>
      <h3 className="room-head">
        {r.name}: {minutesLeftText(r.endsAt, clock)}, ends at {torontoTime(r.endsAt)}
      </h3>
      <p className="hearing">{status}</p>
      <ul className="members" aria-label={`People in ${r.name}`}>
        {detail.members.map((m) => (
          <li key={m.username}>
            <strong>{m.username}</strong>: {m.checkedOut ? `checked out${m.items ? `: ${m.items}` : ""}${m.itemsCents !== null ? ` (${formatDollars(m.itemsCents)} before delivery and tax)` : ""}` : "still shopping"}
          </li>
        ))}
      </ul>
      <p className="hearing">
        {detail.members.length} of {ROOM_MAX_PEOPLE} places taken. {detail.checkedOut} order{detail.checkedOut === 1 ? "" : "s"} share the $10.00 delivery so far.
      </p>
      {room.people.length > 0 && (
        <p className="people">
          In the voice chat now ({room.people.length}): {room.people.map((p) => `${p.name}${p.talking ? " (talking)" : ""}`).join(", ")}
        </p>
      )}
      {room.log.length === 0 ? (
        <p className="hearing">Nothing said yet.</p>
      ) : (
        <ol className="talk-list" aria-label="Block party log">
          {room.log.map((l) => (
            <li key={l.id}>
              <span className="badge me" aria-hidden="true">
                🏡
              </span>
              <div>
                {l.kind === "said" && <div className="who me">{l.who}</div>}
                <div className={l.kind === "said" ? "bubble me" : "bubble note"}>{l.text}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---- Product panel (Requirement 4, 6) -------------------------------------------------------------
export function ProductPanel({ snap, session }: { snap: StoreSnapshot; session: StoreSession }) {
  const [query, setQuery] = useState("");
  const r = snap.results;
  return (
    <section className="col" aria-labelledby="products-title">
      <form
        className="search-form"
        // role="search" on a form is announced by VoiceOver and NVDA; the newer <search> element less reliably.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          session.search(query);
        }}
      >
        <label htmlFor="product-search">Search products</label>
        <div className="search-row">
          <input id="product-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" placeholder="for example: tomatoes" />
          <button type="submit" className="gold-btn">
            Search
          </button>
        </div>
      </form>
      <ProductGrid key={`${r.kind}:${r.title}:${r.products.map((p) => p.id).join(",")}`} snap={snap} session={session} />
      <p className="hearing">Brands, prices and recipes are fictional. Allergens use Health Canada names.</p>
    </section>
  );
}

function ProductGrid({ snap, session }: { snap: StoreSnapshot; session: StoreSession }) {
  const [page, setPage] = useState(0);
  const r = snap.results;
  const pages = Math.max(1, Math.ceil(r.products.length / PAGE_SIZE));
  const shown = r.products.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const from = r.products.length ? page * PAGE_SIZE + 1 : 0;
  const to = page * PAGE_SIZE + shown.length;
  const inCart = (id: string) => snap.cart?.lines.find((l) => l.productId === id)?.quantity ?? 0;
  return (
    <>
      <div className="results-bar">
        <h2 id="products-title">
          {r.title}: {r.products.length === 0 ? "none" : r.products.length <= PAGE_SIZE ? `${r.products.length} shown` : `${from} to ${to} of ${r.products.length}`}
        </h2>
        <button type="button" className="coupon-btn" onClick={() => session.showCoupons()}>
          <span aria-hidden="true">🏷 </span>Coupons ({snap.couponCount})
        </button>
      </div>
      {r.products.length === 0 ? (
        <p className="empty-note">{r.kind === "search" ? "No products match. Try another word, or ask the store assistant." : "Nothing to show yet."}</p>
      ) : (
        <ul className="cards">
          {shown.map((p) => (
            <ProductCard key={p.id} p={p} allergies={snap.allergies} inCart={inCart(p.id)} onAdd={() => session.addOne(p.id)} />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="pager">
          <span>
            Page {page + 1} of {pages}
          </span>
          <button type="button" onClick={() => setPage((page + 1) % pages)}>
            {page + 1 < pages ? `Show the next ${Math.min(PAGE_SIZE, r.products.length - to)}` : `Back to the first ${PAGE_SIZE}`}
          </button>
        </div>
      )}
    </>
  );
}

function ProductCard({ p, allergies, inCart, onAdd }: { p: Product; allergies: readonly string[]; inCart: number; onAdd: () => void }) {
  const hits = p.allergens.filter((a) => allergies.includes(a));
  const after = unitPriceCents(p);
  return (
    <li className={hits.length ? "card mine" : "card"}>
      <img src={picture(p.image)} alt="" width={92} height={92} loading="lazy" />
      <div>
        {hits.length > 0 && (
          <p className="warning">
            <span aria-hidden="true">⚠ </span>Warning: contains {hits.join(" and ")}, your allergy
          </p>
        )}
        <h3>
          {p.shortName}
          <span className="brand">
            {p.brand} · {p.sizeText}
          </span>
        </h3>
        <p className="facts">
          <span className="price">{formatDollars(after)}</span>
          {after !== p.priceCents && (
            <span className="was">
              <span className="visually-hidden">was </span>
              {formatDollars(p.priceCents)}
            </span>
          )}
          {unitText(p.unit)}
          <br />
          {p.unitPrice}
        </p>
      </div>
      <p className="tags">
        {p.couponCents > 0 && (
          <span className="tag coupon">
            <span aria-hidden="true">🏷 </span>Coupon: save {formatDollars(p.couponCents)}
            {p.couponExpiresOn ? `, ends ${longDate(p.couponExpiresOn)}` : ""}
          </span>
        )}
        {p.allergens.length ? (
          <span className="tag allergen">
            <span aria-hidden="true">⚠ </span>Contains: {p.allergens.join(", ")}
          </span>
        ) : (
          <span className="tag">No priority allergens</span>
        )}
        {p.warnings.map((w) => (
          <span key={w} className="tag">
            Label: {w}
          </span>
        ))}
      </p>
      {/* The visible words come first in the name (WCAG 2.5.3), so "click Add to cart" works in voice control. */}
      <button type="button" className="add-btn" onClick={onAdd}>
        {inCart ? `Add 1 more (${inCart} in cart)` : "Add to cart"}
        <span className="visually-hidden">: {p.shortName}</span>
      </button>
    </li>
  );
}

// ---- Cart panel (Requirement 7) -------------------------------------------------------------------
export function CartPanel({ snap, session }: { snap: StoreSnapshot; session: StoreSession }) {
  const cart = snap.cart;
  const lines = cart?.lines ?? [];
  return (
    <section className="col" aria-labelledby="cart-title">
      <h2 id="cart-title">Your cart</h2>
      {lines.length === 0 ? (
        <p className="empty-note">Your cart is empty. Add products with the green buttons, or ask the store assistant.</p>
      ) : (
        <ul className="cart-lines">
          {lines.map((l) => (
            <li key={l.productId} className="cart-line">
              <img src={picture(l.image)} alt="" width={76} height={76} loading="lazy" />
              <div>
                <p className="name">{l.shortName}</p>
                <p className="sub">
                  {l.brand} · {l.sizeText} · {formatDollars(l.unitPriceCents)}
                  {unitText(l.unit) || " each"}
                </p>
                {l.savedCents > 0 && (
                  <p className="save">
                    <span aria-hidden="true">🏷 </span>Coupon saved {formatDollars(l.savedCents)}
                  </p>
                )}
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
          ))}
        </ul>
      )}
      <div className="totals">
        <span>
          Subtotal ({cart?.itemCount ?? 0} item{cart?.itemCount === 1 ? "" : "s"})
        </span>
        <span>{formatDollars(cart?.subtotalCents ?? 0)}</span>
        {(cart?.savingsCents ?? 0) > 0 && (
          <>
            <span className="saved">
              <span aria-hidden="true">🏷 </span>Coupons saved
            </span>
            <span className="saved">−{formatDollars(cart?.savingsCents ?? 0)}</span>
          </>
        )}
        <span>Ontario HST {HST_PERCENT}%</span>
        <span>{formatDollars(cart?.taxCents ?? 0)}</span>
        <span className="big">Total</span>
        <span className="big">{formatDollars(cart?.withTaxCents ?? 0)}</span>
      </div>
      <div className="cart-actions">
        <button type="button" onClick={() => session.readCartAloud()}>
          <span aria-hidden="true">🔊 </span>Read my cart aloud
        </button>
        <Link to="/dashboard" className="button-link">
          <span aria-hidden="true">📦 </span>Orders and rooms
        </Link>
      </div>
      <button type="button" className="checkout-btn" onClick={() => session.openCheckout()} disabled={lines.length === 0}>
        Go to checkout →
      </button>
    </section>
  );
}
