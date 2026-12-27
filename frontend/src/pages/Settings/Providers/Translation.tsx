import { FunctionComponent } from "react";
import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useOpenAICompatibleTranslatorTestMutation } from "@/apis/hooks";
import {
  Check,
  Chips,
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
import { useSettingValue } from "@/pages/Settings/utilities/hooks";
import { translatorOption } from "./options";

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
  const apiKey = provider === "gemini" ? keys?.[0] : token;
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
  return (
    <Layout name="Providers">
      <Section header="Translating">
        <Slider
          label="Score for Translated Episode and Movie Subtitles"
          settingKey="settings-translator-default_score"
        ></Slider>
        <Selector
          label="Translator"
          options={translatorOption}
          placeholder="Default translator"
          settingKey="settings-translator-translator_type"
        ></Selector>
        <Text
          label="Preferred translation language (ISO 639-1)"
          settingKey="settings-translator-preferred_target"
          placeholder="sl"
        />
        <Message>
          The Translate dialog preselects this language if enabled under
          Settings → Languages. Use sl for Slovenian.
        </Message>
        <CollapseBox
          settingKey="settings-translator-translator_type"
          on={(val) => val === "gemini"}
        >
          <Text
            label="Gemini model"
            settingKey="settings-translator-gemini_model"
          />
          <Number
            label="Gemini batch size"
            settingKey="settings-translator-gemini_batch_size"
            min={1}
          />
          <Message>
            Number of subtitle lines sent in each Gemini request. Higher values
            reduce the number of API calls and can speed up translation, but may
            increase timeout or response-size errors. Start with 300 (default),
            then lower it if requests fail or raise it gradually if your model
            handles larger batches reliably.
          </Message>
          <Chips
            label="Gemini API keys"
            settingKey="settings-translator-gemini_keys"
            sanitizeFn={(values) => {
              const uniqueKeys = new Set(
                (values ?? []).map((value) => value.trim()).filter(Boolean),
              );
              return Array.from(uniqueKeys);
            }}
          ></Chips>
          <Message>
            Get a key from{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
            >
              Google AI Studio
            </a>
            . Quotas depend on your project and model. Retry an interrupted
            translation with the same model to reuse completed batches.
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
          <Text
            label="Lingarr API Key (optional)"
            settingKey="settings-translator-lingarr_token"
          />
          <Message>
            Optional API key for authentication. Leave empty if your Lingarr
            instance doesn't require authentication.
          </Message>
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
        <Check
          label="Translate a fallback subtitle when the requested language is unavailable"
          settingKey="settings-translator-translate_fallback_enabled"
        />
        <CollapseBox
          settingKey="settings-translator-translate_fallback_enabled"
          on={(val) => val === true}
        >
          <Text
            label="Fallback source language (ISO 639-1)"
            settingKey="settings-translator-translate_fallback_source_language"
          />
          <Message>
            The default is English (en). Sublexarr first looks for a matching
            external subtitle, then tries to download one or extract an embedded
            track. Each translation uses your selected service and its quota.
          </Message>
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
