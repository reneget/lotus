import { useSearchParams, Link, useParams, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { Virtuoso, VirtuosoHandle } from "react-virtuoso";
import { format } from "date-fns";
import classNames from "classnames";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Filter,
  Flag,
  Link2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import { FetchBaseQueryError } from "@reduxjs/toolkit/query";

import { Flow } from "../types";
import {
  SERVICE_FILTER_KEY,
  TEXT_FILTER_KEY,
  START_FILTER_KEY,
  END_FILTER_KEY,
  FLOW_LIST_REFETCH_INTERVAL_MS,
  FORCE_REFETCH_ON_STAR,
} from "../const";
import { useAppSelector, useAppDispatch } from "../store";
import {
  toggleFilterTag,
  toggleFilterFlags,
  toggleFilterFlagids,
  toggleTagIntersectMode,
  setSortBy,
  clearFilters,
  SortMode,
} from "../store/filter";
import { setFiltersOpen } from "../store/ui";
import useDebounce from "../hooks/useDebounce";
import { Tag } from "./Tag";
import {
  useGetFlowsQuery,
  useGetFlagInventoryQuery,
  useGetServicesQuery,
  useGetTagsQuery,
  useStarFlowMutation,
} from "../api";
import { getTickStuff } from "../tick";

const durations = (ms: number) => (ms > 10000 ? ">10s" : `${ms}ms`);

export function FlowList() {
  const [searchParams] = useSearchParams();
  const params = useParams();
  const openedFlowId = params.id;

  const { data: availableTags } = useGetTagsQuery();
  const { data: services } = useGetServicesQuery();
  const { data: inventory } = useGetFlagInventoryQuery();

  const includeTags = useAppSelector((s) => s.filter.includeTags);
  const excludeTags = useAppSelector((s) => s.filter.excludeTags);
  const filterFlags = useAppSelector((s) => s.filter.filterFlags);
  const filterFlagids = useAppSelector((s) => s.filter.filterFlagids);
  const tagIntersectionMode = useAppSelector((s) => s.filter.tagIntersectionMode);
  const sortBy = useAppSelector((s) => s.filter.sortBy);
  const filtersOpen = useAppSelector((s) => s.ui.filtersOpen);
  const dispatch = useAppDispatch();

  const [starFlow] = useStarFlowMutation();

  const [flowIndex, setFlowIndex] = useState(0);
  const virtuoso = useRef<VirtuosoHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const serviceName = searchParams.get(SERVICE_FILTER_KEY) ?? "";
  const service = services?.find((s) => s.name === serviceName);

  const textFilter = searchParams.get(TEXT_FILTER_KEY) ?? undefined;
  const fromFilter = searchParams.get(START_FILTER_KEY) ?? undefined;
  const toFilter = searchParams.get(END_FILTER_KEY) ?? undefined;
  const debouncedTextFilter = useDebounce(textFilter, 300);

  const { startTickParam, endTickParam, setTimeParam, setToLastnTicks } =
    getTickStuff();

  const {
    data: flowData,
    error: flowQueryError,
    isLoading,
    isFetching,
    refetch,
    startedTimeStamp,
    fulfilledTimeStamp,
  } = useGetFlowsQuery(
    {
      regex_insensitive: debouncedTextFilter,
      ip_dst: service?.ip,
      port_dst: service?.port,
      time_from: fromFilter ? new Date(parseInt(fromFilter)).toISOString() : undefined,
      time_to: toFilter ? new Date(parseInt(toFilter)).toISOString() : undefined,
      tags_include: includeTags,
      tags_exclude: excludeTags,
      tag_intersection_mode: tagIntersectionMode,
      flags: filterFlags,
      flagids: filterFlagids,
    },
    {
      refetchOnMountOrArgChange: true,
      pollingInterval: FLOW_LIST_REFETCH_INTERVAL_MS,
    }
  );

  interface FlowQueryError {
    error: string;
  }
  const isFetchBaseQueryError = (error: unknown): error is FetchBaseQueryError =>
    typeof error === "object" && error != null && "status" in error;
  const isFlowQueryError = (error: unknown): error is FlowQueryError =>
    typeof error === "object" && error != null && "error" in error;
  const flowQueryErrorMessage =
    isFetchBaseQueryError(flowQueryError) && isFlowQueryError(flowQueryError.data)
      ? flowQueryError.data.error
      : null;

  const transformedFlowData = useMemo(() => {
    if (!flowData) return undefined;
    return flowData.map((flow) => ({
      ...flow,
      service_tag:
        services?.find((s) => s.ip === flow.dst_ip && s.port === flow.dst_port)
          ?.name ?? "unknown",
    }));
  }, [flowData, services]);

  const sortedFlowData = useMemo(() => {
    if (!transformedFlowData) return undefined;
    const copy = [...transformedFlowData];
    switch (sortBy) {
      case "oldest":
        return copy.sort((a, b) => a.time - b.time);
      case "duration":
        return copy.sort((a, b) => b.duration - a.duration);
      case "flags":
        return copy.sort(
          (a, b) =>
            b.flags.length + b.flagids.length - (a.flags.length + a.flagids.length)
        );
      default:
        return copy.sort((a, b) => b.time - a.time);
    }
  }, [transformedFlowData, sortBy]);

  let searchMessage: string | null = null;
  if (isFetching) searchMessage = "Searching…";
  else if (flowQueryErrorMessage) searchMessage = `Error: ${flowQueryErrorMessage}`;
  else if (startedTimeStamp && fulfilledTimeStamp)
    searchMessage = `${fulfilledTimeStamp - startedTimeStamp}ms`;

  const refetchNow = () => refetch();

  useEffect(() => {
    const handler = () => refetch();
    window.addEventListener("lotus:refresh", handler);
    return () => window.removeEventListener("lotus:refresh", handler);
  }, [refetch]);

  const onStar = async (flow: Flow) => {
    await starFlow({ id: flow.id, star: !flow.tags.includes("starred") });
    if (FORCE_REFETCH_ON_STAR) refetch();
  };

  const navigate = useNavigate();

  useEffect(() => {
    virtuoso.current?.scrollIntoView({
      index: flowIndex,
      behavior: "auto",
      done: () => {
        if (sortedFlowData && sortedFlowData[flowIndex]) {
          const idAtIndex = sortedFlowData[flowIndex].id;
          if (idAtIndex !== openedFlowId) {
            navigate(`/flow/${idAtIndex}?${searchParams}`);
          }
        }
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowIndex]);

  const [dataLength, setDataLength] = useState(0);
  useEffect(() => {
    if (sortedFlowData && dataLength !== sortedFlowData.length) {
      setDataLength(sortedFlowData.length);
      for (let i = 0; i < sortedFlowData.length; i++) {
        if (sortedFlowData[i].id === openedFlowId) {
          if (i !== flowIndex) setFlowIndex(i);
          return;
        }
      }
      setFlowIndex(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedFlowData]);

  useHotkeys("x", async () => {
    if (sortedFlowData) await onStar(sortedFlowData[flowIndex] ?? sortedFlowData[0]);
  });
  useHotkeys("j", () =>
    setFlowIndex((fi) => Math.min((sortedFlowData?.length ?? 1) - 1, fi + 1))
  );
  useHotkeys("k", () => setFlowIndex((fi) => Math.max(0, fi - 1)));
  useHotkeys("w", () => {
    if (!sortedFlowData) return;
    const found = sortedFlowData.findIndex((f) => f.id === openedFlowId);
    if (found >= 0) setFlowIndex(found);
  });
  useHotkeys("r", () => refetchNow());
  useHotkeys("s", (e) => {
    e.preventDefault();
    searchRef.current?.focus();
    searchRef.current?.select();
  });
  useHotkeys("i", () => {
    dispatch(setFiltersOpen(true));
    if ((availableTags ?? []).includes("flag-in")) dispatch(toggleFilterTag("flag-in"));
  }, [availableTags]);
  useHotkeys("o", () => {
    dispatch(setFiltersOpen(true));
    if ((availableTags ?? []).includes("flag-out")) dispatch(toggleFilterTag("flag-out"));
  }, [availableTags]);
  useHotkeys("t", () => {
    dispatch(setFiltersOpen(true));
    if ((availableTags ?? []).includes("starred")) dispatch(toggleFilterTag("starred"));
  }, [availableTags]);

  const activeFilterCount =
    includeTags.length + excludeTags.length + filterFlags.length + filterFlagids.length;

  const setText = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(TEXT_FILTER_KEY, value);
    else next.delete(TEXT_FILTER_KEY);
    navigate(`/?${next}`, { replace: true });
  };

  const setService = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value && value !== "all") next.set(SERVICE_FILTER_KEY, value);
    else next.delete(SERVICE_FILTER_KEY);
    navigate(`/?${next}`, { replace: true });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Search + toolbar */}
      <div className="space-y-2 border-b border-line px-3 py-3 sm:px-4">
        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"
          />
          <input
            ref={searchRef}
            id="search"
            value={textFilter ?? ""}
            onChange={(e) => setText(e.target.value)}
            placeholder="Regex search across decoded traffic…"
            className="input py-2 pl-9 pr-16 font-mono text-[12px]"
            spellCheck={false}
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {textFilter ? (
              <button
                className="icon-btn icon-btn-sm"
                onClick={() => setText("")}
                title="Clear search"
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            ) : (
              <span className="kbd">S</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            className="select min-w-0 flex-1"
            value={serviceName || "all"}
            onChange={(e) => setService(e.target.value)}
            aria-label="Service filter"
          >
            <option value="all">All services</option>
            {(services ?? []).map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            className="select w-[7.5rem]"
            value={sortBy}
            onChange={(e) => dispatch(setSortBy(e.target.value as SortMode))}
            aria-label="Sort flows"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="duration">Duration</option>
            <option value="flags">Flags</option>
          </select>

          <button
            type="button"
            className={classNames(
              "icon-btn relative",
              filtersOpen && "border-gold/60 text-gold"
            )}
            onClick={() => dispatch(setFiltersOpen(!filtersOpen))}
            title="Filters"
            aria-label="Toggle filters"
          >
            <SlidersHorizontal size={15} />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 font-mono text-[9px] text-[#101208]">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-line bg-raised px-2 py-1.5">
            <Clock size={12} className="text-dim" />
            <input
              type="number"
              className="w-12 bg-transparent text-center font-mono text-[11px] text-fg placeholder:text-dim focus:outline-none"
              placeholder="from"
              value={startTickParam ?? ""}
              onChange={(e) =>
                setTimeParam(
                  e.target.value === "" ? null : parseInt(e.target.value),
                  START_FILTER_KEY
                )
              }
              aria-label="Start tick"
            />
            <span className="text-dim">→</span>
            <input
              type="number"
              className="w-12 bg-transparent text-center font-mono text-[11px] text-fg placeholder:text-dim focus:outline-none"
              placeholder="to"
              value={endTickParam ?? ""}
              onChange={(e) =>
                setTimeParam(
                  e.target.value === "" ? null : parseInt(e.target.value),
                  END_FILTER_KEY
                )
              }
              aria-label="End tick"
            />
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setToLastnTicks(5)}
            title="Last 5 ticks (A)"
          >
            Last 5
          </button>
          {(startTickParam !== undefined || endTickParam !== undefined) && (
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={() => {
                setTimeParam(null, START_FILTER_KEY);
                setTimeParam(null, END_FILTER_KEY);
              }}
              title="Clear time range (C)"
              aria-label="Clear time range"
            >
              <X size={12} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn icon-btn-sm ml-auto"
            onClick={() => refetchNow()}
            title="Refresh (R)"
            aria-label="Refresh"
          >
            <RefreshCw size={12} className={isFetching ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Filters drawer */}
      {filtersOpen && (
        <div className="max-h-[45vh] shrink-0 overflow-y-auto border-b border-line px-3 py-3 sm:px-4">
          <div className="mb-3 flex items-center gap-2">
            <Filter size={13} className="text-gold" />
            <span className="micro">Tag intersection</span>
            <button
              type="button"
              className="ml-auto btn btn-sm"
              onClick={() => dispatch(toggleTagIntersectMode())}
            >
              Mode: {tagIntersectionMode}
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => dispatch(clearFilters())}
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(availableTags ?? []).map((tag) => {
              const mode = excludeTags.includes(tag)
                ? "excluded"
                : includeTags.includes(tag)
                ? "included"
                : "default";
              return (
                <Tag
                  key={tag}
                  tag={tag}
                  mode={mode}
                  onClick={() => dispatch(toggleFilterTag(tag))}
                />
              );
            })}
          </div>

          {(inventory?.flags.length ?? 0) > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2">
                <Flag size={12} className="text-lime" />
                <span className="micro">Captured flags</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {inventory!.flags.map((flag) => (
                  <Tag
                    key={flag}
                    tag={flag}
                    color="#8eac50"
                    mode={filterFlags.includes(flag) ? "included" : "default"}
                    onClick={() => dispatch(toggleFilterFlags(flag))}
                  />
                ))}
              </div>
            </div>
          )}

          {(inventory?.flagids.length ?? 0) > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2">
                <Flag size={12} className="text-bronze" />
                <span className="micro">Flag IDs</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {inventory!.flagids.map((flagid) => (
                  <Tag
                    key={flagid}
                    tag={flagid}
                    color="#beb775"
                    mode={filterFlagids.includes(flagid) ? "included" : "default"}
                    onClick={() => dispatch(toggleFilterFlagids(flagid))}
                  />
                ))}
              </div>
            </div>
          )}

          {activeFilterCount === 0 && (
            <p className="mt-3 text-[11px] leading-relaxed text-dim">
              Click a tag once to include it, twice to exclude it, a third time to
              reset.
            </p>
          )}
        </div>
      )}

      {/* Result counter */}
      <div className="flex items-center gap-2 px-3 py-2 sm:px-4">
        <span className="micro">
          {sortedFlowData ? `${sortedFlowData.length} flows` : "—"}
        </span>
        <span className="text-line">/</span>
        <span
          className={classNames(
            "font-mono text-[10px] uppercase tracking-[0.16em]",
            flowQueryErrorMessage ? "text-danger" : "text-dim"
          )}
        >
          {searchMessage ?? "ready"}
        </span>
        <span className="ml-auto micro">
          {serviceName || "all services"}
        </span>
      </div>

      {/* List */}
      <div className="relative min-h-0 flex-1">
        {isLoading && !sortedFlowData && (
          <div className="space-y-px">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="border-b border-line/70 px-4 py-3">
                <div className="skeleton h-3 w-1/2 rounded" />
                <div className="skeleton mt-2 h-2.5 w-2/3 rounded" />
                <div className="skeleton mt-2 h-2.5 w-1/3 rounded" />
              </div>
            ))}
          </div>
        )}

        <Virtuoso
          className="virtuoso-list h-full"
          data={sortedFlowData ?? []}
          ref={virtuoso}
          initialTopMostItemIndex={flowIndex}
          itemContent={(index, flow) => (
            <Link
              to={`/flow/${flow.id}?${searchParams}`}
              onClick={() => setFlowIndex(index)}
              key={flow.id}
              className="block focus-visible:outline-none"
            >
              <FlowListEntry
                flow={flow}
                isActive={flow.id === openedFlowId}
                onStar={onStar}
              />
            </Link>
          )}
        />

        {sortedFlowData && sortedFlowData.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-line text-dim">
              <Search size={18} />
            </div>
            <div>
              <p className="text-sm text-fg">No flows match this query</p>
              <p className="mt-1 text-[11px] leading-relaxed text-dim">
                Tune the regex, widen the tick range, or clear a filter.
              </p>
            </div>
            {activeFilterCount > 0 && (
              <button
                className="btn btn-sm"
                onClick={() => dispatch(clearFilters())}
              >
                Clear {activeFilterCount} filter(s)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface FlowListEntryProps {
  flow: Flow;
  isActive: boolean;
  onStar: (flow: Flow) => void;
}

function FlowListEntry({ flow, isActive, onStar }: FlowListEntryProps) {
  const time = format(new Date(flow.time), "HH:mm:ss");
  const ms = format(new Date(flow.time), ".SSS");
  const starred = flow.tags.includes("starred");
  const tags = flow.tags.filter((t) => t !== "starred");
  const inbound = flow.service_tag !== "unknown";
  const ipv6 = (ip: string) => (ip.includes(":") ? `[${ip}]` : ip);

  return (
    <div className={classNames("flow-row", isActive && "active")}>
      <div className="flex gap-2.5">
        <button
          type="button"
          className={classNames(
            "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors",
            starred
              ? "border-gold/50 text-gold"
              : "border-transparent text-dim hover:border-line hover:text-muted"
          )}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onStar(flow);
          }}
          title={starred ? "Unstar flow" : "Star flow"}
          aria-label={starred ? "Unstar flow" : "Star flow"}
        >
          <Star size={13} fill={starred ? "currentColor" : "none"} />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span
              className={classNames(
                "flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.14em]",
                inbound ? "text-lime" : "text-gold"
              )}
            >
              {inbound ? <ArrowDownLeft size={10} /> : <ArrowUpRight size={10} />}
              {inbound ? "in" : "out"}
            </span>
            <span className="truncate text-[12.5px] font-medium text-fg">
              {flow.service_tag}
            </span>
            <span className="font-mono text-[11px] text-dim">:{flow.dst_port}</span>
            <span className="ml-auto shrink-0 font-mono text-[10px] text-muted">
              {time}
              <span className="text-dim">{ms}</span>
            </span>
          </div>

          <div className="mt-1 flex items-center gap-1.5 truncate font-mono text-[10px] text-dim">
            <span className="truncate">
              {ipv6(flow.src_ip)}:{flow.src_port}
            </span>
            <span className="text-line">→</span>
            <span className="truncate">
              {ipv6(flow.dst_ip)}:{flow.dst_port}
            </span>
            {flow.parent_id || flow.child_id ? (
              <Link2 size={10} className="shrink-0 text-gold/70" />
            ) : null}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {tags.slice(0, 4).map((tag) => (
              <Tag key={tag} tag={tag} className="!py-0.5 !text-[8.5px]" />
            ))}
            {tags.length > 4 && (
              <span className="font-mono text-[9px] text-dim">+{tags.length - 4}</span>
            )}
            {flow.flags.length > 0 && (
              <span
                className="chip !border-lime/30 text-lime"
                title={flow.flags.join(", ")}
              >
                ⚑ {flow.flags.length}
              </span>
            )}
            <span className="ml-auto shrink-0 font-mono text-[9.5px] text-dim">
              {durations(flow.duration)} · {flow.num_packets}p
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export { FlowListEntry };
