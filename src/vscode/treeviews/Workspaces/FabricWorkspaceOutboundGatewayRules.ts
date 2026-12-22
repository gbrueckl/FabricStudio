import * as vscode from 'vscode';

import { Helper } from '@utils/Helper';
import { iGenericApiResponse } from '@utils/_types';

import { ThisExtension } from '../../../ThisExtension';
import { iFabricApiWorkspaceOutboundGatewayRules } from '../../../fabric/_types';
import { FabricApiService } from '../../../fabric/FabricApiService';
import { FabricCommandBuilder } from '../../input/FabricCommandBuilder';
import { FabricQuickPickItem } from '../../input/FabricQuickPickItem';
import { FabricWorkspaceTreeItem } from './FabricWorkspaceTreeItem';
import { FabricWorkspaceGenericFolder } from './FabricWorkspaceGenericFolder';
import { FabricWorkspaceOutboundGatewayRule } from './FabricWorkspaceOutboundGatewayRule';

// https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/get-outbound-gateway-rules
// only available if outbound access protection is enabled for the workspace
// the rules are a single object (defaultAction + allowedGateways) which can only be replaced as a whole via PUT
export class FabricWorkspaceOutboundGatewayRules extends FabricWorkspaceGenericFolder {
	constructor(
		parent: FabricWorkspaceTreeItem
	) {
		super(`${parent.itemId}/outboundGatewayRules`, "Outbound Gateway Rules", "WorkspaceOutboundGatewayRules", parent, "networking/communicationPolicy/outbound/gateways");

		this.id = parent.itemId + "/" + this.itemType.toString();
		this.iconPath = new vscode.ThemeIcon("shield");
	}

	get _description(): string {
		if (this.itemDefinition?.defaultAction) {
			return `Default: ${this.itemDefinition.defaultAction}`;
		}
		return "";
	}

	get itemDefinition(): iFabricApiWorkspaceOutboundGatewayRules {
		return this._itemDefinition;
	}

	set itemDefinition(value: iFabricApiWorkspaceOutboundGatewayRules) {
		this._itemDefinition = value;
	}

	async getChildren(element?: FabricWorkspaceTreeItem): Promise<FabricWorkspaceTreeItem[]> {
		if (element != null && element != undefined) {
			return element.getChildren();
		}
		else {
			let children: FabricWorkspaceOutboundGatewayRule[] = [];

			try {
				const response = await FabricApiService.get<iFabricApiWorkspaceOutboundGatewayRules>(this.apiPath);

				if (response.error) {
					ThisExtension.Logger.logError(response.error.message);
					return [FabricWorkspaceTreeItem.ERROR_ITEM<FabricWorkspaceTreeItem>(response.error)];
				}

				this.itemDefinition = response.success;
				this.description = this._description;

				const gatewayNames = await this.getGatewayNames();

				for (let gateway of response.success.allowedGateways ?? []) {
					children.push(new FabricWorkspaceOutboundGatewayRule(gateway.id, gatewayNames.get(gateway.id), this));
				}

				Helper.sortArrayByProperty(children, "label");
			}
			catch (e) {
				Helper.handleGetChildrenError(e, this.parent, "outbound gateway rules");
			}

			return children;
		}
	}

	// best effort - the rules only contain the gateway IDs, the names are only available if the user has access to the gateway
	private async getGatewayNames(): Promise<Map<string, string>> {
		const names = new Map<string, string>();
		try {
			const gateways = await FabricApiService.getList<{ id: string, displayName?: string }>("v1/gateways");
			for (let gateway of gateways.success ?? []) {
				if (gateway?.displayName) {
					names.set(gateway.id, gateway.displayName);
				}
			}
		}
		catch (e) {
			ThisExtension.Logger.logWarning(`Could not load gateway names: ${e}`);
		}
		return names;
	}

	// overwrites all outbound gateway rules of the workspace
	// https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/set-outbound-gateway-rules
	public async setRules(rules: iFabricApiWorkspaceOutboundGatewayRules): Promise<iGenericApiResponse<any>> {
		if (!rules?.defaultAction) {
			// if omitted, the API defaults to "Allow" which would unintentionally permit all gateways
			return { error: { errorCode: "MissingDefaultAction", message: "'defaultAction' must be specified explicitly ('Allow' or 'Deny')!" } };
		}
		const body: iFabricApiWorkspaceOutboundGatewayRules = {
			defaultAction: rules.defaultAction,
			allowedGateways: (rules.allowedGateways ?? []).map(gateway => ({ id: gateway.id }))
		};
		const response = await FabricApiService.put(this.apiPath, body);
		FabricApiService.clearCache(this.apiPath);
		return response;
	}

	protected onSaveAction = async (savedContent: string): Promise<boolean> => {
		try {
			const confirmQp = await FabricCommandBuilder.showQuickPick(
				[new FabricQuickPickItem("yes"), new FabricQuickPickItem("no")],
				`Do you want to push your changes to the Fabric Service? This replaces all outbound gateway rules of the workspace!`, undefined, undefined);
			let confirm = confirmQp?.value || "no";

			if (confirm !== "yes") {
				// no popup here - the failed save is shown to the user by VSCode
				ThisExtension.Logger.logWarning(`Publish to Fabric Service was cancelled by the user.`);
				return false;
			}

			const response = await this.setRules(JSON.parse(savedContent) as iFabricApiWorkspaceOutboundGatewayRules);
			if (response?.error) {
				// no popup here - the failed save is shown to the user by VSCode
				ThisExtension.Logger.logError(`Could not publish changes to Fabric Service: ${response.error.message}`);
				return false;
			}
			ThisExtension.Logger.logInfo(`Successfully published changes to the Fabric Service!`, 5000);

			ThisExtension.refreshTreeView(this.treeProvider, this, false, true);
			return true;
		} catch (error) {
			const handledError = error instanceof Error ? error : new Error(String(error));
			ThisExtension.Logger.logError(`Could not publish changes to Fabric Service: ${handledError.message}`);
			return false;
		}
	}
}
