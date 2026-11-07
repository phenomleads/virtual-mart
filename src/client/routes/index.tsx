// Store_Page. Gate (Requirement 4): signed in, setup passed in this tab, microphone still allowed.
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "../api";
import { micPermission } from "../setup/mic-check";
import { setupPass } from "../setup/setup-pass";
import { StatusAnnouncer } from "../status/StatusAnnouncer";
import { CartList, ChatRoomPanel, Conversation, PipelineDisplay, ProductList } from "../store/components";
import { OPENING_MESSAGE, StoreSession } from "../store/store-session";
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
      <StatusAnnouncer announcer={session.announcer} />
      <header className="store-header">
        <h1 ref={heading} tabIndex={-1}>Virtual Mart</h1>
        <p>
          Signed in as {username}.{" "}
          <button type="button" className="secondary" onClick={() => void signOut()}>
            Sign out
          </button>
        </p>
      </header>
      <p className="hint">{OPENING_MESSAGE}</p>
      {!snap.started && (
        <p>
          <button type="button" onClick={() => void session.start()} disabled={!snap.connected}>
            {snap.connected ? "Start shopping" : "Connecting..."}
          </button>
        </p>
      )}
      {snap.error && (
        <p className="problem">
          <strong>Problem:</strong> {snap.error}
        </p>
      )}
      {snap.question && (
        <p className="question">
          <strong>Waiting for your answer:</strong> {snap.question}
        </p>
      )}
      <footer className="hint">
        Nutrition facts: Canadian Nutrient File 2015, Health Canada. Contains information licensed under the{" "}
        <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence – Canada</a>. Brands and prices are fictional to prevent trademark and copyright infringement, per the rules of the competition.
      </footer>
      <div className="store-grid">
        <div>
          <PipelineDisplay stage={snap.stage} connected={snap.connected} level={snap.level} interim={snap.interim} />
          <Conversation lines={snap.conversation} />
        </div>
        <div>
          <CartList cart={snap.cart} />
          <ProductList products={snap.products} />
          <ChatRoomPanel room={room} />
        </div>
      </div>
    </>
  );
}
