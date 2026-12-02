// Typed errors. The core throws these; adapters turn them into output and exit codes.
<<<<<<< HEAD
export type ErrorCode = 'usage' | 'no_config' | 'bad_config' | 'not_a_folder' | 'git_failed' | 'no_match' | 'many_matches' | 'cancelled';
=======
export type ErrorCode = 'usage' | 'no_config' | 'bad_config' | 'not_a_folder' | 'git_failed' | 'no_match' | 'many_matches' | 'dirty' | 'main_checkout';
>>>>>>> grove-v1

export class GroveError extends Error {
  /** `data` is extra structured detail for adapters, e.g. the matches of `many_matches`. */
  constructor(readonly code: ErrorCode, message: string, readonly data?: Record<string, unknown>) {
    super(message);
    this.name = 'GroveError';
  }
}
