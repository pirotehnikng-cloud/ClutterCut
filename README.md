# ClutterCut

A fast, visual dual-pane desktop utility for decluttering your PC's media folders (`Downloads`, `Desktop`, `Screenshots`, messenger caches, and custom directories). Built with **Tauri 2**, **Rust**, **React**, and **TypeScript**.

## Features

- **Smart Folder Discovery & Scanning:** Automatically detects `Downloads`, `Desktop`, `Screenshots`, `Telegram Desktop`, `Pictures`, and `Videos`, plus any custom folders you add.
- **Automatic Media Categorization:**
  - **Screenshots** — detected by filename, folder, pasted PNG patterns, and common screen/mobile resolutions.
  - **Short Videos** — lightweight Rust MP4/MOV/M4V `mvhd` parser flags clips up to 65 seconds, plus compact video files and animated GIFs.
  - **Memes & Web Clutter** — `.webp`, `.avif`, messenger downloads, hash-named images, and small compressed graphics.
  - **Exact Duplicates** — fast SHA-256 hashing (only hashes files that share an identical byte size).
  - **Old (`> 90 days`) & Large (`>= 25 MB`)** — quick filters to reclaim the most disk space fast.
- **Dual-Pane Preview & Focus Triage Mode:**
  - Browse thumbnails or list rows in the main pane while viewing full-resolution images (with optional transparency checkerboard) or auto-playing videos in the right pane.
  - Switch to **Focus Mode** for rapid keyboard-driven triage.
- **Safe Cleanup:** Deleted files are always sent to the system **Recycle Bin / Trash** (never permanently wiped), and kept items can be moved to an archive folder or revealed in File Explorer.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `↑` / `↓` / `←` / `→` | Navigate media items |
| `X` | Toggle selection checkbox |
| `Space` | Keep and jump to next item |
| `Del` | Move selected (or current) item to Recycle Bin |
| `M` | Move item to another folder (Focus Mode) |
| `Esc` | Exit Focus Mode |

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
