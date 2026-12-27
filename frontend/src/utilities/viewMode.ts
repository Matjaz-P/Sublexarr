import { useLocalStorage } from "@mantine/hooks";

export type ViewMode = "table" | "poster";

export const seriesViewModeKey = "series-view-mode";
export const moviesViewModeKey = "movies-view-mode";

// Read synchronously so a saved table preference never flashes the poster grid.
export const useViewMode = (key: string) => {
  return useLocalStorage<ViewMode>({
    key,
    defaultValue: "poster",
    getInitialValueInEffect: false,
  });
};
