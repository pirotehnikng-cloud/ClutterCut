# ClutterCut

A fast, visual dual-pane desktop utility for decluttering your PC's media & downloads folders (`Downloads`, `Desktop`, `Screenshots`, messenger caches, old installers, and custom directories). Built with **Tauri 2**, **Rust**, **React**, and **TypeScript**.

## Features

- **Smart Folder Discovery & Persistence:** Automatically detects `Downloads`, `Desktop`, `Screenshots`, `Telegram Desktop`, `Pictures`, and `Videos`, plus custom folders, exclusions, and file whitelists saved across launches.
- **Automatic Categorization:**
  - **Screenshots** — detected by filename, folder, pasted PNG patterns, and common screen/mobile resolutions.
  - **Short Videos (with Live Grid Thumbnails)** — lightweight Rust MP4/MOV/M4V `mvhd` parser flags clips up to 65 seconds, with live frame thumbnails extracted lazily in the grid.
  - **Memes & Web Clutter** — `.webp`, `.avif`, messenger downloads, hash-named images, and small compressed graphics.
  - **Installers & Archives** — old `.exe`, `.msi`, `.msix`, `.zip`, `.rar`, `.7z`, `.iso` packages left in Downloads.
  - **Exact & Visual Duplicates** — fast SHA-256 exact copies + perceptual **dHash** visual similarity clustering, with a one-click **"Keep 1, select copies"** helper.
  - **Document Protection (Windows OCR)** — locally scans image candidates using `Windows.Media.Ocr` to flag receipts, contracts, or scans so you don't delete them by mistake.
  - **Old (`> 90 days`) & Large (`>= 25 MB`)** — quick filters to reclaim the most disk space fast.
- **Dual-Pane Preview, Focus Mode & Update Check:**
  - Browse thumbnails or list rows while viewing full-resolution images (with optional transparency checkerboard) or auto-playing videos in the right pane.
  - Includes an **About** modal with automatic GitHub Release update checking.
- **Safe Cleanup:** Deleted files are always sent to the system **Recycle Bin / Trash**, kept files can be whitelisted or moved to an archive folder, or revealed in File Explorer.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `↑` / `↓` / `←` / `→` | Navigate items |
| `X` | Toggle selection checkbox |
| `Space` | Keep and jump to next item |
| `Del` | Move selected (or current) item to Recycle Bin |
| `M` | Move item to another folder (Focus Mode) |
| `W` | Add item to Whitelist (Focus Mode) |
| `Esc` | Exit modal / Focus Mode |

## Downloads & Releases

Windows installers (`.exe` NSIS, `.msi`) and standalone **portable** builds (`-portable.exe` / `-portable.zip`) are built automatically via GitHub Actions and published under [Releases](https://github.com/pirotehnikng-cloud/ClutterCut/releases).

## Local Development

```bash
npm install
npm run dev      # Frontend preview in browser (Vite on port 1420)
npm run build    # TypeScript check + Vite production bundle
npx tauri dev    # Full desktop app (requires Rust & Cargo)
```

## License

This project is licensed under the [MIT License](LICENSE).
