// Dashboard: unified Public & Private neighborhood rooms (Toronto and San Francisco),
// orders, allergies, and New order (the store). Same 1920x1080 Stage as the store.
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ALLERGENS, type Allergen } from "../../shared/catalog";
import { cityTime } from "../../shared/orders";
import {
  areasForCity,
  CITIES,
  cityInfo,
  isCityId,
  isInvitedOnlyRoom,
  minutesLeftText,
  ROOM_MAX_PEOPLE,
  type CityId,
  type RoomOverviewItem,
  type RoomView,
} from "../../shared/rooms";
import { api } from "../api";
import { DashboardModel, type DashboardSnapshot } from "../dashboard/dashboard-model";
import { RadiusMap } from "../dashboard/RadiusMap";
import { OrderSummary } from "../orders/OrderSummary";
import { StatusAnnouncer } from "../status/StatusAnnouncer";
import { Stage } from "../store/stage";
import { ThemeToggle } from "../ThemeToggle";
import { usePageHeading } from "../use-page-heading";

const CITY_STORAGE_KEY = "vm_city";

function loadSavedCity(): CityId {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CITY_STORAGE_KEY) : null;
    if (raw && isCityId(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return "toronto";
}

function saveCity(city: CityId): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(CITY_STORAGE_KEY, city);
  } catch {
    // ignore
  }
}

export const Route = createFileRoute("/dashboard")({
  validateSearch: (s: Record<string, unknown>): { focus?: "rooms" } => (s.focus === "rooms" ? { focus: "rooms" } : {}),
  beforeLoad: async () => {
    const session = await api.session();
    if (!session.ok) throw redirect({ to: "/login" });
    return { username: session.username };
  },
  component: DashboardPage,
});

function DashboardPage() {
  const { username } = Route.useRouteContext();
  const { focus } = Route.useSearch();
  const [model] = useState(() => new DashboardModel());
  useEffect(() => {
    model.open();
    return () => model.dispose();
  }, [model]);
  const snap = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const navigate = useNavigate();
  const heading = usePageHeading("Dashboard - Virtual Mart");
  const roomsHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focus === "rooms") {
      roomsHeadingRef.current?.focus();
    }
  }, [focus]);

  const signOut = async () => {
    model.dispose();
    await api.logout();
    await navigate({ to: "/login" });
  };

  return (
    <>
      <StatusAnnouncer announcer={model.announcer} />
      <Stage variant="dash">
        <header className="dash-top">
          <div className="dash-brand">
            <h1 ref={heading} tabIndex={-1}>
              <span aria-hidden="true">🏡 </span>Your Virtual Mart dashboard
            </h1>
            <p>
              Welcome, {username}. Choose a room to share a delivery with neighbors, then start a new order.{" "}
              <Link to="/setup" search={{ next: "dashboard" }} className="test-mic-link">
                Test microphone
              </Link>
            </p>
          </div>
          <div className="dash-msg">
            {snap.problem && (
              <p className="problem-box">
                <strong>Problem:</strong> {snap.problem}
              </p>
            )}
            {!snap.problem && snap.note && (
              <p className="question-box">
                <span aria-hidden="true">✓ </span>
                {snap.note}
              </p>
            )}
          </div>
          <div className="dash-top-actions">
            <ThemeToggle announcer={model.announcer} />
            {/* "/" sends the shopper through the microphone check only if needed (Option 1B). */}
            <button type="button" className="new-order-btn" onClick={() => void navigate({ to: "/" })}>
              <span aria-hidden="true">🛒 </span>New order: go to the store<span aria-hidden="true"> →</span>
            </button>
            <div className="account-controls">
              <span className="signed-in-as">
                Signed in as <strong>{username}</strong>
              </span>
              <button type="button" className="signout-btn" onClick={() => void signOut()}>
                Sign out
              </button>
            </div>
          </div>
        </header>
        <Rooms snap={snap} model={model} username={username} roomsHeadingRef={roomsHeadingRef} />
        <Orders snap={snap} />
        <Allergies key={snap.loaded ? "loaded" : "loading"} snap={snap} model={model} />
        <footer className="stage-footer">
          {/* Attribution required by Open Government Licence - Canada and US Census Gazetteer (Requirement 3.1). */}
          <span>
            Data: Statistics Canada (2021 Census FSA boundary file) and Health Canada (Canadian Nutrient File 2015) under the{" "}
            <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence - Canada</a>; US Census Bureau (2024 ZCTA Gazetteer, public domain). Brands and prices are fictional. Times show ET for Toronto and PT for San Francisco.
          </span>
        </footer>
      </Stage>
    </>
  );
}

