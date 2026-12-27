import {
  FunctionComponent,
  ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { Button, Group, LoadingOverlay, Text } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useDidUpdate, useDocumentTitle } from "@mantine/hooks";
import { faRotateLeft, faSave } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { isEqual } from "lodash";
import { useSettingsMutation, useSystemSettings } from "@/apis/hooks";
import { useInstanceName } from "@/apis/hooks/site";
import { LoadingProvider } from "@/contexts";
import OnboardingContext from "@/contexts/Onboarding";
import {
  FormContext,
  FormValues,
  runHooks,
} from "@/pages/Settings/utilities/FormValues";
import { SettingsProvider } from "@/pages/Settings/utilities/SettingsProvider";
import { LOG } from "@/utilities/console";
import { usePrompt } from "@/utilities/routers";
import styles from "./Form.module.scss";

interface Props {
  name: string;
  children: ReactNode;
  /** Normalize related fields together. Return null while the page shows a validation error. */
  prepareSettings?: (
    settings: Settings,
    changes: FormValues["settings"],
  ) => FormValues["settings"] | null;
  /** True while an in-page editor owns the content (e.g. a profile editor). */
  isEditorActive?: boolean;
  /** True when that editor holds changes that have not been applied yet. */
  isDraftDirty?: boolean;
}

const Layout: FunctionComponent<Props> = (props) => {
  const {
    children,
    name,
    isEditorActive = false,
    isDraftDirty = false,
  } = props;

  const tour = useContext(OnboardingContext);
  const { data: settings, isLoading } = useSystemSettings();
  const { mutate, isPending: isMutating } = useSettingsMutation();
  const [isAuthReloadPending, setIsAuthReloadPending] = useState(false);

  const form = useForm<FormValues>({
    initialValues: {
      settings: {},
      hooks: {},
    },
  });

  const prepared =
    props.prepareSettings && settings
      ? props.prepareSettings(settings, form.values.settings)
      : form.values.settings;
  const canSave = prepared !== null && Object.keys(prepared).length > 0;
  const submit = (values: FormValues) => {
    // An in-page editor must be applied or cancelled before settings are saved.
    if (isEditorActive) {
      return;
    }

    const { settings, hooks } = values;

    if (canSave) {
      const submittedSettings = { ...settings };
      const settingsToSubmit = { ...prepared };
      runHooks(hooks, settingsToSubmit);
      LOG("info", "submitting settings", Object.keys(settingsToSubmit));
      mutate(settingsToSubmit, {
        onSuccess: () => {
          // Clear only successfully saved values that have not changed again
          // since submission. External refetches never discard local edits.
          form.setValues((current) => {
            const nextSettings = { ...current.settings };
            const nextHooks = { ...current.hooks };

            for (const [key, submittedValue] of Object.entries(
              submittedSettings,
            )) {
              if (isEqual(current.settings?.[key], submittedValue)) {
                delete nextSettings[key];
                delete nextHooks[key];
              }
            }

            return {
              ...current,
              settings: nextSettings,
              hooks: nextHooks,
            };
          });

          const isAuthenticationChanged = Object.keys(submittedSettings).some(
            (key) =>
              key.startsWith("settings-auth-") &&
              key !== "settings-auth-apikey",
          );

          if (isAuthenticationChanged) {
            setIsAuthReloadPending(true);
          }
        },
      });
    }
  };

  const totalStagedCount = useMemo(() => {
    return Object.keys(form.values.settings).length;
  }, [form.values.settings]);

  const isLeaveBlocked =
    totalStagedCount > 0 || (isEditorActive && isDraftDirty);

  usePrompt(
    isLeaveBlocked,
    totalStagedCount > 0
      ? `You have ${totalStagedCount} unsaved changes, are you sure you want to leave?`
      : "You have an unsaved profile edit, are you sure you want to leave?",
  );

  // Wait for the unsaved-changes unload listener to be removed before reloading.
  useDidUpdate(() => {
    if (!isAuthReloadPending || isLeaveBlocked) {
      return;
    }

    window.location.reload();
  }, [isAuthReloadPending, isLeaveBlocked]);

  useDocumentTitle(`${name} - ${useInstanceName()} (Settings)`);

  return (
    <SettingsProvider value={settings ?? null}>
      <LoadingProvider value={isLoading || isMutating}>
        <form onSubmit={form.onSubmit(submit)} style={{ position: "relative" }}>
          <LoadingOverlay visible={settings === undefined}></LoadingOverlay>
          <FormContext.Provider value={form}>{children}</FormContext.Provider>
          {(totalStagedCount > 0 || tour?.isTourOpen) && !isEditorActive && (
            <Group className={styles.save} justify="space-between" gap="xs">
              <Text size="sm" role="status">
                {totalStagedCount === 1
                  ? "1 unsaved change"
                  : totalStagedCount + " unsaved changes"}
              </Text>
              <Group gap="xs">
                <Button
                  type="button"
                  variant="subtle"
                  color="gray"
                  leftSection={<FontAwesomeIcon icon={faRotateLeft} />}
                  disabled={totalStagedCount === 0 || isMutating}
                  onClick={() => form.reset()}
                >
                  Discard
                </Button>
                <Button
                  type="submit"
                  leftSection={<FontAwesomeIcon icon={faSave} />}
                  data-onboarding="settings-save"
                  loading={isMutating}
                  disabled={!canSave}
                >
                  Save
                </Button>
              </Group>
            </Group>
          )}
        </form>
      </LoadingProvider>
    </SettingsProvider>
  );
};

export default Layout;
