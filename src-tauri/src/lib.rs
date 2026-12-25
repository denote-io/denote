mod app_links;
mod app_lock;
mod commands;
mod db;
mod default_vault;
mod dialogs;
mod gitignore;
mod paths;
mod plugins;
mod sensitive;
mod sync;
mod updater;
mod vault;
mod vault_watcher;

use app_lock::ipc::GuardedPlugin;
use db::AppState;
use denote_core::{crypto, error, models};
pub use plugins::git::gpg_signer::run_gpg_signer_if_requested;
pub use sensitive::speech_helper::run_if_requested as run_speech_helper_if_requested;
use tauri::{Emitter, Manager, RunEvent};

#[cfg(target_os = "macos")]
const NATIVE_MENU_COMMAND_EVENT: &str = "denote://menu-command";

#[cfg(target_os = "macos")]
fn configure_macos_menu<R: tauri::Runtime>(app: &tauri::App<R>) -> tauri::Result<()> {
    use tauri::menu::{
        HELP_SUBMENU_ID, Menu, MenuItem, PredefinedMenuItem, Submenu, WINDOW_SUBMENU_ID,
    };

    let handle = app.handle();
    let package = app.package_info();
    let app_menu = Submenu::with_items(
        handle,
        package.name.clone(),
        true,
        &[
            &MenuItem::with_id(handle, "app.about", "About Denote", true, None::<&str>)?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(
                handle,
                "editor.settings",
                "Settings...",
                true,
                Some("CmdOrCtrl+,"),
            )?,
            &PredefinedMenuItem::separator(handle)?,
            &PredefinedMenuItem::services(handle, None)?,
            &PredefinedMenuItem::separator(handle)?,
            &PredefinedMenuItem::hide_others(handle, None)?,
            &PredefinedMenuItem::show_all(handle, None)?,
            &PredefinedMenuItem::separator(handle)?,
            &PredefinedMenuItem::quit(handle, None)?,
        ],
    )?;
    let file_menu = Submenu::with_items(
        handle,
        "File",
        true,
        &[
            &MenuItem::with_id(handle, "file.new", "New File", true, Some("CmdOrCtrl+N"))?,
            &MenuItem::with_id(handle, "folder.new", "New Folder", true, None::<&str>)?,
            &MenuItem::with_id(handle, "tab.new", "New Tab", true, Some("CmdOrCtrl+T"))?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(
                handle,
                "vault.open",
                "Open Vault Folder...",
                true,
                None::<&str>,
            )?,
            &MenuItem::with_id(
                handle,
                "vault.switch",
                "Switch Vault...",
                true,
                Some("CmdOrCtrl+Shift+O"),
            )?,
            &MenuItem::with_id(handle, "vault.refresh", "Refresh Vault", true, None::<&str>)?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(handle, "file.save", "Save", true, Some("CmdOrCtrl+S"))?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(handle, "tab.close", "Close Tab", true, Some("CmdOrCtrl+W"))?,
            &MenuItem::with_id(
                handle,
                "window.close",
                "Close Window",
                true,
                Some("CmdOrCtrl+Shift+W"),
            )?,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        handle,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(handle, None)?,
            &PredefinedMenuItem::redo(handle, None)?,
            &PredefinedMenuItem::separator(handle)?,
            &PredefinedMenuItem::cut(handle, None)?,
            &PredefinedMenuItem::copy(handle, None)?,
            &PredefinedMenuItem::paste(handle, None)?,
            &PredefinedMenuItem::select_all(handle, None)?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(handle, "editor.find", "Find...", true, Some("CmdOrCtrl+F"))?,
            &MenuItem::with_id(
                handle,
                "editor.replace",
                "Find and Replace...",
                true,
                Some("CmdOrCtrl+H"),
            )?,
            &MenuItem::with_id(
                handle,
                "vault.search",
                "Search Vault",
                true,
                Some("CmdOrCtrl+Shift+F"),
            )?,
        ],
    )?;
    let view_menu = Submenu::with_items(
        handle,
        "View",
        true,
        &[
            &MenuItem::with_id(handle, "view.files", "Show Files", true, None::<&str>)?,
            &MenuItem::with_id(handle, "view.search", "Show Search", true, None::<&str>)?,
            &MenuItem::with_id(
                handle,
                "view.bookmarks",
                "Show Bookmarks",
                true,
                None::<&str>,
            )?,
            &MenuItem::with_id(
                handle,
                "view.recent",
                "Show Recent Files",
                true,
                None::<&str>,
            )?,
            &MenuItem::with_id(handle, "view.trash", "Show Trash", true, None::<&str>)?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(
                handle,
                "editor.outline",
                "Toggle Document Outline",
                true,
                None::<&str>,
            )?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(handle, "pane.split", "Split Editor", true, None::<&str>)?,
            &MenuItem::with_id(
                handle,
                "pane.close",
                "Close Focused Pane",
                true,
                None::<&str>,
            )?,
            &PredefinedMenuItem::separator(handle)?,
            &MenuItem::with_id(
                handle,
                "editor.zoom-in",
                "Increase Editor Text Size",
                true,
                None::<&str>,
            )?,
            &MenuItem::with_id(
                handle,
                "editor.zoom-out",
                "Decrease Editor Text Size",
                true,
                None::<&str>,
            )?,
            &MenuItem::with_id(
                handle,
                "editor.zoom-reset",
                "Actual Editor Text Size",
                true,
                None::<&str>,
            )?,
            &PredefinedMenuItem::separator(handle)?,
            &PredefinedMenuItem::fullscreen(handle, None)?,
        ],
    )?;
    let window_menu = Submenu::with_id_and_items(
        handle,
        WINDOW_SUBMENU_ID,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(handle, None)?,
            &PredefinedMenuItem::maximize(handle, None)?,
            &PredefinedMenuItem::separator(handle)?,
            &PredefinedMenuItem::bring_all_to_front(handle, None)?,
        ],
    )?;
    let help_menu = Submenu::with_id_and_items(
        handle,
        HELP_SUBMENU_ID,
        "Help",
        true,
        &[&MenuItem::with_id(
            handle,
            "command-palette.open",
            "Show Command Palette...",
            true,
            Some("CmdOrCtrl+P"),
        )?],
    )?;
    let menu = Menu::with_items(
        handle,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &window_menu,
            &help_menu,
        ],
    )?;
    app.set_menu(menu)?;
    Ok(())
}

