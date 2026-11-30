// Store_Page. Gate (Requirement 4): signed in, setup passed in this tab, microphone still allowed.
// The top bar has the way back to the dashboard (sign-out and credits are on the dashboard, user 2026-11-09).
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { cityTime } from "../../shared/orders";
import { minutesLeftText } from "../../shared/rooms";
import { api } from "../api";
import { micPermission } from "../setup/mic-check";
import { setupPass } from "../setup/setup-pass";
import { StatusAnnouncer } from "../status/StatusAnnouncer";
import { CartPanel, ProductPanel, TalkPanel } from "../store/components";
import { Stage } from "../store/stage";
import { CheckoutScreen } from "../store/checkout";
import { StoreSession } from "../store/store-session";
import { ThemeToggle } from "../ThemeToggle";
import { usePageHeading } from "../use-page-heading";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { ptt?: "flux" } => (s.ptt === "flux" ? { ptt: "flux" } : {}),
  beforeLoad: async () => {
    const session = await api.session();
    if (!session.ok) throw redirect({ to: "/login" });
    const perm = await micPermission();
    if (perm === "denied" || perm === "prompt" || !setupPass.passed(session.username)) {
      throw redirect({ to: "/setup" });
    }
    const profile = await api.profile();
    if (!profile.ok || !profile.address) {
      throw redirect({ to: "/dashboard" });
    }
    return { username: session.username };
  },
  component: StorePage,
});

function StorePage() {
  const { username } = Route.useRouteContext();
  const { ptt } = Route.useSearch();
  const navigate = useNavigate();
  // The constructor has no side effects; open() and dispose() run in the effect (StrictMode safe).
  const [session] = useState(
    () =>
      new StoreSession(username, ptt ?? "hold", () => {
        setupPass.clear(username);
        void navigate({ to: "/setup", search: { reason: "mic-lost" } });
      }),
  );
  useEffect(() => {
    session.open();
    return () => session.dispose();
  }, [session]);

  const signOut = async () => {
    session.dispose();
    await api.logout();
    await navigate({ to: "/login" });
  };

  return <StoreView session={session} username={username} onSignOut={() => void signOut()} />;
}

function StoreView({ session, username, onSignOut }: { session: StoreSession; username: string; onSignOut: () => void }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const room = useSyncExternalStore(session.room.subscribe, session.room.getSnapshot);
  const heading = usePageHeading("Store - Virtual Mart");
  const myRoom = snap.myRoom?.room;

  return (
    <>
      {/* Outside the Stage: VoiceOver can skip live updates inside scaled, clipped content (A6, 2026-11-08). */}
      <StatusAnnouncer announcer={session.announcer} />
      <Stage>
      <h1 ref={heading} tabIndex={-1} className="visually-hidden">
        Virtual Mart
      </h1>
      {/* Top bar above everything: back to the dashboard, the shopper's room and its clock, theme toggle, username and sign out. */}
      <header className="store-top">
        <Link to="/dashboard" className="back-btn">
          <span aria-hidden="true">← </span>Dashboard
        </Link>
        <p className="store-top-room">
          {myRoom ? (
            <>
              <span aria-hidden="true">🏡 </span>
              <strong>{myRoom.name}</strong>: {minutesLeftText(myRoom.endsAt, snap.clock)}, ends at {cityTime(myRoom.endsAt, myRoom.area.city)}
            </>
          ) : (
            "Not in a neighborhood room. Choose one on your dashboard to share a delivery and talk with neighbors."
          )}
        </p>
        <div className="top-account">
          <ThemeToggle announcer={session.announcer} onThemeChange={(t) => session.syncTheme(t)} />
          <span className="signed-in-as">
            Signed in as <strong>{username}</strong>
          </span>
          <button type="button" className="signout-btn" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>
      <TalkPanel snap={snap} room={room} session={session} />
      {snap.screen === "store" && (
        <>
          <ProductPanel snap={snap} session={session} />
          <CartPanel snap={snap} session={session} />
        </>
      )}
      {snap.screen === "checkout" && <CheckoutScreen snap={snap} session={session} />}
      </Stage>
    </>
  );
}
