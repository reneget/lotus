import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Activity, Flag, Flame, Layers, Network, Radar, Tags } from "lucide-react";

import { useGetOverviewQuery, useGetServicesQuery } from "../api";
import { getTickStuff } from "../tick";
import { tagToColor } from "../components/Tag";

function formatNumber(n: number | undefined) {
  if (n === undefined) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${n}`;
}

function formatBytes(n: number | undefined) {
  if (!n) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = n;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`;
}

function Sparkline({ values }: { values: number[] }) {
  const width = 620;
  const height = 150;
  const pad = 8;
  // A single bucket would otherwise render as a lone dot; repeat it so the
  // chart still reads as a flat line.
  const series = values.length === 1 ? [values[0], values[0]] : values;
  if (values.length === 0) {
    return (
      <div className="flex h-[150px] items-center justify-center rounded-xl border border-dashed border-line">
        <span className="micro">Waiting for the first capture</span>
      </div>
    );
  }
  const max = Math.max(...series, 1);
  const step = (width - pad * 2) / Math.max(1, series.length - 1);
  const points = series.map((v, i) => {
    const x = pad + i * step;
    const y = height - pad - (v / max) * (height - pad * 2);
    return [x, y] as const;
  });
  const line = points.map(([x, y]) => `${x},${y}`).join(" ");
  const area = `${pad},${height - pad} ${line} ${width - pad},${height - pad}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[150px] w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label="Flows per hour"
    >
      <defs>
        <linearGradient id="lotus-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#beb775" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#beb775" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((p) => (
        <line
          key={p}
          x1={pad}
          x2={width - pad}
          y1={height * p}
          y2={height * p}
          stroke="rgb(var(--line))"
          strokeWidth="1"
          strokeDasharray="2 5"
        />
      ))}
      {series.length > 2 && <polygon points={area} fill="url(#lotus-area)" />}
      <polyline
        points={line}
        fill="none"
        stroke="#beb775"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.map(([x, y], i) =>
        i === points.length - 1 ? (
          <circle key={i} cx={x} cy={y} r="3" fill="#8eac50" />
        ) : null
      )}
    </svg>
  );
}

function Stat({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="panel-raised group relative overflow-hidden p-4">
      <div className="flex items-center justify-between">
        <span className="micro">{label}</span>
        <span className="text-dim transition-colors group-hover:text-gold">
          {icon}
        </span>
      </div>
      <div className="mt-3 font-display text-3xl font-semibold tracking-[0.06em] text-fg">
        {value}
      </div>
      <div className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-dim">
        {hint}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-gold/30 to-transparent" />
    </div>
  );
}

export function Home() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setToLastnTicks, currentTick } = getTickStuff();
  const { data: overview } = useGetOverviewQuery(undefined, {
    pollingInterval: 15000,
  });
  const { data: services } = useGetServicesQuery();

  const buckets = overview?.traffic_per_hour.map((b) => b.count) ?? [];

  return (
    <div className="min-h-full pb-16">
      {/* Hero ------------------------------------------------------- */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="dot-grid absolute inset-0 opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg/40 to-bg" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_440px] lg:py-14">
          <div className="max-w-xl">
            <div className="flex items-center gap-2">
              <span className="status-dot" />
              <span className="micro">Lotus / attack-defence traffic analysis</span>
            </div>
            <h1 className="mt-5 font-display text-5xl font-black leading-[0.92] tracking-[0.08em] text-fg sm:text-6xl lg:text-7xl">
              LOTUS
            </h1>
            <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-muted">
              See the traffic your services never wanted you to see. Search decoded
              flows, follow sessions, diff payloads and turn an incident into a
              working exploit — without leaving the tunnel.
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <button
                className="btn btn-accent"
                onClick={() => {
                  setToLastnTicks(5);
                  navigate(`/?${new URLSearchParams(searchParams)}`);
                }}
              >
                <Radar size={14} /> Open last 5 ticks
              </button>
              <Link to={`/corrie?${searchParams}`} className="btn">
                <Flame size={14} /> Graph view
              </Link>
            </div>

          </div>

          <div className="grid grid-cols-2 gap-3">
            <Stat
              label="Flows"
              value={formatNumber(overview?.flows)}
              hint={`${formatNumber(overview?.packets)} packets`}
              icon={<Activity size={15} />}
            />
            <Stat
              label="Flagged"
              value={formatNumber(overview?.flagged_flows)}
              hint={`${formatNumber(overview?.flagids)} flag ids`}
              icon={<Flag size={15} />}
            />
            <Stat
              label="Services"
              value={formatNumber(overview?.services)}
              hint={`${formatNumber(overview?.tags)} tags tracked`}
              icon={<Layers size={15} />}
            />
            <Stat
              label="Current tick"
              value={Number.isFinite(currentTick) ? `${currentTick}` : "—"}
              hint={`${formatBytes(overview?.bytes)} observed`}
              icon={<Network size={15} />}
            />
          </div>
        </div>
      </section>

      {/* Body ------------------------------------------------------- */}
      <div className="mx-auto max-w-6xl space-y-5 px-5 py-6 sm:px-8">
        <div className="grid gap-5 lg:grid-cols-3">
          <section className="panel p-5 lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="micro">Signal</div>
                <h2 className="mt-1 font-display text-lg tracking-[0.12em]">
                  TRAFFIC PER HOUR
                </h2>
              </div>
              <div className="text-right">
                <div className="font-display text-2xl text-gold">
                  {formatNumber(overview?.flows)}
                </div>
                <div className="micro">total flows</div>
              </div>
            </div>
            <Sparkline values={buckets} />
            <div className="mt-3 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.14em] text-dim">
              <span>{overview?.traffic_per_hour[0]?.hour ?? "—"}</span>
              <span>
                {overview && overview.traffic_per_hour.length > 0
                  ? overview.traffic_per_hour[overview.traffic_per_hour.length - 1].hour
                  : "now"}
              </span>
            </div>
          </section>

          <section className="panel p-5">
            <div className="mb-4">
              <div className="micro">Taxonomy</div>
              <h2 className="mt-1 font-display text-lg tracking-[0.12em]">
                TOP TAGS
              </h2>
            </div>
            <div className="space-y-2.5">
              {(overview?.top_tags ?? []).slice(0, 8).map((t) => {
                const max = overview?.top_tags[0]?.count || 1;
                return (
                  <div key={t.tag}>
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <span className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                        {t.tag}
                      </span>
                      <span className="font-mono text-[10px] text-dim">{t.count}</span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-raised">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(3, (t.count / max) * 100)}%`,
                          backgroundColor: tagToColor(t.tag),
                          opacity: 0.8,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
              {(overview?.top_tags.length ?? 0) === 0 && (
                <p className="text-[12px] leading-relaxed text-dim">
                  Tags appear here as soon as flows are ingested and Suricata
                  signatures match.
                </p>
              )}
            </div>
          </section>
        </div>

        <section className="panel p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="micro">Targets</div>
              <h2 className="mt-1 font-display text-lg tracking-[0.12em]">
                TOP DESTINATIONS
              </h2>
            </div>
            <Tags size={15} className="text-dim" />
          </div>
          <div className="grid gap-x-10 gap-y-2 lg:grid-cols-2">
            {(overview?.destinations ?? []).slice(0, 8).map((d) => {
              const name =
                services?.find((s) => s.ip === d.ip && s.port === d.port)?.name ??
                d.ip;
              const max = overview?.destinations[0]?.count || 1;
              return (
                <div
                  key={`${d.ip}:${d.port}`}
                  className="flex items-center gap-3 border-b border-line/60 pb-2 last:border-0"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime/70" />
                  <span className="min-w-0 flex-1 truncate text-[12px] text-fg">
                    {name}
                  </span>
                  <span className="font-mono text-[10px] text-dim">:{d.port}</span>
                  <div className="h-1 w-16 overflow-hidden rounded-full bg-raised">
                    <div
                      className="h-full rounded-full bg-gold/70"
                      style={{ width: `${Math.max(4, (d.count / max) * 100)}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-[10px] text-muted">
                    {d.count}
                  </span>
                </div>
              );
            })}
            {(overview?.destinations.length ?? 0) === 0 && (
              <p className="text-[12px] leading-relaxed text-dim">
                No destinations yet. Ingest a capture or point the assembler at
                your traffic directory.
              </p>
            )}
          </div>
        </section>

      </div>
    </div>
  );
}
