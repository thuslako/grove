// The environment for processes the tests spawn. `node --test` on a real terminal sets
// FORCE_COLOR for its children; passed on, it makes node warn that NO_COLOR is ignored, and
// that warning lands on stderr. Drop it so a terminal run behaves like CI.
export function childEnv(extra = {}) {
  const { FORCE_COLOR, ...rest } = process.env;
  return { ...rest, ...extra };
}
