import { FunctionComponent } from "react";
import { Anchor, Code } from "@mantine/core";
import { SignalRHelpUrl } from "@/constants";
import {
  Check,
  Chips,
  CollapseBox,
  Layout,
  Message,
  PathMappingTable,
  Section,
} from "@/pages/Settings/components";
import { Advanced } from "@/pages/Settings/components/Advanced";
import { ArrConnection } from "@/pages/Settings/components/ArrConnection";
import { prepareArrSettings } from "@/pages/Settings/components/arrEndpoint";
import { moviesEnabledKey } from "@/pages/Settings/keys";
import { timeoutOptions } from "./options";

const SettingsRadarrView: FunctionComponent = () => {
  return (
    <Layout name="Radarr" prepareSettings={prepareArrSettings("radarr")}>
      <Section header="Use Radarr">
        <Check label="Enabled" settingKey={moviesEnabledKey}></Check>
      </Section>
      <CollapseBox settingKey={moviesEnabledKey}>
        <Section header="Host">
          <ArrConnection category="radarr" timeoutOptions={timeoutOptions} />
          <Message>
            Sublexarr reads from Radarr through its API and listens to Radarr's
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
              label="Sync with Radarr on live connection establishment"
              settingKey="settings-radarr-movies_sync_on_live"
            ></Check>
            <Message>
              When Sublexarr connects or reconnects to Radarr, run a movies
              synchronization to make sure that we're up-to-date.
            </Message>
            <Chips
              label="Excluded Tags"
              settingKey="settings-radarr-excluded_tags"
              sanitizeFn={(values: string[] | null) =>
                values?.map((item) =>
                  item.replace(/[^a-z0-9_-]/gi, "").toLowerCase(),
                )
              }
            ></Chips>
            <Message>
              Movies with those tags (case sensitive) in Radarr will be excluded
              from automatic download of subtitles.
            </Message>
          </Advanced>
          <Check
            label="Download Only Monitored"
            settingKey="settings-radarr-only_monitored"
          ></Check>
          <Message>
            Automatic download of subtitles will only happen for monitored
            movies in Radarr.
          </Message>
          <Advanced>
            <Check
              label="Sync Only Monitored Movies"
              settingKey={"settings-radarr-sync_only_monitored_movies"}
            ></Check>
            <CollapseBox
              settingKey={"settings-radarr-sync_only_monitored_movies"}
            >
              <Message>
                If enabled, only movies with a monitored status in Radarr will
                be synced. If you make changes to a specific unmonitored Radarr
                movie and you want Sublexarr to know about those changes, simply
                toggle the monitored status back on in Radarr and Sublexarr will
                sync any changes.
              </Message>
            </CollapseBox>

            <Check
              label="Defer searching of subtitles until scheduled task execution"
              settingKey="settings-radarr-defer_search_signalr"
            ></Check>
            <Message>
              If enabled, this option will prevent Sublexarr from searching
              subtitles as soon as movies are imported.
            </Message>
            <Message>
              Search can be triggered using this command
              <Code>
                {`curl -H "Content-Type: application/json" -H "X-API-KEY: ###############################" -X POST
                -d '{ "eventType": "Download", "movieFile": { "id": "$radarr_moviefile_id" } }'
                http://localhost:6767/api/webhooks/radarr
              `}
              </Code>
            </Message>
          </Advanced>
        </Section>
        <Section header="Path Mappings">
          <PathMappingTable type="radarr"></PathMappingTable>
        </Section>
      </CollapseBox>
    </Layout>
  );
};

export default SettingsRadarrView;
