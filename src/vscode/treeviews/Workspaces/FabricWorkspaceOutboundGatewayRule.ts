import * as vscode from 'vscode';

import { iGenericApiResponse } from '@utils/_types';

import { FabricApiService } from '../../../fabric/FabricApiService';
import { iFabricApiWorkspaceOutboundGatewayRules } from '../../../fabric/_types';
import { FabricWorkspaceGenericViewer } from './FabricWorkspaceGenericViewer';
import type { FabricWorkspaceOutboundGatewayRules } from './FabricWorkspaceOutboundGatewayRules';

// a single gateway that is allowed by the outbound gateway rules of the workspace
// https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/get-outbound-gateway-rules
export class FabricWorkspaceOutboundGatewayRule extends FabricWorkspaceGenericViewer {
	constructor(
		gatewayId: string,
		gatewayName: string | undefined,
		parent: FabricWorkspaceOutboundGatewayRules
	) {
		super(gatewayName ?? gatewayId, parent, undefined, "WorkspaceOutboundGatewayRule", false);

		this.id = parent.id + "/" + gatewayId;
		this.itemId = gatewayId;
		this.itemDefinition = { id: gatewayId };
		this.tooltip = this.getToolTip({ id: gatewayId, displayName: gatewayName });
		this.description = this._description;
		this.contextValue = this._contextValue;

		this.iconPath = new vscode.ThemeIcon("pass-filled");
	}

	get canDelete(): boolean {
		return true;
	}

	get canOpenInBrowser(): boolean {
		return false;
	}

	get getDefinitionFromApi(): boolean {
		// there is no API endpoint for a single gateway rule
		return false;
	}

	get _description(): string {
		// show the ID if the label already shows the gateway name
		return this.label != this.itemId ? this.itemId : undefined;
	}

	// the single rule has no own endpoint - the API path points to the rules of the workspace
	get apiUrlPart(): string {
		return undefined;
	}

	// the API path is shared with the parent - make the temp file unique per gateway
	get tempFilePath(): string {
		return `${super.tempFilePath}/${this.itemId}`;
	}

	get parent(): FabricWorkspaceOutboundGatewayRules {
		return this._parent as FabricWorkspaceOutboundGatewayRules;
	}

	set parent(value: FabricWorkspaceOutboundGatewayRules) {
		this._parent = value;
	}

	// removes the gateway from allowedGateways and replaces the rules of the workspace
	// https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/set-outbound-gateway-rules
	public async delete(): Promise<iGenericApiResponse<any>> {
		// always read the latest rules as the PUT overwrites all of them
		const current = await FabricApiService.get<iFabricApiWorkspaceOutboundGatewayRules>(this.parent.apiPath, undefined, { raw: false, raiseErrorOnFailure: false, bypassCache: true });
		if (current.error) {
			return current;
		}

		return this.parent.setRules({
			defaultAction: current.success.defaultAction,
			allowedGateways: (current.success.allowedGateways ?? []).filter(gateway => gateway.id != this.itemId)
		});
	}
}
