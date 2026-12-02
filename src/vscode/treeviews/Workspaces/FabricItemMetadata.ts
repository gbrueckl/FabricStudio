import * as vscode from 'vscode';

import { ThisExtension } from '../../../ThisExtension';

import { FabricWorkspaceTreeItem } from './FabricWorkspaceTreeItem';
import { FabricWorkspaceGenericViewer } from './FabricWorkspaceGenericViewer';
import { FabricApiService } from '../../../fabric/FabricApiService';
import { TempFileSystemProvider } from '../../filesystemProvider/temp/TempFileSystemProvider';

// https://vshaxe.github.io/vscode-extern/vscode/TreeItem.html
/**
 * Read-only viewer for the (internal) metadata of a Fabric item.
 * The metadata is served by the home cluster of the tenant (see FabricApiService.getHomeClusterUri()):
 * GET https://<home-cluster>.analysis.windows.net/metadata/artifacts/<itemId>
 */
export class FabricItemMetadata extends FabricWorkspaceGenericViewer {
	constructor(
		parent: FabricWorkspaceTreeItem
	) {
		super("Metadata", parent, undefined, "ItemMetadata", false);

		this.tooltip = "Internal metadata of the item as provided by the home cluster of the tenant";
	}

	getIcon(): vscode.ThemeIcon {
		return new vscode.ThemeIcon("info");
	}

	// only valid once the home cluster is known - showDefinition() resolves it
	get apiPath(): string {
		return `${FabricApiService.HomeClusterUri ?? "https://<home-cluster-uri>"}/metadata/artifacts/${this.parent.itemId}`;
	}

	public async showDefinition(): Promise<void> {
		const homeClusterUri = await FabricApiService.getHomeClusterUri();
		if (!homeClusterUri) {
			ThisExtension.Logger.logError(`Could not determine the home cluster of the tenant to load the metadata for item '${this.parent.itemName}'!`, true);
			return;
		}

		const result = await FabricApiService.get(this.apiPath);

		if (result.error) {
			ThisExtension.Logger.logError(`Could not load metadata for item '${this.parent.itemName}': ${result.error.errorCode}: ${result.error.message}`, true);
			return;
		}

		// the workload payload (e.g. the full notebook content) is not relevant for the metadata
		const { workloadPayload, ...metadata } = result.success ?? {};
		const content = JSON.stringify(metadata, null, "\t");

		// no onSaveAction - the metadata is read-only
		const tempUri = await TempFileSystemProvider.createTempFile(this.tempFilePath, content, undefined, ".json");

		vscode.workspace.openTextDocument(tempUri).then(
			document => vscode.window.showTextDocument(document)
		);
	}
}
