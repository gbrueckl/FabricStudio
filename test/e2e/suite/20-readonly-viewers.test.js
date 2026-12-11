const assert = require('assert');
const { getApi, describeWithFabric, findTreeItem, getWorkspaceTreeItem } = require('./helpers');

// viewers whose API does not support PATCH must not try to publish changes on save
describeWithFabric('Workspace settings viewers', function () {
	let workspace;

	before(async function () {
		workspace = await getWorkspaceTreeItem(await getApi());
	});

	async function getViewer(label) {
		const viewer = await findTreeItem([workspace], node => node.label == label, 2);
		assert.ok(viewer, `'${label}' not found under the workspace settings`);
		return viewer;
	}

	it('OneLake Settings is read-only', async function () {
		const viewer = await getViewer('OneLake Settings');
		assert.strictEqual(viewer.onSaveAction, undefined);
	});

	it('Spark Settings can be saved', async function () {
		const viewer = await getViewer('Spark Settings');
		assert.strictEqual(typeof viewer.onSaveAction, 'function');
	});
});
