# HA Drawer

A Home Assistant dashboard overlay for LG webOS TVs. The app ID is `io.vypxl.webos.hadrawer`.

## Install with Homebrew Channel

After the first successful GitHub release, open Homebrew Channel and add an external repository. Copy the URL from the release workflow summary, or replace `OWNER` and `REPO` in this URL with the GitHub owner and repository name.

```text
https://raw.githubusercontent.com/OWNER/REPO/main/repo.json
```

Select **HA Drawer**, install it, and scan the pairing QR code with a phone on the same network. Keep the repository URL for future updates. The catalog, icon and release downloads must be publicly accessible.

## Build locally

Use Node.js 24 and the pnpm version pinned in `package.json`. Run `pnpm install --frozen-lockfile`, then `pnpm check` and `pnpm package`. The resulting IPK is in `dist/ipk/`.

## Releases

Pull requests produce a downloadable `webos-ipk` Actions artifact. Each successful push to `main` also publishes a GitHub Release. CI selects one bump from all commits since the last `vX.Y.Z` tag, using the largest change.

| Commits in the push                                                               | Bump  |
| --------------------------------------------------------------------------------- | ----- |
| `feat!:`, `feat(scope)!:`, another breaking header or a `BREAKING CHANGE:` footer | Major |
| `feat:` or `feat(scope):`                                                         | Minor |
| `fix:`, docs, maintenance or any other change                                     | Patch |

The first release starts from the version in `package.json` and considers the full history. For squash merges, use a conventional commit title. CI sets the app and service versions before testing and packaging. The release tag points to the original push. The release contains the tested IPK, a SHA-256 checksum and a Homebrew manifest.

After publication, GitHub Actions commits the updated versions and root `repo.json` to `main` using `GITHUB_TOKEN`. Allow that token to write contents, create release tags and push to `main` under your repository rules. Pull the bot commit before your next local push. If the catalog push fails, fix the write permissions or branch rules and rerun the failed job. It recovers the published IPK for the checksum.
