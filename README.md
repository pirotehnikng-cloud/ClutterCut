# ClutterCut

A fast, visual dual-pane desktop utility for decluttering and organizing your PC's media & downloads folders (`Downloads`, `Desktop`, `Screenshots`, `ShareX`, `Steam Screenshots`, `Game Bar Captures`, `Telegram Desktop`, `WhatsApp`, old installers, and custom directories). Built with **Tauri 2**, **Rust**, **React**, and **TypeScript**.

## Features

- **High-Speed Virtualized Grid & Disk Thumbnail Cache:** Smooth 60fps scrolling over 10,000+ items using `@tanstack/react-virtual` and a Rust disk JPEG thumbnail cache.
- **Disk Usage Bar & Empty Folder Cleanup:** Visual storage breakdown across categories and safe detection/removal of empty subfolders into Recycle Bin.
- **Image Zoom, Pan, Rotate & Crop:** Scroll-wheel zoom (`1x–6x`), drag-to-pan, 90° rotation, and visual area cropping right in the preview pane before sorting.
- **Quick Target Buckets (`1`–`6` & Drag-and-Drop):** Pin up to 6 custom folders (pick existing folders or create new ones inside the app) and sort files with a single keystroke or drag-and-drop.
- **Smart Rules & OCR Quick Suggestions:** One-click selection presets (*Old Screenshots > 30d*, *Old Installers > 14d*, *Old Files > 60d*), plus automatic *Windows.Media.Ocr* receipt/document detection with 1-click routing to your Docs folder.
- **Inline & Batch Rename (`F2`) + Session Undo (`Ctrl+Z`):** Rename single files inline or batch-rename with `{orig}`, `{date}`, `{n}` templates, and revert accidental moves/renames anytime.
- **Auto-Organize & Side-by-Side Duplicate Diff:** Organize into `YYYY-MM` or category folders, compare `SHA-256` / `dHash` duplicates side by side, or use **"Keep 1, select copies"**.
- **In-App Self-Update:** Built-in GitHub Releases check with 1-click automatic update for Portable and Setup builds.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `↑` / `↓` / `←` / `→` | Navigate items |
| `1` – `6` | Move selected (or current) file to Quick Folder 1–6 |
| `F2` | Rename current file inline |
| `Ctrl+Z` | Undo last move / auto-organize / rename |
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
