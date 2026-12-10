import { useSearchParams, useParams, useNavigate } from "react-router-dom";
import React, { useEffect, useMemo, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { FlowData, FullFlow } from "../types";
import { Buffer } from "buffer";
import {
  TEXT_FILTER_KEY,
  MAX_LENGTH_FOR_HIGHLIGHT,
  API_BASE_PATH,
  REPR_ID_KEY,
  FIRST_DIFF_KEY,
  SECOND_DIFF_KEY,
} from "../const";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bug,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Flag,
  GitCompare,
  Layers,
  RefreshCw,
  Server,
  ShieldAlert,
  Tag as TagIcon,
  Terminal,
} from "lucide-react";
import { format } from "date-fns";
import { hexy } from "hexy";
import classNames from "classnames";
import escapeStringRegexp from "escape-string-regexp";

import { useCopy } from "../hooks/useCopy";
import { Segmented } from "../components/Segmented";
import { Tag } from "../components/Tag";
import {
  useGetFlowQuery,
  useGetServicesQuery,
  useLazyToFullPythonRequestQuery,
  useLazyToPwnToolsQuery,
  useToSinglePythonRequestQuery,
  useGetFlagRegexQuery,
} from "../api";
import { getTickStuff } from "../tick";

function CopyAction({
  getText,
  label,
  busyLabel = "Generating…",
  className,
  icon,
}: {
  getText: () => Promise<string>;
  label: string;
  busyLabel?: string;
  className?: string;
  icon?: React.ReactNode;
}) {
  const { statusText, copy } = useCopy({
    getText,
    copyStateToText: {
      copied: "Copied",
      default: label,
      failed: "Failed",
      copying: busyLabel,
    },
  });
  return (
    <button type="button" className={classNames("btn btn-sm", className)} onClick={copy}>
      {statusText === "Copied" ? <Check size={12} /> : icon ?? <Copy size={12} />}
      {statusText}
    </button>
  );
}

function FlowContainer({
  copyText,
  kind,
  children,
}: {
  copyText?: string;
  kind?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-bg/40">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <span className="micro">{kind ?? "payload"}</span>
        {copyText ? (
          <CopyAction getText={async () => copyText} label="Copy" />
        ) : (
          <span className="micro">preview</span>
        )}
      </div>
      <pre className="payload max-h-[68vh] overflow-auto p-4">{children}</pre>
    </div>
  );
}

function HexFlow({ flow }: { flow: FlowData }) {
  const hex = hexy(Buffer.from(flow.b64, "base64"), { format: "twos" });
  return (
    <FlowContainer copyText={hex} kind="hex dump">
      {hex}
    </FlowContainer>
  );
}

