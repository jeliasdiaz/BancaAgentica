import { buildSprite, describeTraits, SPRITE_SIZE } from "@/lib/sprite";
import type { SpriteTrait } from "@/domain/personas/personas";

/**
 * The pixel character. `changeKey` restarts the hop when the leading profile changes; the idle
 * breathing and the hop are off under prefers-reduced-motion (see .sprite-* in globals.css).
 */
export function PersonaSprite({
  traits,
  color,
  name,
  changeKey,
  className = "",
}: {
  traits: readonly SpriteTrait[];
  color?: string;
  name: string | null;
  changeKey: string;
  className?: string;
}) {
  const pixels = buildSprite(traits, color);
  const extra = describeTraits(traits);
  const label = name ? `Tu muñequito: ${name}${extra ? `, ${extra}` : ""}` : "Tu muñequito, todavía sin perfil";

  return (
    <div className={`sprite-stage ${className}`}>
      <svg
        key={changeKey}
        viewBox={`0 0 ${SPRITE_SIZE} ${SPRITE_SIZE}`}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
        className="sprite-hop block size-full"
      >
        <g className="sprite-breathe">
          {pixels.map((p, i) => (
            <rect key={i} x={p.x} y={p.y} width={1.02} height={1.02} fill={p.fill} />
          ))}
        </g>
      </svg>
    </div>
  );
}
