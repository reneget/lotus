import classNames from "classnames";

export interface SegmentedProps {
  options: string[];
  value: string;
  onChange: (option: string) => void;
  className?: string;
  size?: "sm" | "md";
}

export function Segmented({
  options,
  value,
  onChange,
  className,
  size = "md",
}: SegmentedProps) {
  return (
    <div
      className={classNames(
        "inline-flex items-center rounded-full border border-line bg-bg/60 p-0.5",
        className
      )}
    >
      {options.map((option) => {
        const active = option === value;
        return (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            className={classNames(
              "rounded-full font-mono uppercase tracking-[0.08em] transition-colors duration-150",
              size === "sm" ? "px-2.5 py-1 text-[9.5px]" : "px-3 py-1.5 text-[10px]",
              active
                ? "bg-gold text-[#101208]"
                : "text-muted hover:text-fg"
            )}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}
