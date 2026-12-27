import { useRef, useState } from "react";
import { Button, FileButton, Group, PasswordInput, Text } from "@mantine/core";
import { useStagedValues } from "@/pages/Settings/utilities/FormValues";
import { useBaseInput } from "@/pages/Settings/utilities/hooks";
import { useResetOnChange } from "@/utilities/resetOnChange";
import { readArrApiKey } from "./arrConfig";

type ImportState = "idle" | "reading" | "imported" | "invalid";

export const ArrApiKey = ({ service }: { service: "Sonarr" | "Radarr" }) => {
  const settingKey = `settings-${service.toLowerCase()}-apikey`;
  const staged = settingKey in useStagedValues();
  const { value, update } = useBaseInput({
    settingKey,
    settingOptions: { defaultValue: "" },
  });
  const resetFile = useRef<() => void>(null);
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState<ImportState>("idle");
  const reading = state === "reading";

  // Save and Discard both clear the staged field.
  useResetOnChange(String(staged), () => {
    if (!staged) {
      setState("idle");
      setVisible(false);
    }
  });

  const importKey = async (file: File | null) => {
    resetFile.current?.();
    if (!file) {
      return;
    }

    setState("reading");
    const key = await readArrApiKey(file).catch(() => null);
    if (!key) {
      setState("invalid");
      return;
    }

    setVisible(false);
    update(key);
    setState("imported");
  };

  return (
    <>
      <Group align="end" gap="xs">
        <PasswordInput
          label="API Key"
          flex="1 1 200px"
          autoComplete="off"
          readOnly={reading}
          visible={visible}
          onVisibilityChange={setVisible}
          visibilityToggleButtonProps={{ "aria-label": "Show or hide API key" }}
          value={value ?? ""}
          onChange={(event) => {
            setState("idle");
            update(event.currentTarget.value);
          }}
        />
        <FileButton
          accept=".xml"
          inputProps={{ "aria-label": `${service} config.xml` }}
          onChange={importKey}
          resetRef={resetFile}
          disabled={reading}
        >
          {(props) => (
            <Button
              {...props}
              type="button"
              variant="default"
              loading={reading}
            >
              Import from config.xml
            </Button>
          )}
        </FileButton>
      </Group>
      {state === "invalid" ? (
        <Text role="alert" size="sm" c="red">
          Could not read a single API key from this file. Choose a valid{" "}
          {service} config.xml up to 64 KB or enter the key manually.
        </Text>
      ) : (
        <Text role="status" size="sm" c="dimmed">
          {state === "imported"
            ? staged
              ? "API key imported. Check the address and test the connection before saving."
              : "The imported key matches your saved API key."
            : `Paste the key or choose ${service}’s config.xml. Only the key is copied. The file stays in your browser.`}
        </Text>
      )}
    </>
  );
};
