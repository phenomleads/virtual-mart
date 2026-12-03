// Store screen panels (phase 2): Talk, Products, Cart. Plain regions with headings, no live regions (only
// StatusAnnouncer speaks); every state is shown in text and shape as well as color. Pictures are decoration
// (alt=""): the text on each card already says everything (Requirement 4.3).
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { longDate, type Product } from "../../shared/catalog";
import { formatDollars } from "../../shared/money";
import { cityTime } from "../../shared/orders";
import { TAX_PERCENT, unitPriceCents } from "../../shared/pricing";
import { minutesLeftText, ROOM_MAX_PEOPLE, type RoomDetail } from "../../shared/rooms";
import { BLOCK_PARTY_DEFAULT_MIC_TEXT, MIC_BUSY_HINT } from "../audio/mic-device";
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
      {/* tabIndex 0 (ARIA tabs pattern): the panel scrolls, so keyboard users must be able to reach it. */}
      <div id="talk-panel" role="tabpanel" aria-labelledby={`tab-${snap.tab}`} className="talk-scroll" tabIndex={0}>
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
      {snap.stage === "recording" && (
        <div className="mic-meter-row">
          <label htmlFor="mic-level">
            {snap.level > 0.15
              ? "Microphone level: good"
              : snap.level > 0.03
                ? "Microphone level: low"
                : "Microphone level: silent"}
          </label>
          <meter id="mic-level" min={0} max={100} value={Math.round(snap.level * 100)} />
        </div>
      )}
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
      {(() => {
        const talkingNow =
          snap.stage === "opening" ||
          snap.stage === "recording" ||
          snap.stage === "room-joining" ||
          snap.stage === "room-talking" ||
          snap.buttonTalk !== null;
        return (
          <div className="mic-select-row">
            <label htmlFor="mic-select">Microphone</label>
            <select
              id="mic-select"
              value={snap.selectedMic ?? ""}
              disabled={talkingNow}
              onChange={(e) => session.selectMic(e.target.value || null)}
            >
              <option value="">Default microphone</option>
              {snap.mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label}
                </option>
              ))}
            </select>
            <Link to="/setup" search={{ next: "store" }} className="test-mic-link">
              Test microphone
            </Link>
            {talkingNow && <p className="hearing">{MIC_BUSY_HINT}</p>}
            {!session.room.canChooseMic && <p className="hearing">{BLOCK_PARTY_DEFAULT_MIC_TEXT}</p>}
          </div>
        );
      })()}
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
  const linkFocused = useRef(false);
  useEffect(() => {
    if (detail && linkFocused.current && (!document.activeElement || document.activeElement === document.body)) {
      linkFocused.current = false;
      document.getElementById("talk-panel")?.focus();
    }
  }, [detail]);

  if (!detail)
    return (
      <div>
        <Link
          to="/dashboard"
          search={{ focus: "rooms" }}
          className="go-dash-btn"
          onFocus={() => {
            linkFocused.current = true;
          }}
          onBlur={() => {
            linkFocused.current = false;
          }}
        >
          Go to dashboard to select or create a room<span aria-hidden="true"> →</span>
        </Link>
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
        {r.name}: {minutesLeftText(r.endsAt, clock)}, ends at {cityTime(r.endsAt, r.area.city)}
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
          <button
            type="button"
            onClick={() => {
              setQuery("");
              session.search("");
            }}
          >
            Show all
          </button>
        </div>
      </form>
      {/* No React key here: remounting on a new product list took focus off the Coupons button (a11y-reviewer, 2026-11-09). */}
      <ProductGrid resultsKey={`${r.kind}:${r.title}:${r.products.map((p) => p.id).join(",")}`} snap={snap} session={session} />
    </section>
  );
}

