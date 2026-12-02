// Typed errors. The core throws these; adapters turn them into output and exit codes.
export type ErrorCode = 'usage' | 'no_config' | 'bad_config' | 'not_a_folder' | 'git_failed' | 'no_match';

export class GroveError extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
    this.name = 'GroveError';
  }
}
