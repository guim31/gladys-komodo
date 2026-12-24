// -----------------------------------------------------------------------------
// Manifest actions (buttons of the Configuration screen). Gladys shows in
// green what a handler returns and in red what it throws: every failure
// (nothing configured, key refused, Komodo silent) throws an ActionFailure
// (src/texts.js).
// -----------------------------------------------------------------------------

export const ACTIONS = {
  test_connection: (hub) => hub.testConnection(),
};
