# Website Status Checker

> [فارسی](README_fa.md)

A simple static page that checks whether websites are reachable, right from the browser — no server or backend needed. The site list lives in `sites.json`, and the page re-checks it every 30 seconds.

[![CI](https://github.com/erffanhub-00/Website-Status-Checker/actions/workflows/ci.yml/badge.svg)](https://github.com/erffanhub-00/Website-Status-Checker/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Live demo:** https://erffanhub-00.github.io/Website-Status-Checker/

## Features

- Reachability checks with `HEAD` requests and a 3-second timeout
- Response time shown in milliseconds, color-coded
- Auto-refresh every 30 seconds, plus a manual refresh button
- A "checking" state for each site and for the overall status — no "all offline" flash on first load
- `sites.json` validation — invalid entries are skipped and a warning is shown
- Dark theme, right-to-left layout, fully responsive

## Quickstart

```bash
git clone https://github.com/erffanhub-00/Website-Status-Checker.git
cd Website-Status-Checker
```

The page must be served over HTTP — opening the file directly (`file://`) does not work, because the browser blocks `fetch('sites.json')`.

```bash
# with Python
python3 -m http.server 8000

# or with npx
npx serve .
```

Then open `http://localhost:8000` in your browser.

To publish it online, enable GitHub Pages in the repository settings, on the `main` branch.

## Usage

For each site, the page sends a `HEAD` request with `mode: 'no-cors'`. If the server answers at the network level, the site counts as "reachable" and its response time is recorded; on a timeout or network error it counts as "unreachable".

One honest limitation: a static page cannot read the real HTTP status code of another site, because a `no-cors` response is opaque. A site returning 404 or 500 while its server is up still shows as "reachable" here. Reading real status codes needs a server or a proxy — this tool deliberately shows network-level reachability only.

### Adding a site

Edit `sites.json`. Each entry needs a name and an `http` or `https` URL:

```json
[
    { "name": "Google", "url": "https://www.google.com" },
    { "name": "GitHub", "url": "https://github.com" }
]
```

An entry without a name, with an invalid URL, or with a protocol other than `http`/`https` is skipped, and the number of skipped entries is shown above the list.

## Project structure

```
Website-Status-Checker/
├── index.html          # Main page
├── sites.json          # Site list
├── assets/
│   ├── css/
│   │   └── style.css   # Styles
│   └── js/
│       └── app.js      # Status-check logic
├── tests/
│   └── app.test.js     # Node tests for validation and state labels
├── .github/
│   └── workflows/
│       └── ci.yml      # CI: validate sites.json, check JS syntax, run tests
├── LICENSE
└── README.md
```

## Development

The CI workflow (`.github/workflows/ci.yml`) runs on every push and pull request to `main`. It validates `sites.json`, checks the JavaScript syntax and runs the Node tests. You can run the same checks locally:

```bash
python3 -m json.tool sites.json > /dev/null
node --check assets/js/app.js
node --test tests/*.test.js
```

## License

MIT — see [LICENSE](LICENSE).

---

## Me
[![Telegram](https://img.shields.io/badge/Telegram-erffan__hub-blue?style=for-the-badge&logo=telegram)](https://t.me/erffan_hub)
[![Twitter](https://img.shields.io/badge/Twitter-@Erffanhub__00-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/Erffanhub_00)
[![Gist](https://img.shields.io/badge/Gist-Profile-000000?style=for-the-badge&logo=github)](https://gist.github.com/erffanhub-00)
[![Github](https://img.shields.io/badge/Github-Profile-000000?style=for-the-badge&logo=github)](https://github.com/erffanhub-00)
