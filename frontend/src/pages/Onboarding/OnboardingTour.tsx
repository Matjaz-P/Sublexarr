import { FunctionComponent, useEffect, useMemo } from "react";
import { useLanguageProfiles, useSystemSettings } from "@/apis/hooks";
import { useEnabledStatus } from "@/apis/hooks/site";
import Tour, { TourStep } from "@/components/tour";
import { useOnboarding } from "@/contexts/Onboarding";
import { Environment } from "@/utilities";
import { useEnabledLanguages } from "@/utilities/languages";
import { onboardingSteps } from "./steps";

const autoStartDelayMs = 600;

// Guided setup handles first run. The optional tour remains available from Help.
const OnboardingTour: FunctionComponent = () => {
  const { isTourOpen, tourSession, startTour, finishTour } = useOnboarding();
  const { data: settings } = useSystemSettings();
  const { sonarr, radarr } = useEnabledStatus();
  const { data: profiles } = useLanguageProfiles();
  const { data: enabledLanguages } = useEnabledLanguages();
  const hasProfiles = (profiles?.length ?? 0) > 0;
  const hasProviders = (settings?.general?.enabled_providers?.length ?? 0) > 0;
  const hasLanguages = (enabledLanguages?.length ?? 0) > 0;
  const isSonarrConfigured = Boolean(
    sonarr && settings?.sonarr?.ip && settings?.sonarr?.apikey,
  );
  const isRadarrConfigured = Boolean(
    radarr && settings?.radarr?.ip && settings?.radarr?.apikey,
  );

  // Steps whose target lives in a hidden section are dropped when their library
  // is disabled; the rest skip themselves automatically once fulfilled.
  const steps = useMemo(() => {
    const visibilityById: Record<string, boolean> = {
      "sonarr-host": sonarr,
      "radarr-host": radarr,
      "path-mappings-sonarr": sonarr,
      "path-mappings-radarr": radarr,
    };
    const overridesById: Record<string, Partial<TourStep>> = {
      "sonarr-enable": { isFulfilled: sonarr },
      "radarr-enable": { isFulfilled: radarr, isBlocked: !sonarr && !radarr },
      "sonarr-host": { isFulfilled: isSonarrConfigured },
      "radarr-host": { isFulfilled: isRadarrConfigured },
      languages: { isFulfilled: hasLanguages },
      profiles: { isFulfilled: hasProfiles, isBlocked: !hasProfiles },
      providers: { isFulfilled: hasProviders, isBlocked: !hasProviders },
    };

    return onboardingSteps
      .filter((step) => {
        if (step.id.startsWith("library-movies")) {
          return radarr;
        }
        if (step.id.startsWith("library-series")) {
          return sonarr;
        }
        return visibilityById[step.id] ?? true;
      })
      .map((step) => ({ ...step, ...(overridesById[step.id] ?? {}) }));
  }, [
    sonarr,
    radarr,
    hasProfiles,
    hasProviders,
    hasLanguages,
    isSonarrConfigured,
    isRadarrConfigured,
  ]);

  useEffect(() => {
    if (!settings || !Environment.isOnboardingForced) return;
    const timer = window.setTimeout(startTour, autoStartDelayMs);
    return () => window.clearTimeout(timer);
  }, [settings, startTour]);

  return (
    <Tour
      key={tourSession}
      opened={isTourOpen}
      steps={steps}
      onFinish={finishTour}
    />
  );
};

export default OnboardingTour;
