import type { ComponentPropsWithRef } from "react";

type SwitchProps = Omit<
  ComponentPropsWithRef<"input">,
  "type" | "role" | "className"
>;

// Keep native keyboard behavior, reset and form registration (including the ref).
export function SettingsSwitch(props: SwitchProps) {
  return (
    <span className="settings-switch">
      <input {...props} type="checkbox" role="switch" />
      <span aria-hidden="true" />
    </span>
  );
}
