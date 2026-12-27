# Contributing to Sublexarr

Sublexarr is maintained independently of Bazarr. Send focused changes to [Matjaz-P/Sublexarr](https://github.com/Matjaz-P/Sublexarr). Please report suspected vulnerabilities privately through [SECURITY.md](SECURITY.md). Use synthetic fixtures or material you have the right to redistribute. Exclude credentials, local settings, media and provider responses containing personal information.

## Pull requests

1. Fork the repository if you need a place to push. Start a topic branch from a current copy of `main`, for example `git switch -c fix/subtitle-matching`.
2. Run the relevant tests below and check the diff for credentials or private data. For provider fixes, prefer a small synthetic response and a regression test that runs offline. Keep paid requests and personal accounts out of CI.
3. Push your branch and open a pull request against `Matjaz-P/Sublexarr:main`. Describe the change and any tests you could not run. Update your branch if it falls behind and resolve review comments.
4. A maintainer reviews the changes and merges after `web`, `backend`, `desktop` and `container` pass. The first run from a new contributor may need a maintainer to approve the workflow.

Maintainers should review workflow changes before approving a run from a fork. Keep untrusted code away from release credentials and private runners. See [branch protection](docs/BRANCH-PROTECTION.md) for the GitHub settings and recovery procedure.

## Development

- For the container, follow [DOCKER.md](DOCKER.md). For native Python 3.11 and Node setup, see [AI-SUBTITLES.md](AI-SUBTITLES.md#rebuild-on-windows).
- In `frontend/`, use the Node version from [the project pin](frontend/.nvmrc) and run `npm ci --ignore-scripts`, `npm run check:ts`, `npm run check`, `npm run check:style`, `node node_modules/vitest/vitest.mjs run --maxWorkers=3` and `npm run build`.
- For backend tests, install FFmpeg, MediaInfo and unar, then install `requirements.txt`, `ocr-requirements.txt`, `setuptools<81`, `pytest<9`, `pytest-mock` and `requests-mock`. Use a separate checkout with no live configuration. Run the test selection in [CI](.github/workflows/ci.yml) and any other suites affected by the change. Use Linux for symlink tests if Windows denies the permission.
- Keep the existing Python import paths, configuration names, API fields and database migrations compatible unless a migration is part of the change. The upstream name in internal identifiers is intentional.

## Upstream maintenance

Maintainers keep `origin` pointing to Sublexarr. If you work from a personal fork, keep `origin` pointing to your fork. For backports, add `https://github.com/morpheus65535/bazarr.git` as a separate remote, for example `bazarr-upstream`. Fetch the relevant refs, read the diff and bring over specific fixes with `git cherry-pick -x` on a branch. Preserve ownership and license notices and record any adaptations. Check [upstream advisories](https://github.com/morpheus65535/bazarr/security/advisories) regularly. Follow [SECURITY.md](SECURITY.md) for private reports.

## Releases

A push to `main` or a pull request runs tests and a local Docker build. These checks do not publish artifacts. The app reads its version from `SUBLEXARR_VERSION`.

1. Choose a semantic version, update the version file and the frontend package and lockfile, and prepare a dated change log entry. Test a new installation and an upgrade from backed-up configuration.
2. After review and a green CI run, create the matching `vX.Y.Z` tag from the tested commit on `main` and publish a GitHub Release only when distribution is intended. Link to the corresponding source revision, build instructions, license and third-party notices.
3. The [image workflow](.github/workflows/publish.yml) responds to a published GitHub Release. It reruns CI, checks that the tagged commit belongs to the history of `main`, verifies the version and publishes the versioned Linux amd64 image to GHCR. Only a stable release updates `latest`. Confirm the package visibility and test a pull before announcing availability.

Contributions are distributed under [GPLv3](LICENSE). Original Bazarr development guidance is available in [the upstream repository](https://github.com/morpheus65535/bazarr/blob/5406d98d5efa630f7f491216133d81905a819431/CONTRIBUTING.md).
