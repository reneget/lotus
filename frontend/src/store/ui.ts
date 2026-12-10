import { createSlice, PayloadAction } from "@reduxjs/toolkit";

export type Theme = "dark" | "light";

interface UiState {
  theme: Theme;
  commandOpen: boolean;
  shortcutsOpen: boolean;
  sidebarOpen: boolean;
  filtersOpen: boolean;
}

function initialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem("lotus.theme");
  if (stored === "light" || stored === "dark") return stored;
  return "dark";
}

const initialState: UiState = {
  theme: initialTheme(),
  commandOpen: false,
  shortcutsOpen: false,
  sidebarOpen: true,
  filtersOpen: false,
};

export const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    setTheme: (state, action: PayloadAction<Theme>) => {
      state.theme = action.payload;
    },
    toggleTheme: (state) => {
      state.theme = state.theme === "dark" ? "light" : "dark";
    },
    setCommandOpen: (state, action: PayloadAction<boolean>) => {
      state.commandOpen = action.payload;
    },
    setShortcutsOpen: (state, action: PayloadAction<boolean>) => {
      state.shortcutsOpen = action.payload;
    },
    setSidebarOpen: (state, action: PayloadAction<boolean>) => {
      state.sidebarOpen = action.payload;
    },
    setFiltersOpen: (state, action: PayloadAction<boolean>) => {
      state.filtersOpen = action.payload;
    },
  },
});

export const {
  setTheme,
  toggleTheme,
  setCommandOpen,
  setShortcutsOpen,
  setSidebarOpen,
  setFiltersOpen,
} = uiSlice.actions;

export default uiSlice.reducer;
