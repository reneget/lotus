import { useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Command,
  Database,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Timer,
  Keyboard,
  GitCompare,
  Eraser,
  Flame,
  Menu,
} from "lucide-react";
import { useHotkeys } from "react-hotkeys-hook";

import { APP_TAGLINE } from "../const";
import { LotusWordmark } from "./Logo";
import { useAppDispatch, useAppSelector } from "../store";
import {
  setCommandOpen,
  setShortcutsOpen,
  setSidebarOpen,
  toggleTheme,
} from "../store/ui";
import { getTickStuff } from "../tick";
import { useGetTickInfoQuery } from "../api";
import { END_FILTER_KEY, START_FILTER_KEY } from "../const";

export function Header() {
  const dispatch = useAppDispatch();
  const theme = useAppSelector((s) => s.ui.theme);
  const sidebarOpen = useAppSelector((s) => s.ui.sidebarOpen);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentTick } = getTickStuff();
  const { data: tickInfo } = useGetTickInfoQuery(undefined, {
    pollingInterval: 30000,
  });

  useHotkeys("mod+k", (e) => {
    e.preventDefault();
    dispatch(setCommandOpen(true));
  });
  useHotkeys("shift+slash", (e) => {
    e.preventDefault();
    dispatch(setShortcutsOpen(true));
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "?" && e.target === document.body) {
        dispatch(setShortcutsOpen(true));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch]);

  const clearTime = () => {
    searchParams.delete(START_FILTER_KEY);
    searchParams.delete(END_FILTER_KEY);
    setSearchParams(searchParams);
  };

  return (
    <header className="flex h-14 items-center gap-3 border-b border-line bg-surface/70 px-3 backdrop-blur-md sm:px-5 lg:col-span-2 lg:row-start-1">
      <button
        type="button"
        className="icon-btn lg:hidden"
        onClick={() => dispatch(setSidebarOpen(!sidebarOpen))}
        aria-label="Toggle flow list"
      >
        <Menu size={16} />
      </button>

      <Link to={`/?${searchParams}`} className="group flex items-center">
        <LotusWordmark />
      </Link>

      <div className="ml-3 hidden items-center gap-2 xl:flex">
        <span className="status-dot" />
        <span className="micro">LIVE TRAFFIC</span>
        <span className="text-line">/</span>
        <span className="micro">{APP_TAGLINE}</span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <div
          className="hidden items-center gap-2 rounded-full border border-line bg-raised px-3 py-1.5 md:flex"
          title={`Tick length ${tickInfo?.tickLength ?? 0} ms`}
        >
          <Timer size={12} className="text-gold" />
          <span className="micro">TICK</span>
          <span className="font-display text-sm font-semibold tracking-[0.12em] text-fg">
            {Number.isFinite(currentTick) ? currentTick : "—"}
          </span>
        </div>

        <button
          type="button"
          onClick={clearTime}
          className="icon-btn hidden sm:inline-flex"
          title="Clear time selection (C)"
          aria-label="Clear time selection"
        >
          <Eraser size={15} />
        </button>

        <button
          type="button"
          onClick={() => {
            window.dispatchEvent(new Event("lotus:refresh"));
          }}
          className="icon-btn hidden sm:inline-flex"
          title="Refresh flows (R)"
          aria-label="Refresh flows"
        >
          <RefreshCw size={15} />
        </button>

        <button
          type="button"
          onClick={() => dispatch(setCommandOpen(true))}
          className="hidden items-center gap-2 rounded-full border border-line bg-raised px-3 py-2 text-muted transition-colors hover:border-gold/60 hover:text-gold md:flex"
          title="Command palette"
        >
          <Search size={14} />
          <span className="text-[11px] uppercase tracking-[0.16em]">Jump to…</span>
          <span className="kbd ml-1">⌘K</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={() => dispatch(toggleTheme())}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label="Toggle theme"
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={() => dispatch(setShortcutsOpen(true))}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
        >
          <Keyboard size={15} />
        </button>

        <Link
          to={`/corrie?${searchParams}`}
          className="icon-btn hidden sm:inline-flex"
          title="Graph view (G)"
          aria-label="Graph view"
        >
          <Flame size={15} />
        </Link>
      </div>
    </header>
  );
}

export function CompactActions({
  onDiff,
  onCommand,
}: {
  onDiff?: () => void;
  onCommand?: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      {onDiff && (
        <button className="btn btn-sm" onClick={onDiff} title="Diff view (D)">
          <GitCompare size={13} /> Diff
        </button>
      )}
      {onCommand && (
        <button className="btn btn-sm" onClick={onCommand}>
          <Command size={13} /> Palette
        </button>
      )}
      <Link to={`/corrie`} className="icon-btn icon-btn-sm" title="Graph view">
        <Database size={13} />
      </Link>
    </div>
  );
}
