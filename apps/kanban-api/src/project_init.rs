//! Create project folder and initialize git repo.

use anyhow::Context;
use std::path::Path;

/// Create the directory at `folder_path` and run `git init` inside it.
/// If the directory already exists and contains a .git, does nothing (idempotent).
pub fn init_project_folder(folder_path: &Path) -> anyhow::Result<()> {
    std::fs::create_dir_all(folder_path).context("create project directory")?;
    let git_dir = folder_path.join(".git");
    if git_dir.exists() {
        return Ok(());
    }
    let out = std::process::Command::new("git")
        .arg("init")
        .current_dir(folder_path)
        .output()
        .context("git init")?;
    if !out.status.success() {
        anyhow::bail!(
            "git init failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
    }
    Ok(())
}
