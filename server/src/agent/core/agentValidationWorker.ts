import type { AgentValidateTextResult } from "../../../../shared/src/types";
import { validateAgentTextDirect, type AgentValidationCoreRequest } from "./validateAgentTextCore";

type WorkerResponse = { ok: true; result: AgentValidateTextResult } | { ok: false; error: string };

process.on("message", async (message: AgentValidationCoreRequest) => {
  const send = (payload: WorkerResponse) => {
    try {
      process.send?.(payload);
    } finally {
      setTimeout(() => process.exit(0), 0);
    }
  };

  try {
    const result = await validateAgentTextDirect(message);
    send({ ok: true, result });
  } catch (error) {
    send({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
