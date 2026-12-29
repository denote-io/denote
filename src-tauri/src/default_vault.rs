use std::{
    fs,
    fs::OpenOptions,
    io::Write,
    path::{Path, PathBuf},
};

use uuid::Uuid;

use crate::error::{AppError, AppResult};

const DEFAULT_VAULT_NAME: &str = "Denote Welcome";
const TEST_FIXTURE_MARKER: &str = ".denote/fixtures/test-v1";
const EXAMPLE_FIXTURE_MARKER: &str = ".denote/fixtures/examples-v1";
const PLUGIN_EXAMPLE_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v1";
const PLUGIN_EXAMPLE_V2_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v2";
const PLUGIN_EXAMPLE_V3_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v3";
const PLUGIN_EXAMPLE_V4_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v4";
const PLUGIN_EXAMPLE_V5_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v5";
const PLUGIN_EXAMPLE_V6_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v6";
const PLUGIN_EXAMPLE_V7_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v7";
const PLUGIN_EXAMPLE_V8_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v8";
const PLUGIN_EXAMPLE_V9_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v9";
const PLUGIN_EXAMPLE_V10_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v10";
const PLUGIN_EXAMPLE_V11_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v11";
const PLUGIN_EXAMPLE_V12_FIXTURE_MARKER: &str = ".denote/fixtures/plugins-v12";
const PLUGIN_EXAMPLE_V1_PATH: &str = "plugins/Kanban board.kanban.md";
const PLUGIN_EXAMPLE_V2_PATHS: &[&str] = &[
    "plugins/README.md",
    "plugins/Calendar daily note.md",
    "plugins/Calendar dated note.md",
    "plugins/Emoji practice.md",
    "plugins/Git workflow.md",
    "plugins/Structured data.json",
    "plugins/Structured data.yaml",
    "plugins/Mermaid flow.md",
    "plugins/Note graph.md",
    "plugins/Graph sketch.md",
    "plugins/Graph supplies.md",
    "plugins/Advanced tasks.md",
];
const PLUGIN_EXAMPLE_V3_PATHS: &[&str] = &["plugins/Reminders.md"];
const PLUGIN_EXAMPLE_V4_PATHS: &[&str] = &["plugins/Code intelligence.md"];
const PLUGIN_EXAMPLE_V5_PATHS: &[&str] = &["plugins/Time tracking.md"];
const PLUGIN_EXAMPLE_V6_PATHS: &[&str] = &[
    "plugins/Text styling.md",
    "plugins/Note comments.md",
    "plugins/Presentation.md",
];
const PLUGIN_EXAMPLE_V7_PATHS: &[&str] = &["plugins/Speech.md", "plugins/Credential store.md"];
const PLUGIN_EXAMPLE_V8_PATHS: &[&str] = &[
    "plugins/Linter.md",
    "plugins/Build and compiler.md",
    "plugins/Ghostty terminal.md",
];
const PLUGIN_EXAMPLE_V9_PATHS: &[&str] = &["plugins/Sync.md"];
const PLUGIN_EXAMPLE_V10_PATHS: &[&str] = &["plugins/Math formulas.md"];
const PLUGIN_EXAMPLE_V11_PATHS: &[&str] = &[
    "plugins/Templates.md",
    "plugins/Import and export.md",
    "plugins/Proofreading.md",
    "plugins/AI assistant.md",
];
const PLUGIN_EXAMPLE_V12_PATHS: &[&str] = &["plugins/Text sorter.md"];
/// Marker, paths, and label of each set. A new set reaches existing vaults once.
const PLUGIN_EXAMPLE_SETS: &[(&str, &[&str], &str)] = &[
    (
        PLUGIN_EXAMPLE_FIXTURE_MARKER,
        &[PLUGIN_EXAMPLE_V1_PATH],
        "plugin example",
    ),
    (
        PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V2_PATHS,
        "plugin example v2",
    ),
    (
        PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V3_PATHS,
        "plugin example v3",
    ),
    (
        PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V4_PATHS,
        "plugin example v4",
    ),
    (
        PLUGIN_EXAMPLE_V5_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V5_PATHS,
        "plugin example v5",
    ),
    (
        PLUGIN_EXAMPLE_V6_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V6_PATHS,
        "plugin example v6",
    ),
    (
        PLUGIN_EXAMPLE_V7_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V7_PATHS,
        "plugin example v7",
    ),
    (
        PLUGIN_EXAMPLE_V8_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V8_PATHS,
        "plugin example v8",
    ),
    (
        PLUGIN_EXAMPLE_V9_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V9_PATHS,
        "plugin example v9",
    ),
    (
        PLUGIN_EXAMPLE_V10_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V10_PATHS,
        "plugin example v10",
    ),
    (
        PLUGIN_EXAMPLE_V11_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V11_PATHS,
        "plugin example v11",
    ),
    (
        PLUGIN_EXAMPLE_V12_FIXTURE_MARKER,
        PLUGIN_EXAMPLE_V12_PATHS,
        "plugin example v12",
    ),
];
const SEED_FILES: &[(&str, &[u8])] = &[
    (
        "plugins/Math formulas.md",
        include_bytes!("../../docs/user-guide/plugins/Math formulas.md"),
    ),
    (
        "plugins/Templates.md",
        include_bytes!("../../docs/user-guide/plugins/Templates.md"),
    ),
    (
        "plugins/Import and export.md",
        include_bytes!("../../docs/user-guide/plugins/Import and export.md"),
    ),
    (
        "plugins/Proofreading.md",
        include_bytes!("../../docs/user-guide/plugins/Proofreading.md"),
    ),
    (
        "plugins/AI assistant.md",
        include_bytes!("../../docs/user-guide/plugins/AI assistant.md"),
    ),
    (
        "plugins/Text sorter.md",
        include_bytes!("../../docs/user-guide/plugins/Text sorter.md"),
    ),
    (
        "plugins/Sync.md",
        include_bytes!("../../docs/user-guide/plugins/Sync.md"),
    ),
    (
        "plugins/Linter.md",
        include_bytes!("../../docs/user-guide/plugins/Linter.md"),
    ),
    (
        "plugins/Build and compiler.md",
        include_bytes!("../../docs/user-guide/plugins/Build and compiler.md"),
    ),
    (
        "plugins/Ghostty terminal.md",
        include_bytes!("../../docs/user-guide/plugins/Ghostty terminal.md"),
    ),
    (
        "plugins/Speech.md",
        include_bytes!("../../docs/user-guide/plugins/Speech.md"),
    ),
    (
        "plugins/Credential store.md",
        include_bytes!("../../docs/user-guide/plugins/Credential store.md"),
    ),
    (
        "plugins/Text styling.md",
        include_bytes!("../../docs/user-guide/plugins/Text styling.md"),
    ),
    (
        "plugins/Note comments.md",
        include_bytes!("../../docs/user-guide/plugins/Note comments.md"),
    ),
    (
        "plugins/Presentation.md",
        include_bytes!("../../docs/user-guide/plugins/Presentation.md"),
    ),
    (
        "plugins/Time tracking.md",
        include_bytes!("../../docs/user-guide/plugins/Time tracking.md"),
    ),
    (
        "plugins/Code intelligence.md",
        include_bytes!("../../docs/user-guide/plugins/Code intelligence.md"),
    ),
    (
        ".denote.md",
        include_bytes!("../../docs/user-guide/Welcome.md"),
    ),
    (
        "Welcome.md",
        include_bytes!("../../docs/user-guide/Welcome.md"),
    ),
    (
        "docs/Getting started.md",
        include_bytes!("../../docs/user-guide/docs/Getting started.md"),
    ),
    (
        "docs/Feature reference.md",
        include_bytes!("../../docs/user-guide/docs/Feature reference.md"),
    ),
    (
        "docs/Writing and formatting.md",
        include_bytes!("../../docs/user-guide/docs/Writing and formatting.md"),
    ),
    (
        "docs/Search and replace.md",
        include_bytes!("../../docs/user-guide/docs/Search and replace.md"),
    ),
    (
        "docs/Files, tabs, and vaults.md",
        include_bytes!("../../docs/user-guide/docs/Files, tabs, and vaults.md"),
    ),
    (
        "docs/History, trash, and recovery.md",
        include_bytes!("../../docs/user-guide/docs/History, trash, and recovery.md"),
    ),
    (
        "docs/Vault encryption.md",
        include_bytes!("../../docs/user-guide/docs/Vault encryption.md"),
    ),
    (
        "docs/App lock.md",
        include_bytes!("../../docs/user-guide/docs/App lock.md"),
    ),
    (
        "docs/Data, backups, and removal.md",
        include_bytes!("../../docs/user-guide/docs/Data, backups, and removal.md"),
    ),
    (
        "docs/Troubleshooting.md",
        include_bytes!("../../docs/user-guide/docs/Troubleshooting.md"),
    ),
    (
        "docs/Editor display.md",
        include_bytes!("../../docs/user-guide/docs/Editor display.md"),
    ),
    (
        "docs/Keyboard shortcuts.md",
        include_bytes!("../../docs/user-guide/docs/Keyboard shortcuts.md"),
    ),
    (
        "docs/Optional plugins.md",
        include_bytes!("../../docs/user-guide/docs/Optional plugins.md"),
    ),
    (
        "docs/Sync.md",
        include_bytes!("../../docs/user-guide/docs/Sync.md"),
    ),
    (
        "assets/orbit.svg",
        include_bytes!("../../docs/user-guide/assets/orbit.svg"),
    ),
    (
        "examples/Mermaid diagram.md",
        include_bytes!("../../docs/user-guide/examples/Mermaid diagram.md"),
    ),
    (
        "examples/Hello document.pdf",
        include_bytes!("../../docs/user-guide/examples/Hello document.pdf"),
    ),
    (
        "examples/Sample data.json",
        include_bytes!("../../docs/user-guide/examples/Sample data.json"),
    ),
    (
        "examples/Sample data.yaml",
        include_bytes!("../../docs/user-guide/examples/Sample data.yaml"),
    ),
    (
        PLUGIN_EXAMPLE_V1_PATH,
        include_bytes!("../../docs/user-guide/plugins/Kanban board.kanban.md"),
    ),
    (
        "plugins/README.md",
        include_bytes!("../../docs/user-guide/plugins/README.md"),
    ),
    (
        "plugins/Calendar daily note.md",
        include_bytes!("../../docs/user-guide/plugins/Calendar daily note.md"),
    ),
    (
        "plugins/Calendar dated note.md",
        include_bytes!("../../docs/user-guide/plugins/Calendar dated note.md"),
    ),
    (
        "plugins/Emoji practice.md",
        include_bytes!("../../docs/user-guide/plugins/Emoji practice.md"),
    ),
    (
        "plugins/Git workflow.md",
        include_bytes!("../../docs/user-guide/plugins/Git workflow.md"),
    ),
    (
        "plugins/Structured data.json",
        include_bytes!("../../docs/user-guide/plugins/Structured data.json"),
    ),
    (
        "plugins/Structured data.yaml",
        include_bytes!("../../docs/user-guide/plugins/Structured data.yaml"),
    ),
    (
        "plugins/Mermaid flow.md",
        include_bytes!("../../docs/user-guide/plugins/Mermaid flow.md"),
    ),
    (
        "plugins/Note graph.md",
        include_bytes!("../../docs/user-guide/plugins/Note graph.md"),
    ),
    (
        "plugins/Graph sketch.md",
        include_bytes!("../../docs/user-guide/plugins/Graph sketch.md"),
    ),
    (
        "plugins/Graph supplies.md",
        include_bytes!("../../docs/user-guide/plugins/Graph supplies.md"),
    ),
    (
        "plugins/Advanced tasks.md",
        include_bytes!("../../docs/user-guide/plugins/Advanced tasks.md"),
    ),
    (
        "plugins/Reminders.md",
        include_bytes!("../../docs/user-guide/plugins/Reminders.md"),
    ),
    (
        "code/README.md",
        include_bytes!("../../docs/user-guide/code/README.md"),
    ),
    (
        "code/hello.js",
        include_bytes!("../../docs/user-guide/code/hello.js"),
    ),
    (
        "code/hello.jsx",
        include_bytes!("../../docs/user-guide/code/hello.jsx"),
    ),
    (
        "code/hello.ts",
        include_bytes!("../../docs/user-guide/code/hello.ts"),
    ),
    (
        "code/hello.tsx",
        include_bytes!("../../docs/user-guide/code/hello.tsx"),
    ),
    (
        "code/Hello.java",
        include_bytes!("../../docs/user-guide/code/Hello.java"),
    ),
    (
        "code/hello.jsp",
        include_bytes!("../../docs/user-guide/code/hello.jsp"),
    ),
    (
        "code/hello.go",
        include_bytes!("../../docs/user-guide/code/hello.go"),
    ),
    (
        "code/go.mod",
        include_bytes!("../../docs/user-guide/code/go.mod"),
    ),
    (
        "code/hello.rs",
        include_bytes!("../../docs/user-guide/code/hello.rs"),
    ),
    (
        "code/hello.py",
        include_bytes!("../../docs/user-guide/code/hello.py"),
    ),
    (
        "code/BUILD.bazel",
        include_bytes!("../../docs/user-guide/code/BUILD.bazel"),
    ),
    (
        "code/hello.c",
        include_bytes!("../../docs/user-guide/code/hello.c"),
    ),
    (
        "code/hello.cpp",
        include_bytes!("../../docs/user-guide/code/hello.cpp"),
    ),
    (
        "code/Hello.cs",
        include_bytes!("../../docs/user-guide/code/Hello.cs"),
    ),
    (
        "code/hello.kt",
        include_bytes!("../../docs/user-guide/code/hello.kt"),
    ),
    (
        "code/hello.swift",
        include_bytes!("../../docs/user-guide/code/hello.swift"),
    ),
    (
        "code/hello.rb",
        include_bytes!("../../docs/user-guide/code/hello.rb"),
    ),
    (
        "code/Gemfile",
        include_bytes!("../../docs/user-guide/code/Gemfile"),
    ),
    (
        "code/hello.php",
        include_bytes!("../../docs/user-guide/code/hello.php"),
    ),
    (
        "code/hello.dart",
        include_bytes!("../../docs/user-guide/code/hello.dart"),
    ),
    (
        "code/hello.lua",
        include_bytes!("../../docs/user-guide/code/hello.lua"),
    ),
    (
        "code/hello.r",
        include_bytes!("../../docs/user-guide/code/hello.r"),
    ),
    (
        "code/hello.scala",
        include_bytes!("../../docs/user-guide/code/hello.scala"),
    ),
    (
        "code/hello.ex",
        include_bytes!("../../docs/user-guide/code/hello.ex"),
    ),
    (
        "code/hello.tf",
        include_bytes!("../../docs/user-guide/code/hello.tf"),
    ),
    (
        "code/_helpers.tpl",
        include_bytes!("../../docs/user-guide/code/_helpers.tpl"),
    ),
    (
        "code/hello.json",
        include_bytes!("../../docs/user-guide/code/hello.json"),
    ),
    (
        "code/Pipfile.lock",
        include_bytes!("../../docs/user-guide/code/Pipfile.lock"),
    ),
    (
        "code/hello.xml",
        include_bytes!("../../docs/user-guide/code/hello.xml"),
    ),
    (
        "code/hello.html",
        include_bytes!("../../docs/user-guide/code/hello.html"),
    ),
    (
        "code/hello.css",
        include_bytes!("../../docs/user-guide/code/hello.css"),
    ),
    (
        "code/hello.scss",
        include_bytes!("../../docs/user-guide/code/hello.scss"),
    ),
    (
        "code/hello.less",
        include_bytes!("../../docs/user-guide/code/hello.less"),
    ),
    (
        "code/hello.md",
        include_bytes!("../../docs/user-guide/code/hello.md"),
    ),
    (
        "code/hello.sh",
        include_bytes!("../../docs/user-guide/code/hello.sh"),
    ),
    (
        "code/Procfile",
        include_bytes!("../../docs/user-guide/code/Procfile"),
    ),
    (
        "code/.env.example",
        include_bytes!("../../docs/user-guide/code/.env.example"),
    ),
    (
        "code/hello.ps1",
        include_bytes!("../../docs/user-guide/code/hello.ps1"),
    ),
    (
        "code/hello.yaml",
        include_bytes!("../../docs/user-guide/code/hello.yaml"),
    ),
    (
        "code/hello.toml",
        include_bytes!("../../docs/user-guide/code/hello.toml"),
    ),
    (
        "code/Cargo.lock",
        include_bytes!("../../docs/user-guide/code/Cargo.lock"),
    ),
    (
        "code/hello.sql",
        include_bytes!("../../docs/user-guide/code/hello.sql"),
    ),
    (
        "code/hello.psql",
        include_bytes!("../../docs/user-guide/code/hello.psql"),
    ),
    (
        "code/hello.mysql",
        include_bytes!("../../docs/user-guide/code/hello.mysql"),
    ),
    (
        "code/hello.mariadb.sql",
        include_bytes!("../../docs/user-guide/code/hello.mariadb.sql"),
    ),
    (
        "code/hello.mssql.sql",
        include_bytes!("../../docs/user-guide/code/hello.mssql.sql"),
    ),
    (
        "code/hello.pls",
        include_bytes!("../../docs/user-guide/code/hello.pls"),
    ),
    (
        "code/hello.sqlite.sql",
        include_bytes!("../../docs/user-guide/code/hello.sqlite.sql"),
    ),
    (
        "code/hello.cql",
        include_bytes!("../../docs/user-guide/code/hello.cql"),
    ),
    (
        "code/hello.tex",
        include_bytes!("../../docs/user-guide/code/hello.tex"),
    ),
    (
        "code/hello.j2",
        include_bytes!("../../docs/user-guide/code/hello.j2"),
    ),
    (
        "code/hello.vue",
        include_bytes!("../../docs/user-guide/code/hello.vue"),
    ),
    (
        "code/hello.component.html",
        include_bytes!("../../docs/user-guide/code/hello.component.html"),
    ),
    (
        "code/hello.hs",
        include_bytes!("../../docs/user-guide/code/hello.hs"),
    ),
    (
        "code/hello.clj",
        include_bytes!("../../docs/user-guide/code/hello.clj"),
    ),
    (
        "code/hello.lisp",
        include_bytes!("../../docs/user-guide/code/hello.lisp"),
    ),
    (
        "code/hello.cljs",
        include_bytes!("../../docs/user-guide/code/hello.cljs"),
    ),
    (
        "code/hello.erl",
        include_bytes!("../../docs/user-guide/code/hello.erl"),
    ),
    (
        "code/hello.ml",
        include_bytes!("../../docs/user-guide/code/hello.ml"),
    ),
    (
        "code/hello.fs",
        include_bytes!("../../docs/user-guide/code/hello.fs"),
    ),
    (
        "code/hello.f90",
        include_bytes!("../../docs/user-guide/code/hello.f90"),
    ),
    (
        "code/hello.jl",
        include_bytes!("../../docs/user-guide/code/hello.jl"),
    ),
    (
        "code/hello.pl",
        include_bytes!("../../docs/user-guide/code/hello.pl"),
    ),
    (
        "code/hello.pas",
        include_bytes!("../../docs/user-guide/code/hello.pas"),
    ),
    (
        "code/hello.vb",
        include_bytes!("../../docs/user-guide/code/hello.vb"),
    ),
    (
        "code/hello.cob",
        include_bytes!("../../docs/user-guide/code/hello.cob"),
    ),
    (
        "code/hello.pp",
        include_bytes!("../../docs/user-guide/code/hello.pp"),
    ),
    (
        "code/Dockerfile",
        include_bytes!("../../docs/user-guide/code/Dockerfile"),
    ),
    (
        "code/CMakeLists.txt",
        include_bytes!("../../docs/user-guide/code/CMakeLists.txt"),
    ),
    (
        "code/Makefile",
        include_bytes!("../../docs/user-guide/code/Makefile"),
    ),
    (
        "code/Jenkinsfile",
        include_bytes!("../../docs/user-guide/code/Jenkinsfile"),
    ),
    (
        "code/.editorconfig",
        include_bytes!("../../docs/user-guide/code/.editorconfig"),
    ),
    (
        "code/hello.proto",
        include_bytes!("../../docs/user-guide/code/hello.proto"),
    ),
    (
        "code/hello.sln",
        include_bytes!("../../docs/user-guide/code/hello.sln"),
    ),
    (
        "code/meson.build",
        include_bytes!("../../docs/user-guide/code/meson.build"),
    ),
];
const TEST_FILES: &[(&str, &[u8])] = &[
    (
        "test/日本語 ノート.md",
        include_bytes!("../resources/default-vault/test/日本語 ノート.md"),
    ),
    (
        "test/Русская заметка.md",
        include_bytes!("../resources/default-vault/test/Русская заметка.md"),
    ),
    (
        "test/emoji 🚀 spaces & symbols.md",
        include_bytes!("../resources/default-vault/test/emoji 🚀 spaces & symbols.md"),
    ),
    (
        "test/brackets (draft) [v1].md",
        include_bytes!("../resources/default-vault/test/brackets (draft) [v1].md"),
    ),
    (
        "test/入れ子 папка/混合言語 файл.md",
        include_bytes!("../resources/default-vault/test/入れ子 папка/混合言語 файл.md"),
    ),
    (
        "test/sample 日本語.ts",
        include_bytes!("../resources/default-vault/test/sample 日本語.ts"),
    ),
    (
        "test/links edge cases.md",
        include_bytes!("../resources/default-vault/test/links edge cases.md"),
    ),
];

