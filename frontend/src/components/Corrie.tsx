import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { useCallback } from "react";
import { ArrowLeft, Flame, Info } from "lucide-react";
import ReactApexChart from "react-apexcharts";
import { ApexOptions } from "apexcharts";

import { Flow, Stats, TicksAttackInfo } from "../types";
import {
  SERVICE_FILTER_KEY,
  TEXT_FILTER_KEY,
  START_FILTER_KEY,
  END_FILTER_KEY,
  CORRELATION_MODE_KEY,
  FLOW_LIST_REFETCH_INTERVAL_MS,
  UNDER_ATTACK_REFETCH_INTERVAL_MS,
} from "../const";
import useDebounce from "../hooks/useDebounce";
import {
  useGetFlowsQuery,
  useGetServicesQuery,
  useGetStatsQuery,
  useGetUnderAttackQuery,
} from "../api";
import { getTickStuff } from "../tick";
import { useAppSelector } from "../store";
import { tagToColor } from "./Tag";
import { Segmented } from "./Segmented";

interface TickInfoData {
  startTick: number;
  endTick: number;
  flagLifetime: number;
  tickToUnixTime: (a: number) => number;
  unixTimeToTick: (a: number) => number;
}

interface GraphProps {
  flowList: Flow[];
  statsList: Stats[];
  underAttackData: TicksAttackInfo;
  mode: string;
  searchParams: URLSearchParams;
  setSearchParams: (a: URLSearchParams) => void;
  onClickNavigate: (a: string) => void;
  tickInfoData: TickInfoData;
  theme: "dark" | "light";
}

const MODES = ["time", "packets", "volume", "tags", "flags", "under attack"];

const MODE_LABEL: Record<string, string> = {
  "under attack": "under-attack",
};

const baseChart = (theme: "dark" | "light") => ({
  background: "transparent",
  foreColor: theme === "dark" ? "#9aa08f" : "#6a7060",
  toolbar: { show: false },
  animations: { enabled: false },
});

const baseGrid = () => ({
  borderColor: "rgba(154,160,143,0.18)",
  xaxis: { lines: { show: true } },
  yaxis: { lines: { show: true } },
});

