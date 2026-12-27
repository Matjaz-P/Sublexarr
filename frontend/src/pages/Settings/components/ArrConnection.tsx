import { useState } from "react";
import { Button, Group, Text } from "@mantine/core";
import { useBadges } from "@/apis/hooks/system";
import api from "@/apis/raw";
import { SelectorOption } from "@/components";
import { Advanced } from "@/pages/Settings/components/Advanced";
import { useStagedValues } from "../utilities/FormValues";
import { useBaseInput } from "../utilities/hooks";
import { useSettings } from "../utilities/useSettings";
import { ArrApiKey } from "./ArrApiKey";
import { arrConnection, failureMessage, Manager } from "./arrEndpoint";
import { Check, Text as Field, Number, Selector } from "./forms";

const managerName = { sonarr: "Sonarr", radarr: "Radarr" } as const;

export const URLTestButton = ({ category }: { category: Manager }) => {
  const settings = useSettings();
  const staged = useStagedValues();
  const { error, protocol, path, apikey } = arrConnection(
    category,
    settings,
    staged,
  );
  const service = managerName[category];
  const [result, setResult] = useState<{
    connection: string;
    message: string;
    ok: boolean;
  }>();
  const [pending, setPending] = useState(false);
  const connection = JSON.stringify([category, protocol, path, apikey]);
  const current = result?.connection === connection ? result : undefined;
  const click = async () => {
    if (!protocol || !path || !apikey || pending) return;
    setPending(true);
    setResult(undefined);
    try {
      const response = await api.utils.urlTest(protocol, path, { apikey });
      // Older servers can return a raw Python exception containing the API key.
      const ok =
        response.status && /^\d+(?:\.\d+){0,4}$/.test(response.version);
      const message = ok
        ? `Connected to ${service} ${response.version}.`
        : failureMessage(response.code, service);
      setResult({ connection, message, ok });
    } catch {
      setResult({
        connection,
        message:
          "The test did not finish. Check your connection to Sublexarr and try again.",
        ok: false,
      });
    } finally {
      setPending(false);
    }
  };

  const invalid =
    error || (!apikey && `Enter the ${service} API key to test and save.`);
  const failed = invalid || (current && !current.ok);
  return (
    <Group gap="sm">
      <Button
        type="button"
        onClick={click}
        disabled={!!invalid}
        loading={pending}
      >
        Test
      </Button>
      <Text
        size="sm"
        flex="1 1 200px"
        style={{ overflowWrap: "anywhere" }}
        role={failed ? "alert" : "status"}
        c={failed ? "red" : current?.ok ? "teal" : "dimmed"}
      >
        {invalid ||
          (pending
            ? `Testing ${service}…`
            : current
              ? current.message +
                (current.ok && Object.keys(staged).length
                  ? " Save to apply these settings."
                  : "")
              : `Test ${protocol}://${path}`)}
      </Text>
    </Group>
  );
};

export const ArrConnection = ({
  category,
  timeoutOptions,
}: {
  category: Manager;
  timeoutOptions: SelectorOption<number>[];
}) => {
  const settings = useSettings();
  const staged = useStagedValues();
  const prefix = `settings-${category}-`;
  const ip = useBaseInput({
    settingKey: prefix + "ip",
    settingOptions: { defaultValue: "" },
  });
  const port = useBaseInput({
    settingKey: prefix + "port",
    settingOptions: { defaultValue: 0 },
  });
  const ssl = useBaseInput({
    settingKey: prefix + "ssl",
    settingOptions: { defaultValue: false },
  });
  const base = useBaseInput({
    settingKey: prefix + "base_url",
    settingOptions: {
      onLoaded: (s: Settings) =>
        s[category].base_url?.replace(/^\/+/, "") ?? "",
    },
  });
  const normalize = () => {
    const target = arrConnection(category, settings, staged);
    if (!target.ip) return;
    if (ip.value !== target.ip) ip.update(target.ip);
    if (port.value !== target.port) port.update(target.port);
    if (ssl.value !== target.ssl) ssl.update(target.ssl);
    if (base.value !== target.base) base.update(target.base);
  };
  const { data: badges } = useBadges();
  const live = badges?.[`${category}_signalr`];
  const enabled = settings?.general[`use_${category}`];
  const service = managerName[category];
  return (
    <>
      <Group align="start" gap="sm">
        <Field
          label="Address"
          flex="3 1 220px"
          settingKey={prefix + "ip"}
          onBlur={normalize}
          placeholder={`http://${category}:${category === "radarr" ? 7878 : 8989}`}
          description="Enter a host or paste the server URL. An omitted port keeps the Port value."
        />
        <Number
          label="Port"
          flex="1 1 90px"
          settingKey={prefix + "port"}
          allowDecimal={false}
          allowNegative={false}
        />
      </Group>
      <Field
        label="Base URL"
        settingKey={prefix + "base_url"}
        leftSection="/"
        settingOptions={{
          onLoaded: (s) => s[category].base_url?.replace(/^\/+/, "") ?? "",
        }}
        onBlur={normalize}
        description={`Leave empty unless the server uses a path such as /${category}.`}
      />
      <Check label="SSL" settingKey={prefix + "ssl"} />
      <ArrApiKey service={service} />
      <URLTestButton category={category} />
      {enabled &&
        live !== undefined &&
        !Object.keys(staged).some((k) => k.startsWith(prefix)) && (
          <Text size="sm" c="dimmed" role="status">
            {live === "DOWN"
              ? "Live updates are disconnected. The API test checks access separately."
              : live === "OFF"
                ? "Live updates are disabled on this server."
                : "Live updates are connected."}
          </Text>
        )}
      <Advanced>
        <Selector
          label="HTTP Timeout"
          options={timeoutOptions}
          settingKey={prefix + "http_timeout"}
        />
      </Advanced>
    </>
  );
};
