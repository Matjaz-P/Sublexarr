import { useContext, type PropsWithChildren } from "react";
import { Switch } from "@mantine/core";
import { AdvancedContext } from "../utilities/advanced";

export const AdvancedToggle = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) => (
  <Switch
    label="Show Advanced"
    checked={checked}
    onChange={(event) => onChange(event.currentTarget.checked)}
  />
);

// Keep staged form values, hooks and in-progress editors intact across view changes.
export const Advanced = ({ children }: PropsWithChildren) => {
  const visible = useContext(AdvancedContext);
  return (
    <div style={{ display: visible ? "contents" : "none" }}>{children}</div>
  );
};
