import { FunctionComponent, useEffect, useMemo, useRef } from "react";
import {
  Alert,
  Button,
  Divider,
  LoadingOverlay,
  Stack,
  Switch,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { showNotification } from "@mantine/notifications";
import { isObject } from "lodash";
import { useSubtitleAction, useSystemSettings } from "@/apis/hooks";
import { Selector } from "@/components/inputs";
import { useModals, withModal } from "@/modules/modals";
import { notification } from "@/modules/task";
import { fromPython, toPython, useSelectorOptions } from "@/utilities";
import FormUtils from "@/utilities/form";
import { useEnabledLanguages } from "@/utilities/languages";
import { useSubtitleWriteGuard } from "./useSubtitleWriteGuard";

const translations = {
  af: "afrikaans",
  sq: "albanian",
  am: "amharic",
  ar: "arabic",
  hy: "armenian",
  az: "azerbaijani",
  eu: "basque",
  be: "belarusian",
  bn: "bengali",
  bs: "bosnian",
  bg: "bulgarian",
  ca: "catalan",
  ceb: "cebuano",
  ny: "chichewa",
  zh: "chinese (simplified)",
  zt: "chinese (traditional)",
  co: "corsican",
  hr: "croatian",
  cs: "czech",
  da: "danish",
  nl: "dutch",
  en: "english",
  eo: "esperanto",
  et: "estonian",
  tl: "filipino",
  fi: "finnish",
  fr: "french",
  fy: "frisian",
  gl: "galician",
  ka: "georgian",
  de: "german",
  el: "greek",
  gu: "gujarati",
  ht: "haitian creole",
  ha: "hausa",
  haw: "hawaiian",
  iw: "hebrew",
  hi: "hindi",
  hmn: "hmong",
  hu: "hungarian",
  is: "icelandic",
  ig: "igbo",
  id: "indonesian",
  ga: "irish",
  it: "italian",
  ja: "japanese",
  jw: "javanese",
  kn: "kannada",
  kk: "kazakh",
  km: "khmer",
  ko: "korean",
  ku: "kurdish (kurmanji)",
  ky: "kyrgyz",
  lo: "lao",
  la: "latin",
  lv: "latvian",
  lt: "lithuanian",
  lb: "luxembourgish",
  mk: "macedonian",
  mg: "malagasy",
  ms: "malay",
  ml: "malayalam",
  mt: "maltese",
  mi: "maori",
  mr: "marathi",
  mn: "mongolian",
  my: "myanmar (burmese)",
  ne: "nepali",
  no: "norwegian",
  ps: "pashto",
  fa: "persian",
  pl: "polish",
  pt: "portuguese",
  pa: "punjabi",
  ro: "romanian",
  ru: "russian",
  sm: "samoan",
  gd: "scots gaelic",
  sr: "serbian",
  st: "sesotho",
  sn: "shona",
  sd: "sindhi",
  si: "sinhala",
  sk: "slovak",
  sl: "slovenian",
  so: "somali",
  es: "spanish",
  su: "sundanese",
  sw: "swahili",
  sv: "swedish",
  tg: "tajik",
  ta: "tamil",
  te: "telugu",
  th: "thai",
  tr: "turkish",
  uk: "ukrainian",
  ur: "urdu",
  uz: "uzbek",
  vi: "vietnamese",
  cy: "welsh",
  xh: "xhosa",
  yi: "yiddish",
  yo: "yoruba",
  zu: "zulu",
  fil: "Filipino",
  he: "Hebrew",
};

interface Props {
  selections: FormType.ModifySubtitle[];
  item?: Item.Episode | Item.Movie;
  target?: string;
  choices?: Language.Info[];
  onSubmit?: VoidFunction;
}

const TranslationForm: FunctionComponent<Props> = ({
  selections,
  item,
  target,
  choices,
  onSubmit,
}) => {
  const settings = useSystemSettings();
  const { check, confirmation } = useSubtitleWriteGuard("Translate");
  const { mutateAsync, isPending } = useSubtitleAction();
  const modals = useModals();

  const { data: languages } = useEnabledLanguages();

  const form = useForm({
    initialValues: {
      language: null as Language.Info | null,
      originalFormat: false,
    },
    validate: {
      language: FormUtils.validation(isObject, "Please select a language"),
    },
  });

  const translatorType = settings?.data?.translator?.translator_type;
  const isGoogleTranslator = translatorType === "google_translate";

  const available = useMemo(() => {
    return (choices ?? languages ?? []).filter(
      (language) =>
        (!isGoogleTranslator || language.code2 in translations) &&
        !selections.some((s) => s.language === language.code2),
    );
  }, [choices, languages, isGoogleTranslator, selections]);

  const preferred =
    target ?? settings.data?.translator?.preferred_target?.trim().toLowerCase();
  const initialized = useRef(false);
  const { setFieldValue } = form;
  useEffect(() => {
    if (initialized.current || !preferred || !available.length) return;
    initialized.current = true;
    const target = available.find((language) => language.code2 === preferred);
    if (target && !form.values.language) setFieldValue("language", target);
  }, [available, preferred, form.values.language, setFieldValue]);

  const options = useSelectorOptions(
    available,
    (v) => v.name,
    (v) => v.code2,
  );

  const translator = settings.data?.translator;
  const services: Record<string, [string, string?]> = {
    gemini: ["Google Gemini", translator?.gemini_model],
    openai: ["OpenAI", translator?.openai_cloud_model],
    claude: ["Anthropic Claude", translator?.claude_model],
    openai_compatible: ["OpenAI-compatible API", translator?.openai_model],
    lingarr: ["Lingarr"],
    google_translate: ["Google Translate"],
  };
  const [service, model] = services[translatorType ?? ""] ?? [
    "Configured translator",
  ];

  return (
    <form
      onSubmit={form.onSubmit(({ language, originalFormat }) => {
        if (language) {
          check(
            selections.map((selection) => ({
              item: item ?? selection,
              language: language.code2,
              forced: fromPython(selection.forced),
              hi: fromPython(selection.hi),
            })),
            async () => {
              try {
                await Promise.all(
                  selections.map((s) =>
                    mutateAsync({
                      action: "translate",
                      form: {
                        ...s,
                        language: language.code2,
                        originalFormat: toPython(originalFormat),
                      },
                    }),
                  ),
                );
                showNotification(
                  notification.info(
                    "Translation started",
                    `${selections.length} subtitle(s) submitted for translation`,
                  ),
                );
                onSubmit?.();
                modals.closeSelf();
              } catch {
                showNotification(
                  notification.error(
                    "Translation failed",
                    "An error occurred while translating subtitles",
                  ),
                );
              }
            },
          );
        }
      })}
    >
      {confirmation}
      <Stack pos="relative">
        <LoadingOverlay visible={isPending} />
        <Alert>
          <div>
            {service}
            {model ? ` (${model})` : ""} will be used.
          </div>
          <div>
            Starting sends subtitle text to this service and may use paid
            credits.
            {!choices && " Change the service under Settings → AI Integration."}
          </div>
        </Alert>
        {isGoogleTranslator && (
          <Alert variant="outline">
            {choices ? "Languages" : "Enabled languages"} not listed here are
            unsupported by {service}.
          </Alert>
        )}
        <Selector
          label="Translate to"
          searchable
          placeholder={
            choices ? "Choose a language" : "Choose an enabled language"
          }
          {...options}
          {...form.getInputProps("language")}
        ></Selector>
        {translatorType === "gemini" ? (
          <Alert variant="outline">
            Saves a UTF-8 SRT file with the original timing.
          </Alert>
        ) : (
          <Switch
            label="Preserve original format"
            description="Keep the source subtitle format (e.g. .ass, .vtt) instead of converting to .srt."
            {...form.getInputProps("originalFormat", { type: "checkbox" })}
          ></Switch>
        )}
        <Divider></Divider>
        <Button
          type="submit"
          loading={isPending}
          disabled={!!choices && !form.values.language}
        >
          {choices ? "Start translation" : "Start"}
        </Button>
      </Stack>
    </form>
  );
};

export const TranslationModal = withModal(TranslationForm, "translation-tool", {
  title: "Translate Subtitle(s)",
});

export default TranslationForm;
