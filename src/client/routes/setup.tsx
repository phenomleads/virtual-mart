// Setup_Page view. The logic lives in SetupFlow; focus moves to the main button of each step, which is
// described by the step's title and text, so screen readers read the step when they land on it.
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { api } from "../api";
import { SetupFlow, type CheckState, type SetupStep } from "../setup/setup-flow";

export const Route = createFileRoute("/setup")({
  beforeLoad: async () => {
    if (!(await api.session()).ok) throw redirect({ to: "/login" });
  },
  component: SetupPage,
});

const CHECK_LABEL: Record<CheckState, string> = { wait: "Not checked yet", pass: "Passed", fail: "Needs fixing" };
const CHECK_MARK: Record<CheckState, string> = { wait: "…", pass: "✓", fail: "!" };
const CHECK_NAME = { mic: "Chrome can use the microphone", hear: "We can hear you", speaker: "You can hear us" } as const;
const TITLE: Record<SetupStep, string> = { mic: "Step 1: turn on the microphone", hear: "Step 2: say something", speaker: "Step 3: can you hear us?", done: "All set" };
const TEXT: Record<SetupStep, string> = {
  mic: "Virtual Mart needs your microphone so you can talk to the store assistant. Chrome will ask you. Choose Allow while visiting the site.",
  hear: "Say “Hello Virtual Mart”. The bar moves while you talk. Recording stops by itself when you stop talking, then you can play it back.",
  speaker: "Listen. If you heard the voice, choose Yes or press Y. If not, choose No or press N.",
  done: "Your microphone and speakers work. Choose Enter the store.",
};

/**
 * Step 2 after recording (user, 2026-11-06): the shopper plays the recording when they choose, then
 * confirms they heard it. "I heard it" is available only after one full playback.
 */
function HearButtons({ flow, playing, played }: { flow: SetupFlow; playing: boolean; played: boolean }) {
  const play = useRef<HTMLButtonElement>(null);
  const heard = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (playing) return;
    (played ? heard : play).current?.focus();
  }, [playing, played]);
  return (
    <>
      <p>{playing ? "Playing your recording..." : played ? "Did you hear your own voice?" : "Your recording is ready."}</p>
      <p className="actions">
        <button ref={play} type="button" className={played ? "secondary" : undefined} onClick={() => flow.replay()} disabled={playing}>
          {played ? "Play my recording again" : "Play my recording"}
        </button>{" "}
        <button ref={heard} type="button" className={played ? undefined : "secondary"} onClick={() => flow.continueToSpeakers()} disabled={!played || playing}>
          I heard it: go to step 3
        </button>{" "}
        <button type="button" className="secondary" onClick={() => void flow.checkHearing()} disabled={playing}>
          Record again
        </button>
      </p>
    </>
  );
}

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
  const main = useRef<HTMLButtonElement>(null);

  // Each step: the page title names the step and focus moves to its main button (described by the step).
  const step = snap.step;
  const phase = snap.hearPhase;
  useEffect(() => {
    // Step 2 has phases (listening, playing, review); focus returns to the main button for each.
    const detail = step === "hear" ? { listening: " (listening)", playing: " (playing back)", review: " (did you hear it?)" }[phase] : "";
    document.title = `${TITLE[step]}${detail} - Virtual Mart`;
    main.current?.focus();
  }, [step, phase]);

  const run = () => {
    switch (snap.step) {
      case "mic":
        return void flow.checkMic();
      case "hear":
        // The step 2 buttons are rendered separately (HearButtons); the main button only retries after a failure.
        return void flow.checkHearing();
      case "speaker":
        return flow.answerSpeakers(true);
      case "done":
        return void navigate({ to: "/" });
    }
  };
  const label = { mic: snap.checks.mic === "fail" ? "Check again" : "Start the microphone check", hear: "Try again", speaker: "Yes, I heard it", done: "Enter the store" }[snap.step];

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (snap.step !== "speaker") return;
    if (e.key === "y" || e.key === "Y") flow.answerSpeakers(true);
    if (e.key === "n" || e.key === "N") flow.answerSpeakers(false);
  };

  return (
    <>
      <h1>Before you shop: check your microphone and speakers</h1>
      <p className="hint">This takes about 30 seconds. Every step is also read out loud.</p>
      <ol className="checks" aria-label="Setup checks">
        {(["mic", "hear", "speaker"] as const).map((k) => (
          <li key={k} data-state={snap.checks[k]}>
            <span className="mark" aria-hidden="true">{CHECK_MARK[snap.checks[k]]}</span>
            {CHECK_NAME[k]}: {CHECK_LABEL[snap.checks[k]]}
          </li>
        ))}
      </ol>
      <section aria-labelledby="step-title">
        <h2 id="step-title">{TITLE[snap.step]}</h2>
        <p id="step-text">{TEXT[snap.step]}</p>
        {snap.step === "hear" && snap.hearPhase === "listening" && snap.checks.hear !== "fail" && (
          <p>
            <label htmlFor="level">Microphone level</label>
            <meter id="level" min={0} max={100} value={Math.round(snap.level * 100)} />
          </p>
        )}
        {snap.step === "hear" && snap.hearPhase !== "listening" ? (
          <HearButtons flow={flow} playing={snap.hearPhase === "playing"} played={snap.played} />
        ) : (
          <p className="actions">
            {/* Step 2 while listening has no button: recording stops by itself when the shopper stops talking. */}
            {!(snap.step === "hear" && snap.checks.hear !== "fail") && (
              <button ref={main} type="button" onClick={run} onKeyDown={onKey} aria-describedby="step-title step-text">
                {label}
              </button>
            )}{" "}
            {snap.step === "speaker" && (
              <button type="button" className="secondary" onClick={() => flow.answerSpeakers(false)} onKeyDown={onKey}>
                No, play again
              </button>
            )}
          </p>
        )}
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
          <p className="hint">This page checks again by itself every few seconds, so you can come straight back.</p>
        </section>
      )}
    </>
  );
}
