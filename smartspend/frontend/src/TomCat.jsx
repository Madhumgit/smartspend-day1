import { useId } from "react";

/**
 * TomCat — Tom/Jerry-style 2D cat mascot for SmartSpend.
 * Grey cat, big pointed ears, white muzzle, long tail, expressive face.
 * States: idle | listen | think | talk | happy | worried | shocked
 * Mouth opening driven by the `mouth` prop (0-4) from audio loudness.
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
  const url = (reference) => `url(#${reference})`;

  // Mouth shapes driven by loudness (0-4)
  const mouthPath =
    mouth === 0
      ? "M86 116q6 3 12 0" // closed
      : mouth === 1
      ? "M84 114q7 5 14 0t7 5" // slightly open
      : mouth === 2
      ? "M82 112q9 7 18 0t9 7" // open
      : mouth === 3
      ? "M80 110q11 9 22 0t11 9" // wide
      : "M78 108q13 11 26 0t13 11"; // fully open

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
      <svg className="tomcat-svg" viewBox="0 0 180 220" focusable="false">
        <defs>
          <linearGradient id={id("fur")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b0b7c3" />
            <stop offset=".5" stopColor="#8a93a0" />
            <stop offset="1" stopColor="#6e7580" />
          </linearGradient>
          <linearGradient id={id("furLight")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#d8dde4" />
            <stop offset="1" stopColor="#b0b7c3" />
          </linearGradient>
          <radialGradient id={id("skin")} cx=".3" cy=".25">
            <stop offset="0" stopColor="#fdf2e9" />
            <stop offset="1" stopColor="#e8cfa6" />
          </radialGradient>
          <linearGradient id={id("innerEar")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f4a7b9" />
            <stop offset="1" stopColor="#c95d75" />
          </linearGradient>
          <linearGradient id={id("nose")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e57373" />
            <stop offset="1" stopColor="#b71c1c" />
          </linearGradient>
          <filter id={id("shadow")} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>

        {/* Shadow */}
        <ellipse cx="90" cy="202" rx="52" ry="14" fill="#000" opacity=".18" filter={url(id("shadow"))} />

        {/* Tail (long, curling) */}
        <path
          className="tomcat-tail"
          d="M130 150q20 -10 30 5t10 25q0 12 -10 18t-24 6q-14 -2 -22 -12t-6 -22z"
          fill="none"
          stroke={url(id("fur"))}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M150 142q12 -6 18 3t3 15q0 7 -6 10t-14 2q-8 -1 -13 -7t-1 -14z"
          fill="none"
          stroke={url(id("furLight"))}
          strokeWidth="4"
          strokeLinecap="round"
          opacity=".7"
        />

        {/* Legs */}
        <g className="tomcat-legs">
          <path d="M72 168h14l-2 22q-1 6 -8 6h-6q-5 -1 -2 -14z" fill="#7d848f" stroke="#5a606a" strokeWidth="2" />
          <path d="M94 168h14l2 22q1 6 8 6h6q5 -1 2 -14z" fill="#7d848f" stroke="#5a606a" strokeWidth="2" />
          <path d="M70 188q8 -4 16 0l2 8q-1 4 -7 4t-8 -2z" fill="#fdf2e9" stroke="#e8cfa6" strokeWidth="1.5" />
          <path d="M100 188q-8 -4 -16 0l-2 8q1 4 7 4t8 -2z" fill="#fdf2e9" stroke="#e8cfa6" strokeWidth="1.5" />
        </g>

        {/* Arms */}
        <g className="tomcat-arms">
          <path d="M56 126q-10 3 -14 20l-5 12q-2 6 4 10 4 2 7 -3l8 -12z" fill="#b0b7c3" stroke="#8a93a0" strokeWidth="2" />
          <path d="M26 156q-5 -1 -7 3-1 4 2 6 3 2 5 0l3 -5z" fill="#fdf2e9" stroke="#e8cfa6" strokeWidth="1.5" />
          <path d="M124 126q10 3 14 20l5 12q2 6 -4 10-4 2-7 -3l-8 -12z" fill="#b0b7c3" stroke="#8a93a0" strokeWidth="2" />
          <path d="M154 156q5 -1 7 3 1 4 -2 6-3 2-5 0l-3 -5z" fill="#fdf2e9" stroke="#e8cfa6" strokeWidth="1.5" />
        </g>

        {/* Body */}
        <path
          d="M64 122q22 -10 48 0l10 52q-12 6 -38 2 -16 4 -30 -4z"
          fill={url(id("fur"))}
          stroke="#7d848f"
          strokeWidth="2"
        />
        {/* Belly (white) */}
        <path
          d="m76 124 12 18 12-18 8 6-6 32H78l-6-32z"
          fill="#fdf2e9"
          stroke="#e8cfa6"
          strokeWidth="1.5"
        />
        {/* Chest patch */}
        <path d="M82 128q4 0 8 4t4 8q0 4 -4 8t-8 4t-8 -4t-4 -8q0 -4 4 -8t8 -4z" fill="#fdf2e9" opacity=".9" />

        {/* Neck ruffle */}
        <path d="M70 120q4 -4 12 0t12 0l2 6q-14 4 -28 0z" fill="#fdf2e9" stroke="#e8cfa6" strokeWidth="1" />

        {/* Head base */}
        <path d="M66 92q0 -26 40 -26 40 0 40 26l-4 34q-2 12 -20 14 -18 2 -38 -2z" fill={url(id("fur"))} stroke="#7d848f" strokeWidth="2" />

        {/* Ears */}
        <g className="tomcat-ears">
          <path d="M52 90q-10 -24 -6 -40 4 16 12 26 8 10 16 8z" fill={url(id("fur"))} stroke="#6e7580" strokeWidth="2" />
          <path d="M56 86q-4 -12 -2 -22 2 8 6 14 4 6 8 6z" fill={url(id("innerEar"))} />
          <path d="M128 90q10 -24 6 -40 -4 16 -12 26 -8 10 -16 8z" fill={url(id("fur"))} stroke="#6e7580" strokeWidth="2" />
          <path d="M124 86q4 -12 2 -22 -2 8 -6 14 -4 6 -8 6z" fill={url(id("innerEar"))} />
        </g>

        {/* Face */}
        <path d="M70 98h40v20q-10 10 -40 0z" fill={url(id("skin"))} />

        <g className="tomcat-face">
          {/* Eyebrows */}
          <path className="tomcat-brow" d="M68 78q8 -5 16 0" fill="none" stroke="#3d444d" strokeWidth="3" strokeLinecap="round" />
          <path className="tomcat-brow" d="M96 78q8 -5 16 0" fill="none" stroke="#3d444d" strokeWidth="3" strokeLinecap="round" />

          {/* Eyes */}
          <ellipse cx="74" cy="86" rx="6" ry="10" fill="#2d343a" />
          <ellipse cx="106" cy="86" rx="6" ry="10" fill="#2d343a" />
          <circle cx="72" cy="82" r="2.2" fill="#fff" />
          <circle cx="104" cy="82" r="2.2" fill="#fff" />
          <circle cx="78" cy="90" r="1.4" fill="#b0b7c3" />
          <circle cx="102" cy="90" r="1.4" fill="#b0b7c3" />

          {/* Nose */}
          <path className="tomcat-nose" d="M86 98q2 -2 4 0t2 2q0 2 -2 2t-4 -2t-2 -2z" fill={url(id("nose"))} />

          {/* Whiskers */}
          <g className="tomcat-whiskers">
            <path d="M82 102q-12 0 -24 -2" fill="none" stroke="#4a5058" strokeWidth="1.2" opacity=".7" />
            <path d="M82 106q-10 2 -22 4" fill="none" stroke="#4a5058" strokeWidth="1.2" opacity=".7" />
            <path d="M82 110q-8 4 -20 6" fill="none" stroke="#4a5058" strokeWidth="1.2" opacity=".7" />
            <path d="M98 102q12 0 24 -2" fill="none" stroke="#4a5058" strokeWidth="1.2" opacity=".7" />
            <path d="M98 106q10 2 22 4" fill="none" stroke="#4a5058" strokeWidth="1.2" opacity=".7" />
            <path d="M98 110q8 4 20 6" fill="none" stroke="#4a5058" strokeWidth="1.2" opacity=".7" />
          </g>

          {/* Mouth (talking driven) */}
          <path className="tomcat-mouth" d={mouthPath} fill="none" stroke="#4a372b" strokeWidth="2.2" strokeLinecap="round" />

          {/* Open mouth when talking */}
          <path className="tomcat-mouth-open" d="M84 108q10 10 20 0t10 10q0 8 -10 8t-20 -8z" fill="#4a372b" opacity="0" />

          {/* Shocked mouth (small open oval) */}
          <ellipse className="tomcat-mouth-shocked" cx="90" cy="108" rx="5" ry="4" fill="#4a372b" opacity="0" />

          {/* Worried mouth (small wavy line) */}
          <path className="tomcat-mouth-worried" d="M84 112q4 -2 8 0t4 -2" fill="none" stroke="#4a372b" strokeWidth="2" strokeLinecap="round" opacity="0" />

          {/* Happy smile (extra) */}
          <path className="tomcat-mouth-happy" d="M82 114q8 8 16 0" fill="none" stroke="#4a372b" strokeWidth="2" strokeLinecap="round" opacity="0" />
        </g>

        {/* Cheeks */}
        <circle cx="72" cy="98" r="3" fill="#f4a7b9" opacity="0.5" />
        <circle cx="108" cy="98" r="3" fill="#f4a7b9" opacity="0.5" />

        {/* Head highlight */}
        <path d="M74 96q2 -6 10 -4t10 4" fill="none" stroke="#d8dde4" strokeWidth="2" strokeLinecap="round" opacity=".6" />
      </svg>
    </span>
  );
}
