# Workflow Guide

This folder contains GitHub Actions workflows for Moltnet.

## Rules

- Release workflows must publish the exact asset names consumed by `website/public/install.sh`.
- Keep triggers narrow and intentional.
- Pin third-party GitHub Actions to immutable SHAs and keep the workflow readable enough to debug from logs.
- Prefer a build job plus a publish job over racing many matrix jobs directly against one release.
- `publish-browser.yml` publishes `@noopolis/moltnet-browser` to npm on a `browser-v<version>` tag. It must never create a GitHub release: `install.sh` reads binaries from the latest release.
