// Typed errors. The core throws these; adapters turn them into output and exit codes.

/** The one list of error codes. Help and adapters derive from it. */
export const ERROR_CODES = [
  'no_match', 'many_matches', 'dirty', 'main_checkout', 'step_failed', 'usage', 'no_config',
  'bad_config', 'not_a_folder', 'git_failed', 'cancelled', 'setup_incomplete', 'integration_failed', 'internal',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class GroveError extends Error {
  /** `data` is extra structured detail for adapters, e.g. the matches of `many_matches`. */
  constructor(readonly code: ErrorCode, message: string, readonly data?: Record<string, unknown>) {
    super(message);
    this.name = 'GroveError';
  }
}

/** Adapters call this on anything they catch: a GroveError stays; anything else becomes `internal`. */
export function toGroveError(e: unknown): GroveError {
  return e instanceof GroveError ? e : new GroveError('internal', e instanceof Error ? e.message : String(e));
}
