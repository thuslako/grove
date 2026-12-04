export interface Env {
  configPath: string;
  /** The caller's folder, used to find the current repo. */
  cwd: string;
  /** The user's home folder; integrations write their files under it. */
  home: string;
  /** The login shell path from $SHELL, if set. */
  shell?: string;
  /** `process.platform`, or GROVE_OS when set (tests use it to pose as macOS). */
  os: string;
  /** $ZDOTDIR, where zsh reads .zshrc when set. */
  zdotdir?: string;
  /** $PATH, searched for platform binaries. */
  path?: string;
  /** $CLAUDE_CONFIG_DIR, when set. */
  claudeConfigDir?: string;
}
