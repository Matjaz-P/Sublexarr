import { FunctionComponent, useState } from "react";
import { Link } from "react-router";
import { Anchor, Group as MantineGroup } from "@mantine/core";
import { useClipboard } from "@mantine/hooks";
import {
  faCheck,
  faClipboard,
  faEye,
  faEyeSlash,
  faSync,
} from "@fortawesome/free-solid-svg-icons";
import { range } from "lodash";
import { useSystemStatus } from "@/apis/hooks";
import {
  Action,
  Check,
  Chips,
  CollapseBox,
  Layout,
  Message,
  Number,
  Password,
  Section,
  Selector,
  Text,
} from "@/pages/Settings/components";
import { Advanced } from "@/pages/Settings/components/Advanced";
import { toggleState } from "@/utilities";
import ExternalWebhookSelector from "./ExternalWebhookSelector";
import { proxyOptions, securityOptions } from "./options";

const characters = "abcdef0123456789";
const settingApiKey = "settings-auth-apikey";

const generateApiKey = () => {
  return Array(32)
    .fill(null)
    .map(() => characters.charAt(Math.floor(Math.random() * characters.length)))
    .join("");
};

const SettingsGeneralView: FunctionComponent = () => {
  const { data: status } = useSystemStatus();
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopy] = useState(false);

  const clipboard = useClipboard();

  return (
    <Layout name="General">
      <Section header="Application">
        <Text
          label="Instance Name"
          settingKey="settings-general-instance_name"
        />
        <Message>Shown in your browser tab.</Message>
      </Section>
      <Section advanced header="Host">
        <Text
          label="Address"
          placeholder="*"
          settingKey="settings-general-ip"
        ></Text>
        <Message>Valid IP address or '*' for all interfaces</Message>
        <Chips
          label="Allowed hosts"
          settingKey="settings-general-allowed_hosts"
          sanitizeFn={(values: string[] | null) =>
            values
              ?.map((item) => item.trim().toLowerCase())
              .filter((item) => item !== "")
          }
        ></Chips>
        <Message>
          Host names Sublexarr answers to, for example sublexarr.lan or
          .example.lan for a domain and its subdomains. Requests for other host
          names get 400 Bad Request. The listen address is always included. An
          empty list accepts any host name, which leaves Sublexarr open to DNS
          rebinding.
        </Message>
        <Number
          label="Port"
          placeholder="6767"
          settingKey="settings-general-port"
        ></Number>
        <Text
          label="Base URL"
          leftSection="/"
          settingKey="settings-general-base_url"
          settingOptions={{
            onLoaded: (s) => s.general.base_url?.slice(1) ?? "",
            onSubmit: (v) => "/" + v,
          }}
        ></Text>
        <Message>Reverse proxy support</Message>
        <Text label="Hostname" settingKey="settings-general-hostname"></Text>
        <Message>
          Hostname or IP address to access Sublexarr (ie:
          sublexarr.mydomain.local or 192.168.0.100). Required for webhook
          security.
        </Message>
      </Section>
      <Section header="Security">
        <Selector
          label="Authentication"
          clearable
          options={securityOptions}
          placeholder="No Authentication"
          settingKey="settings-auth-type"
        ></Selector>
        <CollapseBox
          settingKey="settings-auth-type"
          on={(value) => value === "basic" || value === "form"}
        >
          <Text label="Username" settingKey="settings-auth-username"></Text>
          <Password
            label="Password"
            settingKey="settings-auth-password"
          ></Password>
          <Advanced>
            <Check
              label="Allow iframe embedding"
              settingKey="settings-auth-allow_iframe_embedding"
            ></Check>
            <Message>
              Keep the login working when Sublexarr is embedded in another site
              (e.g. Home Assistant, Organizr). Only takes effect over HTTPS.
              Leave disabled unless needed: it weakens protection against
              cross-site request forgery.
            </Message>
          </Advanced>
        </CollapseBox>
        <CollapseBox
          settingKey="settings-auth-type"
          on={(value) => value === "oidc"}
        >
          <Message>
            OIDC disables local password login. API keys continue to work.
          </Message>
          <Text label="Issuer URL" settingKey="settings-auth-oidc_issuer" />
          <Message>HTTPS issuer URL from your OpenID Connect provider.</Message>
          <Text label="Client ID" settingKey="settings-auth-oidc_client_id" />
          <Text
            label="Redirect URI"
            settingKey="settings-auth-oidc_redirect_uri"
          />
          <Message>
            Your public HTTPS Sublexarr URL followed by /auth/oidc/callback.
            Include the base URL, if configured, and register this exact URI
            with your provider. The client must support PKCE with S256.
          </Message>
          <Chips
            label="Allowed subjects"
            settingKey="settings-auth-oidc_allowed_subjects"
          />
          <Message>
            Required: exact subject (sub) values from your provider. Each
            allowed account has full administrator access. Usernames and email
            addresses are not subject identifiers.
          </Message>
          <Text
            label="Client secret file (optional)"
            settingKey="settings-auth-oidc_client_secret_file"
          />
          <Message>
            Leave blank for a public client. For a confidential client, supply
            the secret through this file or the BAZARR_OIDC_CLIENT_SECRET
            environment variable.
          </Message>
        </CollapseBox>
        <Text
          label="API Key"
          type={showKey ? "text" : "password"}
          autoComplete="off"
          // User can copy through the clipboard button
          disabled={window.isSecureContext}
          // Enable user to at least copy when not in secure context
          readOnly={!window.isSecureContext}
          rightSectionWidth={130}
          rightSectionProps={{ style: { justifyContent: "flex-end" } }}
          rightSection={
            <MantineGroup gap="xs" mx="xs" justify="right">
              <Action
                label={showKey ? "Hide API Key" : "Show API Key"}
                settingKey={settingApiKey}
                icon={showKey ? faEyeSlash : faEye}
                onClick={() => setShowKey((show) => !show)}
              />
              {
                // Clipboard API is only available in secure contexts See: https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API#interfaces
                window.isSecureContext && (
                  <Action
                    label="Copy API Key"
                    settingKey={settingApiKey}
                    c={copied ? "success" : undefined}
                    icon={copied ? faCheck : faClipboard}
                    onClick={(update, value) => {
                      if (value) {
                        clipboard.copy(value);
                        toggleState(setCopy, 1500);
                      }
                    }}
                  />
                )
              }
              <Action
                label="Regenerate"
                settingKey={settingApiKey}
                c="danger"
                icon={faSync}
                onClick={(update) => {
                  update(generateApiKey());
                }}
              ></Action>
            </MantineGroup>
          }
          settingKey={settingApiKey}
        ></Text>
        <Message>
          Other apps use this key to access Sublexarr. Manage translation keys
          in{" "}
          <Anchor size="sm" component={Link} to="/settings/ai/provider">
            AI Integration
          </Anchor>
          .
        </Message>
        <Advanced>
          <Check
            label="Enable CORS headers"
            settingKey="settings-cors-enabled"
          ></Check>
          <Message>
            Allow third parties to make requests towards your Sublexarr
            installation. Requires a restart of Sublexarr when changed
          </Message>
          <Chips
            label="Trusted Networks"
            settingKey="settings-general-trusted_proxy"
            sanitizeFn={(values: string[] | null) =>
              values?.map((item) => item.trim()).filter((item) => item !== "")
            }
          ></Chips>
          <Message>
            IP addresses or CIDR networks of your reverse proxies, for example
            172.17.0.0/16 for the Docker bridge network or 192.168.1.10 for a
            single host. Use this when a proxy such as Caddy or Nginx terminates
            HTTPS in front of Sublexarr. Trusted Networks can set
            X-Forwarded-Proto, which makes HTTPS work, and X-Forwarded-For, so
            login attempts are throttled per real client. Requests from other
            addresses have their forwarded headers ignored. Enter * only if the
            proxy address cannot be pinned, since any client can then set its
            own X-Forwarded-For and bypass login throttling. Leave empty if you
            do not use a reverse proxy: Sublexarr then accepts X-Forwarded-Proto
            from any client and logs a warning. Changes apply without a restart.
          </Message>
        </Advanced>
      </Section>
      <Section advanced header="Jobs Manager">
        <Selector
          label="Concurrent Jobs"
          options={range(1, (status?.cpu_cores ?? 3) + 1).map((opt) => ({
            label: `${opt.toString()} ${opt === 1 ? "job" : "jobs"}`,
            value: opt,
          }))}
          settingKey="settings-general-concurrent_jobs"
        />
        <Message>
          Number of concurrent jobs allowed in the jobs manager.
          <br />
          This is useful to adjust the number of jobs that can be executed
          simultaneously. Exceeding jobs will be kept in pending queue until a
          slot becomes available.
          <br />
          Too much concurrent jobs can cause performance issues and affect
          system responsiveness. Setting too low can cause jobs to be queued for
          too long.
        </Message>
      </Section>
      <Section advanced header="Incoming Webhooks">
        <ExternalWebhookSelector />
      </Section>
      <Section advanced header="Proxy">
        <Selector
          clearable
          settingKey="settings-proxy-type"
          placeholder="No Proxy"
          options={proxyOptions}
        ></Selector>
        <CollapseBox
          settingKey="settings-proxy-type"
          on={(k) => k !== null && k !== "None"}
        >
          <Text label="Host" settingKey="settings-proxy-url"></Text>
          <Number label="Port" settingKey="settings-proxy-port"></Number>
          <Text label="Username" settingKey="settings-proxy-username"></Text>
          <Password
            label="Password"
            settingKey="settings-proxy-password"
          ></Password>
          <Message>
            You only need to enter a username and password if one is required.
            Leave them blank otherwise
          </Message>
          <Chips
            label="Ignored Addresses"
            settingKey="settings-proxy-exclude"
          ></Chips>
          <Message>
            List of excluded domains or IP addresses. Asterisk(wildcard), regex
            and CIDR are unsupported. You can use '.domain.com' to include all
            subdomains.
          </Message>
        </CollapseBox>
      </Section>
    </Layout>
  );
};

export default SettingsGeneralView;
