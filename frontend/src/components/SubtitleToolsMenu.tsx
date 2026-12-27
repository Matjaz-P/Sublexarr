import {
  FunctionComponent,
  ReactElement,
  useCallback,
  useMemo,
  useState,
} from "react";
import { Divider, List, Menu, MenuProps, ScrollArea } from "@mantine/core";
import {
  faArrowLeft,
  faBoxOpen,
  faFileLines,
  faSearch,
  faSliders,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useSubtitleAction } from "@/apis/hooks";
import { useModals } from "@/modules/modals";
import { task } from "@/modules/task";
import { ToolOptions, useTools } from "./useTools";
import styles from "./SubtitleToolsMenu.module.scss";

interface Props {
  selections: FormType.ModifySubtitle[];
  children?: ReactElement;
  menu?: Omit<MenuProps, "children">;
  onAction?: (action: "delete" | "search") => void;
}

const SubtitleToolsMenu: FunctionComponent<Props> = ({
  selections,
  children,
  menu,
  onAction,
}) => {
  const { mutateAsync } = useSubtitleAction();

  const process = useCallback(
    (action: string, name: string) => {
      selections.forEach((s) => {
        const description = s.path ?? s.mediaTitle ?? "Unknown subtitle";
        task.create(description, name, mutateAsync, { action, form: s });
      });
    },
    [mutateAsync, selections],
  );

  const [more, setMore] = useState(false);
  const tools = useTools();
  const modals = useModals();

  const isExternalOnly = useMemo(
    () => selections.length > 0 && selections.every((s) => s.path !== null),
    [selections],
  );
  const isSingleEmbedded = useMemo(
    () => selections.length === 1 && selections[0].path === null,
    [selections],
  );

  // Embedded subtitles only support a few actions, so show a stripped-down menu
  // that omits (rather than disables) the unsupported tools and actions. This
  // avoids confusion such as "why can't I delete my embedded subtitles?".
  // Translating an embedded track extracts it first (server-side) and is only
  // offered for a single selection, mirroring the Extract action.
  const translationTool = tools.find((t) => t.key === "translation");
  const primary = ["preview", "translation", "sync"];
  const timing = ["change_frame_rate", "adjust_time", "two_point_fit"];
  const renderTool = (tool: ToolOptions) => (
    <Menu.Item
      key={tool.key}
      leftSection={<FontAwesomeIcon icon={tool.icon} />}
      onClick={() => {
        if (tool.modal) modals.openContextModal(tool.modal, { selections });
        else process(tool.key, tool.name);
      }}
    >
      {tool.name}
    </Menu.Item>
  );
  const showSearch = selections.length === 0;
  const showExtract = isSingleEmbedded;
  const showConvert =
    isSingleEmbedded ||
    (isExternalOnly &&
      selections.every((s) =>
        /\.(ass|ssa|vtt|sami|smi|ttml)$/i.test(s.path ?? ""),
      ));
  const showEmbeddedTranslate = isSingleEmbedded;
  const showDelete = isExternalOnly;

  return (
    <Menu
      withArrow
      withinPortal
      position="left-end"
      {...menu}
      onClose={() => {
        setMore(false);
        menu?.onClose?.();
      }}
    >
      <Menu.Target>{children}</Menu.Target>
      <Menu.Dropdown mah="80dvh" style={{ overflowY: "auto" }}>
        {more && isExternalOnly ? (
          <>
            <Menu.Item
              leftSection={<FontAwesomeIcon icon={faArrowLeft} />}
              closeMenuOnClick={false}
              onClick={() => setMore(false)}
            >
              Back to subtitle
            </Menu.Item>
            <Menu.Label>Timing</Menu.Label>
            {tools.filter((t) => timing.includes(t.key)).map(renderTool)}
            <Menu.Divider />
            <Menu.Label>Cleanup and styling</Menu.Label>
            {tools
              .filter(
                (t) => !primary.includes(t.key) && !timing.includes(t.key),
              )
              .map(renderTool)}
          </>
        ) : (
          <>
            {isExternalOnly &&
              primary.map((key) => {
                const tool = tools.find((t) => t.key === key);
                return tool ? renderTool(tool) : null;
              })}
            {showEmbeddedTranslate &&
              translationTool &&
              renderTool(translationTool)}
            {showConvert && (
              <Menu.Item
                leftSection={<FontAwesomeIcon icon={faFileLines} />}
                onClick={() => process("convert_srt", "Convert to SRT")}
              >
                Convert to SRT
              </Menu.Item>
            )}
            {showSearch && (
              <Menu.Item
                disabled={onAction === undefined}
                leftSection={
                  <FontAwesomeIcon icon={faSearch}></FontAwesomeIcon>
                }
                onClick={() => {
                  onAction?.("search");
                }}
              >
                Search
              </Menu.Item>
            )}
            {showExtract && (
              <Menu.Item
                leftSection={
                  <FontAwesomeIcon icon={faBoxOpen}></FontAwesomeIcon>
                }
                onClick={() => {
                  process("extract", "Extract");
                }}
              >
                Extract
              </Menu.Item>
            )}
            {isExternalOnly && (
              <Menu.Item
                leftSection={<FontAwesomeIcon icon={faSliders} />}
                closeMenuOnClick={false}
                onClick={() => setMore(true)}
              >
                More tools
              </Menu.Item>
            )}
            {showDelete && <Divider />}
            {showDelete && (
              <Menu.Item
                disabled={onAction === undefined}
                color="danger"
                className={styles.deleteItem}
                leftSection={<FontAwesomeIcon icon={faTrash}></FontAwesomeIcon>}
                onClick={() => {
                  modals.openConfirmModal({
                    title: "The following subtitles will be deleted",
                    size: "lg",
                    children: (
                      <ScrollArea style={{ maxHeight: "20rem" }}>
                        <List>
                          {selections.map((s) => (
                            <List.Item my="md" key={s.path}>
                              {s.path}
                            </List.Item>
                          ))}
                        </List>
                      </ScrollArea>
                    ),
                    onConfirm: () => {
                      onAction?.("delete");
                    },
                    labels: { confirm: "Delete", cancel: "Cancel" },
                    confirmProps: { color: "danger" },
                  });
                }}
              >
                Delete...
              </Menu.Item>
            )}
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
};

export default SubtitleToolsMenu;
