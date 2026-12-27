import { FunctionComponent } from "react";
import { Link } from "react-router";
import { Anchor, Button, Group, PasswordInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  useLanguages,
  useOpenAICompatibleTranslatorTestMutation,
} from "@/apis/hooks";
import {
  Check,
  CollapseBox,
  Layout,
  Message,
  Number,
  Password,
  Section,
  Selector,
  Slider,
  Text,
} from "@/pages/Settings/components";
import {
  useBaseInput,
  useSettingValue,
} from "@/pages/Settings/utilities/hooks";
import { translatorOption } from "./options";

const GeminiKeys = () => {
  const { value, update } = useBaseInput({
    settingKey: "settings-translator-gemini_keys",
    settingOptions: {
      defaultValue: [] as string[],
      onSubmit: (keys: string[]) => Array.from(new Set(keys.filter(Boolean))),
    },
  });
  const keys = value ?? [];
  const rows = keys.includes("") ? keys : [...keys, ""];
  return (
    <>
      {rows.map((key, index) => (
        <Group key={index} align="end" gap="xs">
          <PasswordInput
            label={
              index === 0
                ? "Gemini API key"
                : index === keys.length
                  ? "Add another key (optional)"
                  : "Gemini API key " + (index + 1)
            }
            autoComplete="off"
            flex="1 1 12rem"
            value={key}
            visibilityToggleButtonProps={{
              "aria-label": "Show or hide Gemini key " + (index + 1),
            }}
            onChange={(event) =>
              update([
                ...keys.slice(0, index),
                event.currentTarget.value.trim(),
                ...keys.slice(index + 1),
              ])
            }
          />
          {index < keys.length && (
            <Button
              variant="subtle"
              color="gray"
              type="button"
              aria-label={"Remove Gemini key " + (index + 1)}
              onClick={() => update(keys.filter((_, i) => i !== index))}
            >
              Remove
            </Button>
          )}
        </Group>
      ))}
    </>
  );
};

const TranslatorTestButton: FunctionComponent = () => {
  const testTranslator = useOpenAICompatibleTranslatorTestMutation();
  const provider = useSettingValue<string>(
    "settings-translator-translator_type",
  );
  const custom = provider === "openai_compatible";
  const prefix = custom
    ? "openai"
    : provider === "openai"
      ? "openai_cloud"
      : provider;
  const baseUrl = useSettingValue<string>(
    "settings-translator-openai_base_url",
  );
  const model = useSettingValue<string>(`settings-translator-${prefix}_model`);
  const token = useSettingValue<string>(
    `settings-translator-${prefix}_api_key`,
  );
  const keys = useSettingValue<string[]>("settings-translator-gemini_keys");
  const apiKey =
    provider === "gemini" ? keys?.find((key) => key.trim()) : token;
  const timeout = useSettingValue<number>("settings-translator-openai_timeout");
  const canTest =
    !!model?.trim() && (custom ? !!baseUrl?.trim() : !!apiKey?.trim());

  const testConnection = async () => {
    if (!canTest || !model) return;

    try {
      const result = await testTranslator.mutateAsync({
        ...(custom ? {} : { provider: provider ?? undefined }),
        baseUrl: custom ? (baseUrl ?? "") : "",
        model,
        apiKey: apiKey ?? "",
        timeout: provider === "gemini" ? 30 : (timeout ?? 180),
      });
      notifications.show({
        title: result.success ? "Connection successful" : "Connection failed",
        message: result.message,
        color: result.success ? "success" : "danger",
      });
    } catch {
      notifications.show({
        title: "Connection test failed",
        message: "Could not reach the translation service",
        color: "danger",
      });
    }
  };

  return (
    <>
      <Button
        type="button"
        disabled={!canTest}
        style={{ alignSelf: "flex-start" }}
        loading={testTranslator.isPending}
        onClick={testConnection}
      >
        Test Connection
      </Button>
      <Message>
        Sends one short English-to-Slovenian test using the current settings
        without saving them.{" "}
        {provider === "gemini" && "Uses the first Gemini key."}
      </Message>
    </>
  );
};

