export interface Env {
  configPath: string;
  /** The caller's folder, used to find the current repo. */
  cwd: string;
  /** The user's home folder; integrations write their files under it. */
  home: string;
  /** The login shell path from $SHELL, if set. */
  shell?: string;
  /** `process.platform`. */
  os: string;
  /** $ZDOTDIR, where zsh reads .zshrc when set. */
  zdotdir?: string;
  /** $PATH, searched for platform binaries and used for the commands grove runs. */
  path?: string;
  /** $CLAUDE_CONFIG_DIR, when set. */
  claudeConfigDir?: string;
  /** $CODEX_HOME, when set. */
  codexHome?: string;
}
