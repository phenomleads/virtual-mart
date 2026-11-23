// Setup_Page view. The logic lives in SetupFlow. Every action is a button the shopper chooses; focus
// starts on h1 on first mount (Requirement 20.1) and moves to the button that matters next after the first
// step change (Requirement 20.2).
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../api";
import { MIC_BUSY_HINT } from "../audio/mic-device";
import { SetupFlow, type CheckState, type HearPhase, type SetupStep } from "../setup/setup-flow";
import { setupPass } from "../setup/setup-pass";
import { StatusAnnouncer } from "../status/StatusAnnouncer";
import { ThemeToggle } from "../ThemeToggle";
import { usePageHeading } from "../use-page-heading";

export const Route = createFileRoute("/setup")({
  validateSearch: (s: Record<string, unknown>): { reason?: "mic-lost"; next?: "dashboard" | "store" } => ({
    ...(s.reason === "mic-lost" ? { reason: "mic-lost" as const } : {}),
    ...(s.next === "dashboard" || s.next === "store" ? { next: s.next } : {}),
  }),
  beforeLoad: async () => {
    const session = await api.session();
    if (!session.ok) throw redirect({ to: "/login" });
    return { username: session.username };
  },
  component: SetupPage,
});

const CHECK_LABEL: Record<CheckState, string> = { wait: "Not checked yet", pass: "Passed", fail: "Needs fixing" };
const CHECK_MARK: Record<CheckState, string> = { wait: "…", pass: "✓", fail: "!" };
const CHECK_NAME = { mic: "Chrome can use the microphone", hear: "We can hear you, and you can hear us" } as const;
const TITLE: Record<SetupStep, string> = { mic: "Step 1: turn on the microphone", hear: "Step 2: record and listen" };
const TEXT: Record<SetupStep, string> = {
  mic: "Virtual Mart needs your microphone so you can talk to the store assistant. Chrome will ask you. Choose Allow while visiting the site.",
  hear: "Choose Start recording, say “Hello Virtual Mart”, then choose Stop recording. Then play it back to check you can hear yourself.",
};
const PHASE_TEXT: Record<HearPhase, string> = {
  ready: "",
  recording: "Recording. Say “Hello Virtual Mart”, then choose Stop recording.",
  review: "Your recording is ready.",
  playing: "Playing your recording...",
};

function SetupPage() {
  const { username } = Route.useRouteContext();
  const { reason, next } = Route.useSearch();
  const [flow] = useState(() => new SetupFlow(username));
  useEffect(() => {
    void flow.begin(reason);
    return () => flow.dispose();
  }, [flow, reason]);
  return <SetupView flow={flow} username={username} reason={reason} next={next} />;
}

