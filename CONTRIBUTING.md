# Contributing to Sublexarr

Sublexarr is maintained independently of Bazarr. Start from `main`, keep changes focused and submit a pull request to [Matjaz-P/Sublexarr](https://github.com/Matjaz-P/Sublexarr). Describe behavior, tests, migration impact and any new external services. Use synthetic fixtures or material you have the right to redistribute. Exclude credentials, local settings, media and provider responses containing personal information.

## Development

- For the container, follow [DOCKER.md](DOCKER.md). For native Python 3.11 and Node setup, see [AI-SUBTITLES.md](AI-SUBTITLES.md#rebuild-on-windows).
- In `frontend/`, run `npm ci --ignore-scripts`, `npm run check:ts`, `npm run check`, `npm run check:style`, `npx vitest run` and `npm run build`.
- For backend tests, install FFmpeg, MediaInfo and unar, then install `requirements.txt`, `ocr-requirements.txt`, `setuptools<81`, `pytest<9`, `pytest-mock` and `requests-mock`. Use a separate checkout with no live configuration. Run the test selection in [CI](.github/workflows/ci.yml) and any other suites affected by the change. Use Linux for symlink tests if Windows denies the permission.
- Keep the existing Python import paths, configuration names, API fields and database migrations compatible unless a migration is part of the change. The upstream name in internal identifiers is intentional.

## Upstream maintenance

Keep `origin` pointing to Sublexarr. Add `https://github.com/morpheus65535/bazarr.git` as `upstream` when working on backports. Fetch the relevant refs, read the diff and bring over specific fixes with `git cherry-pick -x` on a branch. Preserve ownership and license notices and record any adaptations. Check [upstream advisories](https://github.com/morpheus65535/bazarr/security/advisories) regularly. Follow [SECURITY.md](SECURITY.md) for private reports.

## Releases

A push to `main` or a pull request runs tests and a local Docker build. These checks do not publish artifacts. The app reads its version from `SUBLEXARR_VERSION`.

1. Choose a semantic version, update the version file and the frontend package and lockfile, and prepare a dated change log entry. Test a new installation and an upgrade from backed-up configuration.
2. After review and a green CI run, create the matching `vX.Y.Z` tag and publish a GitHub Release only when distribution is intended. Link to the corresponding source revision, build instructions, license and third-party notices.
3. The [image workflow](.github/workflows/publish.yml) responds to a published GitHub Release. It reruns CI, verifies the version, and publishes the versioned Linux amd64 image to GHCR. Only a stable release updates `latest`. Confirm the package visibility and test a pull before announcing availability.

Contributions are distributed under [GPLv3](LICENSE). Original Bazarr development guidance is available in [the upstream repository](https://github.com/morpheus65535/bazarr/blob/5406d98d5efa630f7f491216133d81905a819431/CONTRIBUTING.md).
