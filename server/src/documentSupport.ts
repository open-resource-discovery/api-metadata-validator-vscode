import * as path from "node:path";
import { createRequire } from "node:module";

const requireFromHere = createRequire(__filename);

const sharedDocumentSupport = requireFromHere(
  path.join(__dirname, "..", "shared", "src", "documentSupport.js"),
) as typeof import("../../shared/src/documentSupport");

export const SUPPORTED_AMV_EXTENSIONS = sharedDocumentSupport.SUPPORTED_AMV_EXTENSIONS;

export const parseJsonObject = sharedDocumentSupport.parseJsonObject;
export const isOrdConfigurationObject = sharedDocumentSupport.isOrdConfigurationObject;
export const isCsnInteropObject = sharedDocumentSupport.isCsnInteropObject;
export const isA2aAgentCardObject = sharedDocumentSupport.isA2aAgentCardObject;

export const hasSupportedAmvExtension = sharedDocumentSupport.hasSupportedAmvExtension;
export const isIgnoredAmvFile = sharedDocumentSupport.isIgnoredAmvFile;
export const isSupportedAmvDocument = sharedDocumentSupport.isSupportedAmvDocument;
export const normalizeRuleSeverity = sharedDocumentSupport.normalizeRuleSeverity;
