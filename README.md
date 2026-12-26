# ClutterCut

A fast, visual dual-pane desktop utility for decluttering and organizing your PC's media & downloads folders (`Downloads`, `Desktop`, `Screenshots`, messenger caches, old installers, and custom directories). Built with **Tauri 2**, **Rust**, **React**, and **TypeScript**.

## Features

- **Quick Target Buckets (`1`–`6` & Drag-and-Drop):** Pin up to 6 custom folders (pick existing folders or create new ones right inside the app, including a 1-click starter pack for *Memes, Receipts & Docs, Work, Personal Photos*) and sort files with a single keystroke or drag-and-drop.
- **Inline & Batch Rename (`F2`):** Click any filename or press `F2` to rename it in place (selecting only the stem), or batch-rename multiple files with `{orig}`, `{date}`, `{n}` templates and live *Before → After* preview.
- **Session Undo (`Ctrl+Z`):** Instantly revert accidental moves, auto-organization, or renames.
- **Auto-Organize by Date or Category:** Sort selected or filtered files into `YYYY-MM` folders or category subfolders in one click.
- **Side-by-Side Duplicate Comparison:** Compare exact (`SHA-256`) or visually similar (`dHash`) copies side by side with resolution and file size, or use **"Keep 1, select copies"**.
- **Smart Scanning & Document Protection:** Automatically detects `Screenshots`, `Short Videos` (with live grid thumbnails), `Memes & Web Clutter`, `Installers & Archives`, and protects receipts/contracts using local `Windows.Media.Ocr`.
- **Persistent Settings, Exclusions & Whitelist:** Remembers your folders, sort order, excluded directories, and whitelisted files (`W`).
- **About & Update Check:** Built-in GitHub Releases version check.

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
