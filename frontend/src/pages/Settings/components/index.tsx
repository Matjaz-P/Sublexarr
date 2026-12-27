import { FunctionComponent, useCallback, useState } from "react";
import { Button } from "@mantine/core";
import api from "@/apis/raw";
import { useSettingValue } from "@/pages/Settings/utilities/hooks";
import { useResetOnChange } from "@/utilities/resetOnChange";

export { URLTestButton } from "./ArrConnection";

export const ProviderTestButton: FunctionComponent<{
  category: string;
}> = ({ category }) => {
  const testConnection = "Test Connection";
  const [title, setTitle] = useState(testConnection);
  const [color, setVar] = useState("primary");

  const testUrl = useSettingValue<string>(`settings-${category}-endpoint`);

  const click = useCallback(() => {
    if (testUrl !== null) {
      // Keep the scheme and any path (e.g. a reverse-proxy subpath or a
      // per-user URL) so the test calls the same base URL the provider uses.
      const parsed = new URL(testUrl);
      const request = {
        protocol: parsed.protocol.replace(":", ""),
        url: parsed.host + parsed.pathname.replace(/\/+$/, ""),
      };
      if (!request.url.endsWith("/")) {
        request.url += "/";
      }

      api.utils
        .providerUrlTest(request.protocol, request.url)
        .then((result) => {
          if (result.status) {
            setTitle(`${result.version}`);
            setVar("success");
          } else {
            setVar("danger");
            if (result.code === 404) {
              setTitle(
                "Connected but no version found (possibly whisper-asr?)",
              );
            } else {
              setTitle(result.error);
            }
          }
        });
    }
  }, [testUrl]);

  useResetOnChange(testUrl ?? "", () => setTitle(testConnection));

  return (
    <Button onClick={click} variant={color} title={title}>
      {title}
    </Button>
  );
};

export * from "./Card";
export * from "./Layout";
export { default as Layout } from "./Layout";
export { default as LayoutModal } from "./LayoutModal";
export * from "./Message";
export * from "./Section";
export * from "./collapse";
export { default as CollapseBox } from "./collapse";
export * from "./forms";
export * from "./pathMapper";
