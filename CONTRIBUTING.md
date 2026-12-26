# Contributing

Bug reports, ideas and pull requests are welcome.

## Reporting a bug
Include your browser and version, the page and link involved, Basic or Advanced mode, and what you expected. If a site fails only in the panel, say whether **Window** works. Report security problems [privately](SECURITY.md).

## Working on the code
There is nothing to install or build. Load the `extension` folder as described in the [README](README.md#install), edit, and press reload on the extensions page. [How PeekPane works](docs/ARCHITECTURE.md) explains how the parts fit together.

Please keep to these rules:

- Plain JavaScript, with no dependencies, build step, server or tracking.
- Basic mode stays simple. New features belong in Advanced mode and load only when it is on.
- PeekPane stays off until the user turns it on.
- New permissions need a strong reason.
- Write interface text in plain words.

## Tests
You need Node 22 or later and Edge or Chrome. Each file runs by itself in a temporary profile:

```
node test/run.mjs
```

Run every suite in `test/` before a pull request, except `measure.mjs`, which measures memory and speed. Add a check for what you changed. The tests look for Edge on Windows; set the `BROWSER` environment variable to another browser's full path to use that instead.

By contributing you agree that your work is released under the [MIT license](LICENSE).
