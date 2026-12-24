# Homebrew package

For maintainers. The formula installs the same macOS archive as the
[standalone installer](../standalone/README.md). The simplest way to install is still
[npm](../../docs/installation/README.md). The formula is for GitHub Copilot CLI only.

The formula refers to one file for Apple silicon and Intel:

```text
https://github.com/urmich/ai-sdlc-framework/releases/download/v<VERSION>/ai-sdlc-framework-<VERSION>-macos.tar.gz
```

It declares `node@24`, copies the archive to `libexec` unchanged, and starts it with this Node. It
does not touch Copilot's home. The user installs into it with `sdlc install`.

## Generate the formula

```js
import { generateHomebrewFormula } from './packaging/homebrew/generate-formula.mjs';
const formula = await generateHomebrewFormula({ descriptor, artifactDirectory });
```

Write `formula.contents` to `ai-sdlc-framework.rb`. Add `filename`, `kind`, `sha256` and `size` to
the release descriptor, and write `SHA256SUMS` last. The generator checks the name, size and digest
of the archive.

Only stable versions get a public formula. To test a version locally, add the address of a local
server. Such a formula must not be published:

```sh
node packaging/homebrew/generate-formula.mjs \
  dist/release-descriptor.json dist \
  .test-data/homebrew-tap/Formula/ai-sdlc-framework.rb \
  http://127.0.0.1:8123/
```

## Test

| Purpose | Version |
| --- | --- |
| Users | Node >=22 |
| Homebrew and other tests | Node 24.20.0 |
| Test of the oldest supported Node | Node 22.23.3 |
| Publishing | Node 24.22.0 |

The unit tests run everywhere:

```sh
node --test test/homebrew.test.mjs test/homebrew-switch.test.mjs test/homebrew-evidence.test.mjs
```

The real test needs a Mac. It must run on Apple silicon **and** on Intel. It installs the previous
version, upgrades to the new one and removes it, and checks that Copilot's home stays as it was:

```sh
node scripts/homebrew-lifecycle.mjs \
  --brew "$PWD/.test-data/homebrew/bin/brew" \
  --candidate-dir "$VERIFIED_PREVIOUS_ASSETS" \
  --upgrade-dir "$EXACT_FROZEN_CURRENT_ASSETS" \
  --root "$PWD/.test-data/homebrew-lifecycle" \
  --mode candidate \
  --previous-descriptor-sha256 "$SUPPORTED_PREVIOUS_DESCRIPTOR_SHA256" \
  --previous-checksums-sha256 "$SUPPORTED_PREVIOUS_CHECKSUMS_SHA256" \
  --current-descriptor-sha256 "$EXPECTED_DESCRIPTOR_SHA256" \
  --current-checksums-sha256 "$EXPECTED_CHECKSUMS_SHA256"
```

| Option | Value |
| --- | --- |
| `--candidate-dir` | Files of the **previous** release, already verified |
| `--upgrade-dir` | Files of the **new** release |
| `--…-sha256` | Digests that you determined yourself, not copied from the same folder |

It refuses to use the Homebrew of your system. Clone Homebrew into `.test-data` and install
`node@24` there first. Keep `HOME`, `HOMEBREW_CACHE`, `HOMEBREW_LOGS`, `HOMEBREW_TEMP` and `TMPDIR`
inside that folder too.

### After publication

This test uses the public files. It needs the independently frozen
previous and current release destinations, because the two releases can be in different
repositories. Give both: neither the source repository nor the current destination is a fallback
for the previous one.

<!-- recipe:homebrew-public -->
```sh
node scripts/homebrew-lifecycle.mjs \
  --brew "$PWD/.test-data/homebrew/bin/brew" \
  --candidate-dir "$VERIFIED_PREVIOUS_ASSETS" \
  --upgrade-dir "$EXACT_FROZEN_CURRENT_ASSETS" \
  --root "$PWD/.test-data/homebrew-public-lifecycle" \
  --mode public \
  --previous-descriptor-sha256 "$SUPPORTED_PREVIOUS_DESCRIPTOR_SHA256" \
  --previous-checksums-sha256 "$SUPPORTED_PREVIOUS_CHECKSUMS_SHA256" \
  --current-descriptor-sha256 "$EXPECTED_DESCRIPTOR_SHA256" \
  --current-checksums-sha256 "$EXPECTED_CHECKSUMS_SHA256" \
  --previous-release-repository "$FROZEN_PREVIOUS_RELEASE_REPOSITORY" \
  --current-release-repository "$FROZEN_CURRENT_RELEASE_REPOSITORY"
```

### Evidence

The folder in `--root` contains `evidence.json` and the formulas that were used. To cite a run, call
`readHomebrewRunEvidence(root)` from `packaging/homebrew/evidence.mjs`. It verifies the files again
and returns the folder, the digest and the formulas together. Do not combine values of two runs.

## Install with Homebrew

These steps apply only after the tap `urmich/ai-sdlc-framework` is public. Close Copilot first, and
run the helper from a checkout of this repository:

```sh
brew tap urmich/ai-sdlc-framework
node scripts/homebrew-switch.mjs \
  --formula urmich/ai-sdlc-framework/ai-sdlc-framework
```

| Task | Command |
| --- | --- |
| Upgrade | Repeat the second command |
| Remove the framework | `"$(brew --prefix ai-sdlc-framework)/bin/sdlc" uninstall` |
| Then remove the package | `brew uninstall ai-sdlc-framework` |

If you remove only the package, the framework stays installed in Copilot's home. It still needs
its Node.

### Why a helper and not `brew install`

Homebrew can remove an old version or its link while it installs the new one. The helper keeps a way
back:

1. It saves the link, the installed versions and their dependencies.
2. It installs the new version without linking it, and runs `install` and `doctor` with it.
3. It switches the link, and runs the hooks and `doctor` again.

If a step fails, it restores the previous state. If it cannot, it reports
`HOMEBREW_SWITCH_INCOMPLETE` with the path of the backup, under
`$(brew --prefix)/var/ai-sdlc-framework-switch/`. A deletion with `--purge-existing` cannot be
undone.

| Situation | What to do |
| --- | --- |
| `sdlc` in Homebrew's `bin` belongs to another program | The helper stops before it installs anything. Find out what it is and remove it yourself. Never use `brew link --overwrite`. |
| It belongs to another formula of the framework | Add `--previous-formula TAP/OLD_FORMULA` |
| The helper was killed | Look at `active.lock`, make sure that it no longer runs, then restore or delete the lock |

### Change from Homebrew to npm

```sh
npm install --prefix /absolute/new-npm-channel --bin-links=false \
  --ignore-scripts 'ai-sdlc-framework@VERSION'
node scripts/homebrew-switch.mjs \
  --formula urmich/ai-sdlc-framework/ai-sdlc-framework \
  --to-extracted /absolute/new-npm-channel/node_modules/ai-sdlc-framework
```

The reverse helper captures rollback state first. Then it makes sure that the hooks keep a working
Node: it reads from the installed receipt which Node is a dependency of the formula, and marks that
one as wanted with `brew tab --installed-on-request`. Otherwise `brew autoremove` could delete it
later. It then removes the formula, and runs the hooks and `doctor` again.
