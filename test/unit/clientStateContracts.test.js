const assert = require("node:assert");
const path = require("node:path");

const { requireDist } = require("./helpers/loadDist");
const { installVscodeStub, resetVscodeStub } = require("./helpers/vscodeStub");

installVscodeStub();

const { IssuesStore } = requireDist("client", "state", "issuesStore.js");
const { FilterState } = requireDist("client", "state", "filterState.js");

function range(line = 0, start = 0, end = 5) {
  return {
    start: { line, character: start },
    end: { line, character: end },
  };
}

function finding(overrides = {}) {
  return {
    code: "rule-a",
    message: "Message",
    severity: "error",
    source: "",
    range: range(),
    ...overrides,
  };
}

function meta(overrides = {}) {
  return {
    fileType: "yaml",
    documentType: "openapi3",
    documentTypeLabel: "OpenAPI 3.x",
    policyLevel: "sap:core:v1",
    autoRun: true,
    run: "onType",
    ...overrides,
  };
}

function createMemento(initial) {
  const data = new Map(Object.entries(initial ?? {}));

  return {
    get(key) {
      return data.get(key);
    },
    async update(key, value) {
      if (value === undefined) {
        data.delete(key);
      } else {
        data.set(key, value);
      }
    },
    dump() {
      return Object.fromEntries(data.entries());
    },
  };
}

suite("client state contracts", () => {
  setup(() => {
    resetVscodeStub();
  });

  test("stores findings per root and normalizes source URIs", () => {
    const store = new IssuesStore();
    const rootUri = "file:///repo/openapi.yaml";
    const absoluteSource = path.resolve("/repo/common.yaml");

    store.setRoot(
      rootUri,
      [
        finding({ code: "root-rule", source: "" }),
        finding({ code: "absolute-rule", source: absoluteSource, severity: "warning" }),
        finding({ code: "info-rule", source: "untitled:demo", severity: "information" }),
      ],
      meta(),
    );

    const issues = store.getIssuesForRoot(rootUri);

    assert.strictEqual(issues.length, 3);
    assert.strictEqual(issues[0].sourceUri, rootUri);
    assert.strictEqual(issues[0].severity, "error");
    assert.strictEqual(issues[1].severity, "warn");
    assert.strictEqual(issues[2].severity, "info");
    assert.deepStrictEqual(store.getMeta(rootUri), meta());
    assert.deepStrictEqual(store.getRootUris(), [rootUri]);
    assert.strictEqual(store.getAllIssues().length, 3);
  });

  test("deletes root findings and metadata", () => {
    const store = new IssuesStore();
    const rootUri = "file:///repo/openapi.yaml";

    store.setRoot(rootUri, [finding()], meta());
    store.deleteRoot(rootUri);

    assert.deepStrictEqual(store.getIssuesForRoot(rootUri), []);
    assert.strictEqual(store.getMeta(rootUri), undefined);
    assert.deepStrictEqual(store.getRootUris(), []);
  });

  test("removes metadata when setRoot receives null meta", () => {
    const store = new IssuesStore();
    const rootUri = "file:///repo/openapi.yaml";

    store.setRoot(rootUri, [finding()], meta());
    store.setRoot(rootUri, [], null);

    assert.deepStrictEqual(store.getIssuesForRoot(rootUri), []);
    assert.strictEqual(store.getMeta(rootUri), undefined);
  });

  test("emits change events for set and delete", () => {
    const store = new IssuesStore();
    let changes = 0;

    store.onDidChange(() => {
      changes += 1;
    });

    store.setRoot("file:///repo/openapi.yaml", [finding()], meta());
    store.deleteRoot("file:///repo/openapi.yaml");

    assert.strictEqual(changes, 2);
  });

  test("loads filter defaults and merges partial saved state", async () => {
    const memento = createMemento({
      "amv.ui.filter": {
        sev: { error: false },
        query: "orders",
      },
    });

    const filter = new FilterState(memento);
    await filter.load();

    assert.deepStrictEqual(filter.severities, {
      error: false,
      warn: true,
      info: true,
    });
    assert.strictEqual(filter.fixableOnly, false);
    assert.strictEqual(filter.query, "orders");
  });

  test("filters issues by severity, query, and fixable state", async () => {
    const filter = new FilterState(createMemento());
    const issues = [
      {
        id: "1",
        rootUri: "file:///repo/openapi.yaml",
        sourceUri: "file:///repo/openapi.yaml",
        code: "sap-error",
        message: "Missing orders summary",
        severity: "error",
        range: range(),
      },
      {
        id: "2",
        rootUri: "file:///repo/openapi.yaml",
        sourceUri: "file:///repo/openapi.yaml",
        code: "sap-warning",
        message: "Fixable warning",
        severity: "warn",
        range: range(),
        suggestion: { replacementText: "Better" },
      },
      {
        id: "3",
        rootUri: "file:///repo/openapi.yaml",
        sourceUri: "file:///repo/openapi.yaml",
        code: "sap-hint",
        message: "Hint",
        severity: "hint",
        range: range(),
      },
    ];

    filter.setSeverities({ error: false, warn: true, info: true });
    filter.setFixableOnly(true);
    filter.setQuery("warning");

    const visible = filter.apply(issues);

    assert.deepStrictEqual(
      visible.map((issue) => issue.code),
      ["sap-warning"],
    );
    assert.strictEqual(filter.summary(), 'Filter: E:off W:on I:on fixable q="warning"');
  });

  test("resets filter state and persists changes", async () => {
    const memento = createMemento();
    const filter = new FilterState(memento);

    filter.setQuery("abc");
    filter.setFixableOnly(true);
    filter.reset();

    assert.deepStrictEqual(filter.severities, { error: true, warn: true, info: true });
    assert.strictEqual(filter.fixableOnly, false);
    assert.strictEqual(filter.query, "");
  });
});
