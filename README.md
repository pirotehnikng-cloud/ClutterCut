# ClutterCut

A fast, visual dual-pane desktop utility for decluttering and organizing your PC's media & downloads folders (`Downloads`, `Desktop`, `Screenshots`, `ShareX`, `Steam Screenshots`, `Game Bar Captures`, `Telegram Desktop`, `WhatsApp`, old installers, and custom directories). Built with **Tauri 2**, **Rust**, **React**, and **TypeScript**.

## Features

- **Bilingual UI (English / Русский) & Themes (Dark / Light):** Instant language switch (`RU / EN`) and light/dark theme persistence.
- **High-Speed Parallel Scanner & Scalable dHash:** Parallelized metadata extraction via `rayon` with live progress events, plus multi-index 16-bit bucket dHash clustering with no image count cap.
- **Virtualized Grid (`S / M / L`) & Windows Shell Thumbnails:** Smooth 60fps scrolling via `@tanstack/react-virtual` and a managed disk thumbnail cache (including Windows Shell previews for `.mkv` / `.avi` / `.mp4` videos and fallback player prompt).
- **Resizable Split Pane, Zoom, Rotate, Crop & EXIF Strip:** Drag the preview divider, zoom (`1x–6x`), rotate 90°, visually crop images, strip EXIF/GPS metadata, or compress to `≤1920px`.
- **Broken & Temp Files + Empty Folders Cleanup:** Detects 0-byte files, incomplete downloads (`.crdownload`, `.part`, `.tmp`), and empty subfolders.
- **Quick Target Buckets (`1`–`9`, `0` & Drag-and-Drop) + Batch Rename (`F2`) + Undo (`Ctrl+Z`):** Pin up to 10 folders (multi-folder selection supported), batch-rename with `{orig}`, `{date}`, `{n}`, auto-organize by month or category, and review all session actions in the Session Log.
- **Range Selection (`Shift+Click` / `Ctrl+A`), Extension Chips & Version Cleanup:** Select ranges like Windows Explorer, filter by `.exe`/`.zip`/`.iso`/`.png` chips, inspect creation dates & full paths on hover, keep only the latest version of installers/archives in 1 click, and protect the currently running ClutterCut executable.
- **Docs, Torrents & ZIP Inspector:** Dedicated category for `.pdf` (live inline preview), `.txt`/`.json`/`.csv`/`.log`/`.md` text viewer, `.torrent` & Office docs, plus non-destructive `.zip` entry inspection right inside the preview pane.
- **Heavy Subfolders Breakdown & Visual Grouping:** See top disk-hogging subfolders (`Heavy folders`), filter or trash entire cluttered folders in 1 click, and browse duplicates/installer version series under clear visual group headers.
- **System Tray, Autostart & Clutter Watchdog:** Minimize to Windows tray, optionally launch minimized at Windows startup, configure a clutter GB threshold alert, switch saved Scan Profiles, and copy images directly with `Ctrl+C`.
- **Document Protection (Windows OCR) & In-App Self-Update:** Flags receipts/contracts via `Windows.Media.Ocr` with 1-click Docs folder routing, plus 1-click GitHub Releases updates.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `↑` / `↓` / `←` / `→` | Navigate items |
| `1` – `9`, `0` | Move selected (or current) file to Quick Folder 1–10 |
| `F2` | Rename current file inline |
| `Ctrl+Z` | Undo last move / auto-organize / rename |
| `Ctrl+C` | Copy current image to Windows clipboard |
| `Shift+Click` / `Ctrl+A` | Range select / select all visible items |
| `X` | Toggle selection checkbox |
| `Space` | Keep and jump to next item |
| `Del` | Move selected (or current) item to Recycle Bin |
| `M` | Move item to another folder (Focus Mode) |
| `W` | Add item to Whitelist (Focus Mode) |
| `Esc` | Exit modal / Focus Mode |

## Downloads & Releases

Windows installers (`.exe` NSIS, `.msi`) and standalone **portable** builds (`-portable.exe` / `-portable.zip`) are built and tested automatically via GitHub Actions and published under [Releases](https://github.com/pirotehnikng-cloud/ClutterCut/releases).

## Local Development

```bash
npm install
npm run dev      # Frontend preview in browser (Vite on port 1420)
npm run build    # TypeScript check + Vite production bundle
npx tauri dev    # Full desktop app (requires Rust & Cargo)
```

## License

This project is licensed under the [MIT License](LICENSE).
