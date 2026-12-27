import { FunctionComponent } from "react";
import { Outlet } from "react-router";
import SegmentedTabs, {
  SegmentedTab,
} from "@/pages/Settings/components/SegmentedTabs";

const tabs: readonly SegmentedTab[] = [
  { value: "files", label: "Files" },
  { value: "search", label: "Search" },
  { value: "processing", label: "Processing" },
];

const SettingsSubtitlesLayout: FunctionComponent = () => {
  return (
    <>
      <SegmentedTabs basePath="/settings/subtitles" tabs={tabs}>
        <Outlet />
      </SegmentedTabs>
    </>
  );
};

export default SettingsSubtitlesLayout;
