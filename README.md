# Benchtop

Everyday developer tools in one local page. Open `index.html`, or use the hosted copy, and everything runs in your browser. There is nothing to install, no build step and no account. **100% local: your data never leaves your machine.**

**Live:** https://nayansrivastav.github.io/benchtop/

![Benchtop with the Markdown tool open](docs/screenshot.png)

## Tools

| Group | Tool | What it does |
|---|---|---|
| Data | **JSON** | Format, validate and explore JSON as a tree. Search keys and values, remove nulls, copy it pretty or minified, open files. |
| | **JSON diff** | Compare two JSON documents by value and list every added, removed and changed path. |
| | **Markdown** | Live preview with tables, task lists, callouts and code highlighting. Copy it formatted for Confluence, Jira or email, copy the HTML, or print to PDF. |
| Encode | **Base64** | Encode and decode, UTF-8 safe, with URL-safe and padding options. |
| | **URL** | Percent-encode and decode, and split a URL into its parts. |
| | **JWT** | Decode the header and claims, check expiry, and verify HS256, HS384 and HS512 signatures. |
| Privacy | **Redact** | Find and replace secrets and personal data in logs, JSON or any text: API keys, tokens, JWTs, passwords, private keys, emails, phone numbers, card numbers, IPs, SSN, Aadhaar and PAN, plus your own terms. Labels keep the same value linked, as in `[EMAIL_1]`. |
| Time | **Epoch** | Convert timestamps in seconds, milliseconds, microseconds or nanoseconds, and dates back to epoch. |
| | **World time** | Clocks for any time zone with DST handled, plus a timeline for planning meetings. |
| Network | **HTTP** | A light Postman: method, headers, body, Bearer or Basic auth, `{{variables}}`, history, cURL import and export, and Python `requests` code. |
| Media | **Image** | Compress, resize and convert to WebP, JPEG or PNG in the browser. Removes metadata such as GPS location. |
| | **PDF unlock** | Remove the password from a PDF when you know it, either the open password or the owner password. Supports RC4 and AES-128 and AES-256. The file and the password stay in the tab. |
| Write | **Notes** | A clean notes editor with Markdown-style shortcuts. It can sync to a folder on your disk. |
| Break | **Checksum** | A 60-second number puzzle for a short break. |

## Getting around

- **Cmd+K** (Ctrl+K on Windows and Linux) opens the launcher. Type a few letters to jump to a tool, reopen a recent HTTP request, or open a note.
- **Smart paste:** paste with nothing focused, or paste into the launcher, and Benchtop opens the right tool. It recognises a JWT, a `curl` command, a URL, a timestamp or date, JSON, Base64, URL-encoded text, Markdown and images.
- **Alt+1 … Alt+0** switch straight to the first ten tools. Hover over a sidebar item to see its shortcut.
- The sidebar collapses to icons with the « button. The moon button switches between light and dark.

## Running it

**Hosted:** open https://nayansrivastav.github.io/benchtop/.

**Locally:** clone the repo and open `index.html` in a browser.

```sh
git clone https://github.com/NayanSrivastav/benchtop.git
open benchtop/index.html
```

## The HTTP tool and its local proxy

A browser page cannot call most APIs directly, because the browser enforces CORS. The HTTP tool therefore sends each request to `proxy.py`, a small Python script on your own machine, and the proxy makes the real call. It needs only the Python standard library.

```sh
cd benchtop
python3 -u proxy.py          # listens on 127.0.0.1:8765, Ctrl+C to stop
```

The proxy is careful by design:

- It listens on `127.0.0.1` only.
- It accepts calls only from Benchtop: a page opened from `file://`, or the GitHub Pages copy. Every call must also carry the `X-Benchtop` header. Use `--allow-origin <origin>` if you host Benchtop somewhere else.
- It never retries, so a `POST` is never sent twice.
- Its log records the method, the URL without the query string, the status and the time. It never logs headers or bodies.

Stop the proxy when you are not using it.

## Privacy

- The page's Content-Security-Policy blocks every network request. The only exception is calls to the local proxy, and only the HTTP tool makes them. No CDN, analytics or remote fonts are loaded.
- Settings, notes, HTTP history and variables are kept in your browser's local storage. HTTP history can contain tokens, so clear it from the History panel when needed.

## Project layout

```
index.html        page shell and all styles
tabs/shared.js    helpers, theme and tool switching (loaded first)
tabs/<tool>.js    one file per tool
tabs/shell.js     sidebar, Cmd+K launcher and smart paste (loaded last)
proxy.py          local send-proxy for the HTTP tool
scripts/release.sh
```

Each tool file renders into its own `<section id="p-<tool>">` and registers hooks on the global `Bench` object. To add a tool, create `tabs/<tool>.js`, add its section and `<script>` tag to `index.html`, and add an entry to `TOOLS` in `tabs/shell.js`.

## Branches and releases

The repo follows git-flow:

| Branch | Purpose |
|---|---|
| `develop` | Day-to-day work and the default branch. |
| `main` | Released code only. GitHub Pages serves this branch, so a release is also a deploy. |
| `release/X.Y.Z` | Short-lived branch that the release script creates and then deletes. |
| `feature/*` | Optional branches for bigger changes, merged into `develop`. |

To release, record your changes under **Unreleased** in `CHANGELOG.md`, then run:

```sh
scripts/release.sh 1.1.0
```

The script branches `release/1.1.0` from `develop`, bumps `VERSION` and the changelog, merges into `main` and tags `v1.1.0`, merges back into `develop`, pushes everything, and creates the GitHub release.

## License

[MIT](LICENSE) © [Nayan Srivastava](https://github.com/NayanSrivastav)
