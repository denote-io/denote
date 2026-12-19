# Troubleshooting

Each section names the message or symptom you see and the safest way to
recover. None of these steps deletes notes.

## A plugin prevents normal use

1. Quit Denote completely.
2. Start it in [safe mode](<Optional plugins.md#startup-safe-mode>). Enabled
   plugins show **Paused in safe mode** and run no code.
3. Open **Settings → Plugins** and choose **Disable and remove code** for the
   suspected plugin, or **Disable all plugins** under **Plugin recovery**.
4. Restart Denote normally.

Safe mode keeps settings and enablement, so restarting without the flag
resumes every plugin you did not disable.

## A plugin will not install or update

| Message | What it means | What to do |
| --- | --- | --- |
| **HTTP 404 Not Found** | The package named by this Denote build is not published | Install the latest Denote release; retrying cannot fix a missing package |
| **failed SHA-256 verification** or **size does not match catalog metadata** | The download was incomplete or changed in transit | Retry on a trusted network. Never replace a plugin package by hand |
| **requires Denote … or newer**, **requires a Denote version below …**, or **requires API version …** | The plugin and this Denote version are incompatible | Update Denote. Incompatible packages are never downloaded |
| **does not support process execution on …** | The plugin has no approved tool for this operating system | Use a supported system or another plugin |
| **was revoked** | Denote withdrew that plugin version | Update Denote; a revoked version is removed before it runs |
| **Open or unlock a vault before enabling this plugin.** | The plugin needs note content | Open or unlock a vault, then retry |

A failed update keeps the installed version running. You do not need to disable
a plugin to retry its update. Report a repeated failure with the plugin ID,
version, and message.

## A plugin stopped or was removed

- **A plugin crashed.** Denote discards the change in progress, shows the error,
  and restarts the plugin. It stays enabled.
- **A plugin keeps crashing or could not restart.** It stays enabled but stopped.
  Reopen Denote to start it again; if it keeps failing, report it.
- **A plugin broke its permission or safety rules.** Denote disables it and
  removes its code. Its settings remain. Report the error.
- **The installed plugin package is missing, incompatible, revoked, or failed
  its integrity check.** At startup, Denote found plugin code it could not
  trust and removed it before it ran. Enable the plugin again to download a
  verified copy.
- **Recovered an interrupted plugin enablement.** Denote quit while a plugin
  was being enabled or updated. The incomplete package was removed and any
  earlier version kept. Retry the action.
- **Plugins stop when you lock a vault.** Plugins that read note content pause
  while an encrypted vault is locked and resume after unlock. Metadata-only
  clocks and reminders keep running; Git and native tools refuse vault
  operations until unlock.

## Denote reports a plugin manager problem

**Another Denote process is managing plugins** means a second Denote process is
still running. Quit every Denote window, wait for it to exit, and start it
again.

**Plugin recovery failed. Check application-data permissions and restart**
means Denote could not repair its plugin folder. Check that your account can
write the application data folder listed in
[Data, backups, and removal](<Data, backups, and removal.md>), then restart.
Plugins stay disabled until recovery succeeds; the editor keeps working.

## An application update fails

Open **About Denote** and choose **Check for updates**. An update that fails
verification is not installed, and the current version keeps running. **The
stable update channel is not configured with a trusted public key** means this
build cannot update itself; download the latest release instead and verify its
checksum. **GitHub returned HTTP 403 while listing Denote beta releases** usually
means GitHub's request limit was reached; try again later, or clear **Include
beta releases** to use the stable channel.

| Message | What it means | What to do |
| --- | --- | --- |
| **GitHub returned HTTP 404 for the update manifest** | A new release is still being published | Try again in a few minutes |
| **HTTP 403** or **HTTP 429** | GitHub's request limit was reached | Try again later |
| **HTTP 407** | Your proxy requires authentication | Configure the system proxy, then retry |
| **HTTP 5xx** | GitHub is temporarily unavailable | Try again in a few minutes |
| **Denote could not reach GitHub** or **timed out** | No connection to GitHub | Check your connection, proxy, or firewall |
| **failed signature verification** | The download did not match the signed release | Retry on a trusted network; never install it by hand |

On macOS, see
[Opening an unsigned macOS build](<Getting started.md#opening-an-unsigned-macos-build>)
when the system reports that the app is damaged.

## A save conflicts with another application

When another application changes a file while you are editing it, Denote keeps
your draft and leaves the file alone. A bar above the editor offers:

- **Compare…** shows what differs between the two versions.
- **Save mine as copy** saves your draft as a new file, then shows the version
  on disk.
- **Use disk version** discards your draft after asking.
- **Keep mine** saves your draft to the file. The version that was on disk is
  kept as a copy next to it.

You can keep working in other tabs, switch vaults, or quit first. Denote stores
the draft and shows it again when you reopen the vault. Closing the tab asks
before it discards the draft. Use **History** to restore one of the last ten
saved versions.

## An open file was deleted or cannot be read

The bar above the editor offers **Recreate file**, which writes the text in the
tab back to the same place. If the file exists but cannot be read, Denote keeps
it as a copy first.

If the file is inside a Git repository, **Restore from Git…** shows the version
in your last local commit. **Look in remote default branch** then checks the
remote, if you want that. Nothing is written until you choose **Restore this
version**, and only that file changes. Your current branch, other files, and
commits stay as they are. An unsaved draft is saved as a copy first.

If Denote says live refresh is unavailable, use **Refresh vault** in the sidebar
or return to the Denote window to pick up outside changes.

## A note opens as source only

Denote shows the reason and line above the source, for example **Source only:
a math block on line 12**. Rich view cannot read that syntax, so the note stays
editable as Markdown. Remove or rewrite the named syntax to use Rich view.

A note can also open in Rich view with one part shown as source, such as a tag
that Denote does not support. Edit that part in Source.

In both cases, select **Sanitize** in the toolbar to clean the note up. It:

- removes stray backslashes before punctuation, so `\[word]\(url)` is a link again
- turns character codes such as `&#xA;` and `&#x20;` back into line breaks and
  spaces
- removes `**` and `__` at the edge of a line when nothing closes them, and turns
  `**# Title**` into a heading
- repairs table rows whose `|` separators were escaped, and keeps a `\|` that is
  a literal pipe inside a cell
- turns unsupported uses of simple HTML, such as bold, italic, links, images,
  headings, and line breaks, into Markdown
- removes other unsupported text tags, such as `<font>`, and keeps their text

Code, frontmatter, and [HTML that Rich view shows](<Writing and formatting.md#what-rich-mode-shows>)
stay as they are. Sanitize never runs by itself. Denote
saves the result only if Rich view can read it. Otherwise it names the line that
is still in the way: **Reset file** brings the note back, **Keep changes** saves
the partial result, and editing the note also keeps it. Closing the note without
choosing resets it. Tables, scripts, comments, footnotes, and math are never
removed.

Backslashes stay where they carry meaning: in link targets and math, before
footnotes and link definitions, and in names such as `\_\_init\_\_`.

A backslash can also be deliberate, as in `\*not italic\*`. Check the result, and use
the note's history to go back after a save.

## Sync reports a problem

| Symptom | What to do |
| --- | --- |
| **Locked until you enter the sync passphrase** | Unlock in the Sync panel. Turn on **Remember the passphrase on this device** to skip this after restarts. |
| Authentication, network, or storage errors | Check the storage URL, credentials, and the computer's clock. Sync retries later and never treats an unreachable storage as deleted data. |
| A phone cannot scan its way in, or stops finding the computer | Keep Denote open and unlocked on the computer, and both devices on the same network. Allow Denote through the computer's firewall (TCP and UDP port 47653); on macOS, allow it under **System Settings → Privacy & Security → Local Network**. Guest Wi-Fi often blocks devices from reaching each other. |
| The QR code expired or was already used | Choose **Show QR code** again. Each code adds one phone and lasts 5 minutes. |
| **The sync key is missing from the system keychain** | **Disconnect**, set sync up again, and pair your phones again. No vault file is lost. |
| A vault shows **Folder unavailable** | Reconnect the drive or folder. Nothing is deleted remotely while it is missing. |
| A vault is paused for encryption | Finish enabling or disabling vault encryption, or resolve its encryption conflict under **Conflicts**. |
| Files named `.sync-conflict-` appear | Two devices changed the same file. Keep the version you want and delete the other. |
| The passphrase is forgotten on every device | The remote data cannot be decrypted. **Disconnect**, then create new storage from a device that still has your files. |

See [Sync](<Sync.md>) for details.

## An encrypted vault will not unlock

Use an unused recovery code when you forget the password. Each code works once.
Without the password or a recovery code, the contents cannot be recovered.
An interrupted encryption or decryption resumes after the next unlock. See
[Vault encryption](<Vault encryption.md>).

## Report a problem

Choose **Report a bug** in **About Denote**. Denote opens an editable draft
with redacted diagnostics and no note contents, paths, or file names from your vault. Add the steps
that reproduce the problem and any plugin ID and version. Describe the problem
with an invented example; never attach real notes, credentials, or recovery
codes.

#guide #recovery
