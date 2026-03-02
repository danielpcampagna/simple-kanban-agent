/**
 * Shared instructions appended to the task context when sending the initial prompt to the OpenCode agent.
 * Ensures the agent splits work into TODOs and commits after each step so the backend can return diffs (worktree vs main).
 */

export const AGENT_PROMPT_INSTRUCTIONS = `
WORKFLOW (mandatory):

1. Split this task into small TODOs (concrete steps). List them mentally or in a short plan, then implement one by one.

2. COMMITS ARE MANDATORY:
   - After implementing EACH TODO, commit your changes with a clear, descriptive commit message BEFORE starting the next TODO.
   - When ALL work is finished, make a final commit that completes the task.
   - Do not leave uncommitted changes at the end.

3. Commit messages: Use conventional style (e.g. "feat: add login form", "fix: validate input", "refactor: extract helper"). One concise line per commit is fine.

4. Start coding immediately. Do not ask for confirmation or clarification. Do not reply with only a plan—implement the first TODO right away.
`.trim();

/** Build the full initial prompt sent to the agent: task context + instructions. */
export function buildAgentPrompt(taskContext: string): string {
  return [taskContext, '', AGENT_PROMPT_INSTRUCTIONS].join('\n');
}
