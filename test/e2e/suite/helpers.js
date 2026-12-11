const vscode = require('vscode');

const EXTENSION_ID = 'GerhardBrueckl.fabricstudio';

const hasCredentials = process.env.FABRICSTUDIO_TEST_HAS_CREDENTIALS == '1';
const workspaceId = process.env.FABRICSTUDIO_TEST_WORKSPACE_ID;

// activates the extension and returns the internals it exposes in test mode (see activate() in src/extension.ts)
async function getApi() {
	const extension = vscode.extensions.getExtension(EXTENSION_ID);
	if (!extension) {
		throw new Error(`Extension '${EXTENSION_ID}' not found!`);
	}
	const api = await extension.activate();
	if (!api || !api.FabricApiService) {
		throw new Error(`Extension '${EXTENSION_ID}' did not return its test API - is it running in test mode?`);
	}
	return api;
}

// mocha: use `describeWithFabric(...)` for suites that need a service principal and test workspace
function describeWithFabric(title, fn) {
	return (hasCredentials ? describe : describe.skip)(title, fn);
}

// breadth-first search through the tree, only expanding folders (e.g. "Lakehouses", workspace folders, settings)
// and not the items themselves as loading their children triggers many API calls
async function findTreeItem(roots, predicate, maxDepth = 4) {
	let level = roots;
	for (let depth = 0; depth <= maxDepth && level.length > 0; depth++) {
		const next = [];
		for (const node of level) {
			if (predicate(node)) {
				return node;
			}
			const isFolder = typeof node.itemType == 'string'
				&& (node.itemType.endsWith('s') || node.itemType == 'WorkspaceFolder' || node.itemType == 'WorkspaceSettings');
			if (isFolder || depth == 0) {
				next.push(...(await node.getChildren()));
			}
		}
		level = next;
	}
	return undefined;
}

async function getWorkspaceTreeItem(api) {
	const workspaces = await api.ThisExtension.TreeViewWorkspaces.getChildren();
	const workspace = workspaces.find(w => w.itemId == workspaceId);
	if (!workspace) {
		throw new Error(`Test workspace '${workspaceId}' not found - does the service principal have access to it and is it assigned to a capacity?`);
	}
	return workspace;
}

function uniqueName(prefix) {
	return `${prefix}_${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;
}

// fails with the API error message instead of a generic assertion error
function expectSuccess(response, action) {
	if (!response || response.error) {
		throw new Error(`${action} failed: ${response?.error ? `${response.error.errorCode}: ${response.error.message}` : 'no response'}`);
	}
	return response.success;
}

module.exports = { EXTENSION_ID, hasCredentials, workspaceId, getApi, describeWithFabric, findTreeItem, getWorkspaceTreeItem, uniqueName, expectSuccess };
