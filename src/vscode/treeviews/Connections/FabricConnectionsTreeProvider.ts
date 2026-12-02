import * as vscode from 'vscode';


import { ThisExtension } from '../../../ThisExtension';

import { iFabricApiConnection, iFabricApiGateway } from '../../../fabric/_types';
import { FabricApiService } from '../../../fabric/FabricApiService';
import { FabricConnectionTreeItem } from './FabricConnectionTreeItem';
import { FabricDragAndDropController } from '../../FabricDragAndDropController';
import { FabricConfiguration } from '../../configuration/FabricConfiguration';
import { FabricGateway } from './FabricGateway';
import { FabricConnection } from './FabricConnection';
import { FabricConnectionGenericFolder } from './FabricConnectionGenericFolder';
import { Helper } from '@utils/Helper';

// https://vshaxe.github.io/vscode-extern/vscode/TreeDataProvider.html
export class FabricConnectionsTreeProvider implements vscode.TreeDataProvider<FabricConnectionTreeItem> {

	private _filter: string;
	private _treeView: vscode.TreeView<FabricConnectionTreeItem>;
	private _previousSelection: { item: FabricConnectionTreeItem, time: number };
	private _onDidChangeTreeData: vscode.EventEmitter<FabricConnectionTreeItem | undefined> = new vscode.EventEmitter<FabricConnectionTreeItem | undefined>();
	readonly onDidChangeTreeData: vscode.Event<FabricConnectionTreeItem | undefined> = this._onDidChangeTreeData.event;

	constructor(context: vscode.ExtensionContext) {
		const view = vscode.window.createTreeView<FabricConnectionTreeItem>('FabricStudioConnections', {
			treeDataProvider: this,
			showCollapseAll: true,
			canSelectMany: true,
			dragAndDropController: new FabricDragAndDropController()
		});
		this._treeView = view;
		this._filter = FabricConfiguration.connectionFilter;
		context.subscriptions.push(view);

		view.onDidChangeSelection((event) => this._onDidChangeSelection(event.selection));

		ThisExtension.TreeViewConnections = this;
	}

	private async _onDidChangeSelection(items: readonly FabricConnectionTreeItem[]): Promise<void> {
	}

	public get Selection(): readonly FabricConnectionTreeItem[] {
		return this._treeView.selection;
	}

	async refresh(tree_item: FabricConnectionTreeItem = null, showInfoMessage: boolean = false): Promise<void> {
		if (showInfoMessage) {
			Helper.showTemporaryInformationMessage('Refreshing Fabric Connections ...');
		}

		// there are only two APIs that are the source for the whole treeview, so we clear their cache
		FabricApiService.clearCache("/v1/gateways");
		FabricApiService.clearCache("/v1/connections");

		// regardless of the item, we always need to refresh the whole tree, as the tree is built upon two root API calls
		this._onDidChangeTreeData.fire(undefined);
	}

	getTreeItem(element: FabricConnectionTreeItem): FabricConnectionTreeItem {
		return element;
	}

	getParent(element: FabricConnectionTreeItem): vscode.ProviderResult<FabricConnectionTreeItem> {
		return element.parent;
	}

	async getChildren(element?: FabricConnectionTreeItem): Promise<FabricConnectionTreeItem[]> {
		if (element != null && element != undefined) {
			return element.getChildren();
		}
		else {
			let children: FabricConnectionTreeItem[] = [];
			const regexFilter = this.filterRegEx;
			let treeItem: FabricConnectionGenericFolder;
			let gateways: Map<string, FabricConnectionGenericFolder> = new Map<string, FabricConnectionGenericFolder>();

			// seems like /myorg/ also works for guest accounts
			let gatewayList = await FabricApiService.getList<iFabricApiGateway>("/v1/gateways");
			if (gatewayList.error) {
				ThisExtension.Logger.logError(gatewayList.error.message);
				return [FabricConnectionTreeItem.ERROR_ITEM<FabricConnectionTreeItem>(gatewayList.error)];
			}
			else {
				for (let gateway of gatewayList.success) {
					treeItem = new FabricGateway(
						gateway
					);
					gateways.set(gateway.id, treeItem);
				}
			}

			let items = await FabricApiService.getList<iFabricApiConnection>("/v1/connections");

			if (items.error) {
				ThisExtension.Logger.logError(items.error.message);
				return [FabricConnectionTreeItem.ERROR_ITEM<FabricConnectionTreeItem>(items.error)];
			}
			else {
				let itemToAdd: FabricConnection;
				for (let item of items.success) {
					if (regexFilter) {
						const conn = JSON.stringify(item)
						const match = conn.match(regexFilter);
						if (!match) {
							ThisExtension.Logger.logInfo(`Skipping connection '${item.displayName}' (${item.id}) because it does not match the connection filter '${regexFilter}'.`);
							continue;
						}
					}

					let gateway = item.gatewayId;

					// for ShareableCloud connectsions, the gatewayId is not set, so we need to use the connectivityType to group them
					if (!gateways.has(gateway)) {
						if (["PersonalCloud", "ShareableCloud", "OnPremisesGatewayPersonal"].includes(item.connectivityType)) {
							gateway = item.connectivityType;
						}
						else if (["OnPremisesGateway"].includes(item.connectivityType)) {
							gateway = "OnPremisesGateway (use-only)";
						}

						if (!gateways.has(gateway)) {
							treeItem = new FabricConnectionGenericFolder(
								gateway,
								gateway,
								"Gateway",
								undefined,
								undefined,
								vscode.TreeItemCollapsibleState.Collapsed
							);

							gateways.set(gateway, treeItem);
						}
					}

					itemToAdd = new FabricConnection(item, gateways.get(gateway));

					let gatewayObj = gateways.get(gateway);
					gatewayObj.addChild(itemToAdd);
				}

				children = Array.from(gateways.values()).sort((a, b) => a.label.toString().localeCompare(b.label.toString()));
			}

			children = FabricConnectionTreeItem.handleEmptyItems(children, regexFilter);

			return children;
		}
	}

	public get filterRegEx(): RegExp {
		if (!(this._filter === undefined)) {
			return new RegExp(this._filter, "i");
		}
		if (FabricConfiguration.connectionFilter) {
			return FabricConfiguration.connectionFilterRegEx
		}
		return undefined;
	}

	async filter(): Promise<void> {
		const currentFilter = this._filter;

		const filter = await vscode.window.showInputBox({
			title: "Filter Connections",
			prompt: "Enter a filter to apply to the connections. All properties of the connection will be considered. Regular Expressions (RegEx) are supported. Leave empty to clear the filter.",
			placeHolder: "Enter a filter to apply to the connections",
			value: currentFilter
		});

		if (filter === undefined) {
			return;
		}

		this._filter = filter;
		FabricConfiguration.connectionFilter = filter;

		this.refresh(null, true);
	}
}
