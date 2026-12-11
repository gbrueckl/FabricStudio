import * as vscode from 'vscode';

import { ThisExtension } from '../../../ThisExtension';
import { iFabricApiItemShortcut } from '../../../fabric/_types';
import { FabricApiService } from '../../../fabric/FabricApiService';
import { FabricCommandBuilder } from '../../input/FabricCommandBuilder';
import { FabricQuickPickItem } from '../../input/FabricQuickPickItem';
import { FabricWorkspace } from './FabricWorkspace';
import { FabricItemShortcuts } from './FabricItemShortcuts';
import { FabricWorkspaceGenericViewer } from './FabricWorkspaceGenericViewer';

// https://vshaxe.github.io/vscode-extern/vscode/TreeItem.html
export class FabricItemShortcut extends FabricWorkspaceGenericViewer {
	constructor(
		definition: iFabricApiItemShortcut,
		parent: FabricItemShortcuts
	) {
		super(definition.name, parent, undefined, "ItemShortcut", true);

		this.id = parent.id + "/" + definition.name,

		this.itemDefinition = definition;
		this.tooltip = this.getToolTip(this.itemDefinition);
		this.description = this._description;

		this.iconPath = this.getIcon();
	}

	/* Overwritten properties from FabricApiTreeItem */
	getIcon(): vscode.ThemeIcon {
		return new vscode.ThemeIcon("link");
	}

	get _contextValue(): string {
		let orig: string = super._contextValue;

		let actions: string[] = ["BROWSE_IN_ONELAKE"];

		return orig + actions.join(",") + ",";
	}

	// description is show next to the label
	get _description(): string {
		if (this.itemDefinition) {
			const target = this.targetDetails
			if (["AdlsGen2", "GoogleCloudStorage", "AmazonS3"].includes(this.itemDefinition.target.type)) {
				return `${target.location}${target.subpath}`;
			}
			else if (["S3Compatible"].includes(this.itemDefinition.target.type)) {
				return `${target.location}${target.bucket}${target.subpath}`;
			}
			else if (["OneLake"].includes(this.itemDefinition.target.type)) {
				return `${target.path} in ${target.workspaceId}/${target.itemId}`;
			}
			else if (["ExternalDataShareTarget"].includes(this.itemDefinition.target.type)) {
				return `${target.connectionId}`;
			}
			else if (["Dataverse"].includes(this.itemDefinition.target.type)) {
				return `${target.environmentDomain} - ${target.deltaLakeFolder}/${target.tableName}`;
			}
		}
	}

	// LakehouseTable-specific funtions
	get itemDefinition(): iFabricApiItemShortcut {
		return this._itemDefinition;
	}

	set itemDefinition(value: iFabricApiItemShortcut) {
		this._itemDefinition = value;
	}

	get name(): string {
		return this.itemDefinition.name;
	}

	get path(): string {
		return this.itemDefinition.path;
	}

	get target(): object {
		return this.itemDefinition.target;
	}

	get targetDetails(): any {
		if (this.itemDefinition) {
			const targetType = this.itemDefinition.target.type
			const targetProperty = targetType[0].toLowerCase() + targetType.slice(1)
			return this.itemDefinition.target[targetProperty];
		}
	}

	get getDefinitionFromApi(): boolean {
		return false;
	}

	get parent(): FabricItemShortcuts {
		return this._parent as FabricItemShortcuts;
	}

	set parent(value: FabricItemShortcuts) {
		this._parent = value;
	}	

	// shortcuts cannot be updated via PATCH - they are created/overwritten via POST
	// https://learn.microsoft.com/en-us/rest/api/fabric/core/onelake-shortcuts/create-shortcut
	protected onSaveAction = async (savedContent: string): Promise<boolean> => {
		try {
			const confirmQp = await FabricCommandBuilder.showQuickPick(
				[new FabricQuickPickItem("yes"), new FabricQuickPickItem("no")],
				`Do you want to push your changes to the Fabric Service?`, undefined, undefined);
			let confirm = confirmQp?.value || "no";

			if (confirm !== "yes") {
				// no popup here - the failed save is shown to the user by VSCode
				ThisExtension.Logger.logWarning(`Publish to Fabric Service was cancelled by the user.`);
				return false;
			}

			const definition = JSON.parse(savedContent) as iFabricApiItemShortcut;
			// the API expects a CreatableShortcutTarget which does not contain the read-only "type" property
			const { type, ...target } = definition.target ?? {};
			const body = {
				name: definition.name,
				path: definition.path,
				target: target
			};

			if (body.name != this.itemDefinition.name || body.path != this.itemDefinition.path) {
				ThisExtension.Logger.logWarning(`Name or path of the shortcut changed - a new shortcut '${body.path}/${body.name}' will be created, the original shortcut '${this.itemDefinition.path}/${this.itemDefinition.name}' is not removed.`);
			}

			const endpoint = `${this.parent.apiPath}?shortcutConflictPolicy=CreateOrOverwrite`;
			const response = await FabricApiService.post<iFabricApiItemShortcut>(endpoint, body);
			if (response?.error) {
				// no popup here - the failed save is shown to the user by VSCode
				ThisExtension.Logger.logError(`Could not publish changes to Fabric Service: ${response.error.message}`);
				return false;
			}

			if (response?.success) {
				this.itemDefinition = response.success;
			}
			ThisExtension.Logger.logInfo(`Successfully published changes to the Fabric Service!`, 5000);
			return true;
		} catch (error) {
			const handledError = error instanceof Error ? error : new Error(String(error));
			ThisExtension.Logger.logError(`Could not publish changes to Fabric Service: ${handledError.message}`);
			return false;
		}
	}

	get oneLakeUri(): vscode.Uri {
		// onelake:/<WorkspaceName>/<ItemName>.<ItemType>
		const workspace = this.getParentByType<FabricWorkspace>("Workspace");
		const lakehouse = this.getParentByType<FabricWorkspace>("Lakehouse");

		return vscode.Uri.parse(`onelake://${workspace.itemId}/${lakehouse.itemId}/Tables/${this.itemName}`);
	}
}