function highlightText(
  flowText: string,
  searchString: string,
  flagString: string
) {
  if (
    flowText.length > MAX_LENGTH_FOR_HIGHLIGHT ||
    (flagString === "" && searchString === "")
  ) {
    return flowText;
  }
  try {
    const flagMatches: [number, number][] =
      flagString === ""
        ? []
        : [...flowText.matchAll(new RegExp(flagString, "g"))].map((x) => [
            x.index!,
            x.index! + x[0].length,
          ]);
    const searchMatches: [number, number][] =
      searchString === ""
        ? []
        : [...flowText.matchAll(new RegExp(searchString, "gi"))].map((x) => [
            x.index!,
            x.index! + x[0].length,
          ]);

    const parts = [];
    let currentIndex = 0,
      flagMatchIndex = 0,
      searchMatchIndex = 0;
    while (true) {
      let isSearchMatch: boolean | null = null;
      if (
        flagMatchIndex < flagMatches.length &&
        searchMatchIndex < searchMatches.length
      ) {
        isSearchMatch =
          searchMatches[searchMatchIndex][0] <= flagMatches[flagMatchIndex][0];
      } else if (searchMatchIndex < searchMatches.length) {
        isSearchMatch = true;
      } else if (flagMatchIndex < flagMatches.length) {
        isSearchMatch = false;
      }
      const match =
        isSearchMatch === null
          ? null
          : isSearchMatch
          ? searchMatches[searchMatchIndex]
          : flagMatches[flagMatchIndex];

      if (match === null) {
        parts.push(<span key={currentIndex}>{flowText.slice(currentIndex)}</span>);
        break;
      }
      if (currentIndex !== match[0]) {
        parts.push(
          <span key={currentIndex}>{flowText.slice(currentIndex, match[0])}</span>
        );
      }
      parts.push(
        <mark
          key={match[0]}
          className={isSearchMatch ? "search-hit" : "flag-hit"}
        >
          {flowText.slice(match[0], match[1])}
        </mark>
      );
      currentIndex = match[1];

      while (
        flagMatchIndex < flagMatches.length &&
        flagMatches[flagMatchIndex][1] <= currentIndex
      )
        flagMatchIndex++;
      if (
        flagMatchIndex < flagMatches.length &&
        flagMatches[flagMatchIndex][0] < currentIndex
      )
        flagMatches[flagMatchIndex][0] = currentIndex;
      while (
        searchMatchIndex < searchMatches.length &&
        searchMatches[searchMatchIndex][1] <= currentIndex
      )
        searchMatchIndex++;
      if (
        searchMatchIndex < searchMatches.length &&
        searchMatches[searchMatchIndex][0] < currentIndex
      )
        searchMatches[searchMatchIndex][0] = currentIndex;
    }
    return <span>{parts}</span>;
  } catch {
    return flowText;
  }
}

function TextFlow({ flow }: { flow: FlowData }) {
  const [searchParams] = useSearchParams();
  const textFilter = searchParams.get(TEXT_FILTER_KEY);
  const { data: flagRegex } = useGetFlagRegexQuery();
  const text = highlightText(flow.data, textFilter ?? "", flagRegex ?? "");
  return (
    <FlowContainer copyText={flow.data} kind="decoded text">
      {text}
    </FlowContainer>
  );
}

function WebFlow({ flow }: { flow: FlowData }) {
  const data = flow.data;
  const index = data.indexOf("\r\n\r\n");
  const header = index >= 0 ? data.slice(0, index) : data;
  const body = index >= 0 ? data.slice(index + 4) : "";

  return (
    <div className="space-y-2">
      <FlowContainer copyText={data} kind="http">
        {header}
      </FlowContainer>
      {body && (
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="flex items-center justify-between border-b border-line bg-surface px-3 py-1.5">
            <span className="micro">sandboxed render</span>
            <span className="micro">scripts disabled</span>
          </div>
          <iframe
            srcDoc={body}
            sandbox=""
            title="HTTP response preview"
            referrerPolicy="no-referrer"
            className="h-[320px] w-full bg-white"
          />
        </div>
      )}
    </div>
  );
}

function PythonRequestFlow({
  fullFlow,
  flow,
  itemIndex,
}: {
  fullFlow: FullFlow;
  flow: FlowData;
  itemIndex: number;
}) {
  const { data } = useToSinglePythonRequestQuery({
    body: flow.b64,
    id: fullFlow.id,
    item_index: itemIndex,
    tokenize: true,
  });
  return (
    <FlowContainer copyText={data} kind="python · requests">
      {data}
    </FlowContainer>
  );
}

function detectType(flow: FlowData) {
  const firstLine = flow.data.split("\n")[0] ?? "";
  if (firstLine.includes("HTTP/")) return "Web";
  return "Plain";
}

function getFlowBody(flow: FlowData, flowType: string) {
  if (flowType === "Web") {
    const contentType = flow.data.match(/Content-Type: ([^\s;]+)/im)?.[1];
    if (contentType) {
      const body = Buffer.from(flow.b64, "base64").subarray(
        flow.data.indexOf("\r\n\r\n") + 4
      );
      return [contentType, body] as const;
    }
  }
  return null;
}

