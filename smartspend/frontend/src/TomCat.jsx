import { useId } from "react";

/**
 * TomCat — simple flat 2D cat voice assistant for SmartSpend.
 *
 * Clean flat shapes: blue-grey body, white muzzle/belly/paws, big ears
 * (pink inside), yellow eyes, crossed arms, curled tail with white tip.
 *
 * Mouth: simple closed smile normally. While speaking, a big simple open
 * mouth (white outside, red inside, pink tongue) opens under the nose and
 * scales with voice loudness (`mouth` 0-4 from AssistantContext).
 * Hands/legs shake when worried/shocked and tap while talking (CSS).
 *
 * emotion: happy | excited | worried | shocked | think | listen | idle
 * gesture: wave | point | nod | jump | shrug | idle
 */
export default function TomCat({
  emotion = "idle",
  gesture = "idle",
  talking = false,
  listening = false,
  mouth = 0,
  className = "",
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (name) => `${name}-${uid}`;

  const classes = [
    "tomcat-character",
    `emo-${emotion}`,
    `gest-${gesture}`,
    talking ? "is-talking" : "",
    listening ? "is-listening" : "",
    mouth ? `mouth-${mouth}` : "",
    className,
  ].filter(Boolean).join(" ");

  return (
    <span className={classes} aria-hidden="true">
      <svg className="tomcat-svg" viewBox="0 0 200 240" focusable="false">
        <defs>
          <filter id={id("shadow")} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        {/* Ground shadow */}
        <ellipse cx="102" cy="233" rx="44" ry="7" fill="#000" opacity=".16" filter={`url(#${id("shadow")})`} />

        {/* Tail: simple curl to the left, white tip */}
        <g className="tomcat-tail">
          <path d="M90 198q-36 8 -54 -8q-10 -10 -6 -22" fill="none" stroke="#26394f" strokeWidth="13" strokeLinecap="round" />
          <path d="M90 198q-36 8 -54 -8q-10 -10 -6 -22" fill="none" stroke="#5b7d9f" strokeWidth="9" strokeLinecap="round" />
          <path d="M38 178q5 4 4 10" fill="none" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" />
        </g>

        {/* Legs: simple tapered shapes, white pointed feet */}
        <g className="tomcat-leg tomcat-leg-l">
          <path d="M90 188h14l-3 38q-1 6 -7 6t-7 -6z" fill="#5b7d9f" stroke="#26394f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M86 224q8 -4 15 -1l3 9q-8 3 -14 0q-5 -3 -4 -8z" fill="#ffffff" stroke="#26394f" strokeWidth="2" />
        </g>
        <g className="tomcat-leg tomcat-leg-r">
          <path d="M110 188h14l2 38q1 6 -6 6t-7 -6z" fill="#5b7d9f" stroke="#26394f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M110 224q8 -4 15 -1l3 9q-8 3 -14 0q-5 -3 -4 -8z" fill="#ffffff" stroke="#26394f" strokeWidth="2" />
        </g>

        {/* Body: simple tall rounded shape */}
        <path
          d="M82 118q24 -10 48 0q10 34 6 74q-18 10 -48 4q-20 -5 -22 -30q-2 -22 16 -48z"
          fill="#5b7d9f"
          stroke="#26394f"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {/* Belly: plain light oval */}
        <ellipse cx="107" cy="168" rx="23" ry="40" fill="#d9dee6" stroke="#26394f" strokeWidth="2" />

        {/* Crossed arms: two simple thick bars */}
        <g className="tomcat-arm tomcat-arm-l">
          <path d="M84 134q-14 6 -18 20" fill="none" stroke="#26394f" strokeWidth="16" strokeLinecap="round" />
          <path d="M84 134q-14 6 -18 20" fill="none" stroke="#5b7d9f" strokeWidth="12" strokeLinecap="round" />
          <path d="M70 152q26 2 58 -8" fill="none" stroke="#26394f" strokeWidth="16" strokeLinecap="round" />
          <path d="M70 152q26 2 58 -8" fill="none" stroke="#5b7d9f" strokeWidth="12" strokeLinecap="round" />
          <ellipse cx="130" cy="144" rx="9" ry="6" fill="#ffffff" stroke="#26394f" strokeWidth="2" transform="rotate(-14 130 144)" />
        </g>
        <g className="tomcat-arm tomcat-arm-r">
          <path d="M128 134q14 6 18 20" fill="none" stroke="#26394f" strokeWidth="16" strokeLinecap="round" />
          <path d="M128 134q14 6 18 20" fill="none" stroke="#5b7d9f" strokeWidth="12" strokeLinecap="round" />
          <path d="M142 158q-26 2 -56 -6" fill="none" stroke="#26394f" strokeWidth="16" strokeLinecap="round" />
          <path d="M142 158q-26 2 -56 -6" fill="none" stroke="#5b7d9f" strokeWidth="12" strokeLinecap="round" />
          <ellipse cx="84" cy="152" rx="9" ry="6" fill="#ffffff" stroke="#26394f" strokeWidth="2" transform="rotate(12 84 152)" />
        </g>

        {/* Head */}
        <g className="tomcat-head">
          {/* Ears: big, simple, pink inside */}
          <g className="tomcat-ears">
            <path d="M64 58q-12 -26 -6 -38q12 8 20 22q6 11 2 18z" fill="#5b7d9f" stroke="#26394f" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M66 52q-6 -14 -4 -22q6 6 10 13q3 6 -1 10z" fill="#ef8fb5" />
            <path d="M126 52q0 -22 10 -30q6 12 4 26q-2 10 -10 11z" fill="#5b7d9f" stroke="#26394f" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M128 46q1 -12 5 -18q4 8 3 15q-1 7 -6 8z" fill="#ef8fb5" />
          </g>

          {/* Head base: simple round shape */}
          <path
            d="M62 72q4 -34 42 -36q38 2 42 34q3 26 -12 42q-14 12 -32 10q-20 -2 -30 -18q-10 -14 -10 -32z"
            fill="#5b7d9f"
            stroke="#26394f"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Hair tuft: 2 simple spikes */}
          <path d="M94 38q0 -8 6 -11M104 37q3 -7 9 -8" fill="none" stroke="#26394f" strokeWidth="2.4" strokeLinecap="round" />

          {/* White muzzle: one simple rounded shape */}
          <path
            d="M84 88q18 -8 40 -2q14 4 16 14q2 12 -10 18q-16 6 -32 0q-14 -6 -16 -16q0 -10 2 -14z"
            fill="#ffffff"
            stroke="#26394f"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          <g className="tomcat-face">
            {/* Brows */}
            <path className="tomcat-brow" d="M76 54q9 -5 18 -1" fill="none" stroke="#22364c" strokeWidth="3" strokeLinecap="round" />
            <path className="tomcat-brow" d="M108 52q9 -3 17 1" fill="none" stroke="#22364c" strokeWidth="3" strokeLinecap="round" />

            {/* Yellow eyes: simple ovals, pupils glancing right */}
            <g className="tomcat-eyes">
              <ellipse cx="88" cy="66" rx="7" ry="11" fill="#f7e13c" stroke="#22364c" strokeWidth="1.8" />
              <ellipse cx="116" cy="64" rx="7" ry="11" fill="#f7e13c" stroke="#22364c" strokeWidth="1.8" />
              <circle cx="91" cy="69" r="3.4" fill="#14181d" />
              <circle cx="119" cy="67" r="3.4" fill="#14181d" />
              <circle cx="92.5" cy="67" r="1.2" fill="#fff" />
              <circle cx="120.5" cy="65" r="1.2" fill="#fff" />
            </g>

            {/* Nose: simple black shape */}
            <path d="M120 90q5 -3 10 0q2 5 -3 7q-6 1 -8 -3q-1 -3 1 -4z" fill="#14181d" />

            {/* Whiskers: 2 per side, simple */}
            <g className="tomcat-whiskers">
              <path d="M116 100q14 -3 26 -7" fill="none" stroke="#22364c" strokeWidth="1.4" opacity=".7" />
              <path d="M118 108q12 0 24 3" fill="none" stroke="#22364c" strokeWidth="1.4" opacity=".7" />
              <path d="M92 104q-12 -1 -24 -5" fill="none" stroke="#22364c" strokeWidth="1.4" opacity=".7" />
              <path d="M92 110q-10 2 -20 5" fill="none" stroke="#22364c" strokeWidth="1.4" opacity=".7" />
            </g>

            {/* Closed mouth: simple smile */}
            <path className="tomcat-mouth" d="M104 108q10 7 22 3" fill="none" stroke="#8e1f3a" strokeWidth="2.6" strokeLinecap="round" />

            {/* Speaking mouth: ONE simple open shape under the nose.
                White outside, red inside, pink tongue.
                CSS shows it while talking and scales it by mouth-1..4. */}
            <g className="tomcat-mouth-open">
              <path
                d="M102 102q14 -5 28 0q4 12 -4 20q-11 7 -22 2q-9 -4 -9 -14q1 -6 7 -8z"
                fill="#ffffff"
                stroke="#8e1f3a"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path
                d="M107 109q9 -3 18 0q1 8 -6 12q-8 3 -13 -2q-4 -5 -2 -9q1 -1 3 -1z"
                fill="#c1273f"
              />
              <ellipse cx="116" cy="118" rx="6" ry="3.5" fill="#ef7d92" />
            </g>

            {/* Shocked mouth: simple red oval */}
            <ellipse className="tomcat-mouth-shocked" cx="115" cy="110" rx="6" ry="5" fill="#c1273f" stroke="#8e1f3a" strokeWidth="1.6" />

            {/* Worried mouth: simple wavy line */}
            <path className="tomcat-mouth-worried" d="M104 112q5 -3 10 0t10 0" fill="none" stroke="#8e1f3a" strokeWidth="2.2" strokeLinecap="round" />

            {/* Happy smile */}
            <path className="tomcat-mouth-happy" d="M102 106q12 11 26 5" fill="none" stroke="#8e1f3a" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        </g>
      </svg>
    </span>
  );
}
