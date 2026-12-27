import { FunctionComponent, useEffect } from "react";
import { useNavigate } from "react-router";
import { LoadingOverlay } from "@mantine/core";
import { readLocalStorageValue } from "@mantine/hooks";
import { useSystemSettings } from "@/apis/hooks";

const Redirector: FunctionComponent = () => {
  const { data } = useSystemSettings();

  const navigate = useNavigate();

  useEffect(() => {
    if (data) {
      const { use_sonarr: useSonarr, use_radarr: useRadarr } = data.general;
      if (useSonarr) {
        navigate("/series", { replace: true });
      } else if (useRadarr) {
        navigate("/movies", { replace: true });
      } else if (readLocalStorageValue({ key: "folder-scan-options" })) {
        navigate("/folders", { replace: true });
      } else {
        navigate("/settings/setup", { replace: true });
      }
    }
  }, [data, navigate]);

  return <LoadingOverlay visible></LoadingOverlay>;
};

export default Redirector;
