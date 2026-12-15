# Contributing

Keep Stackline small: it is a secure desktop shell for the official Substack web app, not a scraper or independent Substack implementation.

## Before changing code

- Do not add private API calls, cookie extraction, telemetry, remote configuration, or automatic updates.
- Do not weaken sandboxing, context isolation, URL validation, permission denial, or Electron fuses.
- Do not add dependencies without discussing the maintenance and supply-chain cost in the change proposal.
- Write a failing behavioral test before product code. Configuration and generated packaging metadata are exceptions.
- Match the existing CommonJS style and keep policy decisions in pure main-process modules.

## Verification

If Electron exits with a SUID sandbox error on your host, follow **Chromium sandbox setup on affected hosts** in `README.md` before running application smoke tests, or use `npm run test:container` and `npm run test:container:packaged` with Docker. The setup is explicit and never replaced with `--no-sandbox`.

Run the narrowest test for your change first, then:

```bash
npm test
npm run test:smoke
npm run test:smoke:shortcuts
npm run dist
npm run test:package
npm audit
npm run test:signatures
```

Run `npm run test:installed` before changing packaging, sandbox, or Linux dependency configuration. Do not patch a failing test to match a code change without tracing the broken assumption.

Regenerate the shared SVG and PNG icon with `npm run assets:icon` after changing its geometry. This requires ImageMagick `convert`; `test/icon.test.js` verifies the rendered pixels.

## Releases

After the release workflow is on `main` and its CI is green, tag the intended commit with a stable version and push the tag:

```bash
git tag v0.1.3
git push origin v0.1.3
```

The release workflow validates the tag, applies its version only in the CI workspace, runs the complete verification suite, and publishes the AppImage, Debian package, and SHA256SUMS with GitHub-generated notes. No version-bump PR is needed and the tag job does not modify `main`. A rerun uploads the same verified assets without replacing the release body.

## Proposing features

Explain the user need and why the official web app or PWA cannot meet it. Offline reading, private APIs, writing tools, feed aggregation, and account automation are outside the project's current scope. Features that require broader browser permissions need an explicit threat-model update and focused abuse-case tests.
