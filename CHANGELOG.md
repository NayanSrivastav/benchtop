# Changelog

All notable changes are listed here. Versions follow [Semantic Versioning](https://semver.org).
New work goes under **Unreleased**; `scripts/release.sh` turns that section into the next version.

## Unreleased

### Added
- **PDF unlock**: remove the password from a PDF when you know it. Either the open password or the owner password works, and the new file has no print or copy restrictions. Handles RC4 40 and 128 bit, AES-128 and AES-256, and object streams. Runs only in the tab; the file and the password are never uploaded or saved.

### Changed
- The Diff tool is now named **JSON diff** in the sidebar, launcher and About dialog, since it compares JSON only.

## v1.2.0 - 2026-12-10

### Added
- **Redact**: find and replace secrets and personal data in pasted text, with labels, masks or blocks. Runs only in the tab; the text is never saved.

## v1.1.0 - 2026-12-10

### Added
- About dialog with what Benchtop does, how your data is handled, shortcuts, license and links. Open it from the sidebar footer, the ⓘ button or the launcher.
- Version number in the sidebar footer.
- A "100% local" badge at the top of the sidebar.
- Page description and link-preview metadata for the hosted copy.

### Changed
- The HTTP tool contacts the local proxy only when you press Send, so the browser no longer asks for local-network access just because the tab opened.
- The HTTP tool's proxy hint now names the Benchtop folder instead of a fixed path.

## v1.0.0 - 2026-12-10

First public release.

### Tools
- **JSON**: format, tree view, search, remove nulls, copy pretty or minified, open files.
- **Diff**: compare two JSON documents and list every changed path.
- **Markdown**: live preview with tables, task lists, callouts and code highlighting; copy formatted, copy HTML, print to PDF.
- **Base64**, **URL** and **JWT**: encode and decode, UTF-8 safe.
- **Epoch** and **World time**: timestamps in any unit, time zones with DST, a meeting-planner timeline.
- **HTTP**: a light Postman. Headers, body, auth, variables, history, cURL import and export, Python code. Sends through a small local proxy.
- **Image**: compress, resize and convert to WebP, JPEG or PNG in the browser; strips metadata.
- **Notes**: a Markdown-style notes editor that can sync to a local folder.
- **Checksum**: a 60-second number puzzle for a short break.

### Shell
- Grouped sidebar that collapses to icons.
- Cmd+K launcher for tools, recent requests and notes.
- Smart paste: a JWT, curl command, timestamp, JSON, Base64, URL-encoded text, Markdown or image opens in the right tool.
