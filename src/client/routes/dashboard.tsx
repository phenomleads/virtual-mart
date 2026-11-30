// Dashboard: Case B delivery address + closest postal/ZIP hub suggestion, Public rooms | Private rooms tabs,
// Option 1B closest-first hub cards, + Create private room card, orders, allergies, and New order (the store).
// Designed for full keyboard and OS screen-reader navigation (macOS VoiceOver and Windows NVDA/JAWS/Narrator).
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { ALLERGENS, type Allergen } from "../../shared/catalog";
import { distanceKm } from "../../shared/geo";
import { cityTime } from "../../shared/orders";
import {
  areasForCity,
  CITIES,
  cityInfo,
  curatedRoomArea,
  isCityId,
  isInvitedOnlyRoom,
  minutesLeftText,
  PUBLIC_ROOM_OVERLAP_KM,
  ROOM_MAX_PEOPLE,
  SAMPLE_DELIVERY_ADDRESSES,
  type CityId,
  type CuratedArea,
  type DeliveryAddress,
  type HubOption,
  type MyRoom,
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
type RoomTab = "public" | "private";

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

function describeOpenRooms(city: CityId, rooms: RoomOverviewItem[]): string {
  const info = cityInfo(city);
  const open = rooms.filter((r): r is RoomView => !isInvitedOnlyRoom(r) && r.kind === "public" && r.area.city === city);
  if (open.length === 0) {
    return `All ${areasForCity(city).length} ${info.name} hubs are ready to start.`;
  }
  const names = open.map((r) => r.name).join(", ");
  return `${open.length} active ${open.length === 1 ? "room" : "rooms"} in ${info.name}: ${names}.`;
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
  const streetInputRef = useRef<HTMLInputElement>(null);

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

  const onShopClick = () => {
    if (!snap.address) {
      model.announcer.say("Save your delivery address in Step 2 first before going to the store.");
      streetInputRef.current?.focus();
      return;
    }
    void navigate({ to: "/" });
  };

  return (
    <>
      <StatusAnnouncer announcer={model.announcer} />
      <Stage variant="dash">
        <a
          href="#rooms-title"
          className="skip-link"
          onClick={(e) => {
            e.preventDefault();
            roomsHeadingRef.current?.focus();
          }}
        >
          Skip to neighborhood rooms
        </a>
        <header className="dash-top">
          <div className="dash-brand">
            <h1 ref={heading} tabIndex={-1} aria-describedby="dash-welcome">
              <span aria-hidden="true">🏡 </span>Your Virtual Mart dashboard
            </h1>
            <p id="dash-welcome">
              Welcome, {username}. Available only in Toronto (Ontario) and San Francisco (California).{" "}
              <Link to="/setup" search={{ next: "dashboard" }} className="test-mic-link">
                Test microphone
              </Link>
            </p>
          </div>
          <div className="dash-msg">
            {snap.problem && (
              <p id="dash-problem" className="problem-box">
                <strong>Problem:</strong> {snap.problem}
              </p>
            )}
            {!snap.problem && snap.note && (
              <p id="dash-note" className="question-box">
                <span aria-hidden="true">✓ </span>
                {snap.note}
              </p>
            )}
          </div>
          <div className="dash-top-actions">
            <ThemeToggle announcer={model.announcer} speak={false} />
            <button
              type="button"
              className={snap.address ? "new-order-btn" : "new-order-btn locked"}
              onClick={onShopClick}
            >
              {snap.address ? (
                <>
                  <span aria-hidden="true">🛒 </span>New order: go to the store<span aria-hidden="true"> →</span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">🔒 </span>Save address first to shop
                </>
              )}
            </button>
            <div className="account-controls">
              <span className="signed-in-as">
                Signed in as <strong>{username}</strong>
              </span>
              <button
                type="button"
                className="signout-btn"
                aria-label={`Sign out of ${username}`}
                onClick={() => void signOut()}
              >
                Sign out
              </button>
            </div>
          </div>
        </header>
        <Rooms
          snap={snap}
          model={model}
          username={username}
          roomsHeadingRef={roomsHeadingRef}
          streetInputRef={streetInputRef}
        />
        <Orders snap={snap} />
        <Allergies key={snap.loaded ? "loaded" : "loading"} snap={snap} model={model} />
        <footer className="stage-footer">
          {/* Attribution required by Open Government Licence - Canada and US Census Gazetteer (Requirement 3.1). */}
          <span>
            Data: Statistics Canada (2021 Census FSA boundary file) and Health Canada (Canadian Nutrient File 2015) under the{" "}
            <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence - Canada</a>; US Census Bureau (2024 ZCTA Gazetteer, public domain). Demo store: use any example street address (never shown to neighbors).
          </span>
        </footer>
      </Stage>
    </>
  );
}

function sortCityHubs(
  cityAreas: readonly CuratedArea[],
  savedForCity: DeliveryAddress | null,
  mine: MyRoom | null,
  hubOptions: HubOption[] | undefined,
): CuratedArea[] {
  const distByCode = new Map<string, number>();
  if (hubOptions) {
    for (const h of hubOptions) distByCode.set(h.code, h.distanceKm);
  } else if (savedForCity) {
    const savedArea = cityAreas.find((a) => a.code === savedForCity.hubCode);
    if (savedArea) {
      for (const a of cityAreas) {
        distByCode.set(
          a.code,
          a.code === savedArea.code ? 0 : Math.round(distanceKm({ lat: savedArea.lat, lon: savedArea.lng }, { lat: a.lat, lon: a.lng }) * 10) / 10,
        );
      }
    }
  }

  const minePublicCode = mine?.kind === "public" && cityAreas.some((a) => a.code === mine.area.code) ? mine.area.code : null;
  const savedHubCode = savedForCity?.hubCode ?? null;

  return cityAreas.toSorted((a, b) => {
    if (minePublicCode) {
      if (a.code === minePublicCode && b.code !== minePublicCode) return -1;
      if (b.code === minePublicCode && a.code !== minePublicCode) return 1;
    }
    if (savedHubCode) {
      if (a.code === savedHubCode && b.code !== savedHubCode) return -1;
      if (b.code === savedHubCode && a.code !== savedHubCode) return 1;
    }
    const da = distByCode.get(a.code);
    const db = distByCode.get(b.code);
    if (da !== undefined && db !== undefined && da !== db) return da - db;
    return 0;
  });
}

function Rooms({
  snap,
  model,
  username,
  roomsHeadingRef,
  streetInputRef,
}: {
  snap: DashboardSnapshot;
  model: DashboardModel;
  username: string;
  roomsHeadingRef: React.RefObject<HTMLHeadingElement | null>;
  streetInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const mine = snap.mine;
  const [pickedCity, setPickedCity] = useState<CityId | null>(null);
  const city: CityId = pickedCity ?? snap.address?.city ?? loadSavedCity();
  const [editingCity, setEditingCity] = useState<CityId | null>(null);
  const [pickedTab, setPickedTab] = useState<RoomTab | null>(null);
  const [creatingPrivate, setCreatingPrivate] = useState(false);

  const editAddressBtnRef = useRef<HTMLButtonElement>(null);
  const cityBtnRefs = useRef<Partial<Record<CityId, HTMLButtonElement | null>>>({});
  const tabRefs = useRef<Record<RoomTab, HTMLButtonElement | null>>({ public: null, private: null });
  const announcedLoad = useRef(false);

  const savedForCity = snap.address?.city === city ? snap.address : null;
  const addressSavedForCity = savedForCity !== null;
  const editingAddress = editingCity === city;
  const showAddressEditor = !snap.loaded ? false : !addressSavedForCity || editingAddress;

  // Edge Case 1 & 3: tabs unlock once an address is saved for `city` (and stay unlocked while editing street text).
  // Reloading while inside a private room defaults to the Private rooms tab.
  const defaultTab: RoomTab = mine?.kind === "private" && mine.area.city === city ? "private" : "public";
  const activeTab: RoomTab = !addressSavedForCity ? "public" : (pickedTab ?? defaultTab);

  // Sync saved city to localStorage and announce initial orientation once rooms and profile finish loading.
  useEffect(() => {
    if (!snap.loaded || announcedLoad.current) return;
    announcedLoad.current = true;
    if (snap.address) saveCity(snap.address.city);
    if (!snap.address) {
      model.announcer.say(
        `Dashboard ready. Virtual Mart is available only in Toronto and San Francisco. A sample ${cityInfo(city).name} delivery address is pre-filled in Step 2 — press Tab to review and save it before shopping.`,
      );
      return;
    }
    if (snap.mine) {
      model.announcer.say(
        `Dashboard ready. Delivering to ${snap.address.street}, hub ${snap.address.hubName}. You are in ${snap.mine.name}, ${minutesLeftText(snap.mine.endsAt, snap.clock)}.`,
      );
      return;
    }
    model.announcer.say(
      `Dashboard ready. Delivering to ${snap.address.street}, hub ${snap.address.hubName}. ${describeOpenRooms(snap.address.city, snap.rooms)}`,
    );
  }, [snap.loaded, snap.address, snap.mine, snap.rooms, snap.clock, city, model.announcer]);

  const selectCity = (next: CityId) => {
    setPickedCity(next);
    saveCity(next);
    setCreatingPrivate(false);
    if (snap.address?.city === next) {
      setEditingCity(null);
      model.announcer.say(`${cityInfo(next).name} selected. Using your saved address at ${snap.address.street}, hub ${snap.address.hubName}.`);
    } else {
      const sample = SAMPLE_DELIVERY_ADDRESSES[next];
      setEditingCity(next);
      setPickedTab("public");
      if (!snap.hubOptions[next]) void model.suggestHub(next, sample.postalCode, true);
      model.announcer.say(
        `${cityInfo(next).name} selected. Sample ${cityInfo(next).name} address pre-filled in Step 2. Save your ${cityInfo(next).name} address to unlock ${cityInfo(next).name} rooms.`,
      );
    }
  };

  const onCityKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let targetIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") targetIdx = (idx + 1) % CITIES.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") targetIdx = (idx - 1 + CITIES.length) % CITIES.length;
    else if (e.key === "Home") targetIdx = 0;
    else if (e.key === "End") targetIdx = CITIES.length - 1;
    if (targetIdx === null) return;
    e.preventDefault();
    const targetCity = CITIES[targetIdx];
    if (targetCity) cityBtnRefs.current[targetCity.id]?.focus();
  };

  const selectTab = (next: RoomTab) => {
    if (!addressSavedForCity) return;
    setPickedTab(next);
    setCreatingPrivate(false);
    if (next === "public") {
      model.announcer.say(`Public rooms tab selected. Showing ${cityInfo(city).name} hubs sorted closest to your address.`);
    } else {
      model.announcer.say(`Private rooms tab selected. Showing your invited private rooms and the Create private room card.`);
    }
  };

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!addressSavedForCity) return;
    let next: RoomTab | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "ArrowUp") {
      next = activeTab === "public" ? "private" : "public";
    } else if (e.key === "Home") {
      next = "public";
    } else if (e.key === "End") {
      next = "private";
    }
    if (!next) return;
    e.preventDefault();
    selectTab(next);
    tabRefs.current[next]?.focus();
  };

  const openAddressEditor = () => {
    setEditingCity(city);
    model.announcer.say("Delivery address editor opened.");
    queueMicrotask(() => streetInputRef.current?.focus());
  };

  const cancelAddressEditor = () => {
    setEditingCity(null);
    model.announcer.say("Delivery address edit cancelled.");
    queueMicrotask(() => editAddressBtnRef.current?.focus());
  };

  const cityAreas = areasForCity(city);
  const fullRooms = snap.rooms.filter((r): r is RoomView => !isInvitedOnlyRoom(r));
  const publicRoomsInCity = fullRooms.filter((r) => r.kind === "public" && r.area.city === city);
  const privateRoomsInCity = fullRooms
    .filter((r) => r.kind === "private" && r.area.city === city)
    .toSorted((a, b) => {
      if (mine?.key === a.key) return -1;
      if (mine?.key === b.key) return 1;
      if (a.privateRoom?.creator === username && b.privateRoom?.creator !== username) return -1;
      if (b.privateRoom?.creator === username && a.privateRoom?.creator !== username) return 1;
      return 0;
    });

  const sortedHubs = sortCityHubs(cityAreas, savedForCity, mine, snap.hubOptions[city]);
  const ownedPrivateRoom = privateRoomsInCity.find((r) => r.privateRoom?.creator === username) ?? null;
  const currentCityInfo = cityInfo(city);
  const formKey = savedForCity ? `${city}:${savedForCity.savedAt}` : `sample:${city}`;

  const publicTabSuffix = !addressSavedForCity
    ? " (save address first)"
    : mine?.kind === "public" && mine.area.city === city
      ? ` (${cityAreas.length} · Your room)`
      : ` (${cityAreas.length})`;
  const privateTabSuffix = !addressSavedForCity
    ? " (save address first)"
    : mine?.kind === "private" && mine.area.city === city
      ? ` (${privateRoomsInCity.length} · Your room)`
      : ` (${privateRoomsInCity.length})`;

  return (
    <section className="col" aria-labelledby="rooms-title">
      <h2 id="rooms-title" ref={roomsHeadingRef} tabIndex={-1} aria-describedby="rooms-intro">
        Neighborhood rooms
      </h2>
      <p id="rooms-intro" className="hearing">
        Available only in Toronto and San Francisco. Rooms share one $10.00 delivery (hold J in the store to talk).
      </p>
      <fieldset className="city-tabs">
        <legend>Step 1: Choose region (Toronto or San Francisco only)</legend>
        <p id="city-hint" className="visually-hidden">
          Use Tab, Shift Tab, or Left and Right arrow keys to move between Toronto and San Francisco, then press Enter or Space to select.
        </p>
        <div className="city-btn-row">
          {CITIES.map((c, idx) => (
            <button
              key={c.id}
              ref={(el) => {
                cityBtnRefs.current[c.id] = el;
              }}
              type="button"
              className={city === c.id ? "city-btn active" : "city-btn"}
              aria-pressed={city === c.id}
              aria-describedby="city-hint"
              onClick={() => selectCity(c.id)}
              onKeyDown={(e) => onCityKeyDown(e, idx)}
            >
              {c.name} ({c.region})
            </button>
          ))}
        </div>
      </fieldset>

      {/* Scrollable inside the fixed-size Stage, so keyboard users can focus and scroll with Arrow keys (WCAG 2.1.1). */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <section tabIndex={0} aria-label="Delivery address and neighborhood rooms" className="rooms-scroll">
        {!snap.loaded ? (
          <p className="empty-note">Loading your delivery profile and rooms...</p>
        ) : showAddressEditor ? (
          <AddressEditorForm
            key={formKey}
            city={city}
            snap={snap}
            model={model}
            addressSavedForCity={addressSavedForCity}
            streetInputRef={streetInputRef}
            onSaved={() => {
              setEditingCity(null);
              setPickedTab("public");
            }}
            onCancel={cancelAddressEditor}
          />
        ) : (
          savedForCity && (
            <div className="addr-saved-bar">
              <p id="saved-address-summary">
                <span aria-hidden="true">📍 </span>
                Delivering to <strong>{savedForCity.street}</strong> (<strong>{savedForCity.postalCode}</strong>)
                <br />
                <span className="hub-tag">
                  Block party &amp; delivery hub: {savedForCity.hubName}
                  {savedForCity.distanceKm > 0 ? ` · ${savedForCity.distanceKm.toFixed(1)} km away` : " · your area"}
                </span>
              </p>
              <button
                ref={editAddressBtnRef}
                type="button"
                aria-describedby="saved-address-summary"
                disabled={snap.busy}
                onClick={openAddressEditor}
              >
                Edit address
              </button>
            </div>
          )
        )}

        {mine && (
          <p id="mine-banner" className="question-box">
            You are in <strong>{mine.name}</strong> ({mine.kind === "private" ? "Private room" : "Public room"}) until{" "}
            {cityTime(mine.endsAt, mine.area.city)} ({minutesLeftText(mine.endsAt, snap.clock)}).{" "}
            {mine.checkedOut ? "You placed your order; your place is held until the hour ends." : "Your place is held until the hour ends, or until you leave."}
          </p>
        )}

        {snap.loaded && (
          <>
            <div role="tablist" aria-label={`${currentCityInfo.name} room types`} className="room-type-tabs">
              <button
                id="tab-public-rooms"
                ref={(el) => {
                  tabRefs.current.public = el;
                }}
                role="tab"
                type="button"
                className="room-type-tab"
                aria-selected={activeTab === "public"}
                aria-controls="panel-rooms"
                tabIndex={addressSavedForCity ? (activeTab === "public" ? 0 : -1) : undefined}
                disabled={!addressSavedForCity}
                onClick={() => selectTab("public")}
                onKeyDown={onTabKeyDown}
              >
                Public rooms{publicTabSuffix}
              </button>
              <button
                id="tab-private-rooms"
                ref={(el) => {
                  tabRefs.current.private = el;
                }}
                role="tab"
                type="button"
                className="room-type-tab"
                aria-selected={activeTab === "private"}
                aria-controls="panel-rooms"
                tabIndex={addressSavedForCity ? (activeTab === "private" ? 0 : -1) : undefined}
                disabled={!addressSavedForCity}
                onClick={() => selectTab("private")}
                onKeyDown={onTabKeyDown}
              >
                Private rooms{privateTabSuffix}
              </button>
            </div>

            <div
              id="panel-rooms"
              role="tabpanel"
              aria-labelledby={activeTab === "public" ? "tab-public-rooms" : "tab-private-rooms"}
              className="room-tabpanel"
            >
              {activeTab === "public" ? (
                <>
                  <p id="rooms-status-hint" className="visually-hidden">
                    {describeOpenRooms(city, snap.rooms)}
                  </p>
                  <ul
                    className="room-grid"
                    aria-label={`${currentCityInfo.name} public neighborhood hubs, ${sortedHubs.length} hubs`}
                  >
                    {sortedHubs.map((hub) => {
                      const activeRoom = publicRoomsInCity.find((r) => r.area.code === hub.code) ?? null;
                      return (
                        <PublicHubCard
                          key={hub.code}
                          hub={hub}
                          activeRoom={activeRoom}
                          publicRoomsInCity={publicRoomsInCity}
                          savedForCity={savedForCity}
                          snap={snap}
                          model={model}
                        />
                      );
                    })}
                  </ul>
                </>
              ) : (
                <ul
                  className="room-grid"
                  aria-label={`Your ${currentCityInfo.name} private rooms`}
                >
                  {savedForCity && ownedPrivateRoom === null && (
                    <CreatePrivateRoomCard
                      savedAddress={savedForCity}
                      snap={snap}
                      model={model}
                      creating={creatingPrivate}
                      setCreating={setCreatingPrivate}
                    />
                  )}
                  {privateRoomsInCity.map((room) => (
                    <RoomCard
                      key={room.key}
                      room={room}
                      snap={snap}
                      model={model}
                      username={username}
                      canEnter={addressSavedForCity}
                    />
                  ))}
                  {savedForCity && ownedPrivateRoom !== null && (
                    <li className="room-card create-private-card">
                      <div className="create-private-head">
                        <span className="create-plus-badge" aria-hidden="true">+</span>
                        <div>
                          <h3>Create a private room</h3>
                          <p className="private-meta">Max 1 active private room per person</p>
                        </div>
                      </div>
                      <p className="hearing">
                        You already have <strong>{ownedPrivateRoom.name}</strong> open until{" "}
                        {ownedPrivateRoom.endsAt ? cityTime(ownedPrivateRoom.endsAt, city) : "the end of its hour"}. Use{" "}
                        <strong>Add a username</strong> on that card to invite friends.
                      </p>
                    </li>
                  )}
                </ul>
              )}
            </div>
          </>
        )}
      </section>
    </section>
  );
}

