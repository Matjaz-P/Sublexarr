import { Link } from "react-router";
import { Anchor, Box, Text as MantineText } from "@mantine/core";
import {
  CollapseBox,
  File,
  Layout,
  Message,
  Number,
  Section,
  Selector,
} from "@/pages/Settings/components";
import { backupOptions, dayOptions } from "./options";
import { timeOptions } from "./timeOptions";

const Backups = () => (
  <Layout name="Backups">
    <Section header="Backups">
      <File
        label="Folder"
        settingKey="settings-backup-folder"
        type="bazarr"
      ></File>
      <Message>Absolute path to the backup directory</Message>
      <Number
        label="Retention"
        settingKey="settings-backup-retention"
        rightSection={
          <Box w="4rem" style={{ justifyContent: "flex-end" }}>
            <MantineText size="xs" px="sm" c="dimmed">
              Days
            </MantineText>
          </Box>
        }
      ></Number>
      <Selector
        label="Backup Database and Configuration File"
        settingKey="settings-backup-frequency"
        options={backupOptions}
      ></Selector>

      <CollapseBox
        settingKey="settings-backup-frequency"
        on={(k) => k === "Weekly"}
      >
        <Selector
          label="Day of Week"
          settingKey="settings-backup-day"
          options={dayOptions}
        ></Selector>
      </CollapseBox>
      <CollapseBox
        settingKey="settings-backup-frequency"
        on={(k) => k === "Daily" || k === "Weekly"}
      >
        <Selector
          label="Time of Day"
          settingKey="settings-backup-hour"
          options={timeOptions}
        ></Selector>
      </CollapseBox>
    </Section>

    <Anchor component={Link} to="/system/backup" size="sm">
      Manage saved backups
    </Anchor>
  </Layout>
);
export default Backups;
