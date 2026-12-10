import { createSlice, PayloadAction } from "@reduxjs/toolkit";

export type SortMode = "newest" | "oldest" | "duration" | "flags";

export interface LotusFilterState {
  filterFlags: string[];
  filterFlagids: string[];
  includeTags: string[];
  excludeTags: string[];
  tagIntersectionMode: "AND" | "OR";
  sortBy: SortMode;
}

const initialState: LotusFilterState = {
  includeTags: [],
  excludeTags: [],
  filterFlags: [],
  filterFlagids: [],
  tagIntersectionMode: "OR",
  sortBy: "newest",
};

export const filterSlice = createSlice({
  name: "filter",
  initialState,
  reducers: {
    toggleFilterTag: (state, action: PayloadAction<string>) => {
      const included = state.includeTags.includes(action.payload);
      const excluded = state.excludeTags.includes(action.payload);

      // Clicking an included tag turns it into an excluded one.
      if (included) {
        state.includeTags = state.includeTags.filter((t) => t !== action.payload);
        state.excludeTags = [...state.excludeTags, action.payload];
      } else if (excluded) {
        state.excludeTags = state.excludeTags.filter((t) => t !== action.payload);
      } else {
        state.includeTags = [...state.includeTags, action.payload];
      }
    },
    toggleFilterFlags: (state, action: PayloadAction<string>) => {
      state.filterFlags = state.filterFlags.includes(action.payload)
        ? state.filterFlags.filter((t) => t !== action.payload)
        : [...state.filterFlags, action.payload];
    },
    toggleFilterFlagids: (state, action: PayloadAction<string>) => {
      state.filterFlagids = state.filterFlagids.includes(action.payload)
        ? state.filterFlagids.filter((t) => t !== action.payload)
        : [...state.filterFlagids, action.payload];
    },
    toggleTagIntersectMode: (state) => {
      state.tagIntersectionMode = state.tagIntersectionMode === "AND" ? "OR" : "AND";
    },
    setSortBy: (state, action: PayloadAction<SortMode>) => {
      state.sortBy = action.payload;
    },
    clearFilters: (state) => {
      state.includeTags = [];
      state.excludeTags = [];
      state.filterFlags = [];
      state.filterFlagids = [];
      state.tagIntersectionMode = "OR";
    },
  },
});

export const {
  toggleFilterTag,
  toggleFilterFlags,
  toggleFilterFlagids,
  toggleTagIntersectMode,
  setSortBy,
  clearFilters,
} = filterSlice.actions;

export default filterSlice.reducer;
