// Setup_Page view. The logic lives in SetupFlow. Every action is a button the shopper chooses; focus
// moves to the button that matters next, and each button is described by the step's title and text.
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../api";
import { SetupFlow, type CheckState, type HearPhase, type SetupStep } from "../setup/setup-flow";

export const Route = createFileRoute("/setup")({
  beforeLoad: async () => {
    if (!(await api.session()).ok) throw redirect({ to: "/login" });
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
  const [flow] = useState(() => new SetupFlow());
  useEffect(() => {
    void flow.begin();
    return () => flow.dispose();
  }, [flow]);
  return <SetupView flow={flow} />;
}

function SetupView({ flow }: { flow: SetupFlow }) {
  const snap = useSyncExternalStore(flow.subscribe, flow.getSnapshot);
  const navigate = useNavigate();
  const primary = useRef<HTMLButtonElement>(null);

  const { step, hearPhase, played } = snap;
  // Focus the next button: after a full playback that is "I heard my voice", before it "Play my recording".
  useEffect(() => {
    const ready = played ? " (did you hear it?)" : "";
    document.title = `${TITLE[step]}${ready} - Virtual Mart`;
    if (hearPhase !== "playing") primary.current?.focus();
  }, [step, hearPhase, played]);

  const enterStore = () => {
    if (flow.confirmHeard()) void navigate({ to: "/" });
  };

  return (
    <>
      <h1>Before you shop: check your microphone</h1>
      <p className="hint">This takes about 30 seconds. Every step is also read out loud.</p>
      <ol className="checks" aria-label="Setup checks">
        {(["mic", "hear"] as const).map((k) => (
          <li key={k} data-state={snap.checks[k]}>
            <span className="mark" aria-hidden="true">{CHECK_MARK[snap.checks[k]]}</span>
            {CHECK_NAME[k]}: {CHECK_LABEL[snap.checks[k]]}
          </li>
        ))}
      </ol>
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
              <button ref={played ? primary : undefined} type="button" className={played ? undefined : "secondary"} onClick={enterStore} disabled={!played || hearPhase === "playing"}>
                I heard my voice: enter the store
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
          {step === "mic" && <p className="hint">This page checks again by itself every few seconds, so you can come straight back.</p>}
        </section>
      )}
    </>
  );
}
