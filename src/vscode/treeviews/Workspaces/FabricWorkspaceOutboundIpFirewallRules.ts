import * as vscode from 'vscode';

import { Helper } from '@utils/Helper';

import { ThisExtension } from '../../../ThisExtension';
import { iFabricApiWorkspaceOutboundIpFirewallRule } from '../../../fabric/_types';
import { FabricApiService } from '../../../fabric/FabricApiService';
import { FabricWorkspaceTreeItem } from './FabricWorkspaceTreeItem';
import { FabricWorkspaceGenericFolder } from './FabricWorkspaceGenericFolder';
import { FabricWorkspaceOutboundIpFirewallRule } from './FabricWorkspaceOutboundIpFirewallRule';

// https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/list-outbound-ip-firewall-rules
// only available if outbound access protection is enabled for the workspace
export class FabricWorkspaceOutboundIpFirewallRules extends FabricWorkspaceGenericFolder {
	constructor(
		parent: FabricWorkspaceTreeItem
	) {
		super(`${parent.itemId}/outboundIpFirewallRules`, "Outbound IP Firewall Rules", "WorkspaceOutboundIpFirewallRules", parent, "networking/communicationPolicy/outbound/ipFirewallRules");

		this.id = parent.itemId + "/" + this.itemType.toString();
		this.iconPath = new vscode.ThemeIcon("shield");
		// the list itself cannot be updated - rules are updated individually
		this.onSaveAction = undefined;
	}

	async getChildren(element?: FabricWorkspaceTreeItem): Promise<FabricWorkspaceTreeItem[]> {
		if (element != null && element != undefined) {
			return element.getChildren();
		}
		else {
			let children: FabricWorkspaceOutboundIpFirewallRule[] = [];

			try {
				const items = await FabricApiService.getList<iFabricApiWorkspaceOutboundIpFirewallRule>(this.apiPath, { "include": "Status" });

				if (items.error) {
					ThisExtension.Logger.logError(items.error.message);
					return [FabricWorkspaceTreeItem.ERROR_ITEM<FabricWorkspaceTreeItem>(items.error)];
				}

				for (let item of items.success) {
					children.push(new FabricWorkspaceOutboundIpFirewallRule(item, this));
				}

				Helper.sortArrayByProperty(children, "label");
			}
			catch (e) {
				Helper.handleGetChildrenError(e, this.parent, "outbound IP firewall rules");
			}

			return children;
		}
	}
}
