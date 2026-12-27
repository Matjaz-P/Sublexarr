import { FunctionComponent, useCallback, useRef } from "react";
import { Navigate, useParams } from "react-router";
import { Container, Group, Menu, Stack } from "@mantine/core";
import { useDocumentTitle } from "@mantine/hooks";
import { showNotification } from "@mantine/notifications";
import {
  faClosedCaptioning,
  faCloudUploadAlt,
  faEllipsis,
  faHardDrive,
  faHistory,
  faSearch,
  faSync,
  faToolbox,
  faWrench,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { isNumber } from "lodash";
import {
  useDownloadMovieSubtitles,
  useIsMovieActionRunning,
  useMoviesProvider,
} from "@/apis/hooks";
import {
  useMovieAction,
  useMovieById,
  useMovieModification,
} from "@/apis/hooks/movies";
import { useInstanceName } from "@/apis/hooks/site";
import { Action, Toolbox, UploadDropzone } from "@/components";
import { QueryOverlay } from "@/components/async";
import { ItemEditModal } from "@/components/forms/ItemEditForm";
import { MovieUploadModal } from "@/components/forms/MovieUploadForm";
import { MovieHistoryModal, SubtitleToolsModal } from "@/components/modals";
import { MovieSearchModal } from "@/components/modals/ManualSearchModal";
import { useModals } from "@/modules/modals";
import { notification, task, TaskGroup } from "@/modules/task";
import ItemOverview from "@/pages/views/ItemOverview";
import { RouterNames } from "@/Router/RouterNames";
import { useLanguageProfileBy } from "@/utilities/languages";
import MovieSubtitles from "./table";

const MovieDetailView: FunctionComponent = () => {
  const param = useParams();
  const id = Number.parseInt(param.id ?? "");
  const movieQuery = useMovieById(id);
  const { data: movie, isFetched } = movieQuery;

  const profile = useLanguageProfileBy(movie?.profileId);

  const modals = useModals();

  const mutation = useMovieModification();
  const { mutateAsync: action } = useMovieAction();
  const { mutateAsync: downloadAsync } = useDownloadMovieSubtitles();

  const download = useCallback(
    (item: Item.Movie, result: SearchResultType) => {
      const {
        language,
        hearingImpaired: hi,
        forced,
        provider,
        subtitle,
        originalFormat,
      } = result;
      const { radarrId } = item;

      return downloadAsync({
        radarrId,
        form: {
          language,
          hi,
          forced,
          provider,
          subtitle,
          originalFormat,
        },
      });
    },
    [downloadAsync],
  );

  const openSubtitles = (initialLanguage?: string, startWithSearch = false) => {
    if (movie)
      modals.openContextModal(MovieSearchModal, {
        item: movie,
        profile,
        initialLanguage,
        startWithSearch,
        download,
        query: useMoviesProvider,
      });
  };

  const onDrop = useCallback(
    (files: File[]) => {
      if (movie) {
        modals.openContextModal(MovieUploadModal, {
          files,
          movie,
        });
      } else {
        showNotification(
          notification.warn("Cannot Upload Files", "Movie is not ready"),
        );
      }
    },
    [modals, movie],
  );

  const hasTask = useIsMovieActionRunning();

  useDocumentTitle(
    `${movie?.title ?? "Unknown Movie"} - ${useInstanceName()} (Movies)`,
  );

  const openDropzone = useRef<VoidFunction>(null);

  if (isNaN(id) || (isFetched && !movie)) {
    return <Navigate to={RouterNames.NotFound}></Navigate>;
  }

  return (
    <Container fluid px={0}>
      <QueryOverlay result={movieQuery}>
        <UploadDropzone
          openRef={openDropzone}
          active={!!movie}
          onDrop={onDrop}
        ></UploadDropzone>
        <Toolbox>
          <Group gap="xs">
            <Toolbox.Button
              icon={faClosedCaptioning}
              disabled={!movie || hasTask}
              onClick={() => openSubtitles()}
            >
              Subtitles
            </Toolbox.Button>
            <Toolbox.Button
              icon={faSync}
              disabled={hasTask}
              onClick={async () => {
                if (movie) {
                  await action({
                    action: "sync",
                    radarrId: id,
                  });
                }
              }}
            >
              Sync
            </Toolbox.Button>
            <Toolbox.Button
              icon={faHardDrive}
              disabled={hasTask}
              onClick={() => {
                if (movie) {
                  task.create(movie.title, TaskGroup.ScanDisk, action, {
                    action: "scan-disk",
                    radarrId: id,
                  });
                }
              }}
            >
              Scan Disk
            </Toolbox.Button>
            <Toolbox.Button
              icon={faSearch}
              disabled={!isNumber(movie?.profileId)}
              loading={hasTask}
              onClick={async () => {
                if (movie) {
                  await action({
                    action: "search-missing",
                    radarrId: id,
                  });
                }
              }}
            >
              Find missing
            </Toolbox.Button>
          </Group>
          <Group gap="xs">
            <Toolbox.Button
              disabled={!movie || hasTask}
              icon={faCloudUploadAlt}
              onClick={() => openDropzone.current?.()}
            >
              Upload
            </Toolbox.Button>
            <Toolbox.Button
              icon={faWrench}
              disabled={hasTask}
              onClick={() => {
                if (movie) {
                  modals.openContextModal(
                    ItemEditModal,
                    {
                      item: movie,
                      mutation,
                    },
                    { title: movie.title },
                  );
                }
              }}
            >
              Edit Movie
            </Toolbox.Button>
            <Menu>
              <Menu.Target>
                <Action
                  label="More Actions"
                  icon={faEllipsis}
                  disabled={hasTask}
                />
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<FontAwesomeIcon icon={faToolbox} />}
                  onClick={() => {
                    if (movie) {
                      modals.openContextModal(SubtitleToolsModal, {
                        payload: [movie],
                      });
                    }
                  }}
                >
                  Mass Edit
                </Menu.Item>
                <Menu.Item
                  leftSection={<FontAwesomeIcon icon={faHistory} />}
                  onClick={() => {
                    if (movie) {
                      modals.openContextModal(MovieHistoryModal, { movie });
                    }
                  }}
                >
                  History
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Toolbox>
        <Stack>
          <ItemOverview item={movie ?? null} details={[]}></ItemOverview>
          <MovieSubtitles
            movie={movie ?? null}
            disabled={hasTask}
            onSearch={openSubtitles}
            onManualSearch={() => openSubtitles(undefined, true)}
          />
        </Stack>
      </QueryOverlay>
    </Container>
  );
};

export default MovieDetailView;
