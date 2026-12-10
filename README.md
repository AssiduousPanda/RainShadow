# RainShadow

An offline-first emergency preparedness, survival knowledge base, supply & rationing manager, homestead garden planner, and off-grid communications suite.

Built to run **100% locally** with zero cloud dependency, zero accounts, and zero telemetry. When online, the Windows desktop app checks GitHub Releases for updates; when air-gapped or offline, everything runs silently from local storage.

## Core Capabilities (Phase 1 MVP)

- **Command Center & Field Mode:** Live water/food runway gauges, proactive household readiness tasks, Red Night-Vision mode, and responsive desktop + touchscreen tablet layouts.
- **Time-Horizon Crisis Playbooks:** Interactive, stateful checklists for the **First 48–72 Hours**, **First Month (Days 3–30)**, and **First 6 Months+**.
- **Unified Offline Knowledge Base:** Zero-latency **Fast Cards** (First Aid/MARCH trauma, Water purification & bleach dosing calculator, Firecraft, Shelter, WASH Sanitation, Hunting/Field Dressing & Game Preservation), personal Markdown/text vault, and full-text SQLite FTS5 search.
- **Proactive Household Medical Profiles:** Encrypted-ready local roster that automatically surfaces missing critical info (blood types, allergies, prescriptions, tetanus dates) as actionable prep tasks on the front page.
- **Supply Tracker, Rationing Engine & Staple Cooking:** Multi-location pantry inventory, FEFO expiration alerts, Normal / Conservative (80%) / Survival (60%) calorie & water runway simulator, nutritional gap flags, and stock-matched staple recipes with fuel-saving methods and emergency substitutions.
- **Full-Cycle Garden Manager:** Visual raised-bed/plot planner, planting/watering/feeding/harvest schedules, frost-date awareness, companion planting & crop rotation guidance, and seed vault tracking.

## Architecture (Cross-Platform Monorepo)

```text
RainShadow/
├── packages/
│   ├── core/      # OS-agnostic TypeScript: SQLite schema (FTS5), rationing/frost/CHIRP engines, PlatformAdapter
│   ├── server/    # Local Node.js HTTP API (runs embedded in Electron or standalone on LAN/Raspberry Pi)
│   └── web/       # React + TypeScript + Tailwind UI
└── apps/
    └── desktop/   # Thin Electron shell (Windows NSIS installer + GitHub Releases auto-updater + Mac stub)
```

All OS-specific concerns (data directory resolution, serial/COM port discovery, USB export, external CHIRP launch) sit strictly behind `PlatformAdapter` so macOS support can be added without modifying `core`, `server`, or `web`.

## Security, Privacy & Installer Verification

- Personal data (household medical records, FCC license PDFs, personal CHIRP CSVs, local SQLite databases) is stored strictly in your OS local user data folder (`%LOCALAPPDATA%\RainShadow\data` on Windows) or a portable folder you choose—never inside the Git repository.
- Official Windows installers (`v0.1.x`) are built publicly via GitHub Actions and are currently **unsigned** (Windows SmartScreen may show a one-time *More info → Run anyway* prompt). See [SECURITY.md](SECURITY.md) for our full security architecture, Air-Gap isolation model, and SHA-512 installer verification steps.

## Development

```bash
npm install
npm run build
npm run dev:server   # Starts local API on http://127.0.0.1:4177
npm run dev:web      # Starts Vite UI dev server
npm run dev:desktop  # Launches Electron desktop app
npm run package:win  # Builds Windows NSIS installer (.exe)
```

## License & Attribution

- Source code is licensed under the [MIT License](LICENSE).
- Third-party open-source packages are credited in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Knowledge base & dataset attributions are documented in [DATA_SOURCES.md](DATA_SOURCES.md).
