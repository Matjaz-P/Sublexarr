import { FunctionComponent, PropsWithChildren, useMemo } from "react";
import { em } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import {
  ModalsProvider as MantineModalsProvider,
  ModalsProviderProps as MantineModalsProviderProps,
} from "@mantine/modals";
import { modalRegistry } from "./WithModal";

const ModalsProvider: FunctionComponent<PropsWithChildren> = ({ children }) => {
  const isMobile = useMediaQuery(`(max-width: ${em(750)})`);

  // On phones, render modals full-screen so their content isn't cramped into a
  // small centered box.
  const modalProps = useMemo<MantineModalsProviderProps["modalProps"]>(
    () => ({
      centered: true,
      fullScreen: isMobile,
    }),
    [isMobile],
  );

  return (
    <MantineModalsProvider modalProps={modalProps} modals={modalRegistry}>
      {children}
    </MantineModalsProvider>
  );
};

export default ModalsProvider;
