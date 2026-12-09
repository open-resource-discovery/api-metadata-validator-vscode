import * as vscode from "vscode";

export interface AmvUiPlacementSettings {
  showActivityBarEntry: boolean;
  showSecondarySidebarEntry: boolean;
  showStatusBarEntry: boolean;
}

export function readUiPlacementSettings(): AmvUiPlacementSettings {
  const cfg = vscode.workspace.getConfiguration("amv");

  return {
    showActivityBarEntry: cfg.get<boolean>("ui.showActivityBarEntry", true),
    showSecondarySidebarEntry: cfg.get<boolean>("ui.showSecondarySidebarEntry", true),
    showStatusBarEntry: cfg.get<boolean>("ui.showStatusBarEntry", true),
  };
}

export function affectsUiPlacement(event: vscode.ConfigurationChangeEvent): boolean {
  return (
    event.affectsConfiguration("amv.ui.showActivityBarEntry") ||
    event.affectsConfiguration("amv.ui.showSecondarySidebarEntry") ||
    event.affectsConfiguration("amv.ui.showStatusBarEntry")
  );
}
