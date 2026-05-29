# animus-subject-openvsx-versions

Open VSX extension version subject backend for Animus.

## Install

```bash
animus plugin install launchapp-dev/animus-subject-openvsx-versions --signature-policy strict
```

## Configuration

Required environment:

- `OPENVSX_EXTENSION`

Optional environment:

- `OPENVSX_API_URL` defaults to `https://open-vsx.org/api`.
- `OPENVSX_TARGET_PLATFORM` filters a target platform such as `universal`, `linux-x64`, `darwin-arm64`, or `web`.
- `OPENVSX_VERSION` filters a specific extension version locally.
- `OPENVSX_QUERY` applies a local text query to list calls.

Extension refs can be shaped as `namespace/extension` or `namespace.extension`,
for example `redhat/vscode-yaml` or `redhat.vscode-yaml`.

## Subject Kind

This plugin serves `openvsx.version` subjects. Subject ids are shaped as:

```text
openvsx.version:redhat/vscode-yaml:universal:1.24.2026052909
```

The plugin lists and reads Open VSX extension versions. Target platform, engine
constraints, files, download and review metrics, verified/deprecated/prerelease
state, category/tag metadata, publisher information, and source links are
preserved in `custom`.
