# Contributing

Thank you for helping. Contributions are under the [MIT license](LICENSE). Submit only work that
you may license, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Before you change code

1. **Describe the change** in an issue or a draft pull request: what should be different for the
   user, and how one can tell that it works.
2. **Read the documents** of the feature under
   [docs/sdlc](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/README.md). If the
   behavior changes, change them first.
3. **Work on a feature branch.** You need Node >=22 and Git. There are no dependencies to install.
4. **Test.** The default local gate is:

   ```sh
   npm run test:critical
   npm run check
   ```

   [Testing](docs/contributing/README.md) explains targeted runs and how to add a test. Never test
   with the real home folder of your agent CLI.

If you use an agent, it finds its instructions in `AGENTS.md`.

## Pull requests

Say:

- what changes for the user, and whether it affects existing installations,
- which checks you ran, and what you could not run,
- for a new test: why it belongs where you put it.

Add the *Requirements Coverage* section to the description.
[One command](docs/contributing/README.md#update-the-coverage-section) creates it from the documents.

Then:

- Every pull request runs all tests on Linux, Windows, Apple silicon and Intel Macs. You do not
  need a local result to open one.
- Run the built-in code review of your agent CLI on the final version. After a fix, test and review again.
- Nothing is merged without passing checks and the approval of the maintainer. See
  [Ownership](OWNERSHIP.md).

For documentation, follow the [writing guide](docs/contributing/documentation.md). A merge does not
publish anything. [Releases](RELEASING.md) are separate.

## Report a problem

Use [Support](SUPPORT.md) for bugs and questions, and the [security policy](SECURITY.md) for
vulnerabilities. If a test fails only sometimes, report the first failure, its command and how often
it happens. A later success does not cancel it.
