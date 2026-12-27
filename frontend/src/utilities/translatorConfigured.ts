export const configured = (service: Settings.Translator) => {
  switch (service.translator_type) {
    case "gemini":
      return service.gemini_keys?.some((key) => key.trim());
    case "openai":
      return (
        service.openai_cloud_api_key?.trim() &&
        service.openai_cloud_model?.trim()
      );
    case "claude":
      return service.claude_api_key?.trim() && service.claude_model?.trim();
    case "openai_compatible":
      return service.openai_base_url?.trim() && service.openai_model?.trim();
    case "lingarr":
      return service.lingarr_url?.trim() && service.lingarr_token?.trim();
    case "google_translate":
      return true;
    default:
      return false;
  }
};
