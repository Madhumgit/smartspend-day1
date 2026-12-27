import { useId } from "react";

/**
 * Kiko — original 2D anime-style ninja money buddy for SmartSpend.
 * Short teal hair, dark green hooded jacket, gold coin pendant, small savings pouch.
 * States: idle | listen | think | talk | happy | worried | shocked
 * Mouth opening driven by the `mouth` prop (0-4) from audio loudness.
 *
 * emotion: happy | excited | worried | shocked | think | listen | idle
 * gesture: wave | point | nod | jump | shrug | idle
 */
export default function Kiko({
  emotion = "idle",
  gesture = "idle",
  talking = false,
  listening = false,
  mouth = 0,
  className = "",
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (name) => `${name}-${uid}`;
  const url = (reference) => `url(#${reference})`;

  const mouthPath = mouth === 0
    ? "M84 106q6 4 12 0"                       // closed smile
    : mouth === 1
    ? "M84 104q6 6 12 0t12 0"                  // slightly open
    : mouth === 2
    ? "M84 102q8 8 16 0t8 8"                   // open
    : mouth === 3
    ? "M84 100q10 10 20 0t10 10"                // wide open
    : "M84 98q12 12 24 0t12 12";                // fully open

  const classes = [
    "kiko-character",
    `emo-${emotion}`,
    `gest-${gesture}`,
    talking ? "is-talking" : "",
    listening ? "is-listening" : "",
    className,
  ].filter(Boolean).join(" ");

  return (
    <span className={classes} aria-hidden="true">
      <svg className="kiko-svg" viewBox="0 0 180 220" focusable="false">
        <defs>
          <linearGradient id={id("hair")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#00b4d8" />
            <stop offset=".5" stopColor="#0077b6" />
            <stop offset="1" stopColor="#023e8a" />
          </linearGradient>
          <linearGradient id={id("hood")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1b4332" />
            <stop offset="1" stopColor="#14532d" />
          </linearGradient>
          <linearGradient id={id("jacket")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2d6a4f" />
            <stop offset="1" stopColor="#1b4332" />
          </linearGradient>
          <radialGradient id={id("skin")} cx=".35" cy=".25">
            <stop offset="0" stopColor="#ffe0bd" />
            <stop offset="1" stopColor="#ffcd94" />
          </radialGradient>
          <linearGradient id={id("coin")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffd700" />
            <stop offset="1" stopColor="#b8860b" />
          </linearGradient>
          <linearGradient id={id("pouch")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8d6e63" />
            <stop offset="1" stopColor="#5d4037" />
          </linearGradient>
          <filter id={id("shadow")} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        {/* Shadow */}
        <ellipse cx="90" cy="200" rx="50" ry="12" fill="#000" opacity=".2" filter={url(id("shadow"))} />

        {/* Legs */}
        <g className="kiko-legs">
          <path d="M70 168h16l-2 26q-1 6-9 6h-8q-6-2-2-10z" fill="#3d3d3d" stroke="#222" strokeWidth="2" />
          <path d="M94 168h16l2 26q1 6 9 6h8q6-2 2-10z" fill="#3d3d3d" stroke="#222" strokeWidth="2" />
        </g>

        {/* Arms */}
        <g className="kiko-arms">
          <path d="M58 124q-12 4-18 22l-6 12q-2 6 4 10 5 3 8-4l10-14z" fill={url(id("jacket"))} stroke="#1b4332" strokeWidth="2" />
          <path d="M28 152q-6-2-8 4-2 5 2 8 5 3 8-1l4-6z" fill={url(id("skin"))} stroke="#d4a373" strokeWidth="1.5" />
          <path d="M122 124q12 4 18 22l6 12q2 6 -4 10 -5 3 -8-4l-10-14z" fill={url(id("jacket"))} stroke="#1b4332" strokeWidth="2" />
          <path d="M152 152q6-2 8 4 2 5 -2 8 -5 3 -8-1l-4-6z" fill={url(id("skin"))} stroke="#d4a373" strokeWidth="1.5" />
        </g>

        {/* Torso */}
        <path d="M68 120q20 -10 44 0l12 56q-14 8 -36 4 -18 5 -34 -4z" fill={url(id("jacket"))} stroke="#14532d" strokeWidth="2" />
        <path d="m80 120 10 16 10-16 8 4-8 34H84l-8-34z" fill="#fff8e1" stroke="#d7ccc8" strokeWidth="1.5" />
        <path d="m84 120 6 16 6-16 6 3-6 24H86l-6-24z" fill={url(id("coin"))} opacity=".6" />

        {/* Gold coin pendant */}
        <circle cx="90" cy="146" r="8" fill={url(id("coin"))} stroke="#b8860b" strokeWidth="2" />
        <path d="M86 142q4 0 8 0t8 0" fill="none" stroke="#fff" strokeWidth="1" opacity=".6" />
        <path d="M90 150q0 -4 -8 0t-8 0" fill="none" stroke="#fff" strokeWidth="1" opacity=".6" />

        {/* Savings pouch */}
        <path d="M104 148q-3 -8 -9 -8 -9 0 -9 8l-2 10q0 4 4 6 4 2 8 2t8 -2q4 -2 4 -6z" fill={url(id("pouch"))} stroke="#5d4037" strokeWidth="2" />
        <path d="M104 146q-2 0 -2 2t2 2t2 -2t-2 -2z" fill="#d4a373" />

        {/* Neck/collar */}
        <path d="M74 120q4 -4 12 0t12 0l2 4q-12 4 -26 0z" fill="#d4a373" stroke="#b8860b" strokeWidth="1" />

        {/* Face base */}
        <path d="M72 96q0 -24 36 -24 36 0 36 24l-4 32q-2 10 -18 12 -16 2 -36 -2z" fill={url(id("skin"))} stroke="#d4a373" strokeWidth="2" />

        {/* Hair (teal, short, spiky) */}
        <path className="kiko-hair" d="M56 80q-4 -20 12 -28 14 -6 28 2l2 24q-4 -4 -8 -4 -6 0 -8 6z" fill={url(id("hair"))} stroke="#023e8a" strokeWidth="2" />
        <path d="M72 60q4 -16 16 -12 12 4 12 16" fill="none" stroke={url(id("hair"))} strokeWidth="2" strokeLinecap="round" opacity=".8" />
        <path d="M108 72q-2 -16 -12 -16 -10 0 -10 14" fill="none" stroke={url(id("hair"))} strokeWidth="2" strokeLinecap="round" opacity=".8" />

        {/* Hood */}
        <path className="kiko-hood" d="M48 80q-6 -12 -12 -8 -6 4 -6 10 0 12 12 12t12 -12q6 -4 6 -10z" fill={url(id("hood"))} stroke="#0d3b1e" strokeWidth="2" />
        <path d="M132 80q6 -12 12 -8 6 4 6 10 0 12 -12 12t-12 -12q-6 -4 -6 -10z" fill={url(id("hood"))} stroke="#0d3b1e" strokeWidth="2" />

        {/* Face */}
        <path d="M76 100h28v16q-10 8 -28 0z" fill={url(id("skin"))} />

        <g className="kiko-face">
          {/* Brows */}
          <path className="kiko-brow" d="M70 80q8 -6 16 0" fill="none" stroke="#2d3a2a" strokeWidth="3" strokeLinecap="round" />
          <path className="kiko-brow" d="M94 80q8 -6 16 0" fill="none" stroke="#2d3a2a" strokeWidth="3" strokeLinecap="round" />

          {/* Eyes */}
          <ellipse cx="74" cy="88" rx="6" ry="9" fill="#2d3a2a" />
          <ellipse cx="106" cy="88" rx="6" ry="9" fill="#2d3a2a" />
          <circle cx="72" cy="84" r="2" fill="#fff" />
          <circle cx="104" cy="84" r="2" fill="#fff" />
          <circle cx="78" cy="92" r="1.2" fill="#00b4d8" />
          <circle cx="102" cy="92" r="1.2" fill="#00b4d8" />

          {/* Mouth (talking driven) */}
          <path className="kiko-mouth" d={mouthPath} fill="none" stroke="#5d4037" strokeWidth="2.5" strokeLinecap="round" />

          {/* Shocked mouth (open oval) */}
          <ellipse className="kiko-mouth-shocked" cx="90" cy="104" rx="5" ry="4" fill="#5d4037" opacity="0" />

          {/* Worried line */}
          <path className="kiko-mouth-worried" d="M82 110q8 -4 16 0" fill="none" stroke="#5d4037" strokeWidth="2" strokeLinecap="round" opacity="0" />
        </g>

        {/* Cheek blush */}
        <circle cx="74" cy="98" r="3" fill="#ff9aa2" opacity="0.6" />
        <circle cx="106" cy="98" r="3" fill="#ff9aa2" opacity="0.6" />
      </svg>
    </span>
  );
}
