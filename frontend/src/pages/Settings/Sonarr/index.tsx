import { FunctionComponent } from "react";
import { Anchor, Code } from "@mantine/core";
import { SignalRHelpUrl } from "@/constants";
import {
  Check,
  Chips,
  CollapseBox,
  Layout,
  Message,
  MultiSelector,
  PathMappingTable,
  Section,
} from "@/pages/Settings/components";
import { Advanced } from "@/pages/Settings/components/Advanced";
import { ArrConnection } from "@/pages/Settings/components/ArrConnection";
import { prepareArrSettings } from "@/pages/Settings/components/arrEndpoint";
import { seriesEnabledKey } from "@/pages/Settings/keys";
import { seriesTypeOptions } from "@/pages/Settings/options";
import { timeoutOptions } from "./options";

const SettingsSonarrView: FunctionComponent = () => {
  return (
    <Layout name="Sonarr" prepareSettings={prepareArrSettings("sonarr")}>
      <Section header="Use Sonarr">
        <Check label="Enabled" settingKey={seriesEnabledKey}></Check>
      </Section>
      <CollapseBox settingKey={seriesEnabledKey}>
        <Section header="Host">
          <ArrConnection category="sonarr" timeoutOptions={timeoutOptions} />
          <Message>
            Sublexarr reads from Sonarr through its API and listens to Sonarr's
            read-only SignalR feed for live updates. It cannot change anything
            through that feed.{" "}
            <Anchor href={SignalRHelpUrl} target="_blank" rel="noreferrer">
              How this connection works
            </Anchor>
          </Message>
        </Section>
        <Section header="Options">
          <Advanced>
            <Check
              label="Sync with Sonarr on live connection establishment"
              settingKey="settings-sonarr-series_sync_on_live"
            ></Check>
            <Message>
              When Sublexarr connects or reconnects to Sonarr, run a series and
              episodes synchronization to make sure that we're up-to-date.
            </Message>
            <Chips
              label="Excluded Tags"
              settingKey="settings-sonarr-excluded_tags"
              sanitizeFn={(values: string[] | null) =>
                values?.map((item) =>
                  item.replace(/[^a-z0-9_-]/gi, "").toLowerCase(),
                )
              }
            ></Chips>
            <Message>
              Episodes from series with those tags (case sensitive) in Sonarr
              will be excluded from automatic download of subtitles.
            </Message>
            <MultiSelector
              label="Excluded Series Types"
              placeholder="Select series types"
              settingKey="settings-sonarr-excluded_series_types"
              options={seriesTypeOptions}
            ></MultiSelector>
            <Message>
              Episodes from series with those types in Sonarr will be excluded
              from automatic download of subtitles.
            </Message>
          </Advanced>
          <Check
            label="Download Only Monitored"
            settingKey="settings-sonarr-only_monitored"
          ></Check>
          <Message>
            Automatic download of subtitles will only happen for monitored
            episodes in Sonarr.
          </Message>
          <Advanced>
            <Check
              label="Sync Only Monitored Series"
              settingKey={"settings-sonarr-sync_only_monitored_series"}
            ></Check>
            <CollapseBox
              settingKey={"settings-sonarr-sync_only_monitored_series"}
            >
              <Message>
                If enabled, only series with a monitored status in Sonarr will
                be synced. If you make changes to a specific unmonitored Sonarr
                series and you want Sublexarr to know about those changes,
                simply toggle the monitored status back on in Sonarr and
                Sublexarr will sync any changes.
              </Message>
              <Check
                label="Sync Only Monitored Episodes"
                settingKey={"settings-sonarr-sync_only_monitored_episodes"}
              ></Check>
              <CollapseBox
                indent
                settingKey={"settings-sonarr-sync_only_monitored_episodes"}
              >
                <Message>
                  If enabled, only episodes with a monitored status in Sonarr
                  will be synced. If you make changes to a specific unmonitored
                  Sonarr episode (or season) and you want Sublexarr to know
                  about those changes, simply toggle the monitored status back
                  on in Sonarr and Sublexarr will sync any changes. This setting
                  is especially helpful for long running TV series with many
                  seasons and many episodes, but that are still actively
                  producing new episodes (e.g. Saturday Night Live).
                </Message>
              </CollapseBox>
            </CollapseBox>
            <Check
              label="Defer searching of subtitles until scheduled task execution"
              settingKey="settings-sonarr-defer_search_signalr"
            ></Check>
            <Message>
              If enabled, this option will prevent Sublexarr from searching
              subtitles as soon as episodes are imported.
            </Message>
            <Message>
              Search can be triggered using this command:
              <Code>
                {`curl -H "Content-Type: application/json" -H "X-API-KEY: ###############################" -X POST
                -d '{ "eventType": "Download", "episodeFiles": [ { "id": "$sonarr_episodefile_id" } ] }'
                http://localhost:6767/api/webhooks/sonarr
              `}
              </Code>
            </Message>
            <Check
              label="Exclude season zero (extras)"
              settingKey="settings-sonarr-exclude_season_zero"
            ></Check>
            <Message>
              Episodes from season zero (extras) from automatic download of
              subtitles.
            </Message>
          </Advanced>
        </Section>
        <Section header="Path Mappings">
          <PathMappingTable type="sonarr"></PathMappingTable>
        </Section>
      </CollapseBox>
    </Layout>
  );
};

export default SettingsSonarrView;
