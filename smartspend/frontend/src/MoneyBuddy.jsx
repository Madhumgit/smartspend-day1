import { useId } from "react";

/**
 * Original animated 2D mascot — "Money Buddy".
 * A single reusable SVG character. Its mood, gesture, talking (lip sync via the
 * `mouth` prop or CSS animation) and listening states are driven by CSS classes.
 *
 * emotion: happy | excited | celebration | worried | sad | error
 * gesture: wave | point | nod | jump | shrug | idle
 * crop:    show only head & shoulders (used inside the floating launcher button)
 */
export default function MoneyBuddy({
  emotion = "happy",
  gesture = "wave",
  talking = false,
  listening = false,
  mouth = 0,
  crop = false,
  className = "",
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (name) => `${name}-${uid}`;
  const url = (name) => `url(#${id(name)})`;

  const classes = [
    "buddy-character",
    `mood-${emotion}`,
    `gesture-${gesture}`,
    talking ? "is-talking" : "",
    listening ? "is-listening" : "",
    mouth ? `mouth-${mouth}` : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes} aria-hidden="true">
      <svg className="anime-character" viewBox={crop ? "30 8 120 150" : "0 0 180 220"} focusable="false">
        <defs>
          <linearGradient id={id("hair")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#5751a2" />
            <stop offset=".48" stopColor="#282653" />
            <stop offset="1" stopColor="#17172d" />
          </linearGradient>
          <linearGradient id={id("hairLight")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b6a8ff" />
            <stop offset="1" stopColor="#7064d1" />
          </linearGradient>
          <radialGradient id={id("skin")} cx=".35" cy=".25">
            <stop offset="0" stopColor="#fff2df" />
            <stop offset="1" stopColor="#f4bca7" />
          </radialGradient>
          <linearGradient id={id("coat")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f9f4e9" />
            <stop offset=".55" stopColor="#b8efe1" />
            <stop offset="1" stopColor="#72c9b3" />
          </linearGradient>
          <linearGradient id={id("sash")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff9ab3" />
            <stop offset="1" stopColor="#dc547f" />
          </linearGradient>
          <radialGradient id={id("iris")}>
            <stop offset="0" stopColor="#9b80ff" />
            <stop offset=".72" stopColor="#5749b0" />
            <stop offset="1" stopColor="#292355" />
          </radialGradient>
          <linearGradient id={id("sparkle")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe9a3" />
            <stop offset="1" stopColor="#f5b942" />
          </linearGradient>
          <filter id={id("softShadow")} x="-.5" y="-.5" width="2" height="2">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>

        <ellipse cx="90" cy="210" rx="43" ry="6" fill="#060910" opacity=".3" filter={url("softShadow")} />

        <g className="anime-legs">
          <path d="M66 169h20l-3 31q-1 7-11 7h-8q-8-2-3-10z" fill="#45436f" stroke="#262642" strokeWidth="3" />
          <path d="M94 169h21l7 27q3 10-7 12l-9-1q-8-1-8-9z" fill="#39385f" stroke="#262642" strokeWidth="3" />
          <path d="M57 198q10-6 22 1l4 9q-1 6-17 6-15-1-16-5 0-5 7-11z" fill="#f3e7d8" stroke="#514b71" strokeWidth="3" />
          <path d="M103 199q10-8 22-2l8 9q2 5-13 8-15 2-19-2-3-5 2-13z" fill="#f3e7d8" stroke="#514b71" strokeWidth="3" />
          <path d="m60 203 13 2m39-1 12-1" stroke="#dc547f" strokeWidth="3" strokeLinecap="round" />
        </g>

        <path className="anime-hair-back" d="M53 74q-17 27-9 68l-9 20q24-2 37-24l39 9q18 14 35 13l-13-24q13-34-4-66z" fill={url("hair")} stroke="#19182f" strokeWidth="3" />
        <path d="M48 107q-4 28 3 43m79-51q10 25 4 43" fill="none" stroke={url("hairLight")} strokeWidth="3" strokeLinecap="round" opacity=".8" />

        <g className="anime-arms">
          <g className="anime-arm anime-arm-left">
            <path d="M61 122q-15 3-23 21l-10 15q-4 8 4 12 7 3 11-5l17-19z" fill={url("coat")} stroke="#579e91" strokeWidth="3" />
            <path d="M28 153q-9-4-13 4-3 7 3 11 7 5 13-1l6-8z" fill={url("skin")} stroke="#c98e83" strokeWidth="2" />
            <path d="m34 157 6 3" stroke="#d99585" strokeWidth="2" strokeLinecap="round" />
          </g>
          <g className="anime-arm anime-arm-right">
            <path d="M118 121q17 2 24 20l9 15q4 8-4 12-7 3-11-5l-16-18z" fill={url("coat")} stroke="#579e91" strokeWidth="3" />
            <path d="M151 152q9-4 13 4 3 7-3 11-7 5-13-1l-6-8z" fill={url("skin")} stroke="#c98e83" strokeWidth="2" />
            <path d="m145 157-6 3" stroke="#d99585" strokeWidth="2" strokeLinecap="round" />
          </g>
        </g>

        <g className="anime-torso">
          <path d="M65 111q25-13 50 0l17 64q-18 12-42 6-24 7-43-5z" fill={url("coat")} stroke="#579e91" strokeWidth="3" />
          <path d="m76 111 14 18 14-18 11 5-10 42H78l-12-42z" fill="#fffaf1" stroke="#ded7cb" strokeWidth="2" />
          <path d="m81 111 9 18 9-18 8 4-9 27H82l-9-27z" fill={url("sash")} />
          <path d="M55 158q35 13 71 0l3 13q-38 15-77 0z" fill={url("sash")} stroke="#c34870" strokeWidth="2" />
          <path d="M86 159q8-8 16 0l-2 13q-7 5-14 0z" fill="#ffe2a6" stroke="#bf8152" strokeWidth="2" />
          <circle cx="92" cy="165" r="3" fill="#bd6c69" />
          <path d="m63 139-8 27m58-27 8 27" stroke="#fff" strokeWidth="2" opacity=".72" />
          <path d="M69 176q22 9 45 1" fill="none" stroke="#69ad9e" strokeWidth="2" />
        </g>

        <path d="M77 105h29v17q-14 11-29 0z" fill={url("skin")} />
        <path d="M51 67q0-30 39-34 40 1 43 35l-4 40q-4 13-18 19-17 8-35-1-19-10-22-29z" fill={url("skin")} stroke="#b87772" strokeWidth="2.5" />
        <path d="M51 86q-12-9-8 6 3 10 12 11m78-17q11-10 9 5-2 12-11 14" fill={url("skin")} stroke="#b87772" strokeWidth="2" />

        <g className="anime-face anime-head">
          <path className="anime-brow" d="M63 80q12-8 23 0" fill="none" stroke="#413252" strokeWidth="3" strokeLinecap="round" />
          <path className="anime-brow" d="M96 80q12-8 23 0" fill="none" stroke="#413252" strokeWidth="3" strokeLinecap="round" />
          <g className="anime-eyes">
            <ellipse cx="75" cy="91" rx="8" ry="12" fill={url("iris")} />
            <ellipse cx="107" cy="91" rx="8" ry="12" fill={url("iris")} />
            <ellipse cx="75" cy="94" rx="4" ry="7" fill="#26234b" />
            <ellipse cx="107" cy="94" rx="4" ry="7" fill="#26234b" />
            <circle cx="72" cy="86" r="3.1" fill="#fff" />
            <circle cx="104" cy="86" r="3.1" fill="#fff" />
            <circle cx="79" cy="97" r="1.5" fill="#c6bcff" />
            <circle cx="111" cy="97" r="1.5" fill="#c6bcff" />
            <path d="M65 87q9-13 20-2m14 2q9-13 20-2" fill="none" stroke="#332745" strokeWidth="2.5" strokeLinecap="round" />
          </g>
          <path d="M57 104q8-5 15 0m38 0q7-5 15 0" fill="none" stroke="#ef9b9d" strokeWidth="4" strokeLinecap="round" opacity=".65" />
          <path className="anime-mouth" d="M84 108q8 8 16 0" fill="none" stroke="#a84e65" strokeWidth="2.6" strokeLinecap="round" />
          <path className="anime-mouth-open" d="M84 106q8 15 16 0-2 13-8 13-7-1-8-13z" fill="#a84e65" />
          <path className="anime-tear" d="M66 98q-4 7 0 10 4-3 0-10zm40 0q-4 7 0 10 4-3 0-10z" fill="#8ed4ff" opacity="0" />
        </g>

        <g className="anime-hair-front">
          <path d="M48 83q-7-32 14-48 18-18 47-7 32 9 32 41l-8 26q-6-9-8-28-13 17-28 17l-3-16q-10 17-29 20-4 11-11 18z" fill={url("hair")} stroke="#19182f" strokeWidth="3" strokeLinejoin="round" />
          <path d="M58 48q16-20 39-17" fill="none" stroke={url("hairLight")} strokeWidth="4" strokeLinecap="round" opacity=".85" />
          <path d="M63 65q3 14-6 28m24-33q2 15-6 25m28-31q7 13 2 26m20-30q-2 12 5 23" fill="none" stroke="#8173d0" strokeWidth="2.4" strokeLinecap="round" opacity=".8" />
          <path d="M126 42q13 4 14 17" fill="none" stroke="#d7ccff" strokeWidth="2" strokeLinecap="round" opacity=".8" />
        </g>

        <g className="anime-hair-clip">
          <path d="M49 55q-14-5-17 8l13 7 10-7z" fill="#ff86aa" stroke="#a83c65" strokeWidth="2" />
          <path d="M42 60q5 3 7 8" fill="none" stroke="#ffe2ea" strokeWidth="2" />
          <circle cx="50" cy="61" r="4" fill="#ffd46a" stroke="#9b6a49" strokeWidth="1.5" />
          <path d="M50 54v14m-7-7h14" stroke="#fff1ba" strokeWidth="1.3" />
        </g>

        <g className="anime-sparkles" pointerEvents="none">
          <path className="sparkle s1" d="M26 38l3.2 8.3L38 49l-8.8 2.7L26 60l-3.2-8.3L14 49l8.8-2.7z" fill={url("sparkle")} stroke="#c98a1c" strokeWidth="1.4" />
          <path className="sparkle s2" d="M152 30l2.6 6.8 6.9 2.2-6.9 2.2-2.6 6.8-2.6-6.8-6.9-2.2 6.9-2.2z" fill={url("sparkle")} stroke="#c98a1c" strokeWidth="1.4" />
          <circle className="sparkle s3" cx="160" cy="88" r="4" fill="#ffd46a" />
          <circle className="sparkle s4" cx="20" cy="96" r="3.2" fill="#ff9ab3" />
          <circle className="sparkle s5" cx="148" cy="128" r="2.6" fill="#7ee8c8" />
        </g>
      </svg>
    </span>
  );
}