export const Corrie = () => {
  const { data: services } = useGetServicesQuery();
  const includeTags = useAppSelector((s) => s.filter.includeTags);
  const excludeTags = useAppSelector((s) => s.filter.excludeTags);
  const filterFlags = useAppSelector((s) => s.filter.filterFlags);
  const filterFlagids = useAppSelector((s) => s.filter.filterFlagids);
  const tagIntersectionMode = useAppSelector((s) => s.filter.tagIntersectionMode);
  const theme = useAppSelector((s) => s.ui.theme);

  const [searchParams, setSearchParams] = useSearchParams();

  const serviceName = searchParams.get(SERVICE_FILTER_KEY) ?? "";
  const service = services?.find((s) => s.name === serviceName);

  const textFilter = searchParams.get(TEXT_FILTER_KEY) ?? undefined;
  const fromFilter = searchParams.get(START_FILTER_KEY) ?? undefined;
  const toFilter = searchParams.get(END_FILTER_KEY) ?? undefined;
  const debouncedTextFilter = useDebounce(textFilter, 300);

  const mode = searchParams.get(CORRELATION_MODE_KEY) ?? "time";
  const setCorrelationMode = (next: string) => {
    searchParams.set(CORRELATION_MODE_KEY, next);
    setSearchParams(searchParams);
  };

  const navigate = useNavigate();
  const onClickNavigate = useCallback(
    (loc: string) => navigate(loc, { replace: true }),
    [navigate]
  );

  const { currentTick, flagLifetime, startTickParam, endTickParam, unixTimeToTick, tickToUnixTime } =
    getTickStuff();

  let startTick = startTickParam ?? 0;
  let endTick = endTickParam ?? currentTick;
  if (startTick < 0) startTick = 0;
  if (endTick < startTick) endTick = startTick;

  const needsStats = mode === "flags" || mode === "tags";

  const statsData = needsStats
    ? useGetStatsQuery({
        service: serviceName,
        tick_from: startTick,
        tick_to: endTick,
      }).data
    : [];

  const flowData = !needsStats
    ? useGetFlowsQuery(
        {
          regex_insensitive: debouncedTextFilter,
          ip_dst: service?.ip,
          port_dst: service?.port,
          time_from: fromFilter
            ? new Date(parseInt(fromFilter)).toISOString()
            : undefined,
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
      ).data
    : [];

  const underAttackData = useGetUnderAttackQuery(
    { from_tick: startTick, to_tick: endTick + flagLifetime },
    { pollingInterval: UNDER_ATTACK_REFETCH_INTERVAL_MS }
  ).data;

  const transformedFlowData = flowData?.map((flow) => ({
    ...flow,
    service_tag:
      services?.find((s) => s.ip === flow.dst_ip && s.port === flow.dst_port)?.name ??
      "unknown",
  }));

  const graphProps: GraphProps = {
    flowList: transformedFlowData || [],
    statsList: statsData || [],
    underAttackData: underAttackData || {},
    mode,
    searchParams,
    setSearchParams,
    onClickNavigate,
    tickInfoData: { startTick, endTick, flagLifetime, unixTimeToTick, tickToUnixTime },
    theme,
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-line bg-surface/70 px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/?${searchParams}`} className="icon-btn icon-btn-sm" title="Back">
            <ArrowLeft size={14} />
          </Link>
          <Flame size={16} className="text-gold" />
          <div>
            <div className="micro">Correlation</div>
            <h1 className="font-display text-base tracking-[0.14em]">GRAPH VIEW</h1>
          </div>
          <div className="ml-auto max-w-full overflow-x-auto">
            <Segmented
              options={MODES}
              value={MODE_LABEL[mode] ?? mode}
              onChange={(m) => setCorrelationMode(MODE_LABEL[m] ?? m)}
              size="sm"
            />
          </div>
        </div>
        <div className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-dim">
          <Info size={12} className="mt-0.5 shrink-0" />
          <span>
            Zoom or click a point to narrow the tick range. Click a flow and press{" "}
            <span className="kbd">W</span> to reveal it in the flow list.
          </span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-2 sm:p-4">
        {(mode === "packets" || mode === "time") && TimePacketGraph(graphProps)}
        {mode === "volume" && VolumeGraph(graphProps)}
        {(mode === "tags" || mode === "flags") && BarPerTickGraph(graphProps, mode)}
        {mode === "under-attack" && UnderAttackGraph(graphProps)}
      </div>
    </div>
  );
};

function BarPerTickGraph(graphProps: GraphProps, mode: string) {
  const statsList = graphProps.statsList;
  const searchParams = graphProps.searchParams;
  const setSearchParams = graphProps.setSearchParams;
  let startTick = graphProps.tickInfoData.startTick;
  let endTick = graphProps.tickInfoData.endTick;
  const tickToUnixTime = graphProps.tickInfoData.tickToUnixTime;

  const SEARCH_CAP = 50;
  const DEFAULT_CAP = 15;

  if (searchParams.has(START_FILTER_KEY) && searchParams.has(END_FILTER_KEY)) {
    startTick = Math.max(Math.max(0, startTick), endTick - SEARCH_CAP);
  } else if (endTick - startTick > DEFAULT_CAP) {
    startTick = Math.max(0, endTick - DEFAULT_CAP);
  }

  const options = {
    theme: { mode: graphProps.theme },
    chart: {
      ...baseChart(graphProps.theme),
      events: {
        click: (_e: any, _ctx: any, opts: any) => {
          const tick = opts.dataPointIndex;
          if (tick !== -1) {
            const start = Math.floor(tickToUnixTime(tick + startTick));
            const end = Math.ceil(tickToUnixTime(tick + startTick + 1));
            searchParams.set(START_FILTER_KEY, start.toString());
            searchParams.set(END_FILTER_KEY, end.toString());
            setSearchParams(searchParams);
          }
        },
      },
    },
    plotOptions: { bar: { horizontal: false, columnWidth: "86%", borderRadius: 2 } },
    grid: baseGrid(),
    dataLabels: { enabled: false },
    stroke: { show: true, width: 1, colors: ["transparent"] },
    xaxis: {
      categories: Array.from({ length: endTick - startTick }, (_, i) => startTick + i),
      title: { text: "Tick" },
      labels: { style: { colors: "#9aa08f", fontSize: "10px" } },
    },
    yaxis: {
      title: { text: "Flows" },
      labels: { style: { colors: "#9aa08f", fontSize: "10px" } },
    },
    legend: { labels: { colors: "#9aa08f" } },
    tooltip: { theme: graphProps.theme },
  } as ApexOptions;

  const colors: Record<string, string> = {
    tag_flag_in: tagToColor("flag-in"),
    tag_flag_out: tagToColor("flag-out"),
    tag_enemy: tagToColor("enemy"),
    tag_blocked: tagToColor("blocked"),
    tag_suricata: tagToColor("suricata"),
    flag_in: tagToColor("flag-in"),
    flag_out: tagToColor("flag-out"),
  };

  const series: ApexAxisChartSeries = [];
  Object.keys(colors).forEach((t) => {
    if (
      (mode === "tags" && t.startsWith("tag_")) ||
      (mode === "flags" && t.startsWith("flag_"))
    ) {
      const data = Array(Math.max(0, endTick - startTick)).fill(0);
      statsList.forEach((s) => {
        if (s.tick - startTick >= 0 && s.tick - startTick < data.length) {
          data[s.tick - startTick] = s[t];
        }
      });
      series.push({ name: t, data, color: colors[t] });
    }
  });

  return (
    <ReactApexChart options={options} series={series} type="bar" height="100%" width="100%" />
  );
}

function TimePacketGraph(graphProps: GraphProps) {
  const { flowList, mode, searchParams, setSearchParams, onClickNavigate } = graphProps;

  const series: ApexAxisChartSeries = [
    {
      name: "Flows",
      data: flowList.map((flow) => ({
        x: flow.time,
        y: mode === "packets" ? flow.num_packets : flow.duration,
      })),
    },
  ];

  const options = {
    theme: { mode: graphProps.theme },
    dataLabels: { enabled: false },
    grid: baseGrid(),
    xaxis: { type: "datetime" },
    markers: { size: 3, strokeWidth: 0 },
    colors: ["#beb775"],
    tooltip: {
      theme: graphProps.theme,
      x: { format: "HH:mm:ss" },
    },
    chart: {
      ...baseChart(graphProps.theme),
      events: {
        dataPointSelection: (_event: any, _ctx: any, config: any) => {
          const flowId = config.w.config.labels[config.dataPointIndex];
          onClickNavigate(`/flow/${flowId}?${searchParams}`);
        },
        beforeZoom: (_ctx: any, { xaxis }: any) => {
          searchParams.set(START_FILTER_KEY, Math.floor(xaxis.min).toString());
          searchParams.set(END_FILTER_KEY, Math.ceil(xaxis.max).toString());
          setSearchParams(searchParams);
        },
      },
    },
    labels: flowList.map((flow) => flow.id),
  } as ApexOptions;

  return (
    <ReactApexChart options={options} series={series} type="scatter" width="100%" height="100%" />
  );
}

function VolumeGraph(graphProps: GraphProps) {
  const { flowList, searchParams, setSearchParams } = graphProps;

  const chunkData = (list: Flow[]) => {
    const ret: any = [];
    let ts = 0;
    let acc = 0;
    const windowSize = 30000;
    list.forEach((flow) => {
      if (ts === 0) ts = flow.time;
      if (ts - flow.time > windowSize) {
        ret.push({ x: ts, y: acc });
        ts = 0;
        acc = 0;
      } else {
        acc++;
      }
    });
    return ret;
  };

  const series: ApexAxisChartSeries = [{ name: "Volume", data: chunkData(flowList) }];

  const options = {
    theme: { mode: graphProps.theme },
    dataLabels: { enabled: false },
    grid: baseGrid(),
    xaxis: { type: "datetime" },
    colors: ["#8eac50"],
    stroke: { curve: "smooth", width: 2 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.35, opacityTo: 0.02 } },
    tooltip: { theme: graphProps.theme, x: { format: "HH:mm:ss" } },
    chart: {
      ...baseChart(graphProps.theme),
      events: {
        beforeZoom: (_ctx: any, { xaxis }: any) => {
          searchParams.set(START_FILTER_KEY, Math.floor(xaxis.min).toString());
          searchParams.set(END_FILTER_KEY, Math.ceil(xaxis.max).toString());
          setSearchParams(searchParams);
        },
      },
    },
    labels: flowList.map((flow) => flow.id),
  } as ApexOptions;

  return <ReactApexChart options={options} series={series} type="area" height="100%" />;
}

function UnderAttackGraph(graphProps: GraphProps) {
  const { underAttackData, tickInfoData, searchParams, setSearchParams } = graphProps;
  const tickToUnixTime = tickInfoData.tickToUnixTime;

  const options = {
    theme: { mode: graphProps.theme },
    plotOptions: {
      bar: { horizontal: true, barHeight: "34%", rangeBarGroupRows: true },
    },
    tooltip: {
      theme: graphProps.theme,
      custom: (opts: any) =>
        opts.y1 === opts.y2 - 1 ? `Tick ${opts.y1}` : `Ticks ${opts.y1} – ${opts.y2 - 1}`,
    },
    legend: { show: false },
    colors: ["#8eac50"],
    xaxis: {
      min: tickInfoData.startTick,
      max: tickInfoData.endTick,
      tickAmount: Math.min(Math.abs(tickInfoData.startTick - tickInfoData.endTick), 25),
      decimalsInFloat: 0,
      title: { text: "Tick" },
    },
    yaxis: { tickAmount: 0 },
    grid: baseGrid(),
    chart: {
      ...baseChart(graphProps.theme),
      events: {
        dataPointSelection: (_event: any, _ctx: any, config: any) => {
          const y = config.w.config.series[config.seriesIndex].data[0].y;
          searchParams.set(START_FILTER_KEY, Math.floor(tickToUnixTime(y[0])).toString());
          searchParams.set(END_FILTER_KEY, Math.ceil(tickToUnixTime(y[1])).toString());
          setSearchParams(searchParams);
        },
        beforeZoom: (_ctx: any, { xaxis }: any) => {
          searchParams.set(
            START_FILTER_KEY,
            Math.floor(tickToUnixTime(xaxis.min)).toString()
          );
          searchParams.set(END_FILTER_KEY, Math.ceil(tickToUnixTime(xaxis.max)).toString());
          setSearchParams(searchParams);
        },
      },
    },
  } as ApexOptions;

  const ranges: Record<string, { from_tick: number; to_tick: number }[]> = {};
  const lastSeen: Record<string, number | undefined> = {};
  for (const tick in underAttackData) {
    const tickNumber = Number(tick);
    let fromTick = Math.max(0, tickNumber - (tickInfoData.flagLifetime - 1));
    const tickServices = underAttackData[tick];
    for (const service in tickServices) {
      const value = tickServices[service];
      if (value <= 0) continue;
      ranges[service] = ranges[service] || [];
      if (lastSeen[service] !== undefined) fromTick = Math.max(fromTick, lastSeen[service]!);
      ranges[service].push({ from_tick: fromTick, to_tick: tickNumber + 1 });
      lastSeen[service] = tickNumber + 1;
    }
  }

  const series: ApexAxisChartSeries = [];
  for (const service in ranges) {
    for (const range of ranges[service]) {
      series.push({
        data: [
          {
            x: service,
            y: [range.from_tick, range.to_tick],
            goals: [
              {
                name: "tick start",
                value: range.to_tick - 1,
                strokeColor: "#beb775",
              },
              {
                name: "tick end",
                value: range.to_tick,
                strokeColor: "#beb775",
              },
            ],
          },
        ],
      });
    }
  }

  return <ReactApexChart options={options} series={series} type="rangeBar" height="100%" />;
}
