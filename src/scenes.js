// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+): redeploy,
// start, stop or restart a stack chosen among the stack devices, only once
// "Allow stack control" is on in the configuration. The action waits for
// Komodo to complete the execution (100 seconds at most), and gives the state
// read back as an output. A failure throws (the scene logs it and goes on).
// -----------------------------------------------------------------------------

import { OPERATIONS } from './komodo/client.js';

const run =
  (operation) =>
  async (hub, { fields }) => {
    const result = await hub.operate(fields?.stack, operation);
    return { stack_name: result.name, state: result.state };
  };

export const SCENE_ACTIONS = {
  deploy_stack: run(OPERATIONS.DEPLOY),
  start_stack: run(OPERATIONS.START),
  stop_stack: run(OPERATIONS.STOP),
  restart_stack: run(OPERATIONS.RESTART),
};
