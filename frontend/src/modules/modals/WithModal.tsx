import { createContext, FunctionComponent } from "react";
import { ContextModalProps, ModalSettings } from "@mantine/modals";

export type ModalComponent<P extends Record<string, unknown> = {}> =
  FunctionComponent<ContextModalProps<P>> & {
    modalKey: string;
    settings?: ModalSettings;
  };

// Mantine reads this registry when opening a dialog. Lazy routes register
// their modals after the provider has mounted, so keep its identity stable.
export const modalRegistry: Record<string, ModalComponent> =
  Object.create(null);

export const ModalIdContext = createContext<string | null>(null);

const withModal = <T extends {}>(
  Content: FunctionComponent<T>,
  key: string,
  defaultSettings?: ModalSettings,
) => {
  const Comp: ModalComponent<T> = (props) => {
    const { id, innerProps } = props;

    return (
      <ModalIdContext.Provider value={id}>
        <Content {...innerProps}></Content>
      </ModalIdContext.Provider>
    );
  };
  Comp.modalKey = key;
  Comp.settings = defaultSettings;

  modalRegistry[key] = Comp as ModalComponent;
  return Comp;
};

export default withModal;
