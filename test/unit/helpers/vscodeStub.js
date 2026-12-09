const Module = require("node:module");
const path = require("node:path");

let installed = false;

function toFileUri(fsPath) {
  const normalized = path.resolve(fsPath).replace(/\\/g, "/");
  return process.platform === "win32" ? `file:/${normalized}` : `file://${normalized}`;
}

class EventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (listener) => {
      this.listeners.push(listener);
      return {
        dispose: () => {
          this.listeners = this.listeners.filter((item) => item !== listener);
        },
      };
    };
  }

  fire(value) {
    for (const listener of this.listeners) {
      listener(value);
    }
  }

  dispose() {
    this.listeners = [];
  }
}

class Uri {
  constructor(scheme, fsPath, value) {
    this.scheme = scheme;
    this.fsPath = fsPath;
    this.value = value;
  }

  toString() {
    return this.value;
  }

  static file(fsPath) {
    return new Uri("file", path.resolve(fsPath), toFileUri(fsPath));
  }

  static parse(value) {
    if (String(value).startsWith("file:")) {
      const raw = String(value).replace(/^file:\/*/, "");
      const fsPath = process.platform === "win32" && /^[A-Za-z]:/.test(raw) ? raw : `/${raw}`;
      return Uri.file(fsPath);
    }

    const scheme = String(value).split(":")[0] || "unknown";
    return new Uri(scheme, "", String(value));
  }
}

const state = {
  workspaceFolder: null,
  textDocuments: [],
  activeTextEditor: undefined,
  config: {},
};

function installVscodeStub() {
  if (installed) {
    return state;
  }

  installed = true;
  const originalLoad = Module._load;

  const vscode = {
    EventEmitter,
    Uri,
    workspace: {
      get textDocuments() {
        return state.textDocuments;
      },
      set textDocuments(value) {
        state.textDocuments = value;
      },
      getWorkspaceFolder(uri) {
        if (!state.workspaceFolder) {
          return undefined;
        }

        return uri.fsPath.startsWith(state.workspaceFolder.uri.fsPath) ? state.workspaceFolder : undefined;
      },
      asRelativePath(uri) {
        if (!state.workspaceFolder) {
          return uri.fsPath;
        }

        return path.relative(state.workspaceFolder.uri.fsPath, uri.fsPath).replace(/\\/g, "/");
      },
      getConfiguration() {
        return {
          get(key, fallback) {
            return Object.prototype.hasOwnProperty.call(state.config, key) ? state.config[key] : fallback;
          },
        };
      },
    },
    window: {
      get activeTextEditor() {
        return state.activeTextEditor;
      },
      set activeTextEditor(value) {
        state.activeTextEditor = value;
      },
    },
  };

  Module._load = function load(request, parent, isMain) {
    if (request === "vscode") {
      return vscode;
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  return state;
}

function resetVscodeStub() {
  state.workspaceFolder = null;
  state.textDocuments = [];
  state.activeTextEditor = undefined;
  state.config = {};
}

module.exports = {
  installVscodeStub,
  resetVscodeStub,
};
