# Private Library PWA

A local-first PWA for importing your own video files and playing them offline.

## What it does
- Imports video files selected through the iPhone Files picker.
- Stores an offline copy in IndexedDB.
- Plays imported videos offline.
- Saves links separately.
- Search, tags, notes, ratings, favourites.
- Export/import JSON metadata.
- Optional PIN privacy screen.
- Offline app shell with service worker.

## Important iPhone limitation
Browser/PWA storage is not a guaranteed long-term archive. iOS can remove site data if you clear Safari data or the device is very low on storage. Keep important original video files in Files/iCloud Drive.

The JSON export does NOT contain video binaries. Use the "Save copy" action on individual videos if you want another file copy.

## GitHub Pages
1. Create a new GitHub repository.
2. Upload the CONTENTS of this folder to the repository root.
3. In GitHub open Settings → Pages.
4. Under Build and deployment choose "Deploy from a branch".
5. Select `main` and `/ (root)`, then Save.
6. Open the GitHub Pages URL after deployment.
7. On iPhone Safari: Share → Add to Home Screen.

Because all app paths are relative, it works from a normal GitHub Pages repository subfolder URL.

## Tests

`npm test` runs the deterministic checks in `test/`.
