import { createContext } from "react";
import { useLocalStorage } from "@mantine/hooks";

// Standalone forms outside the settings shell have no visibility switch.
export const AdvancedContext = createContext(true);

export const useAdvancedPreference = () =>
  useLocalStorage<boolean>({
    key: "sublexarr-settings-show-advanced",
    defaultValue: false,
    getInitialValueInEffect: false,
  });
