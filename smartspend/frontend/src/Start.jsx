import { useState } from "react";
import CoinRun from "./CoinRun.jsx";

const SPOTS = [[62, 10], [5, 170], [65, 110], [2, 90], [55, 200], [32, 140]];
const LINES = ["Your financial plan begins here.", "Almost! Try again.", "Quick, but not quick enough.",
  "“No” is unavailable today.", "Your savings say yes.", "Tip: the green button works."];

export default function Start({ onYes }) {
  const [n, setN] = useState(0);
  const [done, setDone] = useState(false);
  const [left, top] = SPOTS[n % SPOTS.length];
  const run = () => setN((x) => x + 1);

  return (
    <main className="screen center">
      {done && [8, 28, 50, 72, 90].map((x, i) => (
        <span key={x} className="drop" style={{ left: `${x}%`, animationDelay: `${i * 0.3}s` }} />
      ))}
      <CoinRun />
      <h1>{done ? "You’re all set" : "Ready to get started?"}</h1>
      <p aria-live="polite">{done ? "Your first step towards better saving." : LINES[n % LINES.length]}</p>
      {done ? (
        <button className="primary" onClick={onYes}>Add first expense</button>
      ) : (
        <div className="arena">
          <button className="primary yes" onClick={() => setDone(true)}>Yes, start</button>
          <button className="no" style={{ left: `${left}%`, top }} onPointerEnter={run}
            onPointerDown={run} onFocus={run}>No</button>
        </div>
      )}
    </main>
  );
}
