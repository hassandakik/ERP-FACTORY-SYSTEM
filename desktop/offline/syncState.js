// What the sync process last reported, for the title bar and Status….

function createSyncState() {
  let status = null;
  let problem = null;
  let progress = null;

  const taking = {
    error(event) {
      problem = event.code || "PC_AGENT_SYNC_FAILED";
    },
    progress(event) {
      problem = null;
      progress = event;
    },
    status(event) {
      if (event.report) problem = null;
      if (event.copyComplete || event.needsLogin) progress = null;
      status = event;
    },
  };

  return {
    take: (event) => taking[event.event]?.(event),
    fail(code) {
      problem = code;
    },
    status: () => status,
    /** How far the first copy is, or null: { done, total } lists. */
    progress: () => progress,
    /** The code of the last failure since a sync last succeeded, or null. */
    problem: () => problem,
  };
}

module.exports = { createSyncState };
