import { useState } from "react";
import { Link } from "react-router";
import { Anchor, Container, Stack, Text, Title } from "@mantine/core";
import { useDocumentTitle } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { ManualSearchView } from "@/components/modals/ManualSearchModal";

// Local design preview only. No library reads, downloads, or provider requests.
const example = {
  radarrId: 1,
  title: "Northern Lights (2025)",
  path: "Movies/Northern Lights (2025)/Northern Lights (2025).mkv",
  sceneName: "",
} as Item.Movie;

const result = (
  language: string,
  score: number,
  provider: string,
  release: string,
  kind?: string,
): SearchResultType => ({
  score,
  language,
  provider,
  forced: kind === "forced" ? "True" : "False",
  hearingImpaired: kind === "sdh" ? "True" : "False",
  origScore: score,
  scoreWithoutHash: score,
  releaseInfo: [release, "24 fps · UTF-8 · SRT"],
  matches: ["Title", "Year", ...(score > 90 ? ["Release"] : [])],
  dontMatches: score > 90 ? [] : ["Release"],
  uploader: "Example contributor",
  subtitle: null,
  originalFormat: "False",
});

const rows = [
  result("sl", 98, "Source A", "1080p BluRay"),
  result("en", 96, "Source B", "1080p BluRay", "sdh"),
  result("sl", 93, "Source B", "1080p BluRay", "forced"),
  result("sl", 85, "Source C", "2160p WEB-DL", "sdh"),
  result("en", 78, "Source A", "720p WEBRip"),
];
const useSamples = () =>
  useQuery({
    queryKey: ["ux-preview-local-results"],
    enabled: false,
    queryFn: async () => rows,
  });
const SampleSearch = () => {
  const [picked, setPicked] = useState("");
  useDocumentTitle("Subtitle search preview · Sublexarr");
  return (
    <Container size="lg" py="xl">
      <Stack gap="md">
        <Anchor component={Link} to="/settings/overview" size="sm">
          Back to settings
        </Anchor>
        <Title order={2}>Try subtitle search</Title>
        <Text c="dimmed">
          This example uses fictional results. Click Search to compare choices.
          Download only selects a sample here.
        </Text>
        <ManualSearchView
          preview
          item={example}
          query={useSamples}
          download={async (_, row) =>
            setPicked(
              [
                row.language.toUpperCase(),
                row.releaseInfo[0],
                row.provider,
              ].join(" · "),
            )
          }
        />
        {picked && (
          <Text role="status">Selected {picked}. No files were written.</Text>
        )}
      </Stack>
    </Container>
  );
};
export default SampleSearch;
