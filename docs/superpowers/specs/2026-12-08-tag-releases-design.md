# Tag-driven releases design

## Intent

Make a pushed `vX.Y.Z` tag the release source of truth. CI applies that version only in its workspace, builds and verifies the packages, then a separate publish job uploads the release assets. Version-bump PRs and manual uploads are no longer required.

## Goals

- Accept only stable `v<major>.<minor>.<patch>` tags with no leading zeroes or prerelease suffixes.
- Reuse the existing test-and-package workflow rather than duplicating its checks.
- Publish only after all tests, startup checks, installation checks, and checksum verification pass.
- Keep `contents: write` permission limited to the publish job.
- Use GitHub-generated release notes and support rerunning a failed upload without overwriting an existing release body.
- Bind publication to the immutable artifact ID produced by the verified job so publish-only reruns use the same bundle.
- Use a broad `v*.*.*` trigger followed by strict parser validation, and require exact tag-versioned filenames at the publish boundary.

## Non-goals

- Do not create tags automatically, commit version bumps back to `main`, or change branch protection.
- Do not alter normal push/PR CI behavior or publish prereleases.
- Do not add npm dependencies or change application behavior.

## Approaches

- **Chosen: reusable CI plus a tag-only publish workflow.** The tag supplies the version through a small validated script; the same verified artifacts flow to the publish job.
- **Rejected: duplicate the CI steps in a release workflow.** More drift and maintenance for no benefit.
- **Rejected: keep version-bump commits and automate only uploads.** Smaller, but does not remove the manual version-bump workflow the user selected.

The tag-driven approach was approved by the user. Strict tag validation, GitHub-generated notes, and idempotent asset upload are implementation choices.

## Verification

- Unit-test the tag parser, including stable versions and malformed or prerelease tags.
- Parse both workflow YAML files and verify the pinned action references.
- Run the normal unit suite and package checks on the PR.
- The first tag after merge is the end-to-end release test; it must publish exactly the AppImage, Debian package, and SHA256SUMS for that tag.
