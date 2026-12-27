import { useEffect, useRef, useState } from "react";
import Rive, { useStateMachineInput } from "rive-react";
import Kiko from "./Kiko.jsx";

/**
 * RiveKiko — Kiko character driven by a .rive file.
 *
 * Drop your Kiko .rive file into frontend/public/riv e.g. frontend/public/riv/kiko.rive
 * and set VITE_RIVE_KIKO_URL (or pass the `src` prop) to its path.
 *
 * State-machine input names must match your Rive file. Defaults follow common
 * conventions; override via `inputNames` if your file uses different names.
 *
 * Props:
 *  src            — URL/path to the .rive file (default: /riv/kiko.rive)
 *  emotion        — happy | excited | worried | shocked | think | listen | idle
 *  gesture        — wave | point | nod | jump | shrug | idle
 *  talking        — mouth open / lip-sync active
 *  listening      — listening state active
 *  mouth          — 0-4 loudness level (mapped to a 0-1 blend input)
 *  artboard       — artboard name (default: null = first)
 *  stateMachine   — state machine name (default: null = first)
 *  loop           — boolean (default true)
 *  autoplay       — boolean (default true)
 *  inputNames     — override input name map, e.g. {
 *                     talking: "isTalking", listening: "isListening",
 *                     emotion: "emotion", mouth: "mouth", gesture: "gesture",
 *                     emotionMap: { happy: "emoHappy", worried: "emoWorried",
 *                                   shocked: "emoShocked", think: "emoThink",
 *                                   listen: "emoListen", idle: "emoIdle" }
 *                   }
 *  className      — extra CSS class
 *
 * Falls back to the SVG Kiko component if the .rive file fails to load.
 */
export default function RiveKiko({
  src = import.meta.env.VITE_RIVE_KIKO_URL || "/riv/kiko.rive",
  emotion = "idle",
  gesture = "idle",
  talking = false,
  listening = false,
  mouth = 0,
  artboard,
  stateMachine,
  loop = true,
  autoplay = true,
  inputNames,
  className = "",
}) {
  const [riveInstance, setRiveInstance] = useState(null);
  const [error, setError] = useState(null);

  const defaults = {
    talking: "isTalking",
    listening: "isListening",
    emotion: "emotion",
    mouth: "mouth",
    gesture: "gesture",
  };
  const names = { ...defaults, ...(inputNames || {}) };
  const emotionMap = inputNames?.emotionMap || {
    happy: null,
    excited: null,
    worried: null,
    shocked: null,
    think: null,
    listen: null,
    idle: null,
  };

  // Resolve state-machine inputs (null until Rive loads).
  const isTalking = useStateMachineInput(riveInstance, stateMachine, names.talking);
  const isListening = useStateMachineInput(riveInstance, stateMachine, names.listening);
  const emotionInput = useStateMachineInput(riveInstance, stateMachine, names.emotion);
  const mouthInput = useStateMachineInput(riveInstance, stateMachine, names.mouth);
  const gestureInput = useStateMachineInput(riveInstance, stateMachine, names.gesture);

  // ---- drive inputs from props ------------------------------------------

  useEffect(() => {
    if (!emotionInput) return;
    const target = emotionMap[emotion];
    if (target !== null && emotionInput.value !== undefined) {
      // Boolean per-emotion input: set the matching one to true.
      const activeKey = Object.keys(emotionMap).find((k) => emotionMap[k] === target);
      if (activeKey !== undefined) {
        emotionInput.value = activeKey === emotion;
      }
    } else if (emotionInput && typeof emotionInput.value === "number") {
      // Numeric enum input.
      const order = ["idle", "listen", "think", "talk", "happy", "worried", "shocked"];
      const idx = order.indexOf(emotion);
      if (idx >= 0) emotionInput.value = idx;
    }
  }, [emotion, emotionInput, emotionMap]);

  useEffect(() => {
    if (isTalking) isTalking.value = talking;
  }, [talking, isTalking]);

  useEffect(() => {
    if (isListening) isListening.value = listening;
  }, [listening, isListening]);

  // Mouth loudness 0-4 -> blend 0-1
  useEffect(() => {
    if (mouthInput) mouthInput.value = Math.min(Math.max(mouth / 4, 0), 1);
  }, [mouth, mouthInput]);

  // Gesture as a one-shot trigger (if your Rive has a trigger input)
  useEffect(() => {
    if (!gestureInput || !gesture || gesture === "idle") return;
    if (typeof gestureInput.fire === "function") {
      gestureInput.fire();
    } else if (typeof gestureInput.value === "boolean") {
      gestureInput.value = true;
      const t = setTimeout(() => { if (gestureInput) gestureInput.value = false; }, 300);
      return () => clearTimeout(t);
    }
  }, [gesture, gestureInput]);

  // Fallback to SVG Kiko if Rive fails to load or isn't ready yet.
  if (error || !riveInstance) {
    return (
      <Kiko
        emotion={emotion}
        gesture={gesture}
        talking={talking}
        listening={listening}
        mouth={mouth}
        className={className}
      />
    );
  }

  return (
    <div
      className={`rive-kiko-wrap ${className}`.trim()}
      style={{ position: "relative", width: "100%", height: "100%", display: "block" }}
    >
      <Rive
        src={src}
        artboard={artboard}
        stateMachines={stateMachine ? [stateMachine] : undefined}
        loop={loop}
        autoplay={autoplay}
        onRiveReady={(rive) => {
          setRiveInstance(rive);
          setError(null);
        }}
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </div>
  );
}
