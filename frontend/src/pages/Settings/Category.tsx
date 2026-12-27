import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Anchor, Container, Group, Text, Title } from "@mantine/core";
import {
  faAngleRight,
  faChevronDown,
  faFolderOpen,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useSystemSettings } from "@/apis/hooks";
import { AdvancedToggle } from "./components/Advanced";
import { AdvancedContext, useAdvancedPreference } from "./utilities/advanced";
import type { Category } from "./navigation";
import styles from "./Category.module.scss";

const SettingsCategory = ({ category }: { category: Category }) => {
  const { data: settings } = useSystemSettings();
  const [preference, setPreference] = useAdvancedPreference();
  const { pathname, search, key } = useLocation();
  const [dismissed, setDismissed] = useState<string>();
  const [expandedAt, setExpandedAt] = useState<string>();
  const current = category.pages.find((page) =>
    pathname.replace(/\/+$/, "").endsWith("/" + page.path),
  );
  // Search can reveal a hidden setting without changing the saved preference.
  const reveal =
    dismissed !== key && new URLSearchParams(search).get("advanced") === "1";
  const advanced = preference || reveal;
  const pages = category.pages.filter(
    (page) => advanced || !page.advanced || page === current,
  );
  const expanded = expandedAt === key;
  return (
    <AdvancedContext.Provider value={advanced || !!current?.advanced}>
      <Container className={styles.container} size="lg" px="md" py="lg">
        <Group justify="space-between" mb="lg" gap="sm">
          <Group gap="xs">
            <Anchor
              component={Link}
              to="/settings/overview"
              c="dimmed"
              size="sm"
            >
              Settings
            </Anchor>
            <Text c="dimmed" size="xs">
              <FontAwesomeIcon icon={faAngleRight} />
            </Text>
            <Title order={2}>{category.label}</Title>
          </Group>
          <AdvancedToggle
            checked={advanced}
            onChange={(value) => {
              setDismissed(key);
              setPreference(value);
            }}
          />
        </Group>
        <div className={styles.layout}>
          <nav
            className={styles.navigation}
            aria-label={category.label + " sections"}
          >
            <Text
              className={styles.caption}
              size="xs"
              fw={600}
              tt="uppercase"
              c="dimmed"
              px="sm"
              mb="xs"
            >
              Sections
            </Text>
            <button
              type="button"
              className={styles.mobile}
              aria-controls="settings-sections"
              aria-expanded={expanded}
              onClick={() => setExpandedAt(expanded ? undefined : key)}
            >
              {current?.label ?? "Sections"}{" "}
              <FontAwesomeIcon icon={faChevronDown} />
            </button>
            <div
              className={styles.links}
              id="settings-sections"
              data-expanded={expanded}
            >
              {pages.map((page) => {
                const enabled = page.status && settings?.general?.[page.status];
                return (
                  <NavLink
                    key={page.path}
                    to={"/settings/" + category.path + "/" + page.path}
                    aria-label={enabled ? page.label + ", enabled" : undefined}
                  >
                    {page.label}
                    {enabled && (
                      <Text span c="success" size="xs" aria-hidden="true">
                        ●
                      </Text>
                    )}
                  </NavLink>
                );
              })}
              {category.path === "library" && (
                <Link to="/folders">
                  <FontAwesomeIcon icon={faFolderOpen} /> Scan a folder
                </Link>
              )}
            </div>
            <Text
              className={styles.description}
              size="sm"
              px="sm"
              mt="md"
              c="dimmed"
            >
              {category.description}
            </Text>
          </nav>
          <div className={styles.content}>
            {current?.advanced && !advanced && (
              <Text mb="sm" size="sm" c="dimmed">
                This advanced section stays open until you leave it.
              </Text>
            )}
            <Outlet />
          </div>
        </div>
      </Container>
    </AdvancedContext.Provider>
  );
};
export default SettingsCategory;
