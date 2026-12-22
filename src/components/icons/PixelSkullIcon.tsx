import { IconBaseProps } from "react-icons";

// An original 16x16 pixel-art horned skull, used as the Freedoom app's icon.
// One character per pixel; "." is transparent. Its colours are its own, so
// it ignores the `color` prop that one-colour icons use.
const ART = [
  ".k............k.",
  ".kh..........hk.",
  ".khk........khk.",
  "..khk.kkkk.khk..",
  "..kHhkbbbbkhHk..",
  "...kkbbbbbbkk...",
  "...ksbbbbbbsk...",
  "..ksbbbbbbbbsk..",
  "..ksbbbbbbbbsk..",
  "..kkkkkbbkkkkk..",
  "..kkeEkbbkEekk..",
  "..kkkkkbbkkkkk..",
  "...kbbbkkbbbk...",
  "....kbbbbbbk....",
  "....kbkbbkbk....",
  ".....kkkkkk.....",
];

const PALETTE: Record<string, string> = {
  k: "#1b1012", // outline
  b: "#eadfc8", // bone
  s: "#bfae8e", // bone in shadow
  h: "#8c3a1c", // horn
  H: "#c65a2a", // horn, lit
  e: "#ff6a00", // eye glow
  E: "#ffd85a", // eye, brightest
};

const PIXELS = ART.length;

// One rect per run of same-coloured pixels in a row.
const RECTS = ART.flatMap((row, y) => {
  const rects: { x: number; y: number; width: number; fill: string }[] = [];
  for (let x = 0; x < row.length; ) {
    let end = x + 1;
    while (end < row.length && row[end] === row[x]) end++;
    if (row[x] !== ".") {
      rects.push({ x, y, width: end - x, fill: PALETTE[row[x]] });
    }
    x = end;
  }
  return rects;
});

export default function PixelSkullIcon(props: IconBaseProps) {
  const { size = "1em", style, className, title } = props;

  // Given a size in px, draw each art pixel as a whole number of screen
  // pixels (centred in the box) so the pixels stay square and sharp.
  const px =
    typeof size === "number"
      ? size
      : /^\d+(\.\d+)?px$/.test(size)
        ? parseFloat(size)
        : null;
  const scale = px ? Math.max(1, Math.floor(px / PIXELS)) : null;
  const span = px && scale ? px / scale : PIXELS;
  const offset = (PIXELS - span) / 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`${offset} ${offset} ${span} ${span}`}
      shapeRendering="crispEdges"
      style={style}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      {RECTS.map((rect, i) => (
        <rect
          key={i}
          x={rect.x}
          y={rect.y}
          width={rect.width}
          height={1}
          fill={rect.fill}
        />
      ))}
    </svg>
  );
}
