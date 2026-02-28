# Product Requirements Document (PRD)

## Overview

**Product Name:** Kanban Agent

**Description:** A multi-agent coding tool managed by a Kanban board that enables users to manage multiple projects and automate task implementation through AI coding agents.

## Problem Statement

Developers need to manage multiple projects and tasks simultaneously. Context switching between tasks, managing git branches, and coordinating with AI coding tools creates friction and reduces productivity.

## Solution

A Kanban-based interface that orchestrates AI coding agents and sessions, automatically handling branch management (git worktree), task tracking, and agent communication in a unified workspace.

## Target Users

- Developers working on multiple projects simultaneously
- Teams leveraging AI coding assistants
- Solo developers seeking to automate routine coding tasks

## Core Features

### 1. Project Management
- Users can create and manage multiple projects
- Each project contains contextual information and settings (e.g., name, folder location, etc.)
- Projects serve as containers for task boards

### 2. Kanban Board
- Four lanes: **TODO**, **DOING**, **REVISION**, **COMPLETED**
- Drag-and-drop task cards using `@hello-pangea/dnd`
- Visual task progression through workflow stages
- Cards are shown closed/minimized within a lane in the Kanban Board; when they are clicked, a Dialog shows in detail

### 3. Task Cards
- Are shown minimized in Kanban Board and can be drag-and-drop between the lanes
- Can be seen in details, when user click on a minimized card in a Dialog component
- MUST follow a Trello-style card design, displaying:
  - Title and description
  - Task type and assignments
  - Attachments and metadata
  - Status and timestamps (created, started, completed)
  - Agent session ID (when instantiated)
  - Full history and comment thread
  - Visual indicators for tasks requiring attention

### 4. AI Agent Integration
- **Automatic Instantiation:** Moving a task to **DOING** spawns a new OpenCode agent session, accessing directly the OpenCode Server API
- **Git Worktree Management:** Each task creates an isolated git worktree with branch name derived from task title
- **Agent Chat Tab:** Each task card is associated with a unique OpenCode session. The Chat tab MUST shows all session messages and allow user to interact with that session sending new messages. The frontend must be responsible to keep the OpenCode session ID. 
- **Attention Requests:** Agents can flag tasks requiring user input (visible on closed cards)
- **Auto-completion:** Agents automatically move completed tasks to **REVISION** lane, when the work was done
- **Task Finalization:** On approval, agent deletes worktree and merges branch into main repository

### 5. Task Review Workflow
- **REVISION Lane:** User reviews agent implementations
- **Changes Tab:** GitHub Pull Request-style interface showing:
  - List of commits made by the agent
  - Show all File changes with inline diffs
  - Additions/deletions highlights
- **Approve:** Merge changes and move card to **COMPLETED**
- **Reject with Suggestions:** Move card back to **DOING** with feedback for agent

## Technical Requirements

- **Monorepo managed by Nx:** Following traditional monorepo implementation using `apps` and `packages` folders
- **Drag-and-Drop Library Frontend:** `@hello-pangea/dnd` for Kanban interactions
- **Concurrently Start All Services:** Single command to start up the entire service
- **Agent Runtime:** OpenCode sessions for code generation
- **Version Control:** Git worktrees for task isolation
- **State Management:** Persist task history changes, additional user comments, and OpenCoding session ID
- **Real-time Updates:** Live chat and status synchronization provided direct by OpenCode Serve.
- **Backed by Rust:** For the sake of speed and memory, the backend service must be implemented in Rust. 
- **Modern Stack for Frontend app:** Using `Vite` as frontend framework + `Shadcn` for components
- **Packing Component Libraries Isolately:** All frontend components (i.e., Shadcn) MUST be developed isolately and provided by package `packages/ui`
- **Javascript packages managed by pnpm:** ALWAYS use `pnpm` NEVER use `npm`

## User Flow

1. User creates a project and adds tasks to **TODO**
2. User drags task to **DOING** → git worktree created → OpenCode session instantiated within the worktree folder with the initial message using the Task description + project description
3. Agent works on the task. When the user access the Chat tab, then the application fetches sessions messeges and shows them as a AI chat. If user interaction is necessary, it's done via this chat tab.
4. Once agent completes task → Card auto-moves to **REVISION**
5. User reviews changes in PR-style tab (commits, list of changed files and their diffs)
6. User decision:
   - **Approve** → Branch merged to main, worktree deleted, card moves to **COMPLETED**
   - **Reject with Suggestions** → Card moves to **DOING**, agent resumes work with feedback

## Success Metrics

- Time saved per task implementation
- Number of tasks completed without human intervention
- User satisfaction with agent output quality
- Reduction in context-switching overhead

## Future Considerations

- Support for multiple AI coding providers beyond OpenCode
- Agent collaboration on complex tasks
- Automated testing integration
- CI/CD pipeline triggers on task completion
- GitHub integration (PRs, Issues, etc.)

## Development Guidance

- Start by planning the features/phases and steps involved in implementing this project
- For each step implemented, MUST commit your changes with a commit message appropriated
- ALWAYS use the SKILs available, when necessary
- ALWAYS use the MCPs available, when necessary

## References

Always use the MCP 7Context for lastest library documentation. You can also use the following links:

- OpenCode Serve API Spec: https://opencode.ai/docs/pt-br/server.md
