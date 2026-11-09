// Store_Page. Gate (Requirement 4): signed in, setup passed in this tab, microphone still allowed.
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "../api";
import { micPermission } from "../setup/mic-check";
import { setupPass } from "../setup/setup-pass";
import { StatusAnnouncer } from "../status/StatusAnnouncer";
import { CartPanel, ProductPanel, TalkPanel } from "../store/components";
import { Stage } from "../store/stage";
import { CheckoutScreen, OrdersScreen } from "../store/checkout";
import { StoreSession } from "../store/store-session";
import { usePageHeading } from "../use-page-heading";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { ptt?: "flux" } => (s.ptt === "flux" ? { ptt: "flux" } : {}),
  beforeLoad: async () => {
    const session = await api.session();
    if (!session.ok) throw redirect({ to: "/login" });
    if (!setupPass.passed() || (await micPermission()) === "denied") throw redirect({ to: "/setup" });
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
        setupPass.clear();
        void navigate({ to: "/setup" });
      }),
  );
  useEffect(() => {
    session.open();
    return () => session.dispose();
  }, [session]);

  return <StoreView session={session} username={username} />;
}

function StoreView({ session, username }: { session: StoreSession; username: string }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const room = useSyncExternalStore(session.room.subscribe, session.room.getSnapshot);
  const navigate = useNavigate();
  const heading = usePageHeading();

  const signOut = async () => {
    session.dispose();
    await api.logout();
    await navigate({ to: "/login" });
  };

  return (
    <>
      {/* Outside the Stage: VoiceOver can skip live updates inside scaled, clipped content (A6, 2026-11-08). */}
      <StatusAnnouncer announcer={session.announcer} />
      <Stage>
      <h1 ref={heading} tabIndex={-1} className="visually-hidden">
        Virtual Mart
      </h1>
      <TalkPanel snap={snap} room={room} session={session} />
      {snap.screen === "store" && (
        <>
          <ProductPanel snap={snap} session={session} />
          <CartPanel snap={snap} session={session} />
        </>
      )}
      {snap.screen === "checkout" && <CheckoutScreen snap={snap} session={session} />}
      {snap.screen === "orders" && <OrdersScreen snap={snap} session={session} />}
      <footer className="stage-footer">
        <span>
          Signed in as {username}.{" "}
          <button type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </span>
        <span>
          Pictures: FLUX.1 schnell. Nutrition: Canadian Nutrient File 2015, Health Canada, under the{" "}
          <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence – Canada</a>. Brands and prices are fictional to prevent trademark and copyright infringement, per the rules of the competition.
        </span>
      </footer>
      </Stage>
    </>
  );
}