pub fn ensure(app_data_dir: &Path) -> AppResult<PathBuf> {
    let target = app_data_dir.join(DEFAULT_VAULT_NAME);
    if let Some(existing) = existing_default_vault(&target)? {
        if let Err(error) = add_missing_examples_once(&existing, None) {
            eprintln!("Unable to add default-vault examples: {error}");
        }
        if let Err(error) = add_missing_plugin_examples_once(&existing, None) {
            eprintln!("Unable to add default-vault plugin examples: {error}");
        }
        if let Err(error) = add_test_fixtures_once(&existing) {
            eprintln!("Unable to add default-vault test fixtures: {error}");
        }
        return Ok(existing);
    }

    let staging = app_data_dir.join(format!(".denote-welcome-{}", Uuid::new_v4()));
    fs::create_dir(&staging)?;
    if let Err(error) = write_seed_files(&staging) {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }
    if let Err(error) = fs::rename(&staging, &target) {
        let _ = fs::remove_dir_all(&staging);
        if existing_default_vault(&target)?.is_none() {
            return Err(error.into());
        }
    }
    write_example_fixture_marker(&target, None)?;
    write_plugin_example_fixture_markers(&target, None)?;
    write_test_fixture_marker(&target)?;
    Ok(fs::canonicalize(target)?)
}

