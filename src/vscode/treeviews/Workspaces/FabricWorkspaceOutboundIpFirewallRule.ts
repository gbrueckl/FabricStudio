import * as vscode from 'vscode';

import { ThisExtension } from '../../../ThisExtension';
import { iFabricApiWorkspaceOutboundIpFirewallRule } from '../../../fabric/_types';
import { FabricApiService } from '../../../fabric/FabricApiService';
import { FabricCommandBuilder } from '../../input/FabricCommandBuilder';
import { FabricQuickPickItem } from '../../input/FabricQuickPickItem';
import { FabricWorkspaceTreeItem } from './FabricWorkspaceTreeItem';
import { FabricWorkspaceGenericViewer } from './FabricWorkspaceGenericViewer';

// https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/get-outbound-ip-firewall-rule
export class FabricWorkspaceOutboundIpFirewallRule extends FabricWorkspaceGenericViewer {
	constructor(
		definition: iFabricApiWorkspaceOutboundIpFirewallRule,
		parent: FabricWorkspaceTreeItem
	) {
		super(definition.host, parent, definition.id, "WorkspaceOutboundIpFirewallRule", true);

		this.id = parent.id + "/" + definition.id;
		this.itemId = definition.id;
		this.itemDefinition = definition;
		this.tooltip = this.getToolTip(definition);
		this.description = this._description;
		this.contextValue = this._contextValue;

		this.iconPath = this.getIcon();
	}

	get canDelete(): boolean {
		return true;
	}

	get _description(): string {
		if (!this.itemDefinition) {
			return undefined;
		}
		let description = `${this.itemDefinition.type} - Ports: ${this.itemDefinition.ports}`;
		if (this.itemDefinition.status) {
			description += ` - ${this.itemDefinition.status}`;
		}
		if (this.itemDefinition.enforcementErrorCode) {
			description += ` (${this.itemDefinition.enforcementErrorCode})`;
		}
		return description;
	}

	getIcon(): vscode.ThemeIcon {
		switch (this.itemDefinition?.status) {
			case "Active":
				return new vscode.ThemeIcon("pass-filled");
			case "Failed":
				return new vscode.ThemeIcon("error");
			case "Pending":
			case "Deleting":
				return new vscode.ThemeIcon("sync");
			default:
				return new vscode.ThemeIcon("shield");
		}
	}

	get itemDefinition(): iFabricApiWorkspaceOutboundIpFirewallRule {
		return this._itemDefinition;
	}

	set itemDefinition(value: iFabricApiWorkspaceOutboundIpFirewallRule) {
		this._itemDefinition = value;
	}

	// the GET response also contains read-only properties (id, status, ...) - only host, type and ports can be updated
	// https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/update-outbound-ip-firewall-rule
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

			const definition = JSON.parse(savedContent) as iFabricApiWorkspaceOutboundIpFirewallRule;
			let body: object = { ports: definition.ports };
			// type is only allowed/required if the host is supplied
			if (definition.host != this.itemDefinition.host || definition.type != this.itemDefinition.type) {
				body = { ...body, host: definition.host, type: definition.type };
			}

			const response = await FabricApiService.patch<iFabricApiWorkspaceOutboundIpFirewallRule>(this.apiPath, body);
			if (response?.error) {
				// no popup here - the failed save is shown to the user by VSCode
				ThisExtension.Logger.logError(`Could not publish changes to Fabric Service: ${response.error.message}`);
				return false;
			}
			ThisExtension.Logger.logInfo(`Successfully published changes to the Fabric Service!`, 5000);

			ThisExtension.refreshTreeView(this.treeProvider, this.parent, false, true);
			return true;
		} catch (error) {
			const handledError = error instanceof Error ? error : new Error(String(error));
			ThisExtension.Logger.logError(`Could not publish changes to Fabric Service: ${handledError.message}`);
			return false;
		}
	}
}
