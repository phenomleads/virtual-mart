import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { USERNAME_MIN, normalizeUsername } from "../../shared/username";
import { api } from "../api";
import { setupPass } from "../setup/setup-pass";
import { Announcer } from "../status/announcer";
import { StatusAnnouncer } from "../status/StatusAnnouncer";
import { ThemeToggle } from "../ThemeToggle";
import { usePageHeading } from "../use-page-heading";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const navigate = useNavigate();
  const heading = usePageHeading("Sign in - Virtual Mart");
  const [announcer] = useState(() => new Announcer());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errorId = useId();
  const errorRef = useRef<HTMLParagraphElement>(null);
  // Errors are read out by moving focus to them (the app has one live region, StatusAnnouncer).
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const username = String(form.get("username") ?? "");
    const password = String(form.get("password") ?? "");
    if (!normalizeUsername(username)) {
      setError(`Your name for the store needs at least ${USERNAME_MIN} letters or numbers, with no spaces.`);
      return;
    }
    setBusy(true);
    const result = await api.login(username, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.isNew) {
      // New shoppers run the microphone check right away, then go straight to the dashboard to pick a room.
      setupPass.clear(result.username);
      await navigate({ to: "/setup", search: { next: "dashboard" } });
      return;
    }
    await navigate({ to: "/dashboard" }); // rooms, orders and allergies; New order goes to the store (D92)
  }

  return (
    <>
      <StatusAnnouncer announcer={announcer} />
      <header className="page-top">
        <h1 ref={heading} tabIndex={-1}>
          Welcome to Virtual Mart
        </h1>
        <ThemeToggle announcer={announcer} />
      </header>
      <p>A grocery store you can shop by voice. Sign in to start.</p>
      <form onSubmit={(e) => void onSubmit(e)} noValidate aria-describedby={error ? errorId : undefined}>
        <p>
          <label htmlFor="username">Your name for the store: at least {USERNAME_MIN} English letters or numbers, with no spaces, dashes, underscores or other symbols</label>
          <input id="username" name="username" autoComplete="username" required minLength={USERNAME_MIN} maxLength={32} />
        </p>
        <p>
          <label htmlFor="password">Site password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
        </p>
        {error && (
          <p id={errorId} ref={errorRef} tabIndex={-1} className="problem">
            <strong>Problem:</strong> {error}
          </p>
        )}
        <p>
          <button type="submit" disabled={busy}>
            {busy ? "Signing in..." : "Sign in"}
          </button>
        </p>
      </form>
    </>
  );
}