fn existing_default_vault(path: &Path) -> AppResult<Option<PathBuf>> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata_is_link(&metadata) => Err(AppError::State(format!(
            "Default vault path cannot be a symbolic link: {}",
            path.display()
        ))),
        Ok(metadata) if metadata.is_dir() => Ok(Some(fs::canonicalize(path)?)),
        Ok(_) => Err(AppError::State(format!(
            "Default vault path is not a folder: {}",
            path.display()
        ))),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

fn metadata_is_link(metadata: &fs::Metadata) -> bool {
    if metadata.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        return metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0;
    }
    #[cfg(not(windows))]
    false
}

pub fn name() -> &'static str {
    DEFAULT_VAULT_NAME
}

fn write_seed_files(root: &Path) -> AppResult<()> {
    for (relative_path, content) in SEED_FILES.iter().chain(TEST_FILES) {
        let path = root.join(relative_path);
        let parent = path
            .parent()
            .ok_or_else(|| AppError::State(format!("Invalid seed path: {relative_path}")))?;
        fs::create_dir_all(parent)?;
        fs::write(path, content)?;
    }
    Ok(())
}

pub(crate) fn add_missing_examples_after_unlock(
    db_path: &Path,
    root: &Path,
    vault_key: &[u8; 32],
) -> AppResult<()> {
    let app_data_dir = db_path.parent().ok_or_else(|| {
        AppError::State("Default vault database has no parent folder".to_string())
    })?;
    let default_vault = app_data_dir.join(DEFAULT_VAULT_NAME);
    let Some(default_vault) = existing_default_vault(&default_vault)? else {
        return Ok(());
    };
    if fs::canonicalize(root)? != default_vault {
        return Ok(());
    }
    add_missing_examples_once(&default_vault, Some(vault_key))
}

pub(crate) fn add_missing_plugin_examples_after_unlock(
    db_path: &Path,
    root: &Path,
    vault_key: &[u8; 32],
) -> AppResult<()> {
    let app_data_dir = db_path.parent().ok_or_else(|| {
        AppError::State("Default vault database has no parent folder".to_string())
    })?;
    let default_vault = app_data_dir.join(DEFAULT_VAULT_NAME);
    let Some(default_vault) = existing_default_vault(&default_vault)? else {
        return Ok(());
    };
    if fs::canonicalize(root)? != default_vault {
        return Ok(());
    }
    add_missing_plugin_examples_once(&default_vault, Some(vault_key))
}

fn add_missing_examples_once(root: &Path, vault_key: Option<&[u8; 32]>) -> AppResult<()> {
    add_missing_seed_collection_once(
        root,
        vault_key,
        EXAMPLE_FIXTURE_MARKER,
        |path| path.starts_with("examples/") || path.starts_with("code/"),
        "example",
    )
}

fn add_missing_plugin_examples_once(root: &Path, vault_key: Option<&[u8; 32]>) -> AppResult<()> {
    for (marker, paths, label) in PLUGIN_EXAMPLE_SETS {
        add_missing_seed_collection_once(
            root,
            vault_key,
            marker,
            |path| paths.contains(&path),
            label,
        )?;
    }
    Ok(())
}

