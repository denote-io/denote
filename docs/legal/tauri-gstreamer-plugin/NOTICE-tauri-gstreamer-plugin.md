# Tauri GStreamer plugin notice

Denote's Linux DEB and RPM packages contain `libgsttauriasset.so`, a prebuilt
GStreamer plugin that lets WebKitGTK play media served over Tauri's `asset://`
protocol. Denote does not add it: the Tauri CLI bundler downloads the file while
it builds each DEB and RPM and has no setting to leave it out. The AppImage,
macOS, and Windows packages do not contain it.

Denote never loads the plugin. Tauri only adds its directory to
`GST_PLUGIN_PATH` when the `tauri` crate is built with the `protocol-asset`
feature, and Denote builds without that feature.

- Name: gst-plugin-tauri
- Version: 0.0.2
- Source: https://github.com/tauri-apps/tauri-gstreamer-plugin/tree/17eb91d8402ed0286ed0be6a086acad8e10e6c15
- Release: https://github.com/tauri-apps/tauri-gstreamer-plugin/releases/tag/gst-plugin-tauri-v0.0.2
- License: MIT OR Apache-2.0. Both license texts are `LICENSE-MIT` and
  `LICENSE-APACHE-2.0` at the source commit above.
- Copyright: Copyright (c) 2017 - Present Tauri Apps Contributors
- Installed path: `/usr/lib/Denote/gstreamer-1.0/libgsttauriasset.so`
- Selected by: Tauri CLI 2.13.0, which pins the release and its SHA-256 in the
  bundler source.

| Target | Upstream asset | Size | SHA-256 |
| --- | --- | --- | --- |
| `x86_64-unknown-linux-gnu` | `libgsttauriasset-x86_64.so` | 194696 bytes | `7e94585bd146e20022df4fee574f10967840bae9ded3b5099a13b182cdb0d2f8` |

Official release builds extract the DEB and RPM and fail unless the plugin
directory holds exactly this file with this size and digest. The pin lives in
`scripts/linux-gstreamer-plugin.mjs`, and
`tauri-gstreamer-plugin-0.0.2.spdx.json` records the same identity as an SPDX
SBOM.