const SettingsProvidersTranslationView: FunctionComponent = () => {
  const { data = [] } = useLanguages();
  const options = data.map(({ code2, name }) => ({
    label: name,
    value: code2,
  }));
  const targets = data
    .filter((l) => l.enabled)
    .map(({ code2, name }) => ({ label: name, value: code2 }));
  return (
    <Layout name="AI Integration">
      <Section header="Provider connection">
        <Selector
          label="Translation provider"
          options={translatorOption}
          allowDeselect={false}
          placeholder="Choose a provider"
          settingKey="settings-translator-translator_type"
        ></Selector>
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) => val === "gemini"}
        >
          <Text
            label="Gemini model"
            settingKey="settings-translator-gemini_model"
          />
          <GeminiKeys />
          <Message>
            Get a key from{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
            >
              Google AI Studio
            </a>
            . Translation sends subtitle text and available title details to
            Google. Each request counts towards your quota.
          </Message>
        </CollapseBox>
        {[
          { id: "openai", prefix: "openai_cloud", name: "OpenAI" },
          { id: "claude", prefix: "claude", name: "Claude" },
        ].map(({ id, prefix, name }) => (
          <CollapseBox
            key={id}
            settingKey="settings-translator-translator_type"
            on={(val) => val === id}
          >
            <Text
              label={`${name} model ID`}
              settingKey={`settings-translator-${prefix}_model`}
            />
            <Password
              label={`${name} API key`}
              settingKey={`settings-translator-${prefix}_api_key`}
            />
          </CollapseBox>
        ))}
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) => val === "lingarr"}
        >
          <Text
            label="Lingarr endpoint"
            settingKey="settings-translator-lingarr_url"
          />
          <Message>Base URL of Lingarr (e.g., http://localhost:9876)</Message>
          <Password
            label="Lingarr API Key (optional)"
            settingKey="settings-translator-lingarr_token"
          />
          <Message>
            Optional API key for authentication. Leave empty if your Lingarr
            instance doesn't require authentication.
          </Message>
        </CollapseBox>
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) => val === "openai_compatible"}
        >
          <Text
            label="OpenAI-compatible API base URL"
            settingKey="settings-translator-openai_base_url"
            placeholder="http://127.0.0.1:11434/v1"
          />
          <Text label="Model" settingKey="settings-translator-openai_model" />
          <Password
            label="API key (optional)"
            settingKey="settings-translator-openai_api_key"
          />
        </CollapseBox>
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) =>
            val === "gemini" ||
            val === "openai_compatible" ||
            val === "openai" ||
            val === "claude"
          }
        >
          <TranslatorTestButton />
        </CollapseBox>
      </Section>
      <Section header="Translation defaults">
        <Selector
          searchable
          label="Translate to"
          options={targets}
          allowDeselect={false}
          placeholder="Choose an enabled language"
          settingKey="settings-translator-preferred_target"
        />
        <Message>
          You can change this for each translation.{" "}
          <Anchor component={Link} to="/settings/subtitles/languages" size="sm">
            Manage languages
          </Anchor>
        </Message>
        <Message>
          Automatic translation can send subtitle text to your provider and use
          paid credits. Leave it off for manual translations only.
        </Message>
        <Check
          label="Translate automatically when a subtitle is missing"
          settingKey="settings-translator-translate_fallback_enabled"
        />
        <CollapseBox
          settingKey="settings-translator-translate_fallback_enabled"
          on={(val) => val === true}
        >
          <Selector
            label="Translate from"
            searchable
            options={options}
            allowDeselect={false}
            settingKey="settings-translator-translate_fallback_source_language"
          />
          <Message>
            The default is English (en). Sublexarr first looks for a matching
            external subtitle, then tries to download one or extract an embedded
            track. Profiles with automatic translation first can use a local
            source before searching providers. Each translation uses your
            selected service and its quota.
          </Message>
        </CollapseBox>
      </Section>
      <Section
        advanced
        header="Advanced translation"
        summary="Scores, request limits and credits"
      >
        <Slider
          label="Score for Translated Episode and Movie Subtitles"
          settingKey="settings-translator-default_score"
        ></Slider>
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) => val === "gemini"}
        >
          <Number
            label="Gemini batch size"
            settingKey="settings-translator-gemini_batch_size"
            min={1}
          />
          <Message>
            Number of cues per request. Start at 300 and reduce it if responses
            are cut short.
          </Message>
        </CollapseBox>
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) => val === "lingarr"}
        >
          <Number
            label="Request timeout (seconds)"
            settingKey="settings-translator-lingarr_timeout"
            min={1}
          />
          <Message>
            Maximum time Sublexarr waits for Lingarr to translate a whole
            subtitle file. Increase it for slow models; the default is 1920 (32
            minutes).
          </Message>
        </CollapseBox>
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) =>
            val === "openai_compatible" || val === "openai" || val === "claude"
          }
        >
          <Number
            label="Batch size"
            settingKey="settings-translator-openai_batch_size"
            min={1}
          />
          <Number
            label="Request timeout (seconds)"
            settingKey="settings-translator-openai_timeout"
            min={1}
          />
        </CollapseBox>
        <Check
          label="Add translation info at the beginning"
          settingKey="settings-translator-translator_info"
        ></Check>
      </Section>
    </Layout>
  );
};

export default SettingsProvidersTranslationView;
