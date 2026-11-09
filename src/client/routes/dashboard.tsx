// Dashboard (PRD01 D92, phase 2 Addendum A item 18): the neighborhood rooms, the shopper's orders and
// allergies, and New order (the store). The page after sign-in. Plain sections with headings; the only
// live region is the StatusAnnouncer; every state is said in words.
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ALLERGENS, type Allergen } from "../../shared/catalog";
import { torontoTime } from "../../shared/orders";
import { minutesLeftText, ROOM_MAX_PEOPLE, type RoomView } from "../../shared/rooms";
import { api } from "../api";
import { DashboardModel, type DashboardSnapshot } from "../dashboard/dashboard-model";
import { OrderSummary } from "../orders/OrderSummary";
import { StatusAnnouncer } from "../status/StatusAnnouncer";
import { usePageHeading } from "../use-page-heading";

export const Route = createFileRoute("/dashboard")({
  beforeLoad: async () => {
    const session = await api.session();
    if (!session.ok) throw redirect({ to: "/login" });
    return { username: session.username };
  },
  component: DashboardPage,
});

function DashboardPage() {
  const { username } = Route.useRouteContext();
  const [model] = useState(() => new DashboardModel());
  useEffect(() => {
    model.open();
    return () => model.dispose();
  }, [model]);
  const snap = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const navigate = useNavigate();
  const heading = usePageHeading();

  const signOut = async () => {
    model.dispose();
    await api.logout();
    await navigate({ to: "/login" });
  };

  return (
    <>
      <StatusAnnouncer announcer={model.announcer} />
      <h1 ref={heading} tabIndex={-1}>
        Your Virtual Mart dashboard
      </h1>
      <p className="store-header">
        <span>Signed in as {username}.</span>
        <button type="button" className="secondary" onClick={() => void signOut()}>
          Sign out
        </button>
      </p>
      <p>
        {/* "/" sends the shopper through the microphone check first when this tab has not passed it. */}
        <button type="button" onClick={() => void navigate({ to: "/" })}>
          New order: go to the store
        </button>
      </p>
      {snap.problem && (
        <p className="problem">
          <strong>Problem:</strong> {snap.problem}
        </p>
      )}
      {snap.note && <p className="question">{snap.note}</p>}
      <Rooms snap={snap} model={model} />
      <Orders snap={snap} />
      <Allergies key={snap.loaded ? "loaded" : "loading"} snap={snap} model={model} />
    </>
  );
}

function Rooms({ snap, model }: { snap: DashboardSnapshot; model: DashboardModel }) {
  const mine = snap.mine;
  return (
    <section aria-labelledby="rooms-title">
      <h2 id="rooms-title">Neighborhood rooms</h2>
      <p className="hint">
        Neighbors in one room share one $10.00 delivery and talk at that room's block party (hold J in the store). A room's hour starts when the first person enters. When the hour ends, the room's orders go to the store together and the
        delivery fee is split among them. A room takes at most {ROOM_MAX_PEOPLE} people, and no new people in its last 10 minutes.
      </p>
      {mine && (
        <p className="question">
          You are in <strong>{mine.name}</strong> until {torontoTime(mine.endsAt)} ({minutesLeftText(mine.endsAt, snap.clock)}).{" "}
          {mine.checkedOut ? "You placed your order; your place is held until the hour ends." : "Your place is held until the hour ends, or until you leave."}
        </p>
      )}
      {!snap.loaded && snap.rooms.length === 0 ? (
        <p>Loading the rooms...</p>
      ) : (
        <ul className="checks" aria-label="Rooms">
          {snap.rooms.map((r) => (
            <RoomRow key={r.key} room={r} snap={snap} model={model} />
          ))}
        </ul>
      )}
    </section>
  );
}

function roomText(r: RoomView, clock: number): string {
  if (r.endsAt === null) return "Empty. The clock starts when you enter.";
  const time = `${r.people} of ${ROOM_MAX_PEOPLE} people, ${minutesLeftText(r.endsAt, clock)} (ends at ${torontoTime(r.endsAt)}).`;
  if (r.why === "full") return `Full: ${time} Opens again at ${torontoTime(r.reopensAt ?? r.endsAt)}.`;
  if (r.why === "last_call") return `Closed to new people: ${time} Opens again at ${torontoTime(r.reopensAt ?? r.endsAt)}.`;
  return `Open: ${time}`;
}

function RoomRow({ room, snap, model }: { room: RoomView; snap: DashboardSnapshot; model: DashboardModel }) {
  const mine = snap.mine;
  const here = mine?.key === room.key;
  return (
    <li data-state={here ? "pass" : room.open ? undefined : "fail"}>
      <strong>{room.name}</strong>
      {here ? " (your room)" : ""}: {roomText(room, snap.clock)}{" "}
      {here && !mine?.checkedOut && (
        <button type="button" className="secondary" disabled={snap.busy} onClick={() => void model.leave()}>
          Leave {room.name}
        </button>
      )}
      {!here && room.open && !mine?.checkedOut && (
        <button type="button" disabled={snap.busy} onClick={() => void model.enter(room.key)}>
          {mine ? `Move to ${room.name}` : `Enter ${room.name}`}
        </button>
      )}
    </li>
  );
}

function Orders({ snap }: { snap: DashboardSnapshot }) {
  return (
    <section aria-labelledby="orders-title">
      <h2 id="orders-title">Your orders (last 30 days)</h2>
      {!snap.loaded ? (
        <p>Loading your orders...</p>
      ) : snap.orders.length === 0 ? (
        <p>No orders yet.</p>
      ) : (
        <ul className="checks" aria-label="Your orders">
          {snap.orders.map((o) => (
            <li key={o.id}>
              <h3>Order {o.id}</h3>
              <OrderSummary order={o} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Checkboxes start from the saved list; Save sends the whole list. Remounted once the profile has loaded. */
function Allergies({ snap, model }: { snap: DashboardSnapshot; model: DashboardModel }) {
  const [chosen, setChosen] = useState<Set<Allergen>>(() => new Set(snap.allergies ?? []));
  const toggle = (a: Allergen) => {
    const next = new Set(chosen);
    if (next.has(a)) next.delete(a);
    else next.add(a);
    setChosen(next);
  };
  return (
    <section aria-labelledby="allergies-title">
      <h2 id="allergies-title">Your food allergies</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void model.saveAllergies(ALLERGENS.filter((a) => chosen.has(a)));
        }}
      >
        <fieldset>
          <legend>{snap.allergies === null ? "You have not told the store yet. Check every allergy you have, or none." : "The store warns you about products with these. Check or uncheck, then save."}</legend>
          {ALLERGENS.map((a) => (
            <p key={a}>
              <label>
                <input type="checkbox" className="checkbox" checked={chosen.has(a)} onChange={() => toggle(a)} /> {a}
              </label>
            </p>
          ))}
        </fieldset>
        <p>
          <button type="submit" disabled={snap.busy || !snap.loaded}>
            {chosen.size === 0 ? "Save: I have no food allergies" : `Save my ${chosen.size} allerg${chosen.size === 1 ? "y" : "ies"}`}
          </button>
        </p>
      </form>
    </section>
  );
}