/// Answers one Git credential prompt and exits.
///
/// Git runs `GIT_ASKPASS` as an ordinary program, and Denote names itself so
/// no shell or helper script is involved. The check happens before anything
/// else starts, so an askpass invocation never opens a window, never touches
/// the database, and never becomes a second Denote instance.
pub fn run_askpass_if_requested() -> bool {
    plugins::git::askpass::run_askpass_if_requested()
}

fn application_context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if run_askpass_if_requested() {
        return;
    }
    tauri::Builder::default()
        .plugin(GuardedPlugin(tauri_plugin_single_instance::init(
            |app, arguments, _| {
                if arguments.iter().any(|argument| argument == "--safe-mode") {
                    eprintln!("Safe mode requires a new Denote process. Quit Denote, then restart with --safe-mode.");
                }
                if let Some(window) = app.get_webview_window("main") {
                    if let Err(error) = window.show() {
                        eprintln!("Unable to show existing Denote window: {error}");
                    }
                    if let Err(error) = window.set_focus() {
                        eprintln!("Unable to focus existing Denote window: {error}");
                    }
                }
            },
        )))
        .plugin(GuardedPlugin(tauri_plugin_deep_link::init()))
        .plugin(GuardedPlugin(tauri_plugin_dialog::init()))
        .plugin(GuardedPlugin(tauri_plugin_clipboard_manager::init()))
        .plugin(GuardedPlugin(tauri_plugin_notification::init()))
        .plugin(GuardedPlugin(tauri_plugin_opener::init()))
        .plugin(GuardedPlugin(tauri_plugin_updater::Builder::new().build()))
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event
            {
                window
                    .state::<commands::DroppedFiles>()
                    .record(paths.clone());
            }
            if matches!(event, tauri::WindowEvent::Focused(false)) {
                let generation = sensitive::invalidate_credentials();
                tauri::async_runtime::spawn_blocking(move || {
                    if sensitive::lock_credentials_before(generation).is_err() {
                        eprintln!("Unable to clear the credential session after focus loss.");
                    }
                });
                if window.emit("denote://sensitive-locked", ()).is_err() {
                    eprintln!("Unable to announce credential session lock.");
                }
            }
        })
        .on_page_load(|webview, payload| {
            if webview.label() == "main"
                && matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
            {
                dialogs::prewarm();
            }
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            configure_macos_menu(app)?;
            let app_data_dir = app.path().app_data_dir()?;
            let app_cache_dir = app.path().app_cache_dir()?;
            let resource_dir = app.path().resource_dir()?;
            std::fs::create_dir_all(&app_data_dir)?;
            if let Err(error) = vault::prune_stale_clipboard_files(&app_cache_dir) {
                eprintln!("Unable to prune stale clipboard attachment files: {error}");
            }
            #[cfg(target_os = "macos")]
            {
                let cache = app_cache_dir.clone();
                std::thread::spawn(move || {
                    if let Err(error) = updater::prune_stale_recovery(&cache) {
                        eprintln!("Unable to remove leftover update recovery copies: {error}");
                    }
                });
            }
            app.manage(commands::FileClipboard::new());
            app.manage(commands::DroppedFiles::default());
            app.manage(vault_watcher::VaultWatcher::default());
            app.manage(commands::LinkRewriteLeases::new());
            app.manage(updater::UpdateManager::default());
            app.manage(plugins::PluginManager::with_resource_dir(
                app_data_dir.clone(),
                app_cache_dir.clone(),
                resource_dir,
                app.config().identifier.clone(),
                std::env::args_os().any(|argument| argument == "--safe-mode"),
            ));
            let default_vault_path = default_vault::ensure(&app_data_dir)?;
            let db_path = app_data_dir.join("denote.sqlite3");
            db::initialize(&db_path)?;
            let mut connection = db::open(&db_path)?;
            db::register_default_vault(
                &mut connection,
                &default_vault_path.to_string_lossy(),
                default_vault::name(),
            )?;
            let active_vault = db::get_last_vault(&connection)?
                .and_then(|path| std::fs::canonicalize(path).ok())
                .filter(|path| path.is_dir())
                .unwrap_or_else(|| default_vault_path.clone());
            db::set_last_vault(&connection, &active_vault.to_string_lossy())?;
            let app_lock = app_lock::AppLockManager::load(db_path.clone())?;
            let state = AppState::with_app_lock(db_path.clone(), Some(active_vault), app_lock);
            app.manage(state);
            // A damaged sync store disables sync for this session, never startup.
            match sync::service::SyncService::new(
                &app_data_dir,
                db_path,
                std::sync::Arc::new(sync::commands::TauriSyncEnvironment::new(
                    app.handle().clone(),
                )),
            ) {
                Ok(sync) => {
                    if let Err(error) = sync.start_scheduler() {
                        eprintln!("Scheduled sync is unavailable: {error}");
                    }
                    app.manage(sync);
                }
                Err(error) => eprintln!("Sync is unavailable in this session: {error}"),
            }
            Ok(())
        })
        .invoke_handler(app_lock::ipc::guard(tauri::generate_handler![
            app_lock::get_app_lock_status,
            app_lock::unlock_app_with_password,
            app_lock::unlock_app_with_device,
            app_lock::configure_app_lock,
            app_lock::lock_app,
            sensitive::credentials::credential_store,
            sensitive::credentials::credential_transfer,
            sensitive::stop_sensitive_tools,
            sensitive::assistant::commands::assistant_state,
            sensitive::assistant::commands::assistant_save_provider,
            sensitive::assistant::commands::assistant_remove_provider,
            sensitive::assistant::commands::assistant_save_settings,
            sensitive::assistant::commands::assistant_check_provider,
            sensitive::assistant::commands::assistant_preview,
            sensitive::assistant::commands::assistant_set_consent,
            sensitive::assistant::commands::assistant_ask,
            sensitive::assistant::commands::assistant_cancel,
            sensitive::assistant::commands::assistant_update_index,
            sensitive::assistant::commands::assistant_clear_index,
            sensitive::assistant::commands::assistant_chats,
            sensitive::assistant::commands::assistant_load_chat,
            sensitive::assistant::commands::assistant_save_chat,
            sensitive::assistant::commands::assistant_delete_chats,
            sensitive::assistant::commands::assistant_review_changes,
            sensitive::assistant::commands::assistant_apply_change,
            sensitive::speech_engine::speech_engine_status,
            sensitive::speech_engine::install_speech_engine,
            sensitive::speech_engine::cancel_speech_operation,
            sensitive::speech_engine::remove_speech_engine,
            sensitive::speech_engine::transcribe_speech,
            sensitive::audio::save_voice_note,
            sensitive::audio::read_speech_audio,
            sensitive::audio::keep_unfinished_speech_audio,
            sensitive::audio::export_speech_audio,
            sync::commands::sync_status,
            sync::commands::sync_configure,
            sync::commands::sync_connect_google,
            sync::commands::sync_unlock,
            sync::commands::sync_run,
            sync::commands::sync_cancel,
            sync::commands::sync_set_options,
            sync::commands::sync_map_vault,
            sync::commands::sync_resolve,
            sync::commands::sync_put_preferences,
            sync::commands::sync_retire_device,
            sync::commands::sync_rejoin,
            sync::commands::sync_change_passphrase,
            sync::commands::sync_disconnect,
            sync::commands::sync_start_pairing,
            sync::commands::sync_stop_pairing,
            sync::commands::sync_choose_folder,
            commands::get_last_vault,
            commands::list_known_vaults,
            commands::list_known_vault_files,
            commands::resolve_app_link,
            commands::import_app_link_vault,
            commands::open_known_vault,
            commands::delete_known_vault,
            commands::choose_vault,
            commands::refresh_vault,
            commands::enable_vault_encryption,
            commands::unlock_vault_with_password,
            commands::unlock_vault_with_recovery_code,
            commands::lock_vault,
            commands::change_vault_password,
            commands::regenerate_vault_recovery_codes,
            commands::disable_vault_encryption,
            commands::copy_file_path,
            commands::paste_files_into_folder,
            commands::add_file_to_folder,
            commands::import_dropped_files,
            commands::resolve_file_path,
            commands::read_clipboard_text,
            commands::copy_file_content,
            commands::copy_file_for_attachment,
            commands::open_external_uri,
            commands::read_note,
            commands::read_pdf,
            commands::save_note,
            commands::watch_vault,
            commands::inspect_vault_paths,
            commands::save_note_draft,
            commands::list_note_drafts,
            commands::discard_note_draft,
            commands::recreate_note,
            commands::save_note_draft_copy,
            commands::preview_note_from_git,
            commands::read_note_comments,
            commands::save_note_comments,
            commands::create_entry,
            commands::duplicate_file,
            commands::rename_entry,
            commands::move_entry,
            commands::finish_link_rewrite,
            commands::trash_entry,
            commands::restore_trash_item,
            commands::empty_trash,
            commands::prepare_exit,
            commands::complete_exit,
            commands::set_bookmark,
            commands::record_edit,
            commands::set_entry_order,
            commands::set_entry_pinned,
            commands::set_tag_color,
            commands::set_vault_markdown_view_mode,
            commands::set_restore_tabs,
            commands::set_welcome_page_path,
            commands::mark_project_root,
            commands::unmark_project_root,
            commands::mark_project_workspace,
            commands::unmark_project_workspace,
            commands::dismiss_git_project_suggestion,
            commands::refresh_project_configuration,
            commands::refresh_gitignore_status,
            commands::save_tab_session,
            commands::list_history,
            commands::restore_revision,
            commands::list_search_documents,
            commands::list_editable_documents,
            commands::list_link_rewrite_documents,
            commands::read_image_data_url,
            commands::save_attachment,
            commands::discard_attachment,
            commands::restore_attachment,
            updater::get_runtime_info,
            updater::check_for_update,
            updater::download_update,
            updater::discard_prepared_update,
            updater::install_prepared_update,
            plugins::get_plugin_startup_mode,
            plugins::list_plugins,
            plugins::list_plugin_bundles,
            plugins::choose_development_plugin_archive,
            plugins::prepare_plugin_enable,
            plugins::commit_plugin_enable,
            plugins::rollback_plugin_enable,
            plugins::recover_plugin_transactions,
            plugins::disable_plugin,
            plugins::read_plugin_entrypoint,
            plugins::read_plugin_guide,
            plugins::read_plugin_diagram_renderer,
            plugins::export_diagram_svg,
            plugins::plugin_time_tracking_clock,
            plugins::plugin_clock_sample,
            plugins::export_time_tracking,
            plugins::get_plugin_settings,
            plugins::set_plugin_settings,
            plugins::import_plugin_settings,
            plugins::get_plugin_tool_statuses,
            plugins::get_git_signing_status,
            plugins::save_git_signing_passphrase,
            plugins::delete_git_signing_passphrase,
            plugins::choose_plugin_executable,
            plugins::plugin_storage_get,
            plugins::plugin_storage_set,
            plugins::plugin_storage_delete,
            plugins::plugin_storage_clear,
            plugins::plugin_secret_get,
            plugins::plugin_secret_set,
            plugins::plugin_secret_delete,
            plugins::authorize_plugin_capability,
            plugins::plugin_calendar_open_daily_note,
            plugins::plugin_workspace_read,
            plugins::plugin_workspace_write,
            plugins::plugin_network_request,
            plugins::plugin_clipboard_read,
            plugins::plugin_clipboard_write,
            plugins::plugin_show_notification,
            plugins::plugin_process_request,
            plugins::code_tool_environment,
            plugins::choose_code_tool_executable,
            plugins::save_code_tool_configuration,
            plugins::start_code_session,
            plugins::code_protocol,
            plugins::stop_code_sessions,
            plugins::tool_environment,
            plugins::choose_tool_executable,
            plugins::save_tool_configuration,
            plugins::start_tool_session,
            plugins::poll_tool_session,
            plugins::write_tool_input,
            plugins::resize_tool_terminal,
            plugins::stop_tool_session,
            plugins::stop_tool_sessions,
            plugins::validate_tool_documents,
            plugins::plugin_git_request,
            plugins::plugin_github_list_repositories,
            plugins::plugin_git_clone_vault,
            plugins::choose_plugin_git_clone_destination,
            plugins::release_plugin_git_clone_destination,
            plugins::plugin_git_clean_failed_clone,
            plugins::plugin_automatic_commit,
        ]))
        .build(application_context())
        .expect("error while building Denote")
        .run(|app, event| match event {
            RunEvent::Exit => {
                if sensitive::revoke_all().is_err() {
                    eprintln!("Unable to finish sensitive-tool cleanup.");
                }
                if let Some(sync) = app.try_state::<sync::service::SyncService>() {
                    sync.shutdown();
                }
                app.state::<plugins::PluginManager>()
                    .cancel_all_git_operations();
                app.state::<plugins::PluginManager>()
                    .stop_all_code_sessions();
                app.state::<plugins::PluginManager>()
                    .stop_all_tool_sessions();
            }
            RunEvent::ExitRequested { api, .. } => {
                let state = app.state::<AppState>();
                if state.app_lock.is_locked() {
                    state.allow_exit();
                } else if !state.exit_is_allowed() {
                    api.prevent_exit();
                    if let Err(error) = app.emit("denote://exit-requested", ()) {
                        eprintln!("Unable to request Denote exit flush: {error}");
                    }
                }
            }
            #[cfg(target_os = "macos")]
            RunEvent::MenuEvent(event) => {
                if let Err(error) = app.emit(NATIVE_MENU_COMMAND_EVENT, event.id().as_ref()) {
                    eprintln!("Unable to dispatch Denote menu command: {error}");
                }
            }
            _ => {}
        });
}
