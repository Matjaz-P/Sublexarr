# Sublexarr security policy

## Reporting

Send a [private vulnerability report](https://github.com/Matjaz-P/Sublexarr/security/advisories/new) for suspected security issues. Include the commit or version, platform, relevant settings, expected behavior and observed impact. Redact secrets, cookies, personal paths and library data. Please keep sensitive details out of public issues and pull requests.

This is a development fork. Security fixes target `main`. There is no supported stable release yet. Review changes and back up configuration before updating.

## Deployment

- Use the default loopback binding and authenticated login. Set a unique password. Never expose a development instance with test credentials to your LAN or the internet.
- Protect the configuration volume and backups. They can contain service credentials, a first-login password and translated dialogue. Use a separate volume for every running instance.
- Leave media read-only until write access is needed. Avoid sharing a writable library between subtitle managers. Rebuild or update manually to receive fixes.
- Cloud translation sends subtitle text and, for Gemini, available media context to the configured provider. Conversion and OCR run locally.

## Upstream fixes in the development branch

The fork is based on Bazarr 1.6.3. The following patches were backported from later development commits.

| Area | Advisory or source | Upstream patch |
| --- | --- | --- |
| Login redirection | [GHSA-8gf8-24fh-m9f6](https://github.com/morpheus65535/bazarr/security/advisories/GHSA-8gf8-24fh-m9f6) | [595cf16](https://github.com/morpheus65535/bazarr/commit/595cf160a) |
| Cross-site connection tests | [GHSA-42qv-6v4m-5r9w](https://github.com/morpheus65535/bazarr/security/advisories/GHSA-42qv-6v4m-5r9w) | [f6ae801](https://github.com/morpheus65535/bazarr/commit/f6ae80189) |
| Long subtitle lines | [GHSA-jgpq-3ghf-jr77](https://github.com/morpheus65535/bazarr/security/advisories/GHSA-jgpq-3ghf-jr77) | [f3cd858](https://github.com/morpheus65535/bazarr/commit/f3cd858c4) |
| Archive extraction limits | Provider archive and XZ size limits, adapted to the 1.6.3 Zimuku interface | [628dbbd](https://github.com/morpheus65535/bazarr/commit/628dbbd37) |

Regression checks cover these paths in [CI](.github/workflows/ci.yml). This review was scoped to the backports and deployment defaults. The inherited code and vendored dependencies have not undergone a comprehensive audit.
