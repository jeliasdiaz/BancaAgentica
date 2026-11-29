// One big drawing per "Cómo funciona" screen. Lines only, in the theme's tokens (currentColor and
// the --accent / --wait / --stop variables), so a new palette in globals.css repaints them.

type Art = "question" | "rules" | "paths" | "try";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function TourArt({ art }: { art: Art }) {
  return (
    <div aria-hidden className="mx-auto flex size-44 items-center justify-center rounded-[40px] bg-accent-tint text-accent">
      <svg viewBox="0 0 120 120" className="size-32">
        {art === "question" ? <Question /> : art === "rules" ? <Rules /> : art === "paths" ? <Paths /> : <Try />}
      </svg>
    </div>
  );
}

/** A robot reaching for a phone with a wallet on it. */
function Question() {
  return (
    <g {...stroke}>
      <rect x="62" y="22" width="40" height="72" rx="8" />
      <rect x="70" y="44" width="24" height="18" rx="4" />
      <path d="M70 50h24" />
      <rect x="14" y="48" width="34" height="28" rx="8" />
      <path d="M31 48v-8" />
      <circle cx="31" cy="37" r="3" />
      <circle cx="25" cy="61" r="2.5" fill="currentColor" />
      <circle cx="37" cy="61" r="2.5" fill="currentColor" />
      <path d="M48 66h12" />
      <path d="M78 74c0-4 6-4 6-8s-2-5-4-5-4 1-4 3" stroke="var(--wait)" />
      <circle cx="80" cy="82" r="1.5" fill="var(--wait)" stroke="var(--wait)" />
    </g>
  );
}

/** A signed sheet of rules with a shield. */
function Rules() {
  return (
    <g {...stroke}>
      <rect x="22" y="16" width="58" height="78" rx="8" />
      <path d="M34 34h34M34 48h34M34 62h20" />
      <path d="M34 80c4-6 8 4 12-2s6 2 10-1" />
      <path d="M86 52l16 6v14c0 12-8 19-16 22-8-3-16-10-16-22V58z" fill="var(--surface)" />
      <path d="M79 74l5 5 10-11" />
    </g>
  );
}

/** One request splitting into three roads: go, ask, stop. */
function Paths() {
  return (
    <g {...stroke}>
      <circle cx="22" cy="60" r="9" />
      <path d="M31 60h18" />
      <path d="M49 60c10 0 14-30 30-30h8" stroke="var(--accent)" />
      <path d="M49 60h38" stroke="var(--wait)" />
      <path d="M49 60c10 0 14 30 30 30h8" stroke="var(--stop)" />
      <path d="M90 24l8 6-8 6" stroke="var(--accent)" />
      <circle cx="96" cy="60" r="7" stroke="var(--wait)" />
      <path d="M96 57v4" stroke="var(--wait)" />
      <path d="M90 84l12 12M102 84L90 96" stroke="var(--stop)" />
    </g>
  );
}

/** A finger pressing a big button. */
function Try() {
  return (
    <g {...stroke}>
      <rect x="18" y="30" width="84" height="40" rx="20" />
      <path d="M50 50l8 8 14-16" />
      <path d="M66 112V84a6 6 0 0 1 12 0v12l14 3c4 1 6 4 6 8v5" />
    </g>
  );
}