function SetupView({ flow, username, reason, next }: { flow: SetupFlow; username: string; reason?: "mic-lost" | undefined; next?: "dashboard" | "store" | undefined }) {
  const snap = useSyncExternalStore(flow.subscribe, flow.getSnapshot);
  const navigate = useNavigate();
  const heading = usePageHeading("Microphone check - Virtual Mart");
  const primary = useRef<HTMLButtonElement>(null);
  const toDashboard = next === "dashboard";
  const canReturn = reason !== "mic-lost" && setupPass.passed(username);

  const { step, hearPhase, played } = snap;
  const prev = useRef({ step, hearPhase, played });
  // On first mount (including React StrictMode double-mount), usePageHeading focuses h1 (Requirement 20.1);
  // after an actual step/phase change, focus moves to the next primary button (Requirement 20.2).
  useEffect(() => {
    const p = prev.current;
    if (p.step === step && p.hearPhase === hearPhase && p.played === played) return;
    prev.current = { step, hearPhase, played };
    const ready = played ? " (did you hear it?)" : "";
    document.title = `${TITLE[step]}${ready} - Virtual Mart`;
    if (hearPhase !== "playing") primary.current?.focus();
  }, [step, hearPhase, played]);

  const finishSetup = () => {
    if (flow.confirmHeard()) void navigate({ to: toDashboard ? "/dashboard" : "/" });
  };

  const recordingNow = hearPhase === "recording";

  return (
    <>
      <StatusAnnouncer announcer={flow.announcer} />
      <header className="page-top">
        <h1 ref={heading} tabIndex={-1}>
          Before you shop: check your microphone
        </h1>
        <ThemeToggle announcer={flow.announcer} />
      </header>
      {canReturn && (
        <p>
          <Link to={toDashboard ? "/dashboard" : "/"}>
            <span aria-hidden="true">← </span>
            {toDashboard ? "Back to dashboard" : "Back to the store"}
          </Link>
        </p>
      )}
      {reason === "mic-lost" && snap.step === "mic" && (
        <p className="problem">
          <strong>Microphone permission changed:</strong> Your microphone permission was turned off while you were in the store. Turn it back on and check your microphone to return to shopping.
        </p>
      )}
      <p className="hint">This takes about 30 seconds. Every step is also read out loud.</p>
      <ol className="checks" aria-label="Setup checks">
        {(["mic", "hear"] as const).map((k) => (
          <li key={k} data-state={snap.checks[k]}>
            <span className="mark" aria-hidden="true">{CHECK_MARK[snap.checks[k]]}</span>
            {CHECK_NAME[k]}: {CHECK_LABEL[snap.checks[k]]}
          </li>
        ))}
      </ol>
      <div className="mic-picker">
        <label htmlFor="mic-select">Microphone</label>
        <select
          id="mic-select"
          value={snap.selectedMic ?? ""}
          disabled={recordingNow}
          onChange={(e) => flow.selectMic(e.target.value || null)}
        >
          <option value="">Default microphone</option>
          {snap.mics.map((m) => (
            <option key={m.deviceId} value={m.deviceId}>
              {m.label}
            </option>
          ))}
        </select>
        {recordingNow && <p className="hint">{MIC_BUSY_HINT}</p>}
      </div>
      <section aria-labelledby="step-title">
        <h2 id="step-title">{TITLE[step]}</h2>
        <p id="step-text">{TEXT[step]}</p>
        {step === "hear" && PHASE_TEXT[hearPhase] && <p>{PHASE_TEXT[hearPhase]}</p>}
        {step === "hear" && hearPhase === "recording" && (
          <p>
            <label htmlFor="level">Microphone level</label>
            <meter id="level" min={0} max={100} value={Math.round(snap.level * 100)} />
          </p>
        )}
        <p className="actions">
          {step === "mic" && (
            <button ref={primary} type="button" onClick={() => void flow.checkMic()} aria-describedby="step-title step-text">
              {snap.checks.mic === "fail" ? "Check again" : "Start the microphone check"}
            </button>
          )}
          {step === "hear" && hearPhase === "ready" && (
            <button ref={primary} type="button" onClick={() => flow.startRecording()} aria-describedby="step-title step-text">
              {snap.checks.hear === "fail" ? "Try recording again" : "Start recording"}
            </button>
          )}
          {step === "hear" && hearPhase === "recording" && (
            <button ref={primary} type="button" onClick={() => flow.stopRecording()}>
              Stop recording
            </button>
          )}
          {step === "hear" && (hearPhase === "review" || hearPhase === "playing") && (
            <>
              <button ref={played ? undefined : primary} type="button" className={played ? "secondary" : undefined} onClick={() => flow.replay()} disabled={hearPhase === "playing"}>
                {played ? "Play my recording again" : "Play my recording"}
              </button>{" "}
              <button ref={played ? primary : undefined} type="button" className={played ? undefined : "secondary"} onClick={finishSetup} disabled={!played || hearPhase === "playing"}>
                {toDashboard ? "I heard my voice: go to dashboard" : "I heard my voice: enter the store"}
              </button>{" "}
              <button type="button" className="secondary" onClick={() => flow.startRecording()} disabled={hearPhase === "playing"}>
                Record again
              </button>
            </>
          )}
        </p>
      </section>
      {snap.fix && (
        <section className="problem" aria-labelledby="fix-title">
          <h2 id="fix-title">{snap.fix.title}</h2>
          <ol>
            {snap.fix.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          {snap.fix.drawing && <img src={snap.fix.drawing} alt={`Drawing: ${snap.fix.steps.join(" ")}`} />}
          {snap.fix.detail && (
            <details className="tech-details">
              <summary>Technical details</summary>
              <code>{snap.fix.detail}</code>
            </details>
          )}
          {step === "mic" && <p className="hint">This page checks again by itself every few seconds, so you can come straight back.</p>}
        </section>
      )}
    </>
  );
}
