import { useState } from "react";
import { Link } from "react-router";
import {
  Alert,
  Anchor,
  Autocomplete,
  Button,
  Checkbox,
  Code,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useMutation } from "@tanstack/react-query";
import { useLanguageProfiles } from "@/apis/hooks";
import {
  collectionApi,
  FolderLibrary,
  FolderOptions,
  ScanOptions,
} from "@/apis/raw/collection";
import { schedules } from "./schedules";

interface Props {
  options: FolderOptions;
  library?: FolderLibrary;
  initial: ScanOptions;
  onClose: () => void;
  onChange: (id: string) => Promise<void>;
}

const LibraryEditor = ({
  library,
  initial,
  options,
  onClose,
  onChange,
}: Props) => {
  const { data: profiles, isError } = useLanguageProfiles();
  const [name, setName] = useState(library?.name ?? "");
  const [folder, setFolder] = useState(initial.folder);
  const [recursive, setRecursive] = useState(initial.recursive);
  const [embedded, setEmbedded] = useState(
    options.canProbe && initial.embedded,
  );
  const [hours, setHours] = useState(String(library?.hours ?? 0));
  const [profile, setProfile] = useState(initial.profileId?.toString() ?? "");
  const [removing, setRemoving] = useState(false);
  const missingProfile = Boolean(
    profile &&
    profiles &&
    !profiles.some((p) => String(p.profileId) === profile),
  );
  const save = useMutation({
    mutationFn: async () => {
      if (removing && library) {
        await collectionApi.removeLibrary(library.id);
        return "";
      }
      const { id } = await collectionApi.saveLibrary({
        id: library?.id,
        name: name.trim(),
        folder: folder.trim(),
        recursive,
        embedded,
        hours: Number(hours),
        profileId: profile ? Number(profile) : null,
      });
      return id;
    },
    onSuccess: onChange,
  });
  return (
    <Modal
      opened
      title={
        removing ? "Remove library?" : library ? "Edit library" : "Add library"
      }
      onClose={() => {
        if (!save.isPending) onClose();
      }}
      centered
    >
      <Stack>
        {removing ? (
          <Text>
            Remove {library?.name} and its scan schedule from Sublexarr? All
            videos and subtitle files will stay in place.
          </Text>
        ) : (
          <>
            <TextInput
              label="Library name"
              placeholder="Movies"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
            />
            <Autocomplete
              label="Subfolder"
              description={
                <>
                  Relative to <Code>{options.root}</Code>
                </>
              }
              placeholder="All folders"
              data={options.folders}
              value={folder}
              onChange={setFolder}
              clearable
              limit={50}
            />
            <Checkbox
              label="Include subfolders"
              checked={recursive}
              onChange={(e) => setRecursive(e.currentTarget.checked)}
            />
            <Checkbox
              label="Check embedded subtitles and audio languages"
              checked={embedded}
              disabled={!options.canProbe}
              onChange={(e) => setEmbedded(e.currentTarget.checked)}
            />
            <Stack gap={4}>
              <Select
                label="Subtitle profile"
                placeholder="Choose a language after scanning"
                data={(profiles ?? []).map((p) => ({
                  label: p.name,
                  value: String(p.profileId),
                }))}
                clearable
                searchable
                value={profile || null}
                onChange={(v) => setProfile(v ?? "")}
                error={
                  missingProfile
                    ? "This profile was removed. Select another one or clear it."
                    : isError
                      ? "Profiles unavailable. Try again later."
                      : undefined
                }
              />
              <Anchor
                size="xs"
                component={Link}
                to="/settings/subtitles/profiles"
              >
                Manage profiles
              </Anchor>
              {profile && !embedded && (
                <Text size="xs" c="dimmed">
                  Enable embedded checks for profiles that use audio language
                  rules.
                </Text>
              )}
            </Stack>
            <Select
              label="Rescan"
              data={schedules}
              allowDeselect={false}
              value={hours}
              onChange={(v) => v && setHours(v)}
            />
            <Text size="sm" c="dimmed">
              Scans update the list of missing subtitles. Downloads,
              translations and file changes always need your confirmation.
            </Text>
          </>
        )}
        {save.isError && <Alert color="red">{save.error.message}</Alert>}
        <Group justify="space-between">
          {library && !removing && (
            <Button
              color="red"
              variant="subtle"
              disabled={save.isPending}
              onClick={() => setRemoving(true)}
            >
              Remove library
            </Button>
          )}
          <Group ml="auto">
            <Button
              variant="default"
              disabled={save.isPending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              color={removing ? "red" : undefined}
              loading={save.isPending}
              disabled={!removing && (!name.trim() || missingProfile)}
              onClick={() => save.mutate()}
            >
              {removing ? "Remove" : "Save and scan"}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
};
export default LibraryEditor;
