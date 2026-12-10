import classNames from "classnames";
import Color from "color";

const tagColorMap: Record<string, string> = {
  tcp: "#bccccb",
  udp: "#8eac50",
  http: "#8eac50",
  "flag-in": "#8eac50",
  "flag-out": "#beb775",
  "flagid-in": "#795c11",
  "flagid-out": "#795c11",
  blocked: "#c9705f",
  suricata: "#beb775",
  starred: "#beb775",
  enemy: "#c9705f",
  fishy: "#beb775",
};

// Keep generated colours inside the Lotus olive/green range so unknown tags
// never break the palette.
const computeColorFromString = (str: string) => {
  const hash = Array.from(str).reduce(
    (h, char) => (0 | (31 * h + char.charCodeAt(0))) >>> 0,
    0
  );
  const hue = 55 + (hash % 95); // 55° – 150°
  return Color(`hsl(${hue}, 38%, 58%)`).hex();
};

export function tagToColor(tag: string) {
  return tagColorMap[tag] ?? computeColorFromString(tag);
}

export type TagMode = "default" | "included" | "excluded" | "disabled";

interface TagProps {
  tag: string;
  mode?: TagMode;
  color?: string;
  onClick?: () => void;
  className?: string;
  title?: string;
}

export const Tag = ({
  tag,
  mode = "default",
  color,
  onClick,
  className,
  title,
}: TagProps) => {
  const base = color ?? tagToColor(tag);
  const c = Color(base);

  let background = c.alpha(0.12).rgb().string();
  let text = `color-mix(in srgb, ${c.hex()} 62%, rgb(var(--fg)))`;
  let border = c.alpha(0.28).rgb().string();

  if (mode === "included") {
    background = c.alpha(0.9).rgb().string();
    text = c.isDark() ? "#f2f3ea" : "#101208";
    border = c.hex();
  } else if (mode === "excluded") {
    background = "rgb(var(--raised))";
    text = "#c9705f";
    border = "rgba(201,112,95,0.55)";
  } else if (mode === "disabled") {
    background = "transparent";
    text = "rgb(var(--muted))";
    border = "rgb(var(--line))";
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? tag}
      disabled={!onClick}
      className={classNames(
        "chip transition-colors duration-150",
        onClick && "hover:brightness-110 cursor-pointer",
        !onClick && "cursor-default",
        mode === "excluded" && "line-through",
        className
      )}
      style={{ backgroundColor: background, color: text, borderColor: border }}
    >
      {tag}
    </button>
  );
};