function Rooms({
  snap,
  model,
  username,
  roomsHeadingRef,
}: {
  snap: DashboardSnapshot;
  model: DashboardModel;
  username: string;
  roomsHeadingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const mine = snap.mine;
  const [city, setCity] = useState<CityId>(loadSavedCity);
  const [creating, setCreating] = useState(false);
  const [roomKind, setRoomKind] = useState<"public" | "private">("public");
  const cityAreas = areasForCity(city);
  const [areaCode, setAreaCode] = useState(() => areasForCity(loadSavedCity())[0]?.code ?? "M5V");
  const [roomName, setRoomName] = useState("");
  const [invitees, setInvitees] = useState("");
  const openBtnRef = useRef<HTMLButtonElement>(null);
  const areaRef = useRef<HTMLSelectElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const inviteesRef = useRef<HTMLInputElement>(null);

  const selectCity = (next: CityId) => {
    setCity(next);
    saveCity(next);
    const first = areasForCity(next)[0]?.code;
    if (first) setAreaCode(first);
  };

  const selectedArea = cityAreas.find((a) => a.code === areaCode) ?? cityAreas[0];

  const openForm = () => {
    setCreating(true);
    queueMicrotask(() => areaRef.current?.focus());
  };

  const closeForm = () => {
    setCreating(false);
    queueMicrotask(() => openBtnRef.current?.focus());
  };

  const submitStartRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenCode = selectedArea?.code ?? areaCode;
    if (roomKind === "public") {
      const res = await model.createPublicRoom(chosenCode);
      if (!res.ok) {
        if (res.field === "existing" && res.existingRoomId) {
          setCreating(false);
          queueMicrotask(() => {
            const card = document.querySelector<HTMLElement>(`[data-room-key="${res.existingRoomId}"]`);
            if (card) card.focus();
            else openBtnRef.current?.focus();
          });
        } else {
          areaRef.current?.focus();
        }
        return;
      }
      closeForm();
      return;
    }

    const list = invitees
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const res = await model.createPrivateRoom({ name: roomName, areaCode: chosenCode, invitees: list });
    if (!res.ok) {
      if (res.field === "name") nameRef.current?.focus();
      else if (res.field === "areaCode") areaRef.current?.focus();
      else if (res.field === "invitees") inviteesRef.current?.focus();
      else if (res.field === "existing" && res.existingRoomId) {
        setCreating(false);
        queueMicrotask(() => {
          const card = document.querySelector<HTMLElement>(`[data-room-key="${res.existingRoomId}"]`);
          if (card) card.focus();
          else openBtnRef.current?.focus();
        });
      } else nameRef.current?.focus();
      return;
    }
    setRoomName("");
    setInvitees("");
    closeForm();
  };

  const visibleRooms = snap.rooms.filter((r) => isInvitedOnlyRoom(r) || r.area.city === city);
  const currentCityInfo = cityInfo(city);

  return (
    <section className="col" aria-labelledby="rooms-title">
      <h2 id="rooms-title" ref={roomsHeadingRef} tabIndex={-1}>
        Neighborhood rooms
      </h2>
      <p className="hearing">
        Pick Toronto or San Francisco to join an open room or start a new one. Neighbors share one $10.00 delivery and talk at the block party (hold J in the store). Up to {ROOM_MAX_PEOPLE} people per room; 1 hour each; no new people in the last 10 minutes.
      </p>
      <fieldset className="city-tabs">
        <legend className="visually-hidden">Choose a city</legend>
        {CITIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={city === c.id ? "city-btn active" : "city-btn"}
            aria-pressed={city === c.id}
            onClick={() => selectCity(c.id)}
          >
            {c.name} ({c.region})
          </button>
        ))}
      </fieldset>
      {mine && (
        <p className="question-box">
          You are in <strong>{mine.name}</strong> until {cityTime(mine.endsAt, mine.area.city)} ({minutesLeftText(mine.endsAt, snap.clock)}). {mine.checkedOut ? "You placed your order; your place is held until the hour ends." : "Your place is held until the hour ends, or until you leave."}
        </p>
      )}
      {!snap.loaded && snap.rooms.length === 0 ? (
        <p className="empty-note">Loading rooms...</p>
      ) : visibleRooms.length === 0 ? (
        <p className="empty-note">
          No rooms are open in {currentCityInfo.name} right now. Choose Start a room below so neighbors nearby can join and share the $10.00 delivery.
        </p>
      ) : (
        // The list scrolls inside the fixed-size Stage, so keyboard users can scroll with arrow keys.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <ul className="room-grid scrollable" aria-label={`Rooms in ${currentCityInfo.name}. Use the arrow keys to scroll.`} tabIndex={0}>
          {visibleRooms.map((r) => (
            <RoomCardItem key={r.key} room={r} snap={snap} model={model} username={username} />
          ))}
        </ul>
      )}
      <div className="private-create-box">
        {!creating ? (
          <button
            ref={openBtnRef}
            type="button"
            className="room-btn gold-btn"
            disabled={snap.busy}
            onClick={openForm}
          >
            Start a room
          </button>
        ) : (
          <form className="private-form" onSubmit={(e) => void submitStartRoom(e)}>
            <label className="full-span">
              {currentCityInfo.name} neighborhood ({city === "toronto" ? "postal code" : "ZIP code"})
              <select
                ref={areaRef}
                value={selectedArea?.code ?? areaCode}
                onChange={(e) => setAreaCode(e.target.value)}
              >
                {cityAreas.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="full-span room-type-fieldset">
              <legend>Who can join this room?</legend>
              <div className="room-type-radios">
                <label className="choice">
                  <input
                    type="radio"
                    name="room-kind"
                    value="public"
                    checked={roomKind === "public"}
                    onChange={() => setRoomKind("public")}
                  />
                  <span>
                    <strong>Public</strong> — anyone nearby (within 10 km) can join. Room name: <strong>{selectedArea?.name}</strong>.
                  </span>
                </label>
                <label className="choice">
                  <input
                    type="radio"
                    name="room-kind"
                    value="private"
                    checked={roomKind === "private"}
                    onChange={() => setRoomKind("private")}
                  />
                  <span>
                    <strong>Private (invite only)</strong> — only people you invite by username can join.
                  </span>
                </label>
              </div>
            </fieldset>
            {roomKind === "private" && (
              <>
                <label>
                  Room name
                  <input
                    ref={nameRef}
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="Sunny Group"
                  />
                </label>
                <label>
                  Usernames to invite (up to 4, comma separated)
                  <input
                    ref={inviteesRef}
                    type="text"
                    value={invitees}
                    onChange={(e) => setInvitees(e.target.value)}
                    placeholder="margaret1, robert12"
                  />
                </label>
              </>
            )}
            <div className="private-form-actions">
              <button type="submit" className="room-btn gold-btn" disabled={snap.busy}>
                {roomKind === "public" ? "Start public room" : "Start private room"}
              </button>
              <button type="button" className="room-btn" disabled={snap.busy} onClick={closeForm}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

function RoomCardItem({
  room,
  snap,
  model,
  username,
}: {
  room: RoomOverviewItem;
  snap: DashboardSnapshot;
  model: DashboardModel;
  username: string;
}) {
  if (isInvitedOnlyRoom(room)) {
    return (
      <li className="room-card">
        <h3>Private room</h3>
        <p>
          <span className="chip closed">Invite only</span>
        </p>
        <p className="hearing">Invite only, created by {room.creator}</p>
      </li>
    );
  }
  return <RoomCard room={room} snap={snap} model={model} username={username} />;
}

/** The room's state as a word and a chip shape: Your room, Open, Full, Closed to new people. */
function roomState(r: RoomView, here: boolean): { label: string; chip: string } {
  if (here) return { label: "Your room", chip: "chip mine" };
  if (r.why === "full") return { label: "Full", chip: "chip closed" };
  if (r.why === "last_call") return { label: "Closed to new people", chip: "chip closed" };
  return { label: "Open", chip: "chip open" };
}

function RoomCard({
  room,
  snap,
  model,
  username,
}: {
  room: RoomView;
  snap: DashboardSnapshot;
  model: DashboardModel;
  username: string;
}) {
  const mine = snap.mine;
  const here = mine?.key === room.key;
  const state = roomState(room, here);
  const people = room.endsAt === null ? 0 : room.people;
  const priv = room.privateRoom;
  const isCreator = priv?.creator === username;
  const [inviteUser, setInviteUser] = useState("");

  const onAddUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priv) return;
    const ok = await model.allowUsername(priv.id, inviteUser);
    if (ok) setInviteUser("");
  };

  return (
    <li className={here ? "room-card mine" : "room-card"} data-room-key={room.key} tabIndex={-1}>
      <div className="private-card-top">
        <div>
          <h3>{room.name}</h3>
          <p className="room-chips">
            <span className={state.chip}>{state.label}</span>
            <span className="chip kind">{priv ? "Private" : "Public"}</span>
          </p>
          <p className="private-meta">
            {priv ? `Private room by ${priv.creator} · ` : ""}
            Area {room.area.code} (10 km)
          </p>
        </div>
        <RadiusMap area={room.area} />
      </div>
      {room.endsAt !== null && (
        <p className="room-clock">
          {minutesLeftText(room.endsAt, snap.clock)}
          <span className="sub">Ends at {cityTime(room.endsAt, room.area.city)}</span>
        </p>
      )}
      <p className="seats-row">
        <span className="seats" aria-hidden="true">
          {Array.from({ length: ROOM_MAX_PEOPLE }, (_, i) => (
            <span key={i} className={i < people ? "seat taken" : "seat"} />
          ))}
        </span>
        {people} of {ROOM_MAX_PEOPLE} people
      </p>
      {!room.open && !here && room.reopensAt && (
        <p className="hearing">Ends at {cityTime(room.reopensAt, room.area.city)}.</p>
      )}
      {priv && isCreator && (
        <form className="allow-form" onSubmit={(e) => void onAddUsername(e)}>
          <label>
            Add a username
            <input
              type="text"
              value={inviteUser}
              onChange={(e) => setInviteUser(e.target.value)}
              placeholder="margaret1"
            />
          </label>
          <button type="submit" disabled={snap.busy}>
            Invite
          </button>
        </form>
      )}
      {here && !mine?.checkedOut && (
        <button type="button" className="room-btn" disabled={snap.busy} onClick={() => void model.leave()}>
          Leave {room.name}
        </button>
      )}
      {!here && room.open && !mine?.checkedOut && (
        <button type="button" className="room-btn gold-btn" disabled={snap.busy} onClick={() => void model.enter(room.key)}>
          {mine ? `Move to ${room.name}` : `Enter ${room.name}`}
        </button>
      )}
    </li>
  );
}

function Orders({ snap }: { snap: DashboardSnapshot }) {
  return (
    <section className="col" aria-labelledby="orders-title">
      <h2 id="orders-title">Your orders</h2>
      <p className="hearing">The last 30 days, newest first.</p>
      {!snap.loaded ? (
        <p className="empty-note">Loading your orders...</p>
      ) : snap.orders.length === 0 ? (
        <p className="empty-note">No orders yet. Choose New order to start shopping.</p>
      ) : (
        // The list scrolls inside the fixed-size Stage, so keyboard users must be able to focus it to
        // scroll with the arrow keys (WCAG 2.1.1; axe scrollable-region-focusable).
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <ul className="order-list" aria-label="Your orders. Use the arrow keys to scroll." tabIndex={0}>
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
    <section className="col" aria-labelledby="allergies-title">
      <h2 id="allergies-title">Your food allergies</h2>
      <form
        className="allergy-form"
        onSubmit={(e) => {
          e.preventDefault();
          void model.saveAllergies(ALLERGENS.filter((a) => chosen.has(a)));
        }}
      >
        <fieldset>
          <legend>{snap.allergies === null ? "Not told yet. Check every allergy you have, then save." : "The store assistant warns you about these. Check or uncheck, then save."}</legend>
          <div className="allergy-grid">
            {ALLERGENS.map((a) => (
              <label key={a} className="allergy-chip">
                <input type="checkbox" checked={chosen.has(a)} onChange={() => toggle(a)} />
                <span>{a}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="checkout-btn" disabled={snap.busy || !snap.loaded}>
          {chosen.size === 0 ? "Save: I have no food allergies" : `Save my ${chosen.size} allerg${chosen.size === 1 ? "y" : "ies"}`}
        </button>
        <p className="hearing">You can also tell the store assistant, for example: I'm allergic to milk.</p>
      </form>
    </section>
  );
}
