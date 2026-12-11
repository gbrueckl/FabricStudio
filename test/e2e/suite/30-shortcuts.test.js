const assert = require('assert');
const { getApi, describeWithFabric, workspaceId, findTreeItem, getWorkspaceTreeItem, uniqueName, expectSuccess } = require('./helpers');

// https://github.com/gbrueckl/FabricStudio/issues/105
describeWithFabric('Lakehouse shortcuts', function () {
	const SHORTCUT_PATH = 'Files';
	const SHORTCUT_NAME = 'e2e_shortcut';

	let api;
	let sourceLakehouse;
	let targetLakehouse;
	let originalShowQuickPick;

	before(async function () {
		api = await getApi();

		const name = uniqueName('fs_e2e');
		sourceLakehouse = expectSuccess(await api.FabricApiService.post(`/v1/workspaces/${workspaceId}/lakehouses`, { displayName: `${name}_source` }), 'Create source lakehouse');
		targetLakehouse = expectSuccess(await api.FabricApiService.post(`/v1/workspaces/${workspaceId}/lakehouses`, { displayName: `${name}_target` }), 'Create target lakehouse');

		expectSuccess(await api.FabricApiService.post(`/v1/workspaces/${workspaceId}/items/${targetLakehouse.id}/shortcuts`, {
			path: SHORTCUT_PATH,
			name: SHORTCUT_NAME,
			target: { oneLake: { workspaceId: workspaceId, itemId: sourceLakehouse.id, path: 'Files' } }
		}), 'Create shortcut');

		// the tree view would otherwise show cached results from before the items were created
		api.FabricApiService.clearCache(`/v1/workspaces/${workspaceId}`);

		// confirm the "push your changes to the Fabric Service?" prompt
		originalShowQuickPick = api.FabricCommandBuilder.showQuickPick;
		api.FabricCommandBuilder.showQuickPick = async () => ({ value: 'yes' });
	});

	after(async function () {
		if (originalShowQuickPick) {
			api.FabricCommandBuilder.showQuickPick = originalShowQuickPick;
		}
		for (const lakehouse of [targetLakehouse, sourceLakehouse]) {
			if (lakehouse?.id) {
				const response = await api.FabricApiService.delete(`/v1/workspaces/${workspaceId}/items/${lakehouse.id}`);
				if (response?.error) {
					console.warn(`Could not delete test lakehouse '${lakehouse.displayName}': ${response.error.message}`);
				}
			}
		}
	});

	it('saves an edited shortcut definition', async function () {
		const workspace = await getWorkspaceTreeItem(api);
		const lakehouse = await findTreeItem([workspace], node => node.itemId == targetLakehouse.id);
		assert.ok(lakehouse, `Lakehouse '${targetLakehouse.displayName}' not found in the tree view`);

		const shortcuts = (await lakehouse.getChildren()).find(node => node.itemType == 'ItemShortcuts');
		assert.ok(shortcuts, 'Shortcuts folder not found under the lakehouse');
		const shortcut = (await shortcuts.getChildren()).find(node => node.label == SHORTCUT_NAME);
		assert.ok(shortcut, `Shortcut '${SHORTCUT_NAME}' not found`);

		// same as editing the JSON shown by "Show Definition" and saving it
		const definition = JSON.parse(JSON.stringify(shortcut.itemDefinition));
		definition.target.oneLake.path = 'Tables';
		const saved = await shortcut.onSaveAction(JSON.stringify(definition, null, '\t'));
		assert.strictEqual(saved, true, 'Saving the shortcut failed - see the Fabric Studio output for details');

		const updated = expectSuccess(
			await api.FabricApiService.get(`/v1/workspaces/${workspaceId}/items/${targetLakehouse.id}/shortcuts/${SHORTCUT_PATH}/${SHORTCUT_NAME}`),
			'Get shortcut');
		assert.strictEqual(updated.target.oneLake.path, 'Tables');
	});
});