fn add_missing_seed_collection_once(
    root: &Path,
    vault_key: Option<&[u8; 32]>,
    marker_path: &str,
    matches_path: impl Fn(&str) -> bool,
    label: &str,
) -> AppResult<()> {
    let metadata = root.join(".denote");
    ensure_real_directory(&metadata, "Default vault metadata folder")?;
    let fixtures = metadata.join("fixtures");
    ensure_real_directory(&fixtures, "Default vault fixture folder")?;
    let marker = root.join(marker_path);
    match fs::symlink_metadata(&marker) {
        Ok(metadata) if metadata_is_link(&metadata) => {
            return Err(AppError::State(format!(
                "Default vault {label} marker cannot be a symbolic link: {}",
                marker.display()
            )));
        }
        Ok(metadata) if metadata.is_file() => return Ok(()),
        Ok(_) => {
            return Err(AppError::State(format!(
                "Default vault {label} marker is not a regular file: {}",
                marker.display()
            )));
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    let encryption_manifest = metadata.join("encryption.json");
    let encrypted = match fs::symlink_metadata(&encryption_manifest) {
        Ok(metadata) if metadata_is_link(&metadata) || !metadata.is_file() => {
            return Err(AppError::State(format!(
                "Default vault encryption manifest is not a regular file: {}",
                encryption_manifest.display()
            )));
        }
        Ok(_) => true,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        Err(error) => return Err(error.into()),
    };
    if encrypted && vault_key.is_none() {
        return Ok(());
    }
    for (relative_path, content) in SEED_FILES.iter().filter(|(path, _)| matches_path(path)) {
        let path = root.join(relative_path);
        let parent = path
            .parent()
            .ok_or_else(|| AppError::State(format!("Invalid seed path: {relative_path}")))?;
        ensure_real_directory(parent, &format!("Default vault {label} folder"))?;
        match fs::symlink_metadata(&path) {
            Ok(metadata) if metadata_is_link(&metadata) || !metadata.is_file() => {
                return Err(AppError::State(format!(
                    "Default vault {label} is not a regular file: {}",
                    path.display()
                )));
            }
            Ok(_) => continue,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
        let stored = if encrypted {
            crate::crypto::encrypt_file_content(vault_key.ok_or(AppError::Locked)?, content)?
        } else {
            content.to_vec()
        };
        write_new_file(&path, &stored)?;
    }
    write_seed_collection_marker(root, vault_key, marker_path, label)
}

fn write_new_file(path: &Path, content: &[u8]) -> AppResult<()> {
    let mut file = OpenOptions::new().write(true).create_new(true).open(path)?;
    let result = (|| -> AppResult<()> {
        file.write_all(content)?;
        file.sync_all()?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(path);
    }
    result
}

fn write_example_fixture_marker(root: &Path, vault_key: Option<&[u8; 32]>) -> AppResult<()> {
    write_seed_collection_marker(root, vault_key, EXAMPLE_FIXTURE_MARKER, "example")
}

fn write_plugin_example_fixture_markers(
    root: &Path,
    vault_key: Option<&[u8; 32]>,
) -> AppResult<()> {
    for (marker, _, label) in PLUGIN_EXAMPLE_SETS {
        write_seed_collection_marker(root, vault_key, marker, label)?;
    }
    Ok(())
}

fn write_seed_collection_marker(
    root: &Path,
    vault_key: Option<&[u8; 32]>,
    marker_path: &str,
    label: &str,
) -> AppResult<()> {
    let encrypted = root.join(".denote/encryption.json").exists();
    let content = if encrypted {
        crate::crypto::encrypt_file_content(vault_key.ok_or(AppError::Locked)?, b"applied\n")?
    } else {
        b"applied\n".to_vec()
    };
    write_fixture_marker(
        root,
        marker_path,
        &content,
        &format!("Default vault {label} marker"),
    )
}

fn add_test_fixtures_once(root: &Path) -> AppResult<()> {
    let marker = root.join(TEST_FIXTURE_MARKER);
    match fs::symlink_metadata(&marker) {
        Ok(metadata) if metadata_is_link(&metadata) => {
            return Err(AppError::State(format!(
                "Default vault fixture marker cannot be a symbolic link: {}",
                marker.display()
            )));
        }
        Ok(metadata) if metadata.is_file() => return Ok(()),
        Ok(_) => {
            return Err(AppError::State(format!(
                "Default vault fixture marker is not a regular file: {}",
                marker.display()
            )));
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    if root.join(".denote/encryption.json").exists() {
        return Ok(());
    }
    let target = root.join("test");
    if fs::symlink_metadata(&target).is_ok() {
        write_test_fixture_marker(root)?;
        return Ok(());
    }
    let parent = root
        .parent()
        .ok_or_else(|| AppError::State("Default vault has no parent folder".to_string()))?;
    let staging = parent.join(format!(".denote-test-fixtures-{}", Uuid::new_v4()));
    if let Err(error) = (|| -> AppResult<()> {
        fs::create_dir(&staging)?;
        for (relative_path, content) in TEST_FILES {
            let relative_path = relative_path
                .strip_prefix("test/")
                .ok_or_else(|| AppError::State("Invalid test fixture path".to_string()))?;
            let path = staging.join("test").join(relative_path);
            let parent = path
                .parent()
                .ok_or_else(|| AppError::State("Invalid test fixture parent".to_string()))?;
            fs::create_dir_all(parent)?;
            fs::write(path, content)?;
        }
        fs::rename(staging.join("test"), &target)?;
        write_test_fixture_marker(root)
    })() {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }
    let _ = fs::remove_dir(&staging);
    Ok(())
}

fn write_test_fixture_marker(root: &Path) -> AppResult<()> {
    write_fixture_marker(
        root,
        TEST_FIXTURE_MARKER,
        b"applied\n",
        "Default vault fixture marker",
    )
}

fn write_fixture_marker(
    root: &Path,
    relative_path: &str,
    content: &[u8],
    label: &str,
) -> AppResult<()> {
    let marker = root.join(relative_path);
    let metadata = root.join(".denote");
    ensure_real_directory(&metadata, "Default vault metadata folder")?;
    let fixtures = metadata.join("fixtures");
    ensure_real_directory(&fixtures, "Default vault fixture folder")?;

    match OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&marker)
    {
        Ok(mut file) => {
            file.write_all(content)?;
            file.sync_all()?;
            Ok(())
        }
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            let marker_metadata = fs::symlink_metadata(&marker)?;
            if metadata_is_link(&marker_metadata) || !marker_metadata.is_file() {
                return Err(AppError::State(format!(
                    "{label} is not a regular file: {}",
                    marker.display()
                )));
            }
            Ok(())
        }
        Err(error) => Err(error.into()),
    }
}

fn ensure_real_directory(path: &Path, label: &str) -> AppResult<()> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata_is_link(&metadata) => Err(AppError::State(format!(
            "{label} cannot be a symbolic link: {}",
            path.display()
        ))),
        Ok(metadata) if metadata.is_dir() => Ok(()),
        Ok(_) => Err(AppError::State(format!(
            "{label} is not a folder: {}",
            path.display()
        ))),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => match fs::create_dir(path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                ensure_real_directory(path, label)
            }
            Err(error) => Err(error.into()),
        },
        Err(error) => Err(error.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;
    use tempfile::tempdir;

    #[test]
    fn creates_the_guide_once_without_overwriting_edits() {
        let directory = tempdir().expect("temp directory");

        let vault = ensure(directory.path()).expect("default vault");
        let welcome = vault.join("Welcome.md");
        let vault_welcome = vault.join(".denote.md");
        for (relative_path, content) in SEED_FILES.iter().chain(TEST_FILES) {
            assert_eq!(
                fs::read(vault.join(relative_path)).expect("seeded file"),
                *content
            );
        }
        let initial = fs::read_to_string(&welcome).expect("welcome");
        assert_eq!(
            fs::read_to_string(&vault_welcome).expect("vault welcome"),
            initial
        );
        assert!(initial.contains(">![info]"));
        assert!(initial.contains("```typescript"));
        assert!(vault.join("docs/Keyboard shortcuts.md").is_file());
        assert!(vault.join("assets/orbit.svg").is_file());
        assert!(vault.join("examples/Mermaid diagram.md").is_file());
        assert!(vault.join("examples/Hello document.pdf").is_file());
        assert!(vault.join("examples/Sample data.json").is_file());
        assert!(vault.join("examples/Sample data.yaml").is_file());
        assert!(vault.join("plugins/Kanban board.kanban.md").is_file());
        assert!(vault.join("plugins/Reminders.md").is_file());
        assert!(vault.join("code/Dockerfile").is_file());
        assert!(vault.join("code/hello.pp").is_file());
        assert!(vault.join("test/日本語 ノート.md").is_file());
        assert!(vault.join(PLUGIN_EXAMPLE_FIXTURE_MARKER).is_file());
        assert!(vault.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER).is_file());
        assert!(vault.join(PLUGIN_EXAMPLE_V3_FIXTURE_MARKER).is_file());
        assert_eq!(
            fs::read(vault.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER)).expect("plugin v2 marker"),
            b"applied\n"
        );
        assert!(!vault.join(".git").exists());
        assert!(!vault.join("plugins/.git").exists());

        fs::write(&welcome, "My edited welcome").expect("edit welcome");
        let diagram = vault.join("examples/Mermaid diagram.md");
        fs::write(&diagram, "My edited diagram example").expect("edit diagram");
        assert_eq!(ensure(directory.path()).expect("existing vault"), vault);
        assert_eq!(
            fs::read_to_string(welcome).expect("edited welcome"),
            "My edited welcome"
        );
        assert_eq!(
            fs::read_to_string(diagram).expect("edited diagram"),
            "My edited diagram example"
        );
        fs::remove_dir_all(vault.join("test")).expect("remove test fixtures");
        assert_eq!(ensure(directory.path()).expect("existing vault"), vault);
        assert!(!vault.join("test").exists());
    }

    #[test]
    fn canonical_source_inventory_matches_seed_files() {
        let source_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("repository root")
            .join("docs/user-guide");
        let mut source_files = BTreeSet::new();
        collect_files(&source_root, &source_root, &mut source_files);
        let seeded_files = SEED_FILES
            .iter()
            .map(|(path, _)| path.to_string())
            .filter(|path| *path != ".denote.md")
            .collect::<BTreeSet<_>>();

        assert_eq!(seeded_files, source_files);
    }

    #[test]
    fn plugin_v8_preserves_previous_markers_and_never_restores_deleted_examples() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        fs::create_dir_all(root.join(".denote/fixtures")).unwrap();
        fs::create_dir(root.join("plugins")).unwrap();
        let older = [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V5_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V6_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V7_FIXTURE_MARKER,
        ];
        for marker in older {
            fs::write(root.join(marker), b"Retained earlier marker\n").unwrap();
        }
        fs::write(root.join("plugins/Linter.md"), b"Retained custom example\n").unwrap();
        add_missing_plugin_examples_once(root, None).unwrap();
        assert_eq!(
            fs::read(root.join("plugins/Linter.md")).unwrap(),
            b"Retained custom example\n"
        );
        assert!(root.join("plugins/Build and compiler.md").is_file());
        assert!(root.join("plugins/Ghostty terminal.md").is_file());
        fs::remove_file(root.join("plugins/Build and compiler.md")).unwrap();
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(!root.join("plugins/Build and compiler.md").exists());
        for marker in older {
            assert_eq!(
                fs::read(root.join(marker)).unwrap(),
                b"Retained earlier marker\n"
            );
        }
    }

    #[test]
    fn plugin_v8_defers_while_locked_and_adds_only_ciphertext_after_unlock() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        fs::create_dir_all(root.join(".denote/fixtures")).unwrap();
        let (mut manifest, vault_key, _) =
            crate::crypto::create_manifest("Synthetic tooling example passphrase").unwrap();
        manifest.phase = crate::crypto::EncryptionPhase::Encrypted;
        crate::crypto::save_manifest(root, &manifest).unwrap();
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(!root.join(PLUGIN_EXAMPLE_V8_FIXTURE_MARKER).exists());
        assert!(!root.join("plugins/Linter.md").exists());
        let key = vault_key.copy_bytes();
        add_missing_plugin_examples_once(root, Some(&key)).unwrap();
        for path in PLUGIN_EXAMPLE_V8_PATHS {
            let bytes = fs::read(root.join(path)).unwrap();
            let (_, expected) = SEED_FILES
                .iter()
                .find(|(candidate, _)| candidate == path)
                .unwrap();
            assert_ne!(bytes.as_slice(), *expected);
            assert_eq!(
                crate::crypto::decrypt_file_content(&key, &bytes).unwrap(),
                *expected
            );
        }
        let marker = fs::read(root.join(PLUGIN_EXAMPLE_V8_FIXTURE_MARKER)).unwrap();
        assert_eq!(
            crate::crypto::decrypt_file_content(&key, &marker).unwrap(),
            b"applied\n"
        );
    }

    #[test]
    fn plugin_v9_preserves_previous_markers_and_never_restores_a_deleted_example() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        fs::create_dir_all(root.join(".denote/fixtures")).unwrap();
        fs::create_dir(root.join("plugins")).unwrap();
        let older = [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V5_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V6_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V7_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V8_FIXTURE_MARKER,
        ];
        for marker in older {
            fs::write(root.join(marker), b"Retained earlier marker\n").unwrap();
        }
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(root.join("plugins/Sync.md").is_file());
        assert!(!root.join("plugins/Linter.md").exists());
        fs::remove_file(root.join("plugins/Sync.md")).unwrap();
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(!root.join("plugins/Sync.md").exists());
        for marker in older {
            assert_eq!(
                fs::read(root.join(marker)).unwrap(),
                b"Retained earlier marker\n"
            );
        }
    }

    #[test]
    fn plugin_v9_defers_while_locked_and_adds_only_ciphertext_after_unlock() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        fs::create_dir_all(root.join(".denote/fixtures")).unwrap();
        let (mut manifest, vault_key, _) =
            crate::crypto::create_manifest("Synthetic sync example passphrase").unwrap();
        manifest.phase = crate::crypto::EncryptionPhase::Encrypted;
        crate::crypto::save_manifest(root, &manifest).unwrap();
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(!root.join(PLUGIN_EXAMPLE_V9_FIXTURE_MARKER).exists());
        assert!(!root.join("plugins/Sync.md").exists());
        let key = vault_key.copy_bytes();
        add_missing_plugin_examples_once(root, Some(&key)).unwrap();
        let bytes = fs::read(root.join("plugins/Sync.md")).unwrap();
        let (_, expected) = SEED_FILES
            .iter()
            .find(|(candidate, _)| *candidate == "plugins/Sync.md")
            .unwrap();
        assert_ne!(bytes.as_slice(), *expected);
        assert_eq!(
            crate::crypto::decrypt_file_content(&key, &bytes).unwrap(),
            *expected
        );
        let marker = fs::read(root.join(PLUGIN_EXAMPLE_V9_FIXTURE_MARKER)).unwrap();
        assert_eq!(
            crate::crypto::decrypt_file_content(&key, &marker).unwrap(),
            b"applied\n"
        );
    }

    #[test]
    fn plugin_v11_preserves_previous_markers_and_never_restores_a_deleted_example() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        fs::create_dir_all(root.join(".denote/fixtures")).unwrap();
        fs::create_dir(root.join("plugins")).unwrap();
        let older = [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V5_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V6_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V7_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V8_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V9_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V10_FIXTURE_MARKER,
        ];
        for marker in older {
            fs::write(root.join(marker), b"Retained earlier marker\n").unwrap();
        }
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(root.join("plugins/Templates.md").is_file());
        assert!(!root.join("plugins/Math formulas.md").exists());
        fs::remove_file(root.join("plugins/Templates.md")).unwrap();
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(!root.join("plugins/Templates.md").exists());
        for marker in older {
            assert_eq!(
                fs::read(root.join(marker)).unwrap(),
                b"Retained earlier marker\n"
            );
        }
    }

    #[test]
    fn plugin_v11_defers_while_locked_and_adds_only_ciphertext_after_unlock() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        fs::create_dir_all(root.join(".denote/fixtures")).unwrap();
        let (mut manifest, vault_key, _) =
            crate::crypto::create_manifest("Synthetic template example passphrase").unwrap();
        manifest.phase = crate::crypto::EncryptionPhase::Encrypted;
        crate::crypto::save_manifest(root, &manifest).unwrap();
        add_missing_plugin_examples_once(root, None).unwrap();
        assert!(!root.join(PLUGIN_EXAMPLE_V11_FIXTURE_MARKER).exists());
        assert!(!root.join("plugins/Templates.md").exists());
        let key = vault_key.copy_bytes();
        add_missing_plugin_examples_once(root, Some(&key)).unwrap();
        let bytes = fs::read(root.join("plugins/Templates.md")).unwrap();
        let (_, expected) = SEED_FILES
            .iter()
            .find(|(candidate, _)| *candidate == "plugins/Templates.md")
            .unwrap();
        assert_ne!(bytes.as_slice(), *expected);
        assert_eq!(
            crate::crypto::decrypt_file_content(&key, &bytes).unwrap(),
            *expected
        );
        let marker = fs::read(root.join(PLUGIN_EXAMPLE_V11_FIXTURE_MARKER)).unwrap();
        assert_eq!(
            crate::crypto::decrypt_file_content(&key, &marker).unwrap(),
            b"applied\n"
        );
    }

    #[test]
    fn plugin_examples_cover_every_user_facing_catalog_entry() {
        let examples: &[(&str, &[&str])] = &[
            (
                "denote.calendar",
                &[
                    "plugins/Calendar daily note.md",
                    "plugins/Calendar dated note.md",
                ],
            ),
            ("denote.emoji-picker", &["plugins/Emoji practice.md"]),
            ("denote.git", &["plugins/Git workflow.md"]),
            (
                "denote.json-yaml-viewer",
                &[
                    "plugins/Structured data.json",
                    "plugins/Structured data.yaml",
                ],
            ),
            ("denote.kanban", &["plugins/Kanban board.kanban.md"]),
            ("denote.math", &["plugins/Math formulas.md"]),
            ("denote.mermaid", &["plugins/Mermaid flow.md"]),
            (
                "denote.note-graph",
                &[
                    "plugins/Note graph.md",
                    "plugins/Graph sketch.md",
                    "plugins/Graph supplies.md",
                ],
            ),
            ("denote.task-lists", &["plugins/Advanced tasks.md"]),
            ("denote.reminders", &["plugins/Reminders.md"]),
            ("denote.time-tracking", &["plugins/Time tracking.md"]),
            ("denote.text-styling", &["plugins/Text styling.md"]),
            ("denote.note-comments", &["plugins/Note comments.md"]),
            ("denote.presentations", &["plugins/Presentation.md"]),
            ("denote.speech", &["plugins/Speech.md"]),
            ("denote.credential-store", &["plugins/Credential store.md"]),
            ("denote.linter", &["plugins/Linter.md"]),
            ("denote.compiler", &["plugins/Build and compiler.md"]),
            ("denote.terminal", &["plugins/Ghostty terminal.md"]),
            ("denote.sync", &["plugins/Sync.md"]),
            ("denote.templates", &["plugins/Templates.md"]),
            ("denote.import-export", &["plugins/Import and export.md"]),
            ("denote.proofreading", &["plugins/Proofreading.md"]),
            ("denote.ai-assistant", &["plugins/AI assistant.md"]),
            ("denote.text-sorter", &["plugins/Text sorter.md"]),
            (
                "denote.code-intelligence",
                &["plugins/Code intelligence.md"],
            ),
        ];
        let catalog: serde_json::Value =
            serde_json::from_slice(include_bytes!("../../plugins/catalog.json"))
                .expect("plugin catalog");
        let catalog_ids = catalog
            .as_array()
            .expect("catalog entries")
            .iter()
            .map(|entry| entry["manifest"]["id"].as_str().expect("plugin ID"))
            .collect::<BTreeSet<_>>();
        assert!(catalog_ids.contains("denote.reference"));
        assert_eq!(
            catalog_ids
                .into_iter()
                .filter(|id| *id != "denote.reference")
                .collect::<BTreeSet<_>>(),
            examples.iter().map(|(id, _)| *id).collect::<BTreeSet<_>>()
        );
        let expected_paths = examples
            .iter()
            .flat_map(|(_, paths)| paths.iter().copied())
            .chain(["plugins/README.md"])
            .collect::<BTreeSet<_>>();
        let seeded_paths = SEED_FILES
            .iter()
            .map(|(path, _)| *path)
            .filter(|path| path.starts_with("plugins/"))
            .collect::<Vec<_>>();
        assert_eq!(seeded_paths.len(), expected_paths.len());
        assert_eq!(
            seeded_paths.into_iter().collect::<BTreeSet<_>>(),
            expected_paths
        );
        assert_eq!(PLUGIN_EXAMPLE_V3_PATHS, &["plugins/Reminders.md"]);
        assert_eq!(PLUGIN_EXAMPLE_V4_PATHS, &["plugins/Code intelligence.md"]);
        assert_eq!(PLUGIN_EXAMPLE_V5_PATHS, &["plugins/Time tracking.md"]);
        assert_eq!(
            PLUGIN_EXAMPLE_V2_PATHS.len(),
            expected_paths.len()
                - 1
                - PLUGIN_EXAMPLE_V3_PATHS.len()
                - PLUGIN_EXAMPLE_V4_PATHS.len()
                - PLUGIN_EXAMPLE_V5_PATHS.len()
                - PLUGIN_EXAMPLE_V6_PATHS.len()
                - PLUGIN_EXAMPLE_V7_PATHS.len()
                - PLUGIN_EXAMPLE_V8_PATHS.len()
                - PLUGIN_EXAMPLE_V9_PATHS.len()
                - PLUGIN_EXAMPLE_V10_PATHS.len()
                - PLUGIN_EXAMPLE_V11_PATHS.len()
                - PLUGIN_EXAMPLE_V12_PATHS.len()
        );
        assert_eq!(
            PLUGIN_EXAMPLE_V2_PATHS
                .iter()
                .copied()
                .collect::<BTreeSet<_>>(),
            expected_paths
                .into_iter()
                .filter(|path| {
                    *path != PLUGIN_EXAMPLE_V1_PATH
                        && !PLUGIN_EXAMPLE_V3_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V4_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V5_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V6_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V7_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V8_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V9_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V10_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V11_PATHS.contains(path)
                        && !PLUGIN_EXAMPLE_V12_PATHS.contains(path)
                })
                .collect::<BTreeSet<_>>()
        );
    }

    #[test]
    fn adds_test_fixtures_once_to_an_existing_unencrypted_vault() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir(&vault).expect("old default vault");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");

        let resolved = ensure(directory.path()).expect("updated default vault");
        assert!(resolved.join("test/Русская заметка.md").is_file());
        assert!(resolved.join(TEST_FIXTURE_MARKER).is_file());
        assert_eq!(
            fs::read_to_string(resolved.join("Welcome.md")).expect("welcome"),
            "Existing guide"
        );
        assert!(!resolved.join(".denote.md").exists());
    }

    #[test]
    fn adds_missing_examples_once_without_overwriting_existing_files() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join("examples")).expect("examples folder");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        fs::write(
            vault.join("examples/Mermaid diagram.md"),
            "Existing diagram example",
        )
        .expect("existing diagram");
        fs::write(vault.join("personal.txt"), "Keep me").expect("personal file");

        let resolved = ensure(directory.path()).expect("updated default vault");

        assert_eq!(
            fs::read_to_string(resolved.join("examples/Mermaid diagram.md"))
                .expect("preserved diagram"),
            "Existing diagram example"
        );
        assert_eq!(
            fs::read_to_string(resolved.join("personal.txt")).expect("personal file"),
            "Keep me"
        );
        assert!(resolved.join("examples/Hello document.pdf").is_file());
        assert!(resolved.join("examples/Sample data.json").is_file());
        assert!(resolved.join("examples/Sample data.yaml").is_file());
        assert!(resolved.join("plugins/Kanban board.kanban.md").is_file());
        assert!(resolved.join("code/Dockerfile").is_file());
        assert!(resolved.join("code/hello.sln").is_file());
        assert!(resolved.join(EXAMPLE_FIXTURE_MARKER).is_file());

        fs::remove_dir_all(resolved.join("code")).expect("remove migrated code");
        assert_eq!(ensure(directory.path()).expect("existing vault"), resolved);
        assert!(!resolved.join("code").exists());
    }

    #[test]
    fn adds_plugin_examples_once_without_overwriting_existing_files() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join("plugins")).expect("plugins folder");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        fs::write(
            vault.join("plugins/Kanban board.kanban.md"),
            "Existing Kanban board",
        )
        .expect("existing Kanban board");

        let resolved = ensure(directory.path()).expect("updated default vault");

        assert_eq!(
            fs::read_to_string(resolved.join("plugins/Kanban board.kanban.md"))
                .expect("preserved Kanban board"),
            "Existing Kanban board"
        );
        assert!(resolved.join(PLUGIN_EXAMPLE_FIXTURE_MARKER).is_file());
        assert!(resolved.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER).is_file());
        assert!(resolved.join(PLUGIN_EXAMPLE_V3_FIXTURE_MARKER).is_file());

        fs::remove_dir_all(resolved.join("plugins")).expect("remove migrated plugins");
        assert_eq!(ensure(directory.path()).expect("existing vault"), resolved);
        assert!(!resolved.join("plugins").exists());
    }

    #[test]
    fn adds_new_plugin_examples_after_v1_without_overwriting_existing_paths() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixture folder");
        fs::create_dir(vault.join("plugins")).expect("plugins folder");
        fs::create_dir(vault.join("docs")).expect("docs folder");
        let preserved = [
            (TEST_FIXTURE_MARKER, "Original test marker\n"),
            (EXAMPLE_FIXTURE_MARKER, "Original examples marker\n"),
            (
                PLUGIN_EXAMPLE_FIXTURE_MARKER,
                "Original plugins-v1 marker\n",
            ),
            ("Welcome.md", "Edited welcome\n"),
            ("docs/Optional plugins.md", "Edited plugin guide\n"),
            ("plugins/Kanban board.kanban.md", "Edited board\n"),
            ("plugins/Mermaid flow.md", "An existing diagram note\n"),
            ("plugins/Extra practice.md", "Keep this extra note\n"),
        ];
        for (path, content) in preserved {
            fs::write(vault.join(path), content).expect("existing file");
        }

        let resolved = ensure(directory.path()).expect("updated default vault");

        for (path, content) in preserved {
            assert_eq!(
                fs::read(resolved.join(path)).expect(path),
                content.as_bytes()
            );
        }
        for (path, content) in SEED_FILES.iter().filter(|(path, _)| {
            path.starts_with("plugins/") && !preserved.iter().any(|(old, _)| path == old)
        }) {
            assert_eq!(fs::read(resolved.join(path)).expect(path), *content);
        }
        assert_eq!(
            fs::read(resolved.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER)).expect("v2 marker"),
            b"applied\n"
        );
        assert_eq!(
            fs::read(resolved.join(PLUGIN_EXAMPLE_V3_FIXTURE_MARKER)).expect("v3 marker"),
            b"applied\n"
        );
        assert!(!resolved.join(".denote.md").exists());
        assert!(!resolved.join("examples").exists());
        assert!(!resolved.join("code").exists());
        assert!(!resolved.join("test").exists());
        assert!(!resolved.join(".git").exists());
        assert!(!resolved.join("plugins/.git").exists());
    }

    #[test]
    fn plugin_v2_does_not_restore_deleted_v1_examples_or_repeat() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir(&vault).expect("old default vault");
        write_fixture_marker(
            &vault,
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            b"Original plugins-v1 marker\n",
            "test marker",
        )
        .expect("previous migration");

        add_missing_plugin_examples_once(&vault, None).expect("new plugin examples");
        assert!(vault.join("plugins/README.md").is_file());
        assert!(!vault.join("plugins/Kanban board.kanban.md").exists());
        fs::remove_dir_all(vault.join("plugins")).expect("remove migrated plugin examples");

        add_missing_plugin_examples_once(&vault, None).expect("already migrated");
        assert!(!vault.join("plugins").exists());
        assert_eq!(
            fs::read(vault.join(PLUGIN_EXAMPLE_FIXTURE_MARKER)).expect("legacy marker"),
            b"Original plugins-v1 marker\n"
        );
        assert!(vault.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER).is_file());
        assert!(vault.join(PLUGIN_EXAMPLE_V3_FIXTURE_MARKER).is_file());
    }

    #[test]
    fn plugin_v4_preserves_prior_markers_user_content_and_deleted_code_examples() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixtures");
        fs::create_dir(vault.join("plugins")).expect("plugins");
        for marker in [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
        ] {
            fs::write(vault.join(marker), b"Original marker bytes\n").expect("prior marker");
        }
        fs::write(
            vault.join("plugins/Code intelligence.md"),
            b"Edited synthetic guide\n",
        )
        .expect("user guide");
        add_missing_plugin_examples_once(&vault, None).expect("v4 addition");
        assert_eq!(
            fs::read(vault.join("plugins/Code intelligence.md")).expect("guide"),
            b"Edited synthetic guide\n"
        );
        assert!(vault.join(".denote/fixtures/plugins-v4").is_file());
        for marker in [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
        ] {
            assert_eq!(
                fs::read(vault.join(marker)).expect("prior marker"),
                b"Original marker bytes\n"
            );
        }
        assert!(!vault.join("plugins/Reminders.md").exists());
        fs::remove_file(vault.join("plugins/Code intelligence.md"))
            .expect("delete applied example");
        add_missing_plugin_examples_once(&vault, None).expect("repeat");
        assert!(!vault.join("plugins/Code intelligence.md").exists());
    }

    #[test]
    fn plugin_v7_adds_only_sensitive_examples_without_overwriting_or_recreating_applied_samples() {
        let directory = tempdir().unwrap();
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).unwrap();
        fs::create_dir(vault.join("plugins")).unwrap();
        for marker in [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V5_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V6_FIXTURE_MARKER,
        ] {
            fs::write(vault.join(marker), b"Retain this synthetic marker\n").unwrap();
        }
        fs::write(
            vault.join("plugins/Speech.md"),
            b"Edited synthetic speech example\n",
        )
        .unwrap();
        add_missing_plugin_examples_once(&vault, None).unwrap();
        assert_eq!(
            fs::read(vault.join("plugins/Speech.md")).unwrap(),
            b"Edited synthetic speech example\n"
        );
        assert!(vault.join("plugins/Credential store.md").is_file());
        assert!(!vault.join("plugins/Presentation.md").exists());
        fs::remove_file(vault.join("plugins/Credential store.md")).unwrap();
        add_missing_plugin_examples_once(&vault, None).unwrap();
        assert!(!vault.join("plugins/Credential store.md").exists());
        assert_eq!(
            fs::read(vault.join(PLUGIN_EXAMPLE_V6_FIXTURE_MARKER)).unwrap(),
            b"Retain this synthetic marker\n"
        );
    }

    #[test]
    fn plugin_v6_adds_only_authoring_examples_and_preserves_prior_markers_and_user_bytes() {
        let directory = tempdir().expect("synthetic directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixtures");
        fs::create_dir(vault.join("plugins")).expect("plugins");
        for marker in [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V5_FIXTURE_MARKER,
        ] {
            fs::write(vault.join(marker), b"Original synthetic marker\n").expect("marker");
        }
        let existing = vault.join("plugins/Text styling.md");
        fs::write(&existing, b"Edited synthetic style example\n").expect("existing example");
        add_missing_plugin_examples_once(&vault, None).expect("v6 examples");
        assert_eq!(
            fs::read(&existing).unwrap(),
            b"Edited synthetic style example\n"
        );
        for path in PLUGIN_EXAMPLE_V6_PATHS {
            assert!(vault.join(path).is_file());
        }
        assert!(!vault.join("plugins/Time tracking.md").exists());
        assert_eq!(
            fs::read(vault.join(PLUGIN_EXAMPLE_V5_FIXTURE_MARKER)).unwrap(),
            b"Original synthetic marker\n"
        );
        fs::remove_file(vault.join("plugins/Presentation.md")).expect("delete applied example");
        add_missing_plugin_examples_once(&vault, None).expect("already applied");
        assert!(!vault.join("plugins/Presentation.md").exists());
        assert_eq!(
            fs::read(&existing).unwrap(),
            b"Edited synthetic style example\n"
        );
    }

    #[test]
    fn plugin_v5_adds_only_time_tracking_and_preserves_deleted_or_edited_samples() {
        let directory = tempdir().expect("synthetic directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixtures");
        fs::create_dir(vault.join("plugins")).expect("plugins");
        for marker in [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V6_FIXTURE_MARKER,
        ] {
            fs::write(vault.join(marker), b"Original synthetic marker\n").expect("marker");
        }
        add_missing_plugin_examples_once(&vault, None).expect("new example");
        let sample = vault.join("plugins/Time tracking.md");
        assert!(sample.is_file());
        assert!(!vault.join("plugins/Reminders.md").exists());
        fs::write(&sample, b"Edited synthetic time example\n").expect("edit");
        add_missing_plugin_examples_once(&vault, None).expect("repeat");
        assert_eq!(
            fs::read(&sample).expect("sample"),
            b"Edited synthetic time example\n"
        );
        fs::remove_file(&sample).expect("delete");
        add_missing_plugin_examples_once(&vault, None).expect("repeat after deletion");
        assert!(!sample.exists());
        assert_eq!(
            fs::read(vault.join(PLUGIN_EXAMPLE_V4_FIXTURE_MARKER)).expect("prior marker"),
            b"Original synthetic marker\n"
        );
    }

    #[test]
    fn plugin_v3_adds_only_reminders_and_never_restores_it() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixture folder");
        fs::create_dir(vault.join("plugins")).expect("plugins folder");
        write_fixture_marker(
            &vault,
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            b"Original plugins-v1 marker\n",
            "test marker",
        )
        .expect("v1 marker");
        write_fixture_marker(
            &vault,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            b"Original plugins-v2 marker\n",
            "test marker",
        )
        .expect("v2 marker");
        fs::write(vault.join("plugins/README.md"), "Edited index\n").expect("existing index");

        add_missing_plugin_examples_once(&vault, None).expect("v3 plugin example");
        assert!(vault.join("plugins/Reminders.md").is_file());
        assert!(!vault.join("plugins/Advanced tasks.md").exists());
        assert_eq!(
            fs::read(vault.join(PLUGIN_EXAMPLE_FIXTURE_MARKER)).expect("v1 marker"),
            b"Original plugins-v1 marker\n"
        );
        assert_eq!(
            fs::read(vault.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER)).expect("v2 marker"),
            b"Original plugins-v2 marker\n"
        );
        assert!(vault.join(PLUGIN_EXAMPLE_V3_FIXTURE_MARKER).is_file());

        fs::remove_file(vault.join("plugins/Reminders.md")).expect("remove reminder example");
        add_missing_plugin_examples_once(&vault, None).expect("already migrated");
        assert!(!vault.join("plugins/Reminders.md").exists());
    }

    #[test]
    fn retries_an_incomplete_plugin_v2_without_replacing_completed_files() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir(&vault).expect("old default vault");
        write_fixture_marker(
            &vault,
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            b"v1\n",
            "test marker",
        )
        .expect("previous migration");
        let conflicting_path = vault.join("plugins/Mermaid flow.md");
        fs::create_dir_all(&conflicting_path).expect("directory occupying sample path");

        assert!(add_missing_plugin_examples_once(&vault, None).is_err());
        assert!(conflicting_path.is_dir());
        assert!(!vault.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER).exists());
        let existing_note = vault.join("plugins/README.md");
        fs::write(&existing_note, "Edited during recovery\n").expect("edit completed file");
        fs::remove_dir(&conflicting_path).expect("remove empty conflicting directory");

        add_missing_plugin_examples_once(&vault, None).expect("retry incomplete migration");
        assert!(conflicting_path.is_file());
        assert_eq!(
            fs::read(existing_note).expect("preserved completed file"),
            b"Edited during recovery\n"
        );
        assert!(vault.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER).is_file());
    }

    #[test]
    fn defers_test_fixtures_while_the_default_vault_is_encrypted() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote")).expect("metadata folder");
        fs::write(vault.join("Welcome.md"), "Encrypted guide").expect("welcome");
        fs::write(vault.join(".denote/encryption.json"), "{}").expect("manifest");

        let resolved = ensure(directory.path()).expect("encrypted default vault");
        assert!(!resolved.join("test").exists());
        assert!(!resolved.join(TEST_FIXTURE_MARKER).exists());

        fs::remove_file(resolved.join(".denote/encryption.json")).expect("remove manifest");
        let resolved = ensure(directory.path()).expect("decrypted default vault");
        assert!(resolved.join("test/links edge cases.md").is_file());
    }

    #[test]
    fn adds_missing_examples_as_ciphertext_after_unlock() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote")).expect("metadata folder");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        let (mut manifest, vault_key, _) =
            crate::crypto::create_manifest("synthetic example password").expect("manifest");
        manifest.phase = crate::crypto::EncryptionPhase::Encrypted;
        crate::crypto::save_manifest(&vault, &manifest).expect("save manifest");

        let resolved = ensure(directory.path()).expect("locked default vault");
        assert!(!resolved.join("examples").exists());
        assert!(!resolved.join(EXAMPLE_FIXTURE_MARKER).exists());

        let key = vault_key.copy_bytes();
        add_missing_examples_after_unlock(
            &directory.path().join("denote.sqlite3"),
            &resolved,
            &key,
        )
        .expect("add encrypted examples");
        let encrypted =
            fs::read(resolved.join("examples/Mermaid diagram.md")).expect("encrypted example");
        assert_ne!(
            encrypted,
            include_bytes!("../../docs/user-guide/examples/Mermaid diagram.md")
        );
        assert_eq!(
            crate::crypto::decrypt_file_content(&key, &encrypted).expect("decrypt example"),
            include_bytes!("../../docs/user-guide/examples/Mermaid diagram.md")
        );
        assert!(resolved.join("code/hello.js").is_file());
        assert!(resolved.join(EXAMPLE_FIXTURE_MARKER).is_file());
    }

    #[test]
    fn adds_plugin_examples_as_ciphertext_after_unlock() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote")).expect("metadata folder");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        let (mut manifest, vault_key, _) =
            crate::crypto::create_manifest("synthetic plugin password").expect("manifest");
        manifest.phase = crate::crypto::EncryptionPhase::Encrypted;
        crate::crypto::save_manifest(&vault, &manifest).expect("save manifest");

        let resolved = ensure(directory.path()).expect("locked default vault");
        assert!(!resolved.join("plugins").exists());
        assert!(!resolved.join(PLUGIN_EXAMPLE_FIXTURE_MARKER).exists());
        assert!(!resolved.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER).exists());
        assert!(!resolved.join(PLUGIN_EXAMPLE_V3_FIXTURE_MARKER).exists());
        assert!(!resolved.join(PLUGIN_EXAMPLE_V4_FIXTURE_MARKER).exists());
        assert!(!resolved.join(PLUGIN_EXAMPLE_V5_FIXTURE_MARKER).exists());
        assert!(!resolved.join(PLUGIN_EXAMPLE_V6_FIXTURE_MARKER).exists());

        let key = vault_key.copy_bytes();
        add_missing_plugin_examples_after_unlock(
            &directory.path().join("denote.sqlite3"),
            &resolved,
            &key,
        )
        .expect("add encrypted plugin examples");
        for (path, content) in SEED_FILES
            .iter()
            .filter(|(path, _)| path.starts_with("plugins/"))
        {
            let encrypted = fs::read(resolved.join(path)).expect(path);
            assert_ne!(&encrypted, content);
            assert_eq!(
                crate::crypto::decrypt_file_content(&key, &encrypted).expect("decrypt example"),
                *content
            );
        }
        for marker in [
            PLUGIN_EXAMPLE_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V3_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V4_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V5_FIXTURE_MARKER,
            PLUGIN_EXAMPLE_V6_FIXTURE_MARKER,
        ] {
            let encrypted = fs::read(resolved.join(marker)).expect("encrypted marker");
            assert_ne!(encrypted, b"applied\n");
            assert_eq!(
                crate::crypto::decrypt_file_content(&key, &encrypted).expect("decrypt marker"),
                b"applied\n"
            );
        }
    }

    #[test]
    fn defers_plugin_v2_until_unlock_and_preserves_existing_ciphertext() {
        let directory = tempdir().expect("temp directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixture folder");
        fs::create_dir(vault.join("plugins")).expect("plugins folder");
        let (mut manifest, vault_key, _) =
            crate::crypto::create_manifest("synthetic upgrade password").expect("manifest");
        manifest.phase = crate::crypto::EncryptionPhase::Encrypted;
        crate::crypto::save_manifest(&vault, &manifest).expect("save manifest");
        let key = vault_key.copy_bytes();
        let preserved = [
            (TEST_FIXTURE_MARKER, "Original test marker\n"),
            (EXAMPLE_FIXTURE_MARKER, "Original examples marker\n"),
            (
                PLUGIN_EXAMPLE_FIXTURE_MARKER,
                "Original plugins-v1 marker\n",
            ),
            ("Welcome.md", "Edited welcome\n"),
            ("plugins/Kanban board.kanban.md", "Edited board\n"),
            ("plugins/Mermaid flow.md", "Edited diagram\n"),
            ("plugins/Extra practice.md", "Keep this extra note\n"),
        ]
        .map(|(path, content)| {
            let encrypted =
                crate::crypto::encrypt_file_content(&key, content.as_bytes()).expect("encrypt");
            fs::write(vault.join(path), &encrypted).expect("existing ciphertext");
            (path, encrypted)
        });
        let mut before = BTreeSet::new();
        collect_files(&vault, &vault, &mut before);

        let resolved = ensure(directory.path()).expect("locked default vault");
        let mut after = BTreeSet::new();
        collect_files(&resolved, &resolved, &mut after);
        assert_eq!(after, before);
        assert!(!resolved.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER).exists());
        assert!(!resolved.join(PLUGIN_EXAMPLE_V3_FIXTURE_MARKER).exists());

        let db_path = directory.path().join("denote.sqlite3");
        add_missing_plugin_examples_after_unlock(&db_path, &resolved, &key)
            .expect("add encrypted plugin v2 examples");
        for (path, content) in SEED_FILES.iter().filter(|(path, _)| {
            path.starts_with("plugins/") && !preserved.iter().any(|(old, _)| path == old)
        }) {
            let encrypted = fs::read(resolved.join(path)).expect(path);
            assert_ne!(&encrypted, content);
            assert_eq!(
                crate::crypto::decrypt_file_content(&key, &encrypted).expect("decrypt example"),
                *content
            );
        }
        let marker =
            fs::read(resolved.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER)).expect("encrypted v2 marker");
        assert_eq!(
            crate::crypto::decrypt_file_content(&key, &marker).expect("decrypt v2 marker"),
            b"applied\n"
        );
        fs::remove_file(resolved.join("plugins/Emoji practice.md")).expect("remove new example");
        add_missing_plugin_examples_after_unlock(&db_path, &resolved, &key)
            .expect("already migrated after unlock");
        assert!(!resolved.join("plugins/Emoji practice.md").exists());
        assert_eq!(
            fs::read(resolved.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER)).expect("same v2 marker"),
            marker
        );
        for (path, encrypted) in preserved {
            assert_eq!(fs::read(resolved.join(path)).expect(path), encrypted);
        }
        assert!(!resolved.join(".git").exists());
    }

    #[test]
    fn plugin_example_unlock_does_not_change_another_vault() {
        let directory = tempdir().expect("temp directory");
        fs::create_dir(directory.path().join(DEFAULT_VAULT_NAME)).expect("default vault");
        let other = directory.path().join("Other synthetic vault");
        fs::create_dir(&other).expect("other vault");
        fs::write(other.join("Keep.md"), "Keep this note\n").expect("other note");

        add_missing_plugin_examples_after_unlock(
            &directory.path().join("denote.sqlite3"),
            &other,
            &[7; 32],
        )
        .expect("unrelated vault unlock");

        let mut files = BTreeSet::new();
        collect_files(&other, &other, &mut files);
        assert_eq!(files, BTreeSet::from(["Keep.md".to_string()]));
        assert_eq!(
            fs::read(other.join("Keep.md")).expect("other note"),
            b"Keep this note\n"
        );
        assert!(!other.join(".denote").exists());
        assert!(
            !directory
                .path()
                .join(DEFAULT_VAULT_NAME)
                .join("plugins")
                .exists()
        );
    }

    #[cfg(unix)]
    #[test]
    fn rejects_a_symlinked_default_vault_path() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        symlink(outside.path(), directory.path().join(DEFAULT_VAULT_NAME))
            .expect("default vault symlink");

        assert!(ensure(directory.path()).is_err());
        assert!(!outside.path().join("Welcome.md").exists());
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_an_existing_test_folder_symlink() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir(&vault).expect("old default vault");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        symlink(outside.path(), vault.join("test")).expect("test folder symlink");

        let resolved = ensure(directory.path()).expect("existing default vault");

        assert!(resolved.join(TEST_FIXTURE_MARKER).is_file());
        assert_eq!(
            fs::read_dir(outside.path())
                .expect("outside folder")
                .count(),
            0
        );
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_an_existing_examples_folder_symlink() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir(&vault).expect("old default vault");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        symlink(outside.path(), vault.join("examples")).expect("examples folder symlink");

        let resolved = ensure(directory.path()).expect("existing default vault");

        assert!(!resolved.join(EXAMPLE_FIXTURE_MARKER).exists());
        assert_eq!(
            fs::read_dir(outside.path())
                .expect("outside folder")
                .count(),
            0
        );
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_an_existing_plugins_folder_symlink() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir(&vault).expect("old default vault");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        symlink(outside.path(), vault.join("plugins")).expect("plugins folder symlink");

        let resolved = ensure(directory.path()).expect("existing default vault");

        assert!(!resolved.join(PLUGIN_EXAMPLE_FIXTURE_MARKER).exists());
        assert_eq!(
            fs::read_dir(outside.path())
                .expect("outside folder")
                .count(),
            0
        );
    }

    #[cfg(unix)]
    #[test]
    fn plugin_v2_rejects_links_after_v1_without_writing_through_them() {
        use std::os::unix::fs::symlink;

        for relative_path in [
            "plugins",
            "plugins/Mermaid flow.md",
            PLUGIN_EXAMPLE_V2_FIXTURE_MARKER,
            ".denote/encryption.json",
        ] {
            for target_exists in [false, true] {
                let directory = tempdir().expect("temp directory");
                let outside = tempdir().expect("outside directory");
                let target = outside.path().join("target");
                if target_exists {
                    fs::create_dir(&target).expect("outside target");
                    fs::write(target.join("Keep.md"), "Outside note\n").expect("outside note");
                }
                let vault = directory.path().join(DEFAULT_VAULT_NAME);
                fs::create_dir(&vault).expect("old default vault");
                write_fixture_marker(
                    &vault,
                    PLUGIN_EXAMPLE_FIXTURE_MARKER,
                    b"v1\n",
                    "test marker",
                )
                .expect("previous migration");
                if relative_path.starts_with("plugins/") {
                    fs::create_dir(vault.join("plugins")).expect("plugins folder");
                }
                symlink(&target, vault.join(relative_path)).expect("unsafe symlink");

                assert!(add_missing_plugin_examples_once(&vault, None).is_err());

                let marker = fs::symlink_metadata(vault.join(PLUGIN_EXAMPLE_V2_FIXTURE_MARKER));
                assert!(!marker.is_ok_and(|metadata| metadata.is_file()));
                assert_eq!(
                    fs::read(vault.join(PLUGIN_EXAMPLE_FIXTURE_MARKER)).expect("legacy marker"),
                    b"v1\n"
                );
                assert_eq!(target.exists(), target_exists);
                if target_exists {
                    assert_eq!(fs::read_dir(&target).expect("outside folder").count(), 1);
                    assert_eq!(
                        fs::read(target.join("Keep.md")).expect("outside note"),
                        b"Outside note\n"
                    );
                }
            }
        }
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_a_symlinked_fixture_folder_for_examples() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote")).expect("metadata folder");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        symlink(outside.path(), vault.join(".denote/fixtures")).expect("fixture folder symlink");
        fs::write(outside.path().join("examples-v1"), "outside").expect("outside marker");

        let resolved = ensure(directory.path()).expect("existing default vault");

        assert!(!resolved.join("examples").exists());
        assert_eq!(
            fs::read_to_string(outside.path().join("examples-v1")).expect("outside marker"),
            "outside"
        );
    }

    #[cfg(unix)]
    #[test]
    fn rejects_a_dangling_fixture_marker_symlink() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixture folder");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        symlink(
            outside.path().join("marker"),
            vault.join(TEST_FIXTURE_MARKER),
        )
        .expect("fixture marker symlink");

        let resolved = ensure(directory.path()).expect("existing default vault");

        assert!(!resolved.join("test").exists());
        assert!(!outside.path().join("marker").exists());
    }

    #[cfg(unix)]
    #[test]
    fn rejects_a_live_fixture_marker_symlink() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        let outside_marker = outside.path().join("marker");
        fs::write(&outside_marker, "outside").expect("outside marker");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir_all(vault.join(".denote/fixtures")).expect("fixture folder");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        symlink(&outside_marker, vault.join(TEST_FIXTURE_MARKER)).expect("fixture marker symlink");

        let resolved = ensure(directory.path()).expect("existing default vault");

        assert!(!resolved.join("test").exists());
        assert_eq!(
            fs::read_to_string(outside_marker).expect("outside marker"),
            "outside"
        );
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_a_symlinked_metadata_folder() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let outside = tempdir().expect("outside directory");
        let vault = directory.path().join(DEFAULT_VAULT_NAME);
        fs::create_dir(&vault).expect("old default vault");
        fs::write(vault.join("Welcome.md"), "Existing guide").expect("welcome");
        symlink(outside.path(), vault.join(".denote")).expect("metadata symlink");

        let resolved = ensure(directory.path()).expect("existing default vault");

        assert!(resolved.join("test/Русская заметка.md").is_file());
        assert_eq!(
            fs::read_dir(outside.path())
                .expect("outside folder")
                .count(),
            0
        );
    }

    fn collect_files(root: &Path, directory: &Path, files: &mut BTreeSet<String>) {
        for entry in fs::read_dir(directory).expect("guide directory") {
            let entry = entry.expect("guide entry");
            let path = entry.path();
            if path.is_dir() {
                collect_files(root, &path, files);
            } else {
                files.insert(
                    path.strip_prefix(root)
                        .expect("guide-relative path")
                        .to_string_lossy()
                        .replace('\\', "/"),
                );
            }
        }
    }
}