function ProductGrid({ resultsKey, snap, session }: { resultsKey: string; snap: StoreSnapshot; session: StoreSession }) {
  // The page belongs to one product list; a new list starts on page 1.
  const [paged, setPaged] = useState({ key: resultsKey, page: 0 });
  const page = paged.key === resultsKey ? paged.page : 0;
  const list = useRef<HTMLUListElement>(null);
  const r = snap.results;
  const pages = Math.max(1, Math.ceil(r.products.length / PAGE_SIZE));
  // A new page starts at the top of the scrolling card list and is announced once.
  const go = (next: number) => {
    if (next < 0 || next >= pages || next === page) return;
    setPaged({ key: resultsKey, page: next });
    if (list.current) list.current.scrollTop = 0;
    const last = Math.min(r.products.length, (next + 1) * PAGE_SIZE);
    session.announcer.say(`Page ${next + 1} of ${pages}: products ${next * PAGE_SIZE + 1} to ${last} of ${r.products.length}.`);
  };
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
        // Cards grow to fit long text (allergens, coupons, labels); the list scrolls instead of cutting
        // text off (user, 2026-11-09).
        <ul className="cards" ref={list}>
          {shown.map((p) => (
            <ProductCard key={p.id} p={p} allergies={snap.allergies} inCart={inCart(p.id)} onAdd={() => session.addOne(p.id)} />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="pager" aria-label="Product pages">
          {/* aria-disabled, not disabled: a disabled button drops keyboard focus to the page body. */}
          <button type="button" onClick={() => go(page - 1)} aria-disabled={page === 0}>
            <span aria-hidden="true">‹ </span>Previous
          </button>
          {Array.from({ length: pages }, (_, i) => (
            // The page number is the item's identity here.
            // oxlint-disable-next-line react/no-array-index-key
            <button key={i} type="button" className="page-num" aria-current={i === page ? "page" : undefined} onClick={() => go(i)}>
              <span className="visually-hidden">Page </span>
              {i + 1}
            </button>
          ))}
          <button type="button" onClick={() => go(page + 1)} aria-disabled={page === pages - 1}>
            Next<span aria-hidden="true"> ›</span>
          </button>
        </nav>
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
        {inCart > 0 && <span className="tag in-cart">{inCart} in cart</span>}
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
      {/* The visible words come first in the name (WCAG 2.5.3) and stay stable on click so VoiceOver announces the live cart status instead of re-reading a changed button label. */}
      <button type="button" className="add-btn" onClick={onAdd} aria-label={`Add to cart: ${p.shortName}`}>
        Add to cart
      </button>
    </li>
  );
}

// ---- Cart panel (Requirement 7) -------------------------------------------------------------------
export function CartPanel({ snap, session }: { snap: StoreSnapshot; session: StoreSession }) {
  const cart = snap.cart;
  const lines = cart?.lines ?? [];
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  /** The cart line and button that last had focus, to put focus back after that line disappears. */
  const lastFocus = useRef<{ line: number; button: number } | null>(null);
  const position = (el: EventTarget | null) => {
    const li = el instanceof HTMLElement ? el.closest("li") : null;
    if (!li || !list.current) return null;
    const line = [...list.current.children].indexOf(li);
    const button = [...li.querySelectorAll("button")].indexOf(el as HTMLButtonElement);
    return line < 0 || button < 0 ? null : { line, button };
  };
  const focusAt = (line: number, button: number) => {
    const li = list.current?.children[line];
    const buttons = li ? [...li.querySelectorAll("button")] : [];
    (buttons[button] ?? buttons[0])?.focus();
  };
  // Removing a line removes the button that had focus, which drops focus to the page body: move it to the
  // same button on the next line, or to the heading when the cart is empty (a11y-reviewer, 2026-11-09).
  useEffect(() => {
    const last = lastFocus.current;
    if (!last || (document.activeElement && document.activeElement !== document.body)) return;
    lastFocus.current = null;
    if (lines.length === 0) heading.current?.focus();
    else focusAt(Math.min(last.line, lines.length - 1), last.button);
    // Runs only when the number of lines changes; focusAt reads the list through a ref.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [lines.length]);
  const checkout = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!snap.focusCart) return;
    if (checkout.current && !checkout.current.disabled) checkout.current.focus();
    else heading.current?.focus();
    session.cartFocused();
  }, [snap.focusCart, session]);
  // Arrow keys move between cart lines, keeping the same button (phase 1 Requirement 12.7).
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const at = position(e.target);
    if (!at) return;
    const next = at.line + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0 || next >= lines.length) return;
    e.preventDefault();
    focusAt(next, at.button);
  };
  return (
    <section className="col" aria-labelledby="cart-title">
      <h2 id="cart-title" ref={heading} tabIndex={-1}>
        Your cart
      </h2>
      {lines.length === 0 ? (
        <p className="empty-note">Your cart is empty. Add products with the green buttons, or ask the store assistant.</p>
      ) : (
        // Arrow keys on the focused buttons inside; the list itself is not a control.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <ul className="cart-lines" ref={list} aria-label="Cart lines. Up and down arrows move between lines." onKeyDown={onKey} onFocus={(e) => (lastFocus.current = position(e.target))}>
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
        <span>Tax ({TAX_PERCENT}%)</span>
        <span>{formatDollars(cart?.taxCents ?? 0)}</span>
        <span className="big">Total</span>
        <span className="big">{formatDollars(cart?.withTaxCents ?? 0)}</span>
      </div>
      <div className="cart-actions">
        <button type="button" onClick={() => session.readCartAloud()}>
          <span aria-hidden="true">🔊 </span>Read my cart aloud
        </button>
      </div>
      <button ref={checkout} type="button" className="checkout-btn" onClick={() => session.openCheckout()} disabled={lines.length === 0}>
        Go to checkout<span aria-hidden="true"> →</span>
      </button>
    </section>
  );
}
