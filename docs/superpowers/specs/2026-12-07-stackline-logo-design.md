# Stackline logo design

## Intent

Replace the effectively black application icon with a visible Stackline mark at dock, tray, launcher, AppImage, and Debian package sizes. The current PNG contains only its dark rounded-square background; the line mark in the SVG was never rendered into it.

## Goals

- Use a warm orange rounded tile with three ivory stacked lines, with the middle line shorter.
- Keep the mark readable at small sizes without letters or tiny details.
- Keep Stackline visually independent rather than copying Substack's logo.
- Generate the SVG and PNG deterministically and test the rendered PNG pixels.

## Non-goals

- Do not change the toolbar, application behavior, branding name, or release process.
- Do not add runtime dependencies or require an online asset.
- Do not create a multi-icon design system or additional themes.

## Approaches

- **Chosen: orange tile with ivory lines.** Highest contrast on dark and light desktops and a distinct identity.
- **Rejected: charcoal tile with orange/ivory lines.** Quieter and closer to the toolbar, but still risks disappearing on dark panels.
- **Rejected: reuse Substack's orange stacked-line mark directly.** Creates avoidable confusion about application identity.

The orange direction was approved by the user. Asset generation and verification are implementation choices left to the builder.

## Implementation constraints

- Update `assets/icon.svg` and generate `assets/icon.png` from it.
- Preserve the existing window, tray, electron-builder, AppImage, and Debian launcher paths so all surfaces consume the same asset.
- Add a small reproducible `npm run assets:icon` command using the available ImageMagick `convert` tool; no npm dependency is added.
- Test dimensions, alpha, orange background, ivory line pixels, and the shorter middle line directly from the PNG.
- Rebuild and inspect the resulting icon and verify packaging, startup, and the full unit suite before a PR.
