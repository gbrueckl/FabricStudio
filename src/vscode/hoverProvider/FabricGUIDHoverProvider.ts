import * as vscode from 'vscode';

import { ThisExtension } from '../../ThisExtension';
import { FabricApiNotebookSerializer } from '../notebook/api/FabricApiNotebookSerializer';
import { FabricPlatformParser } from '../../fabric/FabricPlatformParser';

const GUID_REGEX = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;

export interface iFabricItemDetails {
	itemId: string;
	itemName: string;
	apiPath?: string;
	itemType: string;
	itemDefinition: any;
	canDelete: boolean;
	canRename: boolean;
	canOpenInBrowser: boolean;
	treeProvider: string;
	contextValue: string;
	workspaceId: string;
	parent: iFabricItemDetails | undefined;
	filePath?: vscode.Uri | string;
	browserLink?: vscode.Uri | string;
}

export class FabricGUIDHoverProvider implements vscode.HoverProvider {
	private static _localCacheLoading: Promise<void> = undefined;
	private static _sessionCache: Map<string, iFabricItemDetails> = new Map<string, iFabricItemDetails>();

	constructor() {
		FabricGUIDHoverProvider._sessionCache = new Map<string, iFabricItemDetails>();
	}

	public static async register(context: vscode.ExtensionContext) {
		const hoverProvider = new FabricGUIDHoverProvider()
		context.subscriptions.push(vscode.languages.registerHoverProvider({ scheme: '*', language: '*' }, hoverProvider));
	}

	static async onDidOpenTextDocument(document: vscode.TextDocument): Promise<void> {
		if (document.uri.fsPath.endsWith('.platform') && document.uri.scheme === 'file') {
			await FabricGUIDHoverProvider.loadLocalPlatformFiles();
		}
	}

	/**
	 * Loads the GUIDs from the local `.platform` files into the cache - only once per session.
	 * @param showProgress `false` to hide the progress bar and the result messages (e.g. when called during publishing).
	 */
	public static async loadLocalPlatformFiles(showProgress: boolean = true): Promise<void> {
		if (!FabricGUIDHoverProvider._localCacheLoading) {
			ThisExtension.Logger.logInfo("Loading GUIDs from local '.platform' files ...");
			FabricGUIDHoverProvider._localCacheLoading = FabricPlatformParser.parsePlatformFiles(showProgress)
				.then(() => ThisExtension.Logger.logInfo("Finished loading GUIDs from local '.platform' files!"));
		}
		else if (showProgress) {
			ThisExtension.Logger.logInfo("GUIDs from local '.platform' files already loaded. you can use 'FabricStudio.Global.parsePlatformFiles' to force a reload.");
		}
		await FabricGUIDHoverProvider._localCacheLoading;
	}

	public async provideHover(
		document: vscode.TextDocument,
		position: vscode.Position,
		token: vscode.CancellationToken
	): Promise<vscode.Hover> {
		const range = document.getWordRangeAtPosition(position, GUID_REGEX);
		if (range) {
			const guid = document.getText(range);

			const itemDetails = FabricGUIDHoverProvider.getFabricObjectNameByGUID(guid);
			if (itemDetails) {
				const workspaceId = itemDetails.workspaceId || itemDetails.itemDefinition?.workspaceId;

				let openText = "";
				if (itemDetails.filePath) {
					const args = encodeURIComponent(JSON.stringify([itemDetails.filePath]));
					openText = `[Open local File](command:vscode.open?${args})`;
				}
				else if (itemDetails.canOpenInBrowser && itemDetails.browserLink) {
					const args = encodeURIComponent(JSON.stringify([itemDetails.browserLink]));
					openText = `[Open in Browser](command:vscode.open?${args})`;
				}
				let mdText = [`|Fabric Item Details|${openText}|`, `|---|---|`];
				//contents.push(new vscode.MarkdownString("**Fabric Studio**:"));
				if (itemDetails.itemName) {
					mdText.push(`|DisplayName|${itemDetails.itemName}|`);
				}
				if (itemDetails.itemType) {
					mdText.push(`|Type|${itemDetails.itemType}|`);
				}

				if (workspaceId && itemDetails.itemType.toUpperCase() !== "WORKSPACE") {
					const workspaceDetails = FabricGUIDHoverProvider.getFabricObjectNameByGUID(workspaceId);
					if (workspaceDetails && workspaceDetails.itemName) {
						mdText.push(`|Workspace|${workspaceDetails.itemName}|`);
					}
					mdText.push(`|WorkspaceId|\`${workspaceId}\`|`);
				}

				let md: vscode.MarkdownString = new vscode.MarkdownString(mdText.join('\n'));
				md.isTrusted = true;

				return new vscode.Hover(md, range);
			}
		}
	}

	public static getFabricObjectNameByGUID(guid: string): iFabricItemDetails {
		if (this._sessionCache.has(guid)) {
			return this._sessionCache.get(guid);
		}
		const itemDetails = ThisExtension.getGlobalState<iFabricItemDetails>(`fabricObjectName_${guid.toLowerCase()}`);
		if (itemDetails) {
			this._sessionCache.set(guid, itemDetails);
		}
		return itemDetails;
	}

	public static async cacheFabricObjectName(guid: string, definition: iFabricItemDetails): Promise<void> {
		if (!guid) {
			return;
		}
		this._sessionCache.set(guid, definition);
		await ThisExtension.setGlobalState(`fabricObjectName_${guid.toLowerCase()}`, definition);
	}

	public static async findById(): Promise<void> {
		const guid = await vscode.window.showInputBox({
			prompt: 'Enter the Fabric GUID to find',
			placeHolder: 'e.g., 123e4567-e89b-12d3-a456-426614174000',
		});
		if (!guid || !GUID_REGEX.test(guid)) {
			vscode.window.showErrorMessage('Invalid GUID format. Please enter a valid Fabric GUID.');
			return;
		}
		const itemDetails = this.getFabricObjectNameByGUID(guid);

		if (itemDetails) {
			let msg = `Found Fabric item with ID '${guid}': ${itemDetails.itemType} '${itemDetails.itemName}'`;
			const workspaceId = itemDetails.workspaceId || itemDetails.itemDefinition?.workspaceId;
			if (workspaceId) {
				const workspaceDetails = this.getFabricObjectNameByGUID(workspaceId);
				if (workspaceDetails && workspaceDetails.itemName) {
					msg += ` in Workspace '${workspaceDetails.itemName}' (ID: ${workspaceId})`;
				}
			}

			ThisExtension.Logger.logInfo(msg);
			const action = await vscode.window.showInformationMessage(msg, "Open in API Notebook");

			if (action && action == "Open in API Notebook") {
				FabricApiNotebookSerializer.openNewNotebook(itemDetails);
			}
		}
		else {
			vscode.window.showWarningMessage('No Fabric item found with the provided GUID.');
		}
	}
}