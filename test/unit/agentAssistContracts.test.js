const assert = require("node:assert");

const { requireDist } = require("./helpers/loadDist");

const { buildSamplingRepairPrompt, getSamplingSupport, requestSamplingRepairAssist } = requireDist(
  "server",
  "agent",
  "assist",
  "mcpSampling.js",
);

const { getElicitationSupport, requestRepairContextElicitation } = requireDist(
  "server",
  "agent",
  "assist",
  "mcpElicitation.js",
);

function validation(findings = []) {
  return {
    valid: findings.length === 0,
    rulesetResolved: "sap:core:v1",
    aiEnabled: false,
    summary: {
      total: findings.length,
      error: findings.length,
      warn: 0,
      info: 0,
      hint: 0,
      fixable: 0,
    },
    findings,
  };
}

function finding(code, path = ["info", "title"]) {
  return {
    code,
    message: `Message for ${code}`,
    severity: "error",
    source: "/repo/openapi.yaml",
    path,
    range: {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 1 },
    },
    documentationUrl: `https://example.test/${code}`,
  };
}

function serverWith({ caps, request } = {}) {
  return {
    server: {
      _clientCapabilities: caps,
      request,
    },
  };
}

suite("agent assist contracts", () => {
  test("detects sampling support from client capabilities", async () => {
    assert.deepStrictEqual(await getSamplingSupport(serverWith()), {
      supported: false,
      toolUseSupported: false,
    });

    assert.deepStrictEqual(
      await getSamplingSupport(
        serverWith({
          caps: {
            sampling: {
              tools: true,
            },
          },
        }),
      ),
      {
        supported: true,
        toolUseSupported: true,
      },
    );
  });

  test("builds grounded sampling repair prompt from validation findings", () => {
    const prompt = buildSamplingRepairPrompt({
      ruleset: "sap:core:v1",
      documentType: "openapi3",
      filePath: "/repo/openapi.yaml",
      validation: validation([finding("sap-oas3-security"), finding("sap-oas-operation-summary")]),
    });

    assert.match(prompt, /Do not invent validator output/);
    assert.match(prompt, /Ruleset: sap:core:v1/);
    assert.match(prompt, /Document type: openapi3/);
    assert.match(prompt, /sap-oas3-security/);
    assert.match(prompt, /Provide a concise repair plan/);
  });

  test("requests sampling assist and joins text content parts", async () => {
    const requests = [];

    const result = await requestSamplingRepairAssist({
      server: serverWith({
        caps: {
          sampling: {},
        },
        request: async (payload) => {
          requests.push(payload);
          return {
            model: "test-model",
            stopReason: "endTurn",
            content: [
              { type: "text", text: "Diagnosis" },
              { type: "text", text: "Plan" },
            ],
          };
        },
      }),
      ruleset: "sap:core:v1",
      documentType: "openapi3",
      filePath: "/repo/openapi.yaml",
      validation: validation([finding("sap-oas3-security")]),
    });

    assert.strictEqual(result.supported, true);
    assert.strictEqual(result.model, "test-model");
    assert.strictEqual(result.stopReason, "endTurn");
    assert.strictEqual(result.text, "Diagnosis\n\nPlan");

    assert.strictEqual(requests[0].method, "sampling/createMessage");
    assert.match(requests[0].params.systemPrompt, /api-metadata-validator repair guidance/);
  });

  test("returns unsupported sampling result without requester or client support", async () => {
    assert.deepStrictEqual(
      await requestSamplingRepairAssist({
        server: {},
        ruleset: "sap:core:v1",
        validation: validation(),
      }),
      {
        supported: false,
        error: "Sampling is not available in this MCP host.",
      },
    );

    const result = await requestSamplingRepairAssist({
      server: serverWith({ request: async () => ({}) }),
      ruleset: "sap:core:v1",
      validation: validation(),
    });

    assert.strictEqual(result.supported, false);
    assert.match(result.error, /does not declare sampling support/);
  });

  test("detects elicitation support from client capabilities", async () => {
    assert.deepStrictEqual(await getElicitationSupport(serverWith()), {
      supported: false,
      modes: {
        form: false,
        url: false,
      },
    });

    assert.deepStrictEqual(
      await getElicitationSupport(
        serverWith({
          caps: {
            elicitation: {},
          },
        }),
      ),
      {
        supported: true,
        modes: {
          form: true,
          url: false,
        },
      },
    );

    assert.deepStrictEqual(
      await getElicitationSupport(
        serverWith({
          caps: {
            elicitation: {
              form: true,
              url: true,
            },
          },
        }),
      ),
      {
        supported: true,
        modes: {
          form: true,
          url: true,
        },
      },
    );
  });

  test("requests elicitation form for ORD missing-context findings", async () => {
    const requests = [];

    const result = await requestRepairContextElicitation({
      server: serverWith({
        caps: {
          elicitation: {
            form: true,
          },
        },
        request: async (payload) => {
          requests.push(payload);
          return {
            action: "accept",
            content: {
              namespace: "sap.demo",
              packageName: "demo-package",
            },
          };
        },
      }),
      ruleset: "sap:core:v1",
      documentType: "ordDocument",
      filePath: "/repo/ord.json",
      validation: validation([finding("sap-ord-namespace-registry")]),
    });

    assert.strictEqual(result.supported, true);
    assert.strictEqual(result.action, "accept");
    assert.deepStrictEqual(result.content, {
      namespace: "sap.demo",
      packageName: "demo-package",
    });

    assert.strictEqual(requests[0].method, "elicitation/create");
    assert.strictEqual(requests[0].params.mode, "form");
    assert.ok(requests[0].params.requestedSchema.required.includes("namespace"));
    assert.ok(Object.prototype.hasOwnProperty.call(requests[0].params.requestedSchema.properties, "packageName"));
  });

  test("returns cancel result when no elicitation fields are useful", async () => {
    const result = await requestRepairContextElicitation({
      server: serverWith({
        caps: {
          elicitation: {
            form: true,
          },
        },
        request: async () => {
          throw new Error("should not be called");
        },
      }),
      ruleset: "sap:core:v1",
      validation: validation([finding("sap-oas3-security")]),
    });

    assert.deepStrictEqual(result, {
      supported: true,
      action: "cancel",
      content: {},
    });
  });
});
