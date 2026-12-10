import { useSearchParams, useParams, useNavigate } from "react-router-dom";
import { useState } from "react";
import { Buffer } from "buffer";
import ReactDiffViewer from "react-diff-viewer-continued";
import { hexy } from "hexy";
import {
  ArrowLeft,
  ArrowLeftRight,
  FileDiff,
  GitCompare,
  Loader2,
} from "lucide-react";

import { FIRST_DIFF_KEY, SECOND_DIFF_KEY } from "../const";
import { useGetFlowQuery } from "../api";
import { Segmented } from "../components/Segmented";
import { useAppSelector } from "../store";

function isASCII(str: string) {
  return /^[\x00-\x7F]*$/.test(str);
}

const displayOptions = ["Plain", "Hex"];

const deriveDisplayMode = (
  first: { flow: { data: string }[] } | undefined,
  second: { flow: { data: string }[] } | undefined
) => {
  if (first && second) {
    for (let i = 0; i < Math.min(first.flow.length, second.flow.length); i++) {
      if (!isASCII(first.flow[i].data) || !isASCII(second.flow[i].data)) {
        return displayOptions[1];
      }
    }
  }
  return displayOptions[0];
};

export function DiffView() {
  const [searchParams] = useSearchParams();
  const params = useParams();
  const navigate = useNavigate();
  const theme = useAppSelector((s) => s.ui.theme);

  const firstParam = searchParams.get(FIRST_DIFF_KEY) ?? params.id;
  const firstId = firstParam?.split(":")[0];
  const firstRepr = parseInt(firstParam?.split(":")[1] ?? "0");
  const secondParam = searchParams.get(SECOND_DIFF_KEY);
  const secondId = secondParam?.split(":")[0];
  const secondRepr = parseInt(secondParam?.split(":")[1] ?? "0");

  const first = useGetFlowQuery(firstId!, { skip: !firstId });
  const second = useGetFlowQuery(secondId!, { skip: !secondId });

  const [displayOption, setDisplayOption] = useState(
    deriveDisplayMode(
      first.data?.flow[firstRepr],
      second.data?.flow[secondRepr]
    )
  );

  const loading = first.isLoading || second.isLoading;

  const firstItems = first.data?.flow[firstRepr]?.flow ?? [];
  const secondItems = second.data?.flow[secondRepr]?.flow ?? [];
  const pairs = Math.min(firstItems.length, secondItems.length);

  const swap = () => {
    if (!secondParam) return;
    const next = new URLSearchParams(searchParams);
    next.set(FIRST_DIFF_KEY, secondParam);
    next.set(SECOND_DIFF_KEY, firstParam ?? "");
    navigate(`/diff/${secondId}?${next}`, { replace: true });
  };

  const renderPair = (i: number) => {
    const a =
      displayOption === "Hex"
        ? hexy(Buffer.from(firstItems[i].b64, "base64"), { format: "twos" })
        : firstItems[i].data;
    const b =
      displayOption === "Hex"
        ? hexy(Buffer.from(secondItems[i].b64, "base64"), { format: "twos" })
        : secondItems[i].data;

    return (
      <div key={i} className="overflow-hidden rounded-xl border border-line">
        <div className="flex items-center justify-between border-b border-line bg-surface px-3 py-1.5">
          <span className="micro">item {i + 1}</span>
          <span className="micro">a ↔ b</span>
        </div>
        <ReactDiffViewer
          oldValue={a}
          newValue={b}
          splitView
          showDiffOnly={false}
          useDarkTheme={theme === "dark"}
          hideLineNumbers
          styles={{
            variables: {
              dark: {
                diffViewerBackground: "transparent",
                diffViewerColor: "rgb(232 234 224)",
                addedBackground: "rgba(142,172,80,0.12)",
                removedBackground: "rgba(201,112,95,0.12)",
                wordAddedBackground: "rgba(142,172,80,0.32)",
                wordRemovedBackground: "rgba(201,112,95,0.32)",
                gutterBackground: "rgb(20 23 17)",
              },
              light: {
                diffViewerBackground: "transparent",
                addedBackground: "rgba(142,172,80,0.18)",
                removedBackground: "rgba(201,112,95,0.14)",
              },
            },
            line: {
              wordBreak: "break-word",
            },
            contentText: {
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: "12px",
              lineHeight: "1.55",
            },
          }}
        />
      </div>
    );
  };

  if (!firstId) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-line text-gold">
          <FileDiff size={22} />
        </div>
        <div>
          <h2 className="font-display text-xl tracking-[0.12em]">DIFF WORKBENCH</h2>
          <p className="mx-auto mt-2 max-w-md text-[12.5px] leading-relaxed text-muted">
            Open a flow and press <span className="kbd">F</span> to load it into slot
            A, then press <span className="kbd">E</span> on another flow to load slot
            B. Press <span className="kbd">D</span> to compare.
          </p>
        </div>
        <button className="btn" onClick={() => navigate("/")}>
          <ArrowLeft size={13} /> Back to traffic
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-full pb-12">
      <div className="sticky top-0 z-20 border-b border-line bg-surface/85 px-3 py-2 backdrop-blur-md sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="icon-btn icon-btn-sm lg:hidden"
            onClick={() => navigate(-1)}
            aria-label="Back"
          >
            <ArrowLeft size={14} />
          </button>
          <GitCompare size={15} className="text-gold" />
          <span className="micro">Diff</span>
          <span className="hidden font-mono text-[11px] text-muted sm:inline">
            {firstId.slice(0, 8)} ↔ {secondId ? secondId.slice(0, 8) : "—"}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Segmented
              options={displayOptions}
              value={displayOption}
              onChange={setDisplayOption}
              size="sm"
            />
            <button
              className="btn btn-sm"
              onClick={swap}
              disabled={!secondParam}
              title="Swap sides"
            >
              <ArrowLeftRight size={12} /> Swap
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 p-3 sm:p-4">
        {!secondId && (
          <div className="rounded-xl border border-dashed border-line bg-surface/50 p-4 text-[12px] leading-relaxed text-muted">
            Slot B is empty. Go back to the flow list, open a second flow and press{" "}
            <span className="kbd">E</span>, then return here.
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 rounded-xl border border-line p-6 text-muted">
            <Loader2 size={16} className="animate-spin text-gold" />
            <span className="text-[12px]">Loading both flows…</span>
          </div>
        ) : first.isError || second.isError ? (
          <div className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-[12px] text-danger">
            One of the flow ids is invalid or no longer stored.
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface p-3">
                <div className="micro">Slot A</div>
                <div className="mt-1 truncate font-mono text-[11px] text-fg">
                  {firstId}
                </div>
                <div className="mt-1 font-mono text-[10px] text-dim">
                  decoder: {first.data?.flow[firstRepr]?.type ?? "raw"} ·{" "}
                  {firstItems.length} items
                </div>
              </div>
              <div className="rounded-xl border border-line bg-surface p-3">
                <div className="micro">Slot B</div>
                <div className="mt-1 truncate font-mono text-[11px] text-fg">
                  {secondId ?? "—"}
                </div>
                <div className="mt-1 font-mono text-[10px] text-dim">
                  decoder: {second.data?.flow[secondRepr]?.type ?? "raw"} ·{" "}
                  {secondItems.length} items
                </div>
              </div>
            </div>

            {pairs === 0 && secondId && (
              <div className="rounded-xl border border-line p-6 text-center text-[12px] text-muted">
                Nothing to compare — at least one side has no items.
              </div>
            )}

            {Array.from({ length: pairs }, (_, i) => renderPair(i))}

            {secondId && firstItems.length !== secondItems.length && (
              <div className="text-[10.5px] text-dim">
                Only the first {pairs} item pair(s) are shown; the flows have
                different item counts.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
