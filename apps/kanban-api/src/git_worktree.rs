//! Git worktree: add (create branch + worktree), remove, list commits, diff.
//! Uses `git` CLI for reliability.

use anyhow::{Context, Result};
use serde::Serialize;
use std::path::Path;
use std::process::Command;

/// Branch name used by git (e.g. "task/slug-taskid"). Use branch_slug_for_path() for a path-safe component.
pub fn branch_name_from_title(task_id: &str, title: &str) -> String {
    let slug: String = title
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect::<String>()
        .to_lowercase();
    let slug = slug.trim_matches('-');
    let slug = if slug.is_empty() { "task" } else { slug };
    format!("task/{}-{}", slug, task_id)
}

/// Path-safe branch component: slashes replaced by dashes.
pub fn branch_slug_for_path(branch_name: &str) -> String {
    branch_name.replace('/', "-")
}

/// Task folder name for worktree path: /tmp/<project_slug>/task/<task_folder_slug>.
pub fn task_folder_slug(task_id: &str, title: &str) -> String {
    let slug: String = title
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect::<String>()
        .to_lowercase();
    let slug = slug.trim_matches('-');
    let slug = if slug.is_empty() { "task" } else { slug };
    format!("{}-{}", slug, task_id)
}

/// Create a new worktree: branch from default branch, worktree at `worktree_path`.
/// Returns (branch_name, worktree_path).
pub fn worktree_add(
    repo_path: &Path,
    worktree_path: &Path,
    task_id: &str,
    task_title: &str,
) -> Result<(String, String)> {
    let branch = branch_name_from_title(task_id, task_title);
    let repo_path = repo_path
        .canonicalize()
        .context("repo path canonicalize")?;
    let worktree_path = worktree_path.to_path_buf();

    // git worktree add -b <branch> <path>
    let out = Command::new("git")
        .current_dir(&repo_path)
        .args(["worktree", "add", "-b", &branch, &worktree_path.to_string_lossy()])
        .output()
        .context("git worktree add")?;
    if !out.status.success() {
        anyhow::bail!(
            "git worktree add failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
    }
    Ok((
        branch,
        worktree_path.to_string_lossy().to_string(),
    ))
}

/// Remove worktree and delete the branch.
pub fn worktree_remove(repo_path: &Path, worktree_path: &Path, branch: &str) -> Result<()> {
    let repo_path = repo_path.canonicalize().context("repo path")?;
    let out = Command::new("git")
        .current_dir(&repo_path)
        .args(["worktree", "remove", &worktree_path.to_string_lossy(), "--force"])
        .output()
        .context("git worktree remove")?;
    if !out.status.success() {
        anyhow::bail!(
            "git worktree remove failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
    }
    let out = Command::new("git")
        .current_dir(&repo_path)
        .args(["branch", "-D", branch])
        .output()
        .context("git branch -D")?;
    if !out.status.success() {
        anyhow::bail!(
            "git branch -D failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
    }
    Ok(())
}

#[derive(Serialize)]
pub struct CommitInfo {
    pub id: String,
    pub message: String,
    pub author: String,
    pub time: String,
}

/// List commits in worktree branch that are not in main.
pub fn worktree_commits(repo_path: &Path, branch: &str) -> Result<Vec<CommitInfo>> {
    let repo_path = repo_path.canonicalize().context("repo path")?;
    let range = format!("main..{}", branch);
    let out = Command::new("git")
        .current_dir(&repo_path)
        .args(["log", &range, "--format=%H%n%s%n%an%n%at"])
        .output()
        .context("git log")?;
    if !out.status.success() {
        return Ok(Vec::new());
    }
    let s = String::from_utf8_lossy(&out.stdout);
    let mut list = Vec::new();
    let mut lines = s.trim().lines();
    while let (Some(id), Some(msg), Some(author), Some(ts)) = (
        lines.next(),
        lines.next(),
        lines.next(),
        lines.next(),
    ) {
        list.push(CommitInfo {
            id: id.to_string(),
            message: msg.to_string(),
            author: author.to_string(),
            time: ts.to_string(),
        });
    }
    Ok(list)
}

#[derive(Serialize)]
pub struct FileDiff {
    pub path: String,
    pub diff: String,
}

/// Diff worktree branch vs main.
pub fn worktree_diff(repo_path: &Path, branch: &str) -> Result<Vec<FileDiff>> {
    let repo_path = repo_path.canonicalize().context("repo path")?;
    let range = format!("main..{}", branch);
    let out = Command::new("git")
        .current_dir(&repo_path)
        .args(["diff", &range, "--name-only"])
        .output()
        .context("git diff name-only")?;
    if !out.status.success() {
        return Ok(Vec::new());
    }
    let names: Vec<String> = String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(String::from)
        .filter(|s| !s.is_empty())
        .collect();
    let mut files = Vec::new();
    for path in names {
        let out = Command::new("git")
            .current_dir(&repo_path)
            .args(["diff", &range, "--", &path])
            .output()
            .context("git diff file")?;
        let diff = if out.status.success() {
            String::from_utf8_lossy(&out.stdout).to_string()
        } else {
            String::new()
        };
        files.push(FileDiff { path, diff });
    }
    if files.is_empty() {
        let out = Command::new("git")
            .current_dir(&repo_path)
            .args(["diff", &format!("main..{}", branch)])
            .output()
            .context("git diff all")?;
        if out.status.success() {
            let diff = String::from_utf8_lossy(&out.stdout).to_string();
            if !diff.is_empty() {
                files.push(FileDiff {
                    path: "(all)".to_string(),
                    diff,
                });
            }
        }
    }
    Ok(files)
}

/// Merge branch into default branch (main or master).
pub fn merge_branch_into_main(repo_path: &Path, branch: &str) -> Result<()> {
    let repo_path = repo_path.canonicalize().context("repo path")?;
    let out = Command::new("git")
        .current_dir(&repo_path)
        .args(["checkout", "main"])
        .output()
        .context("git checkout main")?;
    let main_branch = if out.status.success() {
        "main"
    } else {
        let out = Command::new("git")
            .current_dir(&repo_path)
            .args(["checkout", "master"])
            .output()
            .context("git checkout master")?;
        if !out.status.success() {
            anyhow::bail!(
                "git checkout main/master failed: {}",
                String::from_utf8_lossy(&out.stderr)
            );
        }
        "master"
    };
    let out = Command::new("git")
        .current_dir(&repo_path)
        .args(["merge", branch, "--no-edit"])
        .output()
        .context("git merge")?;
    if !out.status.success() {
        anyhow::bail!(
            "git merge failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
    }
    let _ = Command::new("git")
        .current_dir(&repo_path)
        .args(["checkout", main_branch])
        .output();
    Ok(())
}
