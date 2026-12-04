import { identiconCells } from "./identicon";
import { cx } from "./ui";

// A pixel identicon in the app palette: steel and kraft cells on the raised neutral tile.
// The corner radius scales with the size: 8px at 32px.
export function PixelAvatar({
  seed,
  size = 32,
  className,
}: {
  seed: string;
  size?: number;
  className?: string;
}) {
  const cells = identiconCells(seed);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 7 7"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={cx("shrink-0", className)}
    >
      <rect width="7" height="7" rx="1.75" className="fill-raised" />
      {cells.map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={c.x + 1}
          y={c.y + 1}
          width="1"
          height="1"
          className={c.tone === "a" ? "fill-id-a" : "fill-id-b"}
        />
      ))}
    </svg>
  );
}
