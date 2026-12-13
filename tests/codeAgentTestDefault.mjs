// The in-app code assistant is opt-in outside production
// (server/security/codeAgentPolicy.ts): off unless CODE_AGENT_ENABLED is set.
// The backend suite exercises the assistant's own routes and chat intents, so
// enable it for tests here unless a run or a case sets it explicitly. This
// keeps the production/dev default secure (opt-in) while the feature stays
// under test, matching the behaviour the suite relied on before the flip.
process.env.CODE_AGENT_ENABLED ??= "1";
