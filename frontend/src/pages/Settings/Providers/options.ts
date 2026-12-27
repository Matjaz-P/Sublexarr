import { SelectorOption } from "@/components";

export const translatorOption: SelectorOption<string>[] = [
  {
    label: "Google Gemini",
    value: "gemini",
  },
  {
    label: "OpenAI",
    value: "openai",
  },
  {
    label: "Anthropic Claude",
    value: "claude",
  },
  {
    label: "Google Translate",
    value: "google_translate",
  },
  {
    label: "Lingarr",
    value: "lingarr",
  },
  {
    label: "OpenAI-compatible API",
    value: "openai_compatible",
  },
];

export const antiCaptchaOption: SelectorOption<string>[] = [
  {
    label: "Anti-Captcha",
    value: "anti-captcha",
  },
  {
    label: "Death by Captcha",
    value: "death-by-captcha",
  },
  {
    label: "CaptchaAI",
    value: "captchaai",
  },
];
