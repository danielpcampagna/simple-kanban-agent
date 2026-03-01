//! Create project folder and initialize git repo.

use anyhow::Context;
use std::path::Path;

/// Create the directory at `folder_path` and run `git init` inside it.
/// Ensures at least one commit exists so `git worktree add` can run later.
/// If the directory already exists and contains a .git, ensures a commit exists (idempotent).
pub fn init_project_folder(folder_path: &Path) -> anyhow::Result<()> {
    std::fs::create_dir_all(folder_path).context("create project directory")?;
    let git_dir = folder_path.join(".git");
    if !git_dir.exists() {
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
    }
    ensure_repo_has_commit(folder_path)?;
    Ok(())
}

/// Ensure the repo has at least one commit so `git worktree add` can run. Idempotent.
pub fn ensure_repo_has_commit(folder_path: &Path) -> anyhow::Result<()> {
    let head_ok = std::process::Command::new("git")
        .args(["rev-parse", "HEAD"])
        .current_dir(folder_path)
        .output();
    if head_ok.as_ref().map(|o| !o.status.success()).unwrap_or(true) {
        let out = std::process::Command::new("git")
            .args(["commit", "--allow-empty", "-m", "Initial commit"])
            .current_dir(folder_path)
            .output()
            .context("git initial commit")?;
        if !out.status.success() {
            anyhow::bail!(
                "git initial commit failed: {}",
                String::from_utf8_lossy(&out.stderr)
            );
        }
    }
    Ok(())
}
