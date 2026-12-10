import { useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Clock, Menu, Moon, Network, Search, Sun, X } from "lucide-react";
import { useHotkeys } from "react-hotkeys-hook";

import { LotusWordmark } from "./Logo";
import { useAppDispatch, useAppSelector } from "../store";
import { setCommandOpen, setSidebarOpen, toggleTheme } from "../store/ui";
import {
  END_FILTER_KEY,
  SERVICE_FILTER_KEY,
  START_FILTER_KEY,
  TEXT_FILTER_KEY,
} from "../const";
import { useGetServicesQuery } from "../api";
import { getTickStuff } from "../tick";

export function Header() {
  const dispatch = useAppDispatch();
  const theme = useAppSelector((s) => s.ui.theme);
  const sidebarOpen = useAppSelector((s) => s.ui.sidebarOpen);
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: services } = useGetServicesQuery();
  const { currentTick, startTickParam, endTickParam, setTimeParam, setToLastnTicks } =
    getTickStuff();
  const searchRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useHotkeys("mod+k", (e) => {
    e.preventDefault();
    dispatch(setCommandOpen(true));
  });
  useHotkeys("s", (e) => {
    e.preventDefault();
    searchRef.current?.focus();
    searchRef.current?.select();
  });
  useHotkeys("a", () => setToLastnTicks(5));
  useHotkeys("c", () => {
    setTimeParam(null, START_FILTER_KEY);
    setTimeParam(null, END_FILTER_KEY);
  });
  useHotkeys("g", () =>
    navigate(`/corrie?${searchParams}`, { replace: true })
  );

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const setTick = (key: string, value: string) =>
    setTimeParam(value === "" ? null : parseInt(value), key);

  return (
    <header className="flex h-14 items-center gap-2 border-b border-line bg-surface/80 px-3 backdrop-blur-md sm:gap-3 sm:px-4 lg:col-span-2 lg:row-start-1">
      <button
        type="button"
        className="icon-btn lg:hidden"
        onClick={() => dispatch(setSidebarOpen(!sidebarOpen))}
        aria-label="Toggle flow list"
      >
        <Menu size={16} />
      </button>

      <Link to={`/?${searchParams}`} className="shrink-0">
        <LotusWordmark />
      </Link>

      <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
        <div className="relative min-w-0 max-w-[240px] flex-1">
          <Search
            size={13}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"
          />
          <input
            ref={searchRef}
            id="search"
            value={searchParams.get(TEXT_FILTER_KEY) ?? ""}
            onChange={(e) => setParam(TEXT_FILTER_KEY, e.target.value)}
            placeholder="regex search"
            spellCheck={false}
            aria-label="Regex search"
            className="input py-1.5 pl-8 pr-7 font-mono text-[12px]"
          />
          {searchParams.get(TEXT_FILTER_KEY) && (
            <button
              type="button"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-dim transition-colors hover:text-fg"
              onClick={() => setParam(TEXT_FILTER_KEY, "")}
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <select
          className="select w-40 shrink-0"
          value={searchParams.get(SERVICE_FILTER_KEY) ?? "all"}
          onChange={(e) =>
            setParam(
              SERVICE_FILTER_KEY,
              e.target.value === "all" ? "" : e.target.value
            )
          }
          aria-label="Service filter"
        >
          <option value="all">all services</option>
          {(services ?? []).map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
            </option>
          ))}
        </select>

        <div
          className="hidden shrink-0 items-center gap-1 rounded-full border border-line bg-raised px-2.5 py-1 xl:flex"
          title="Tick range"
        >
          <Clock size={11} className="text-dim" />
          <input
            type="number"
            placeholder="from"
            value={startTickParam ?? ""}
            onChange={(e) => setTick(START_FILTER_KEY, e.target.value)}
            aria-label="Start tick"
            className="w-12 bg-transparent text-center font-mono text-[11px] text-fg placeholder:text-dim focus:outline-none"
          />
          <span className="text-dim">→</span>
          <input
            type="number"
            placeholder="to"
            value={endTickParam ?? ""}
            onChange={(e) => setTick(END_FILTER_KEY, e.target.value)}
            aria-label="End tick"
            className="w-12 bg-transparent text-center font-mono text-[11px] text-fg placeholder:text-dim focus:outline-none"
          />
        </div>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <div
          className="hidden items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 py-1 sm:flex"
          title="Current tick"
        >
          <span className="micro">tick</span>
          <span className="font-display text-[12px] font-semibold tracking-[0.1em] text-fg">
            {Number.isFinite(currentTick) ? currentTick : "—"}
          </span>
        </div>

        <Link
          to={`/corrie?${searchParams}`}
          className="icon-btn"
          title="Graph view (G)"
          aria-label="Graph view"
        >
          <Network size={15} />
        </Link>

        <button
          type="button"
          className="icon-btn"
          onClick={() => dispatch(toggleTheme())}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label="Toggle theme"
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
}
