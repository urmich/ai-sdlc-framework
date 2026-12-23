# Releasing

Only the maintainer publishes a version, with the *Release* workflow. A pull request, a merge, a
green check or an agent does not permit a release.

- The workflow builds the files once, tests them on all four systems, publishes them to npm and
  GitHub, and then tests the public files. See the [release guide](docs/releases/README.md).
- A published version never changes. A mistake is fixed with a new version.
- If publishing stops halfway, look at what is public first. Continue with the same files, or use a
  new version. Never overwrite anything.
- Add every change that users notice to the [change history](CHANGELOG.md).
- Announce a version as verified only after the tests of the public files passed.
