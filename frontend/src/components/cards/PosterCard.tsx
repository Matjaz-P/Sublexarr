import { FunctionComponent, ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { Box, Checkbox, Image, Text, UnstyledButton } from "@mantine/core";
import { faImage } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import clsx from "clsx";
import styles from "./PosterCard.module.scss";

export interface PosterCardSelection {
  checked: boolean;
  onChange: () => void;
  pending?: boolean;
}

export interface PosterCardProps {
  title: string;
  year?: string;
  poster?: string | null;
  fanart?: string | null;
  to: string;
  // Top-left corner, e.g. status icons
  header?: ReactNode;
  // Top-right corner, revealed on hover (always visible on touch devices)
  actions?: ReactNode;
  selection?: PosterCardSelection;
  // Subtitle status along the lower edge of the artwork
  children?: ReactNode;
}

const Artwork = ({
  title,
  poster,
  fanart,
}: Pick<PosterCardProps, "title" | "poster" | "fanart">) => {
  const [src, setSrc] = useState(poster || fanart);

  if (!src) {
    return (
      <Box className={styles.placeholder}>
        <FontAwesomeIcon icon={faImage} size="2x" />
      </Box>
    );
  }

  return (
    <Image
      alt={title}
      src={src}
      loading="lazy"
      decoding="async"
      onError={() => setSrc(src === fanart ? null : fanart)}
    />
  );
};

const PosterCard: FunctionComponent<PosterCardProps> = ({
  title,
  year,
  poster,
  fanart,
  to,
  header,
  actions,
  selection,
  children,
}) => {
  const statusId = useId();
  const content = (
    <>
      <Box className={styles.artwork}>
        <Artwork
          key={JSON.stringify([poster, fanart])}
          title={title}
          poster={poster}
          fanart={fanart}
        />
        {header && <Box className={styles.header}>{header}</Box>}
        {children && (
          <Box id={statusId} className={styles.status}>
            {children}
          </Box>
        )}
      </Box>
      <Box className={styles.caption}>
        <Text className={styles.title} truncate title={title}>
          {title}
        </Text>
        {year && (
          <Text size="xs" c="dimmed">
            {year}
          </Text>
        )}
      </Box>
    </>
  );

  return (
    <Box
      className={clsx(
        styles.card,
        selection?.checked && styles.selected,
        selection?.pending && styles.pending,
      )}
    >
      {selection ? (
        <UnstyledButton
          data-onboarding="media-checkbox"
          aria-pressed={selection.checked}
          aria-describedby={children ? statusId : undefined}
          aria-label={`Select ${title}`}
          className={styles.link}
          onClick={selection.onChange}
        >
          {content}
        </UnstyledButton>
      ) : (
        <Link
          to={to}
          className={styles.link}
          aria-label={title}
          aria-describedby={children ? statusId : undefined}
        >
          {content}
        </Link>
      )}
      {selection ? (
        <Box className={styles.selection}>
          <Checkbox
            aria-hidden
            tabIndex={-1}
            readOnly
            checked={selection.checked}
            style={{ pointerEvents: "none" }}
          ></Checkbox>
        </Box>
      ) : (
        actions && <Box className={styles.actions}>{actions}</Box>
      )}
    </Box>
  );
};

export default PosterCard;
