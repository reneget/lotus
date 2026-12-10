export const API_BASE_PATH = `${window.location.origin}/api`;

export const APP_NAME = "Lotus";
export const APP_TAGLINE = "Attack / Defence flow analyzer";

export const TEXT_FILTER_KEY = "text";
export const SERVICE_FILTER_KEY = "service";
export const START_FILTER_KEY = "start";
export const END_FILTER_KEY = "end";
export const FIRST_DIFF_KEY = "first";
export const SECOND_DIFF_KEY = "second";
export const REPR_ID_KEY = "reprid";
export const CORRELATION_MODE_KEY = "correlation";

export const SERVICE_REFETCH_INTERVAL_MS = 15000;
export const TICK_REFETCH_INTERVAL_MS = 10000;
export const FLOW_LIST_REFETCH_INTERVAL_MS = 30000;
export const UNDER_ATTACK_REFETCH_INTERVAL_MS = 30000;
export const OVERVIEW_REFETCH_INTERVAL_MS = 15000;
export const MAX_LENGTH_FOR_HIGHLIGHT = 400000;

export const FORCE_REFETCH_ON_STAR = true;

export const SHORTCUT_GROUPS: {
  title: string;
  items: { keys: string[]; action: string }[];
}[] = [
  {
    title: "Navigation",
    items: [
      { keys: ["J", "K"], action: "Move down / up in the flow list" },
      { keys: ["H", "L"], action: "Previous / next item inside a flow" },
      { keys: ["W"], action: "Scroll to the open flow" },
      { keys: ["G"], action: "Open the graph view" },
      { keys: ["⌘", "K"], action: "Open the command palette" },
    ],
  },
  {
    title: "Search & filters",
    items: [
      { keys: ["S"], action: "Focus the search field" },
      { keys: ["ESC"], action: "Blur / close overlays" },
      { keys: ["A"], action: "Select the last 5 ticks" },
      { keys: ["C"], action: "Clear the time selection" },
      { keys: ["R"], action: "Refresh flows" },
      { keys: ["I", "O"], action: "Toggle flag-in / flag-out filters" },
      { keys: ["T"], action: "Toggle the starred filter" },
    ],
  },
  {
    title: "Triage",
    items: [
      { keys: ["X"], action: "Star / unstar the selected flow" },
      { keys: ["D"], action: "Open the diff view" },
      { keys: ["F"], action: "Load the flow into the first diff slot" },
      { keys: ["E"], action: "Load the flow into the second diff slot" },
      { keys: ["M"], action: "Cycle decoders for this flow" },
      { keys: ["?"], action: "Show this shortcut sheet" },
    ],
  },
];
