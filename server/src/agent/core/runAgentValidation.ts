import { fork } from "child_process";
import * as path from "path";

import type { AmvSettings, AgentValidateTextParams, AgentValidateTextResult } from "../../../../shared/src/types";

type WorkerRequest = {
  workspaceRoot?: string;
  pkgName: string;
  ignoreOverrides: boolean;
  quiet: boolean;
  params: AgentValidateTextParams;
};

type WorkerResponse = { ok: true; result: AgentValidateTextResult } | { ok: false; error: string };

export async function runAgentValidationInWorker(params: {
  settings: AmvSettings;
  workspaceRoot?: string;
  request: AgentValidateTextParams;
  timeoutMs?: number;
}): Promise<AgentValidateTextResult> {
  const { settings, workspaceRoot, request, timeoutMs = 120_000 } = params;

  const pkgName =
    settings.validator.internalPackage ?? settings.validator.publicPackage ?? "@sap/api-metadata-validator";

  const workerPath = path.join(__dirname, "agentValidationWorker.js");

  return await new Promise<AgentValidateTextResult>((resolve, reject) => {
    const child = fork(workerPath, [], { silent: true });

    let settled = false;
    let stderr = "";

    const finishResolve = (result: AgentValidateTextResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const finishReject = (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        // ignore
      }
      reject(error);
    };

    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("message", (message: WorkerResponse) => {
      if (!message) {
        finishReject(new Error("API Metadata Validator agent worker returned an empty response."));
        return;
      }

      if (message.ok) {
        finishResolve(message.result);
        return;
      }

      finishReject(new Error(message.error));
    });

    child.on("error", (error) => {
      finishReject(error instanceof Error ? error : new Error(String(error)));
    });

    child.on("exit", (code, signal) => {
      if (settled) return;

      const details = stderr.trim() ? ` STDERR: ${stderr.trim()}` : "";
      finishReject(
        new Error(
          `API Metadata Validator agent worker exited before completing.${code !== null ? ` Exit code: ${code}.` : ""}${
            signal ? ` Signal: ${signal}.` : ""
          }${details}`,
        ),
      );
    });

    const timer = setTimeout(() => {
      finishReject(new Error(`API Metadata Validator agent validation timed out after ${timeoutMs} ms.`));
    }, timeoutMs);

    const requestPayload: WorkerRequest = {
      workspaceRoot,
      pkgName,
      ignoreOverrides: !!settings.validator.ignoreOverrides,
      quiet: !!settings.validator.quiet,
      params: request,
    };

    child.send(requestPayload);
  });
}