function FlowItem({
  fullFlow,
  flow,
  flowItemIndex,
  deltaTime,
  id,
}: {
  fullFlow: FullFlow;
  flow: FlowData;
  flowItemIndex: number;
  deltaTime: number;
  id: string;
}) {
  const formattedTime = format(new Date(flow.time), "HH:mm:ss.SSS");
  const inbound = flow.from !== "s"; // client -> server
  const displayOptions = inbound
    ? ["Plain", "Hex", "Web"]
    : ["Plain", "Hex", "PythonRequest"];
  const [displayOption, setDisplayOption] = useState("Plain");
  const flowType = detectType(flow);
  const flowBody = getFlowBody(flow, flowType);

  const download = (data: Uint8Array, type: string, suffix: string) => {
    const bytes = new Uint8Array(data);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = url;
    a.download = `lotus-${id}${suffix}.dat`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
  };

  return (
    <section id={id} className="scroll-mt-28">
      <div
        className="sticky z-20 border-y border-line bg-surface/90 backdrop-blur-md"
        style={{ top: 101 }}
      >
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
          <span
            className={classNames(
              "flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.16em]",
              inbound ? "text-lime" : "text-gold"
            )}
          >
            {inbound ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
            {inbound ? "client → server" : "server → client"}
          </span>
          <span className="font-mono text-[11px] text-muted">{formattedTime}</span>
          <span className="font-mono text-[10px] text-dim">+{deltaTime}ms</span>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className="btn btn-sm hidden sm:inline-flex"
              onClick={() =>
                window.open(
                  "https://gchq.github.io/CyberChef/#input=" +
                    encodeURIComponent(flow.b64)
                )
              }
              title="Open the raw item in CyberChef"
            >
              <ExternalLink size={11} /> CyberChef
            </button>
            {flowType === "Web" && flowBody && (
              <button
                type="button"
                className="btn btn-sm hidden md:inline-flex"
                onClick={() =>
                  window.open(
                    "https://gchq.github.io/CyberChef/#input=" +
                      encodeURIComponent(flowBody[1].toString("base64"))
                  )
                }
                title="Open the HTTP body in CyberChef"
              >
                <Code2 size={11} /> Body
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                download(
                  Buffer.from(flow.b64, "base64"),
                  "application/octet-stream",
                  ""
                )
              }
              title="Download this item"
            >
              <Download size={11} /> Item
            </button>
            {flowType === "Web" && flowBody && (
              <button
                type="button"
                className="btn btn-sm hidden md:inline-flex"
                onClick={() => download(flowBody[1], flowBody[0], "-body")}
                title="Download the HTTP body"
              >
                <FileDown size={11} /> Body
              </button>
            )}
            <Segmented
              options={displayOptions}
              value={displayOption}
              onChange={setDisplayOption}
              size="sm"
            />
          </div>
        </div>
      </div>

      <div
        className={classNames(
          "border-l-2 px-3 py-3 sm:px-4",
          inbound ? "border-l-lime/50" : "border-l-gold/50"
        )}
      >
        {displayOption === "Hex" && <HexFlow flow={flow} />}
        {displayOption === "Plain" && <TextFlow flow={flow} />}
        {displayOption === "Web" && <WebFlow flow={flow} />}
        {displayOption === "PythonRequest" && (
          <PythonRequestFlow
            flow={flow}
            fullFlow={fullFlow}
            itemIndex={flowItemIndex}
          />
        )}
      </div>
    </section>
  );
}

function formatIP(ip: string) {
  return ip.includes(":") ? `[${ip}]` : ip;
}

function MetaCard({
  label,
  icon,
  children,
  className,
}: {
  label: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={classNames("rounded-xl border border-line bg-surface p-3", className)}>
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="text-dim">{icon}</span>
        <span className="micro">{label}</span>
      </div>
      <div className="text-[12px] leading-relaxed text-fg">{children}</div>
    </div>
  );
}

function FlowOverview({ flow }: { flow: FullFlow }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { unixTimeToTick } = getTickStuff();
  const { data: services } = useGetServicesQuery();
  const service =
    services?.find((s) => s.ip === flow.dst_ip && s.port === flow.dst_port)?.name ??
    "unknown";

  const filterFor = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(TEXT_FILTER_KEY, escapeStringRegexp(value));
    setSearchParams(next);
  };

  return (
    <div className="space-y-3 px-3 py-3 sm:px-4">
      {flow.signatures?.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-danger/40 bg-danger/10">
          <div className="flex items-center gap-2 border-b border-danger/30 px-3 py-2">
            <ShieldAlert size={14} className="text-danger" />
            <span className="micro !text-danger">Suricata match</span>
          </div>
          <div className="space-y-2 p-3">
            {flow.signatures.map((sig) => (
              <div key={sig.id} className="text-[12px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-fg">{sig.message}</span>
                  <span
                    className={classNames(
                      "chip",
                      sig.action === "blocked"
                        ? "!border-danger/50 text-danger"
                        : "!border-lime/50 text-lime"
                    )}
                  >
                    {sig.action}
                  </span>
                  <span className="ml-auto font-mono text-[10px] text-dim">
                    sid {sig.id}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <MetaCard label="Route" icon={<Server size={12} />} className="sm:col-span-2">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11.5px]">
            <span className="text-sage">{formatIP(flow.src_ip)}</span>
            <span className="text-dim">:{flow.src_port}</span>
            <span className="text-gold">→</span>
            <span className="text-sage">{formatIP(flow.dst_ip)}</span>
            <span className="text-dim">:{flow.dst_port}</span>
          </div>
          <div className="mt-1 font-mono text-[10px] text-dim">
            {flow.duration}ms · {flow.num_packets} packets
          </div>
        </MetaCard>

        <MetaCard label="Service" icon={<Layers size={12} />}>
          <span className="font-medium">{service}</span>
        </MetaCard>

        <MetaCard label="Tick / time" icon={<Clock size={12} />}>
          <span className="font-mono">#{unixTimeToTick(flow.time)}</span>
          <span className="ml-2 font-mono text-[10px] text-dim">
            {format(new Date(flow.time), "yyyy-MM-dd HH:mm:ss")}
          </span>
        </MetaCard>

        <MetaCard label="Source pcap" icon={<FileDown size={12} />}>
          <a
            href={`${API_BASE_PATH}/download/?file=${encodeURIComponent(flow.filename)}`}
            className="link inline-flex max-w-full items-center gap-1 truncate"
            title={flow.filename}
          >
            <span className="truncate">{flow.filename}</span>
            <Download size={11} className="shrink-0" />
          </a>
        </MetaCard>

        <MetaCard label="Tags" icon={<TagIcon size={12} />} className="sm:col-span-2 xl:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {flow.tags.length > 0 ? (
              flow.tags.map((tag) => <Tag key={tag} tag={tag} />)
            ) : (
              <span className="text-dim">none</span>
            )}
          </div>
        </MetaCard>

        <MetaCard label="Flags" icon={<Flag size={12} />} className="sm:col-span-2">
          {flow.flags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {flow.flags.map((flag) => (
                <button
                  key={flag}
                  onClick={() => filterFor(flag)}
                  className="chip !border-lime/50 break-all text-left text-lime hover:bg-lime/10"
                  title="Filter traffic by this flag"
                >
                  {flag}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-dim">no flag observed in this flow</span>
          )}
        </MetaCard>

        <MetaCard label="Flag IDs" icon={<Bug size={12} />} className="sm:col-span-2">
          {flow.flagids.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {flow.flagids.map((flagid) => (
                <button
                  key={flagid}
                  onClick={() => filterFor(flagid)}
                  className="chip !border-bronze/50 text-gold hover:bg-bronze/10"
                  title="Filter traffic by this flag id"
                >
                  {flagid}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-dim">no flag ids</span>
          )}
        </MetaCard>
      </div>
    </div>
  );
}

function FlowSkeleton() {
  return (
    <div className="space-y-4 p-4">
      <div className="skeleton h-16 rounded-xl" />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton h-16 rounded-xl" />
        ))}
      </div>
      <div className="skeleton h-64 rounded-xl" />
    </div>
  );
}

export function FlowView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useParams();
  const navigate = useNavigate();
  const id = params.id;

  const [reprId, setReprId] = useState(
    parseInt(searchParams.get(REPR_ID_KEY) ?? "0")
  );
  const { data: flow, isError, isLoading } = useGetFlowQuery(id!, {
    skip: id === undefined,
  });

  const [triggerPwnToolsQuery] = useLazyToPwnToolsQuery();
  const [triggerFullPythonRequestQuery] = useLazyToFullPythonRequestQuery();

  const copyAsPwn = async () => {
    if (!flow?.id) return "";
    const { data } = await triggerPwnToolsQuery(flow.id);
    return data || "";
  };
  const copyAsRequests = async () => {
    if (!flow?.id) return "";
    const { data } = await triggerFullPythonRequestQuery(flow.id);
    return data || "";
  };

  const { statusText: pwnStatus, copy: copyPwn } = useCopy({
    getText: copyAsPwn,
    copyStateToText: {
      copied: "Copied",
      default: "pwntools",
      failed: "Failed",
      copying: "Generating…",
    },
  });
  const { statusText: requestsStatus, copy: copyRequests } = useCopy({
    getText: copyAsRequests,
    copyStateToText: {
      copied: "Copied",
      default: "requests",
      failed: "Failed",
      copying: "Generating…",
    },
  });

  const [currentFlow, setCurrentFlow] = useState(-1);

  useHotkeys("j", () => setCurrentFlow(0));
  useHotkeys("k", () => setCurrentFlow(0));
  useHotkeys(
    "h",
    () => {
      if (currentFlow === 0) {
        document.querySelector("main > div > div:nth-child(3)")?.scrollIntoView();
      }
      setCurrentFlow((fi) => Math.max(0, fi - 1));
    },
    [currentFlow]
  );
  useHotkeys(
    "l",
    () => setCurrentFlow((fi) => Math.min((flow?.flow?.length ?? 1) - 1, fi + 1)),
    [currentFlow, flow?.flow?.length]
  );
  useHotkeys(
    "m",
    () => setReprId((ri) => (ri + 1) % (flow?.flow.length ?? 1)),
    [reprId, flow?.flow.length]
  );
  useHotkeys("d", () => {
    const next = new URLSearchParams(searchParams);
    next.set(FIRST_DIFF_KEY, `${id}`);
    navigate(`/diff/${id}?${next}`);
  });

  useEffect(() => {
    if (currentFlow < 0) return;
    document.getElementById(`${id}-${currentFlow}`)?.scrollIntoView(true);
  }, [currentFlow, id]);

  useEffect(() => {
    if (reprId === 0) {
      const next = new URLSearchParams(searchParams);
      next.delete(REPR_ID_KEY);
      setSearchParams(next, { replace: true });
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set(REPR_ID_KEY, reprId.toString());
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reprId]);

  useEffect(() => {
    if (!flow?.flow.length) return;
    if (flow.flow.length - 1 < reprId) setReprId(0);
  }, [flow?.flow.length, reprId]);

  const decoderNames = useMemo(
    () => flow?.flow.map((r) => r.type) ?? [],
    [flow?.flow]
  );

  if (isError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-danger/40 text-danger">
          <ShieldAlert size={22} />
        </div>
        <div>
          <h2 className="font-display text-xl tracking-[0.1em]">FLOW NOT FOUND</h2>
          <p className="mt-2 max-w-sm text-[12px] leading-relaxed text-muted">
            The flow may have been rotated out of the database, or the link is
            malformed.
          </p>
        </div>
        <button className="btn" onClick={() => navigate(-1)}>
          <ArrowLeft size={13} /> Go back
        </button>
      </div>
    );
  }

  if (isLoading || flow === undefined) return <FlowSkeleton />;

  const activeRepr =
    flow.flow.length > 0 ? flow.flow[Math.min(reprId, flow.flow.length - 1)] : null;

  return (
    <div className="min-h-full">
      {/* Sub-header ------------------------------------------------ */}
      <div className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
          <button
            className="icon-btn icon-btn-sm lg:hidden"
            onClick={() => navigate(`/?${searchParams}`)}
            aria-label="Back to flow list"
          >
            <ArrowLeft size={14} />
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <span className="micro">FLOW</span>
            <span className="truncate font-mono text-[11px] text-muted" title={flow.id}>
              {flow.id.slice(0, 8)}…{flow.id.slice(-4)}
            </span>
            <CopyAction getText={async () => flow.id} label="ID" className="!px-2 !py-1" />
          </div>

          {(flow.parent_id || flow.child_id) && (
            <div className="flex items-center gap-1.5">
              <button
                className="btn btn-sm"
                disabled={!flow.parent_id}
                onClick={() => navigate(`/flow/${flow.parent_id}?${searchParams}`)}
                title="Parent flow"
              >
                <ChevronUp size={12} /> Parent
              </button>
              <button
                className="btn btn-sm"
                disabled={!flow.child_id}
                onClick={() => navigate(`/flow/${flow.child_id}?${searchParams}`)}
                title="Child flow"
              >
                <ChevronDown size={12} /> Child
              </button>
            </div>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <div className="hidden items-center gap-1.5 md:flex">
              <span className="micro">Decoders</span>
              <Segmented
                options={decoderNames.length > 0 ? decoderNames : ["raw"]}
                value={decoderNames[reprId] ?? decoderNames[0] ?? "raw"}
                onChange={(name) => {
                  const idx = decoderNames.indexOf(name);
                  if (idx >= 0) setReprId(idx);
                }}
                size="sm"
              />
            </div>

            {reprId > 0 && (
              <button
                className="btn btn-sm"
                title="Diff this decoder against the raw representation"
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.set(FIRST_DIFF_KEY, `${id}`);
                  next.set(SECOND_DIFF_KEY, `${id}:${reprId}`);
                  navigate(`/diff/${id}?${next}`, { replace: true });
                }}
              >
                <GitCompare size={12} /> Diff
              </button>
            )}

            <button className="btn btn-sm" onClick={copyRequests}>
              {requestsStatus === "Copied" ? <Check size={12} /> : <Code2 size={12} />}
              {requestsStatus}
            </button>
            <button className="btn btn-sm" onClick={copyPwn}>
              {pwnStatus === "Copied" ? <Check size={12} /> : <Terminal size={12} />}
              {pwnStatus}
            </button>

            <button
              className="icon-btn icon-btn-sm"
              onClick={() => navigate(`/?${searchParams}`)}
              title="Reload flow list"
            >
              <RefreshCw size={12} />
            </button>
          </div>
        </div>

        {decoderNames.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto border-t border-line/60 px-3 py-1.5 md:hidden">
            <span className="micro shrink-0">Decoders</span>
            <Segmented
              options={decoderNames}
              value={decoderNames[reprId] ?? decoderNames[0]}
              onChange={(name) => {
                const idx = decoderNames.indexOf(name);
                if (idx >= 0) setReprId(idx);
              }}
              size="sm"
            />
          </div>
        )}
      </div>

      <FlowOverview flow={flow} />

      {activeRepr ? (
        <div className="space-y-2 pb-10">
          <div className="flex items-center gap-2 px-4 py-1">
            <span className="micro">Payload · {activeRepr.type}</span>
            <span className="micro ml-auto">
              {activeRepr.flow.length} item(s)
            </span>
          </div>
          {activeRepr.flow.map((flowData, i, all) => (
            <FlowItem
              key={`${flow.id}-${i}`}
              flow={flowData}
              flowItemIndex={i}
              deltaTime={flowData.time - (all[i - 1]?.time ?? flowData.time)}
              fullFlow={flow}
              id={`${flow.id}-${i}`}
            />
          ))}
        </div>
      ) : (
        <div className="p-8 text-center text-muted">No payload for this flow.</div>
      )}
    </div>
  );
}
