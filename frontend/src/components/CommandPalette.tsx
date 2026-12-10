import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Command,
  Eraser,
  Flame,
  Home,
  Keyboard,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Timer,
  Trash2,
  GitCompare,
} from "lucide-react";

import { useAppDispatch, useAppSelector } from "../store";
import { setCommandOpen, setShortcutsOpen, toggleTheme } from "../store/ui";
import { clearFilters } from "../store/filter";
import {
  END_FILTER_KEY,
  START_FILTER_KEY,
  TEXT_FILTER_KEY,
} from "../const";
import { getTickStuff } from "../tick";

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
  keywords?: string;
}

export function CommandPalette() {
  const open = useAppSelector((s) => s.ui.commandOpen);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { setToLastnTicks, setTimeParam } = getTickStuff();

  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const close = () => dispatch(setCommandOpen(false));

  const actions: PaletteAction[] = useMemo(() => {
    const go = (path: string) => {
      navigate(path);
      close();
    };

    const setText = (text: string) => {
      searchParams.set(TEXT_FILTER_KEY, text);
      setSearchParams(searchParams);
      go(`/?${searchParams}`);
    };

    const base: PaletteAction[] = [
      {
        id: "home",
        group: "Navigate",
        label: "Go to dashboard",
        icon: <Home size={15} />,
        run: () => go("/"),
      },
      {
        id: "graph",
        group: "Navigate",
        label: "Open graph view",
        hint: "G",
        icon: <Flame size={15} />,
        run: () => go(`/corrie?${searchParams}`),
      },
      {
        id: "diff",
        group: "Navigate",
        label: "Open diff view",
        hint: "D",
        icon: <GitCompare size={15} />,
        run: () => go(`/diff/?${searchParams}`),
      },
      {
        id: "theme",
        group: "Interface",
        label: "Toggle dark / light theme",
        icon: <Sun size={15} />,
        run: () => {
          dispatch(toggleTheme());
          close();
        },
      },
      {
        id: "shortcuts",
        group: "Interface",
        label: "Keyboard shortcuts",
        hint: "?",
        icon: <Keyboard size={15} />,
        run: () => {
          dispatch(setShortcutsOpen(true));
          close();
        },
      },
      {
        id: "refresh",
        group: "Traffic",
        label: "Refresh flows",
        hint: "R",
        icon: <RefreshCw size={15} />,
        run: () => {
          window.dispatchEvent(new Event("lotus:refresh"));
          close();
        },
      },
      {
        id: "last5",
        group: "Traffic",
        label: "Select the last 5 ticks",
        hint: "A",
        icon: <Timer size={15} />,
        run: () => {
          setToLastnTicks(5);
          close();
        },
      },
      {
        id: "cleartime",
        group: "Traffic",
        label: "Clear the time selection",
        hint: "C",
        icon: <Eraser size={15} />,
        run: () => {
          setTimeParam(null, START_FILTER_KEY);
          setTimeParam(null, END_FILTER_KEY);
          close();
        },
      },
      {
        id: "clearfilters",
        group: "Traffic",
        label: "Clear every tag / flag filter",
        icon: <Trash2 size={15} />,
        run: () => {
          dispatch(clearFilters());
          close();
        },
      },
    ];

    if (query.trim()) {
      base.unshift({
        id: "search",
        group: "Search",
        label: `Search traffic for “${query.trim()}”`,
        icon: <Search size={15} />,
        run: () => setText(query.trim()),
        keywords: "regex query flow",
      });
    }

    return base;
  }, [query, searchParams]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => {
      if (a.id === "search") return true;
      const haystack = `${a.label} ${a.group} ${a.keywords ?? ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${index}"]`
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [index, open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      filtered[index]?.run();
    }
  };

  if (!open) return null;

  let lastGroup = "";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm"
      onMouseDown={close}
      role="presentation"
    >
      <div
        className="w-full max-w-xl animate-slide-up overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Command size={16} className="text-gold" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search flows, jump, toggle…"
            className="flex-1 bg-transparent text-sm text-fg placeholder:text-dim focus:outline-none"
            aria-label="Command palette search"
          />
          <span className="kbd">ESC</span>
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto py-2">
          {filtered.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-muted">
              No matching command.
            </div>
          )}
          {filtered.map((action, i) => {
            const header = action.group !== lastGroup ? action.group : null;
            lastGroup = action.group;
            return (
              <div key={action.id}>
                {header && (
                  <div className="px-4 pb-1 pt-2 micro">{header}</div>
                )}
                <button
                  type="button"
                  data-index={i}
                  onMouseEnter={() => setIndex(i)}
                  onClick={action.run}
                  className={`flex w-full items-center gap-3 border-l-2 px-4 py-2.5 text-left text-[13px] transition-colors ${
                    i === index
                      ? "border-l-gold bg-raised text-fg"
                      : "border-l-transparent text-muted hover:bg-raised/60 hover:text-fg"
                  }`}
                >
                  <span className={i === index ? "text-gold" : "text-dim"}>
                    {action.icon}
                  </span>
                  <span className="flex-1 truncate">{action.label}</span>
                  {action.hint && <span className="kbd">{action.hint}</span>}
                  <ArrowRight
                    size={13}
                    className={i === index ? "text-gold" : "text-transparent"}
                  />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[10px] text-dim">
          <span className="flex items-center gap-1.5">
            <span className="kbd">↑</span>
            <span className="kbd">↓</span> navigate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="kbd">↵</span> run
          </span>
          <span className="ml-auto font-mono uppercase tracking-[0.18em]">
            Lotus command
          </span>
        </div>
      </div>
    </div>
  );
}
