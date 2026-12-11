const assert = require('assert');
const { getApi, describeWithFabric, workspaceId, getWorkspaceTreeItem, expectSuccess } = require('./helpers');

describeWithFabric('Service principal authentication', function () {
	it('calls the Fabric API with a service principal token', async function () {
		const api = await getApi();
		const workspace = expectSuccess(await api.FabricApiService.get(`/v1/workspaces/${workspaceId}`), 'Get workspace');
		assert.strictEqual(workspace.id, workspaceId);
	});

	it('shows the service principal as the signed-in identity', async function () {
		const api = await getApi();
		await api.FabricApiService.getHeaders();
		assert.match(api.FabricApiService.SessionUser, /^Service Principal /);
	});

	it('lists the test workspace in the Workspaces tree view', async function () {
		const api = await getApi();
		const workspace = await getWorkspaceTreeItem(api);
		assert.strictEqual(workspace.itemId, workspaceId);
	});
});