function PublicHubCard({
  hub,
  activeRoom,
  publicRoomsInCity,
  savedForCity,
  snap,
  model,
}: {
  hub: CuratedArea;
  activeRoom: RoomView | null;
  publicRoomsInCity: RoomView[];
  savedForCity: DeliveryAddress | null;
  snap: DashboardSnapshot;
  model: DashboardModel;
}) {
  const mine = snap.mine;
  const isSavedHub = savedForCity?.hubCode === hub.code;
  const savedHubArea = savedForCity ? areasForCity(hub.city).find((a) => a.code === savedForCity.hubCode) : undefined;
  const distFromSavedHub =
    savedHubArea && savedHubArea.code !== hub.code
      ? Math.round(distanceKm({ lat: savedHubArea.lat, lon: savedHubArea.lng }, { lat: hub.lat, lon: hub.lng }) * 10) / 10
      : 0;
  const withinSavedHubCircle = !savedForCity || isSavedHub || distFromSavedHub <= PUBLIC_ROOM_OVERLAP_KM;

  const postalDistOption = snap.hubOptions[hub.city]?.find((h) => h.code === hub.code);

  // If this hub ALREADY has an active 1-hour public room running, render the live active card.
  if (activeRoom) {
    const here = mine?.key === activeRoom.key;
    const state = roomState(activeRoom, here, isSavedHub);
    const people = activeRoom.endsAt === null ? 0 : activeRoom.people;
    const descId = `room-desc-${activeRoom.key}`;
    const canJoinActive = Boolean(savedForCity) && withinSavedHubCircle;

    return (
      <li
        className={here ? "room-card mine" : isSavedHub ? "room-card hub-priority" : "room-card"}
        data-room-key={activeRoom.key}
        tabIndex={-1}
        aria-describedby={descId}
      >
        <span id={descId} className="visually-hidden">
          Public room {activeRoom.name}, {state.label}, {people} of {ROOM_MAX_PEOPLE} people,{" "}
          {activeRoom.endsAt !== null ? `${minutesLeftText(activeRoom.endsAt, snap.clock)}, ends at ${cityTime(activeRoom.endsAt, activeRoom.area.city)}, ` : ""}
          area {hub.code}, 10 kilometer delivery circle.
        </span>
        <div className="private-card-top">
          <div>
            <h3>{activeRoom.name}</h3>
            <p className="room-chips">
              <span className={state.chip}>{state.label}</span>
              <span className="chip kind">Public</span>
            </p>
            <p className="private-meta">
              Area {hub.code} (10 km)
              {savedForCity && !isSavedHub && postalDistOption ? ` · ${postalDistOption.distanceKm.toFixed(1)} km away` : ""}
            </p>
          </div>
          <RadiusMap area={activeRoom.area} />
        </div>
        {activeRoom.endsAt !== null && (
          <p className="room-clock">
            {minutesLeftText(activeRoom.endsAt, snap.clock)}
            <span className="sub">Ends at {cityTime(activeRoom.endsAt, activeRoom.area.city)}</span>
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
        {!activeRoom.open && !here && activeRoom.reopensAt && (
          <p className="hearing">Ends at {cityTime(activeRoom.reopensAt, activeRoom.area.city)}.</p>
        )}
        {here && !mine?.checkedOut && (
          <button type="button" className="room-btn" aria-describedby={descId} disabled={snap.busy} onClick={() => void model.leave()}>
            Leave {activeRoom.name}
          </button>
        )}
        {!here && activeRoom.open && !mine?.checkedOut && canJoinActive && (
          <button type="button" className="room-btn gold-btn" aria-describedby={descId} disabled={snap.busy} onClick={() => void model.enter(activeRoom.key)}>
            {mine ? `Move to ${activeRoom.name}` : `Enter ${activeRoom.name}`}
          </button>
        )}
        {!here && mine?.checkedOut && (
          <p className="hearing">Orders are final until {cityTime(mine.endsAt, mine.area.city)}.</p>
        )}
        {!here && !savedForCity && (
          <p className="hearing">Save your {cityInfo(hub.city).name} delivery address above to enter.</p>
        )}
        {!here && savedForCity && !withinSavedHubCircle && (
          <p className="hearing">Outside 10 km of your hub ({savedForCity.hubCode}).</p>
        )}
      </li>
    );
  }

  // Idle hub (0 of 5 people; 1-hour clock has not started yet).
  // Check Edge Case 2: is an active public room within 10 km of this hub already running?
  const overlapping = publicRoomsInCity
    .map((r) => ({
      room: r,
      distKm: Math.round(distanceKm({ lat: hub.lat, lon: hub.lng }, { lat: r.area.lat, lon: r.area.lng }) * 10) / 10,
    }))
    .filter((x) => x.distKm <= PUBLIC_ROOM_OVERLAP_KM)
    .toSorted((a, b) => a.distKm - b.distKm)[0];

  const area = curatedRoomArea(hub);
  const descId = `hub-desc-${hub.code}`;

  return (
    <li
      className={isSavedHub ? "room-card hub-priority" : "room-card"}
      data-hub-code={hub.code}
      tabIndex={-1}
      aria-describedby={descId}
    >
      <span id={descId} className="visually-hidden">
        Public hub {hub.name}, {isSavedHub ? "your selected delivery hub, " : ""}0 of {ROOM_MAX_PEOPLE} people, 10 kilometer delivery circle.
      </span>
      <div className="private-card-top">
        <div>
          <h3>{hub.name}</h3>
          <p className="room-chips">
            {overlapping ? (
              <span className={overlapping.room.open ? "chip open" : "chip closed"}>
                {overlapping.room.open
                  ? `Covered by ${overlapping.room.area.code}`
                  : `Opens at ${overlapping.room.endsAt ? cityTime(overlapping.room.endsAt, hub.city) : "hour end"}`}
              </span>
            ) : (
              <span className="chip open">{isSavedHub ? "Open · Your hub" : "Open"}</span>
            )}
            <span className="chip kind">Public</span>
          </p>
          <p className="private-meta">
            Area {hub.code} (10 km)
            {savedForCity && !isSavedHub && postalDistOption ? ` · ${postalDistOption.distanceKm.toFixed(1)} km away` : ""}
          </p>
        </div>
        <RadiusMap area={area} />
      </div>

      {overlapping ? (
        <p className="room-ready-clock">
          {overlapping.room.open ? `Nearby ${overlapping.room.area.code} (${overlapping.distKm.toFixed(1)} km)` : `Waiting for ${overlapping.room.area.code}`}
          <span className="sub">
            {overlapping.room.open
              ? `${overlapping.room.name} is open within 10 km`
              : `Nearby ${overlapping.room.area.code} (${overlapping.distKm.toFixed(1)} km) ends at ${overlapping.room.endsAt ? cityTime(overlapping.room.endsAt, hub.city) : "hour end"}`}
          </span>
        </p>
      ) : (
        <p className="room-ready-clock">
          Ready · 60 minutes
          <span className="sub">1-hour clock starts when first neighbor enters</span>
        </p>
      )}

      <p className="seats-row">
        <span className="seats" aria-hidden="true">
          {Array.from({ length: ROOM_MAX_PEOPLE }, (_, i) => (
            <span key={i} className="seat" />
          ))}
        </span>
        0 of {ROOM_MAX_PEOPLE} people
      </p>

      {!savedForCity ? (
        <p className="hearing">Save your {cityInfo(hub.city).name} delivery address above to enter.</p>
      ) : mine?.checkedOut ? (
        <p className="hearing">Orders are final until {cityTime(mine.endsAt, mine.area.city)}.</p>
      ) : isSavedHub ? (
        overlapping ? (
          overlapping.room.open ? (
            mine?.key === overlapping.room.key ? (
              <p className="hearing">You are in nearby {overlapping.room.name}.</p>
            ) : (
              <button
                type="button"
                className="room-btn gold-btn"
                aria-describedby={descId}
                disabled={snap.busy}
                onClick={() => void model.enter(overlapping.room.key)}
              >
                {mine ? `Move to nearby ${overlapping.room.name}` : `Enter nearby ${overlapping.room.name}`}
              </button>
            )
          ) : (
            <p className="hearing">
              Opens at {overlapping.room.endsAt ? cityTime(overlapping.room.endsAt, hub.city) : "hour end"}, or use the Private rooms tab now.
            </p>
          )
        ) : (
          <button
            type="button"
            className="room-btn gold-btn"
            aria-describedby={descId}
            disabled={snap.busy}
            onClick={() => void model.enterOrStartPublicHub(hub.code)}
          >
            {mine ? `Move to ${hub.name}` : `Enter ${hub.name}`}
          </button>
        )
      ) : withinSavedHubCircle ? (
        <p className="hearing">
          Within 10 km of your hub ({savedForCity.hubCode}). Choose Edit address to set {hub.code} as your hub.
        </p>
      ) : (
        <p className="hearing">Outside 10 km of your hub ({savedForCity.hubCode}).</p>
      )}
    </li>
  );
}

function CreatePrivateRoomCard({
  savedAddress,
  snap,
  model,
  creating,
  setCreating,
}: {
  savedAddress: DeliveryAddress;
  snap: DashboardSnapshot;
  model: DashboardModel;
  creating: boolean;
  setCreating: (next: boolean) => void;
}) {
  const [roomName, setRoomName] = useState("");
  const [invitees, setInvitees] = useState("");
  const openBtnRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const inviteesRef = useRef<HTMLInputElement>(null);
  const mine = snap.mine;

  if (mine?.checkedOut) {
    return (
      <li className="room-card create-private-card">
        <div className="create-private-head">
          <span className="create-plus-badge" aria-hidden="true">+</span>
          <div>
            <h3>Create a private room</h3>
            <p className="private-meta">Hub: {savedAddress.hubName}</p>
          </div>
        </div>
        <p className="hearing">
          You already placed an order in <strong>{mine.name}</strong>. You can create a private room after{" "}
          {cityTime(mine.endsAt, mine.area.city)}.
        </p>
      </li>
    );
  }

  const openEditor = () => {
    setCreating(true);
    model.announcer.say(`Create a private room opened for ${savedAddress.hubName}. Enter a room name and optional usernames to invite.`);
    queueMicrotask(() => nameRef.current?.focus());
  };

  const closeEditor = (announce = false) => {
    setCreating(false);
    if (announce) model.announcer.say("Create private room cancelled.");
    queueMicrotask(() => openBtnRef.current?.focus());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeEditor(true);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = invitees
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const res = await model.createPrivateRoom({
      name: roomName,
      areaCode: savedAddress.hubCode,
      invitees: list,
    });
    if (!res.ok) {
      if (res.field === "invitees") inviteesRef.current?.focus();
      else nameRef.current?.focus();
      return;
    }
    setRoomName("");
    setInvitees("");
    setCreating(false);
  };

  if (!creating) {
    return (
      <li className="room-card create-private-card">
        <div className="create-private-head">
          <span className="create-plus-badge" aria-hidden="true">+</span>
          <div>
            <h3>Create a private room</h3>
            <p className="private-meta">Invite-only · Hub {savedAddress.hubCode} (10 km)</p>
          </div>
        </div>
        <p className="hearing">
          Invite up to 4 friends by username to share one $10.00 delivery in <strong>{savedAddress.hubName}</strong>. Only invited usernames see this room.
        </p>
        <button
          ref={openBtnRef}
          type="button"
          className="room-btn gold-btn"
          disabled={snap.busy}
          onClick={openEditor}
        >
          + Create private room
        </button>
      </li>
    );
  }

  return (
    <li className="room-card create-private-expanded">
      {/* Escape key bubbles from focused controls inside the form to close it cleanly. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <form
        className="private-form"
        aria-label={`Create a private room for ${savedAddress.hubName}`}
        onSubmit={(e) => void onSubmit(e)}
        onKeyDown={onKeyDown}
      >
        <p className="hearing full-span">
          Invite-only room for your saved hub: <strong>{savedAddress.hubName}</strong>. Press Escape to cancel.
        </p>
        <label htmlFor="private-room-name">
          Room name (3 to 40 characters)
          <input
            id="private-room-name"
            ref={nameRef}
            type="text"
            value={roomName}
            aria-invalid={snap.problemField === "name" && Boolean(snap.problem) ? true : undefined}
            aria-describedby={snap.problemField === "name" && snap.problem ? "dash-problem" : undefined}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Sunny Group"
          />
        </label>
        <label htmlFor="private-room-invitees">
          Usernames to invite (up to 4, comma separated)
          <input
            id="private-room-invitees"
            ref={inviteesRef}
            type="text"
            value={invitees}
            aria-invalid={snap.problemField === "invitees" && Boolean(snap.problem) ? true : undefined}
            aria-describedby={snap.problemField === "invitees" && snap.problem ? "dash-problem" : undefined}
            onChange={(e) => setInvitees(e.target.value)}
            placeholder="margaret1, robert12"
          />
        </label>
        <div className="private-form-actions">
          <button type="submit" className="room-btn gold-btn" disabled={snap.busy}>
            Start private room
          </button>
          <button type="button" className="room-btn" disabled={snap.busy} onClick={() => closeEditor(true)}>
            Cancel
          </button>
        </div>
      </form>
    </li>
  );
}

function AddressEditorForm({
  city,
  snap,
  model,
  addressSavedForCity,
  streetInputRef,
  onSaved,
  onCancel,
}: {
  city: CityId;
  snap: DashboardSnapshot;
  model: DashboardModel;
  addressSavedForCity: boolean;
  streetInputRef: React.RefObject<HTMLInputElement | null>;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const savedForCity = snap.address?.city === city ? snap.address : null;
  const sample = SAMPLE_DELIVERY_ADDRESSES[city];
  const [street, setStreet] = useState(() => savedForCity?.street ?? sample.street);
  const [postalInput, setPostalInput] = useState(() => savedForCity?.postalCode ?? sample.postalCode);
  const [hubCode, setHubCode] = useState(() => savedForCity?.hubCode ?? sample.defaultHubCode);
  const [hubManuallyPicked, setHubManuallyPicked] = useState(() => savedForCity !== null);

  const postalInputRef = useRef<HTMLInputElement>(null);
  const hubSelectRef = useRef<HTMLSelectElement>(null);

  const cityAreas = areasForCity(city);
  const hubList: HubOption[] =
    snap.hubOptions[city] ??
    cityAreas.map((a) => ({ code: a.code, name: a.name, neighborhood: a.neighborhood, distanceKm: 0 }));
  const selectedHub = hubList.find((h) => h.code === hubCode) ?? hubList[0];
  const hasHubDistances = Boolean(snap.hubOptions[city]?.length);
  const currentCityInfo = cityInfo(city);

  const onFindClosest = async () => {
    const res = await model.suggestHub(city, postalInput, false);
    if (!res.ok) {
      postalInputRef.current?.focus();
      return;
    }
    setPostalInput(res.postalCode);
    setHubCode(res.closestHubCode);
    setHubManuallyPicked(false);
  };

  const submitAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await model.saveAddress({
      city,
      street,
      postalCode: postalInput,
      ...(hubManuallyPicked && selectedHub ? { hubCode: selectedHub.code } : {}),
    });
    if (!res.ok) {
      if (res.field === "street") streetInputRef.current?.focus();
      else if (res.field === "postalCode") postalInputRef.current?.focus();
      else if (res.field === "hubCode") hubSelectRef.current?.focus();
      else streetInputRef.current?.focus();
      return;
    }
    onSaved();
  };

  return (
    <form className="addr-card" aria-label={`Delivery address for ${currentCityInfo.name}`} onSubmit={(e) => void submitAddress(e)}>
      <h3 className="full-span">
        Step 2: Your {currentCityInfo.name} delivery address &amp; {city === "toronto" ? "postal code" : "ZIP code"} (required)
      </h3>
      <p id="addr-sample-hint" className="hearing full-span">
        Sample address pre-filled for quick testing — press Save below or hit Backspace to change it (kept private, never shown to neighbors).
      </p>
      <label htmlFor="delivery-street">
        Street address
        <input
          id="delivery-street"
          ref={streetInputRef}
          type="text"
          value={street}
          aria-invalid={snap.problemField === "street" && Boolean(snap.problem) ? true : undefined}
          aria-describedby={snap.problemField === "street" && snap.problem ? "dash-problem addr-sample-hint" : "addr-sample-hint"}
          onChange={(e) => setStreet(e.target.value)}
        />
      </label>
      <label htmlFor="delivery-postal">
        {city === "toronto" ? "Your postal code (3 or 6 chars)" : "Your 5-digit ZIP code"}
        <span className="postal-row">
          <input
            id="delivery-postal"
            ref={postalInputRef}
            type="text"
            value={postalInput}
            aria-invalid={snap.problemField === "postalCode" && Boolean(snap.problem) ? true : undefined}
            aria-describedby={snap.problemField === "postalCode" && snap.problem ? "dash-problem" : undefined}
            onChange={(e) => {
              setPostalInput(e.target.value);
              setHubManuallyPicked(false);
            }}
          />
          <button type="button" disabled={snap.busy} onClick={() => void onFindClosest()}>
            Find closest
          </button>
        </span>
      </label>
      {hasHubDistances && hubList[0] && (
        <p className="hub-match-pill full-span">
          <span aria-hidden="true">✓ </span>
          Closest supported hub: {hubList[0].name} — {hubList[0].distanceKm.toFixed(1)} km away
        </p>
      )}
      <label className="full-span" htmlFor="delivery-hub-select">
        Step 3: Suggested Block party &amp; delivery hub (closest first)
        <select
          id="delivery-hub-select"
          ref={hubSelectRef}
          value={selectedHub?.code ?? ""}
          aria-invalid={snap.problemField === "hubCode" && Boolean(snap.problem) ? true : undefined}
          aria-describedby={snap.problemField === "hubCode" && snap.problem ? "dash-problem" : undefined}
          onChange={(e) => {
            setHubCode(e.target.value);
            setHubManuallyPicked(true);
          }}
        >
          {hubList.map((h, i) => (
            <option key={h.code} value={h.code}>
              {hasHubDistances
                ? i === 0
                  ? `★ ${h.name} — ${h.distanceKm.toFixed(1)} km away (Closest)`
                  : `${h.name} — ${h.distanceKm.toFixed(1)} km away`
                : h.name}
            </option>
          ))}
        </select>
      </label>
      <div className="addr-actions full-span">
        <button type="submit" className="save-addr-btn" disabled={snap.busy}>
          Save delivery address
        </button>
        {addressSavedForCity && (
          <button type="button" disabled={snap.busy} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** The room's state as a word and a chip shape: Your room, Open, Full, Closed to new people. */
function roomState(r: RoomView, here: boolean, isSavedHub = false): { label: string; chip: string } {
  if (here) return { label: "Your room", chip: "chip mine" };
  if (r.why === "full") return { label: "Full", chip: "chip closed" };
  if (r.why === "last_call") return { label: "Closed to new people", chip: "chip closed" };
  return { label: isSavedHub ? "Open · Your hub" : "Open", chip: "chip open" };
}

function RoomCard({
  room,
  snap,
  model,
  username,
  canEnter,
}: {
  room: RoomView;
  snap: DashboardSnapshot;
  model: DashboardModel;
  username: string;
  canEnter: boolean;
}) {
  const mine = snap.mine;
  const here = mine?.key === room.key;
  const state = roomState(room, here);
  const people = room.endsAt === null ? 0 : room.people;
  const priv = room.privateRoom;
  const isCreator = priv?.creator === username;
  const [inviteUser, setInviteUser] = useState("");
  const descId = `room-desc-${room.key}`;

  const onAddUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priv) return;
    const ok = await model.allowUsername(priv.id, inviteUser);
    if (ok) setInviteUser("");
  };

  return (
    <li
      className={here ? "room-card mine" : "room-card"}
      data-room-key={room.key}
      tabIndex={-1}
      aria-describedby={descId}
    >
      <span id={descId} className="visually-hidden">
        {priv ? `Private room by ${priv.creator}` : "Public room"}, {state.label}, {people} of {ROOM_MAX_PEOPLE} people,{" "}
        {room.endsAt !== null ? `${minutesLeftText(room.endsAt, snap.clock)}, ends at ${cityTime(room.endsAt, room.area.city)}, ` : ""}
        area {room.area.code}, 10 kilometer delivery circle.
      </span>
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
        <button type="button" className="room-btn" aria-describedby={descId} disabled={snap.busy} onClick={() => void model.leave()}>
          Leave {room.name}
        </button>
      )}
      {!here && room.open && !mine?.checkedOut && canEnter && (
        <button type="button" className="room-btn gold-btn" aria-describedby={descId} disabled={snap.busy} onClick={() => void model.enter(room.key)}>
          {mine ? `Move to ${room.name}` : `Enter ${room.name}`}
        </button>
      )}
      {!here && mine?.checkedOut && (
        <p className="hearing">Orders are final until {cityTime(mine.endsAt, mine.area.city)}.</p>
      )}
    </li>
  );
}

function Orders({ snap }: { snap: DashboardSnapshot }) {
  return (
    <section className="col" aria-labelledby="orders-title">
      <h2 id="orders-title">Your orders</h2>
      <p id="orders-summary" className="hearing">
        The last 30 days, newest first.{" "}
        {snap.loaded ? (snap.orders.length === 0 ? "No orders yet." : `${snap.orders.length} ${snap.orders.length === 1 ? "order" : "orders"}.`) : "Loading."}
      </p>
      {!snap.loaded ? (
        <p className="empty-note">Loading your orders...</p>
      ) : snap.orders.length === 0 ? (
        <p className="empty-note">No orders yet. Save your delivery address, then choose New order to start shopping.</p>
      ) : (
        // The list scrolls inside the fixed-size Stage, so keyboard users must be able to focus it to
        // scroll with the arrow keys (WCAG 2.1.1; axe scrollable-region-focusable).
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <ul tabIndex={0} className="order-list" aria-label={`Your orders, ${snap.orders.length} ${snap.orders.length === 1 ? "order" : "orders"}. Use Up and Down arrow keys to scroll.`}>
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
  const selectedList = ALLERGENS.filter((a) => chosen.has(a));
  return (
    <section className="col" aria-labelledby="allergies-title">
      <h2 id="allergies-title">Your food allergies</h2>
      <form
        className="allergy-form"
        onSubmit={(e) => {
          e.preventDefault();
          void model.saveAllergies(selectedList);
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
        <p id="allergies-selected-summary" className="visually-hidden">
          {selectedList.length === 0 ? "No food allergies checked." : `Checked allergies: ${selectedList.join(", ")}.`}
        </p>
        <button
          type="submit"
          className="checkout-btn"
          aria-describedby="allergies-selected-summary"
          disabled={snap.busy || !snap.loaded}
        >
          {chosen.size === 0 ? "Save: I have no food allergies" : `Save my ${chosen.size} allerg${chosen.size === 1 ? "y" : "ies"}`}
        </button>
        <p className="hearing">You can also tell the store assistant, for example: I'm allergic to milk.</p>
      </form>
    </section>
  );
}
