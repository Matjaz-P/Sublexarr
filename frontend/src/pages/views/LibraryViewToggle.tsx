import { Box, Button } from "@mantine/core";
import {
  faTableCellsLarge,
  faTableList,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { ViewMode } from "@/utilities/viewMode";

export const LibraryViewToggle = ({
  viewMode,
  onViewModeChange,
}: {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}) => (
  <Button.Group aria-label="Library view">
    {(["poster", "table"] as const).map((mode) => (
      <Button
        key={mode}
        size="xs"
        px={{ base: 6, xs: "xs" }}
        variant={viewMode === mode ? "filled" : "default"}
        aria-pressed={viewMode === mode}
        leftSection={
          <Box component="span" visibleFrom="xs">
            <FontAwesomeIcon
              icon={mode === "poster" ? faTableCellsLarge : faTableList}
            />
          </Box>
        }
        onClick={() => onViewModeChange(mode)}
      >
        {mode === "poster" ? "Posters" : "Table"}
      </Button>
    ))}
  </Button.Group>
);
