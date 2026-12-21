const assert = require('assert');
const vscode = require('vscode');
const { getApi, describeWithFabric, workspaceId, uniqueName, expectSuccess } = require('./helpers');

async function invokeTool(name, input) {
	const result = await vscode.lm.invokeTool(name, { input, toolInvocationToken: undefined });
	return result.content.map(part => part.value).join('');
}

// these tests do not need Fabric access - only Microsoft Learn and GitHub (Fabric API specification)
describe('LLM tools', function () {
	before(async function () {
		await getApi();
	});

	describe('fabricstudio_describe_item_definition', function () {
		it('returns the definition parts of a lakehouse', async function () {
			const content = await invokeTool('fabricstudio_describe_item_definition', { itemType: 'Lakehouse' });
			assert.ok(content.includes('lakehouse.metadata.json'), 'definition part lakehouse.metadata.json not found');
			assert.ok(content.includes('Source: https://learn.microsoft.com/'), 'source URL not found');
			assert.ok(!content.startsWith('---'), 'front matter was not removed');
		});

		it('resolves Fabric API item type names', async function () {
			for (const [itemType, expected] of [['SemanticModel', 'semantic-model-definition'], ['SparkJobDefinition', 'spark-job-definition'], ['DataPipeline', 'datapipeline-definition']]) {
				const content = await invokeTool('fabricstudio_describe_item_definition', { itemType });
				assert.ok(content.includes(expected), `${itemType} did not resolve to ${expected}`);
			}
		});

		it('returns the overview and the documented item types without an item type', async function () {
			const content = await invokeTool('fabricstudio_describe_item_definition', {});
			assert.ok(content.includes('Documented item types:') && content.includes('Notebook'));
		});

		it('lists the documented item types for an unknown item type', async function () {
			await assert.rejects(
				invokeTool('fabricstudio_describe_item_definition', { itemType: 'NotAnItemType' }),
				error => error.message.includes('Documented item types:') && error.message.includes('Lakehouse')
			);
		});
	});

	describe('API write tools only accept their own HTTP method', function () {
		const postEndpoint = '/v1/workspaces/{workspaceId}/sqlEndpoints/{itemId}/upgradeMetadataSync';
		const patchEndpoint = '/v1/workspaces/{workspaceId}/items/{itemId}';
		const putEndpoint = '/v1/workspaces/{workspaceId}/networking/communicationPolicy';
		const parameters = { workspaceId: '00000000-0000-0000-0000-000000000000', itemId: '00000000-0000-0000-0000-000000000000' };

		for (const [tool, endpoint, hint] of [
			['fabricstudio_update_api_elements', postEndpoint, 'fabricStudioExecuteApiOperation'],
			['fabricstudio_execute_api_operation', patchEndpoint, 'fabricStudioUpdateApiElements'],
			['fabricstudio_set_api_elements', postEndpoint, 'fabricStudioExecuteApiOperation'],
			['fabricstudio_execute_api_operation', putEndpoint, 'fabricStudioSetApiElements']
		]) {
			it(`${tool} rejects ${endpoint}`, async function () {
				await assert.rejects(invokeTool(tool, { endpoint, parameters }), error => error.message.includes(hint));
			});
		}
	});

	describe('API write tools clear the cache of the changed element', function () {
		const guid = () => require('crypto').randomUUID();

		it('clears cached GET requests containing the element ID and its list', async function () {
			const api = await getApi();
			const [ws, sqlEndpoint, otherItem] = [guid(), guid(), guid()];
			const cache = api.FabricApiService._getCache;
			const paths = {
				status: `/v1/workspaces/${ws}/sqlEndpoints/${sqlEndpoint}/metadataSyncMigrationStatus`,
				otherPath: `/v1/workspaces/${ws}/lakehouses/${sqlEndpoint.toUpperCase()}`,
				list: `/v1/workspaces/${ws}/sqlEndpoints`,
				otherItem: `/v1/workspaces/${ws}/items/${otherItem}`,
				otherList: `/v1/workspaces/${ws}/lakehouses`,
				workspace: `/v1/workspaces/${ws}`
			};
			const key = path => api.FabricApiService.getFullUrl(path);
			try {
				for (const path of Object.values(paths)) {
					cache.set(key(path), Promise.resolve({ success: 'cached' }));
				}

				api.FabricApiService.clearCacheForChangedElement(`/v1/workspaces/${ws}/sqlEndpoints/${sqlEndpoint}/upgradeMetadataSync`);

				for (const name of ['status', 'otherPath', 'list']) {
					assert.ok(!cache.has(key(paths[name])), `${paths[name]} was not cleared`);
				}
				for (const name of ['otherItem', 'otherList', 'workspace']) {
					assert.ok(cache.has(key(paths[name])), `${paths[name]} was cleared`);
				}
			}
			finally {
				Object.values(paths).forEach(path => cache.delete(key(path)));
			}
		});
	});

	describe('API delete tool clears the cache of the parent element', function () {
		const guid = () => require('crypto').randomUUID();

		it('clears all cached GET requests of the parent element', async function () {
			const api = await getApi();
			const [ws, item, otherWs] = [guid(), guid(), guid()];
			const cache = api.FabricApiService._getCache;
			const paths = {
				item: `/v1/workspaces/${ws}/lakehouses/${item}`,
				typeList: `/v1/workspaces/${ws}/lakehouses`,
				itemList: `/v1/workspaces/${ws}/items`,
				folders: `/v1/workspaces/${ws}/folders`,
				otherWorkspace: `/v1/workspaces/${otherWs}/lakehouses`
			};
			const key = path => api.FabricApiService.getFullUrl(path);
			try {
				for (const path of Object.values(paths)) {
					cache.set(key(path), Promise.resolve({ success: 'cached' }));
				}

				api.FabricApiService.clearCacheForDeletedElement(`/v1/workspaces/${ws}/items/${item}`);

				for (const name of ['item', 'typeList', 'itemList', 'folders']) {
					assert.ok(!cache.has(key(paths[name])), `${paths[name]} was not cleared`);
				}
				assert.ok(cache.has(key(paths.otherWorkspace)), `${paths.otherWorkspace} was cleared`);
			}
			finally {
				Object.values(paths).forEach(path => cache.delete(key(path)));
			}
		});
	});

	describeWithFabric('API write tools with Fabric', function () {
		let api;
		let lakehouse;

		before(async function () {
			api = await getApi();
			lakehouse = expectSuccess(await api.FabricApiService.post(`/v1/workspaces/${workspaceId}/lakehouses`, { displayName: uniqueName('fs_e2e_llm') }), 'Create lakehouse');
		});

		after(async function () {
			if (lakehouse?.id) {
				const response = await api.FabricApiService.delete(`/v1/workspaces/${workspaceId}/items/${lakehouse.id}`);
				if (response?.error) {
					console.warn(`Could not delete test lakehouse '${lakehouse.displayName}': ${response.error.message}`);
				}
			}
		});

		it('GET returns the updated value after an update via a different endpoint', async function () {
			const getLakehouse = async () => JSON.parse(await invokeTool('fabricstudio_get_api_element', {
				endpoint: '/v1/workspaces/{workspaceId}/lakehouses/{lakehouseId}',
				parameters: { workspaceId, lakehouseId: lakehouse.id }
			}));
			const description = (await getLakehouse()).result.description;
			const newDescription = `updated by e2e test ${Date.now()}`;
			assert.notStrictEqual(description, newDescription);

			await invokeTool('fabricstudio_update_api_elements', {
				endpoint: '/v1/workspaces/{workspaceId}/items/{itemId}',
				parameters: { workspaceId, itemId: lakehouse.id },
				body: { description: newDescription }
			});

			const updated = await getLakehouse();
			assert.strictEqual(updated.result.description, newDescription);
		});

		it('LIST does not return an element deleted via a different endpoint', async function () {
			const listLakehouses = async () => JSON.parse(await invokeTool('fabricstudio_list_api_elements', {
				endpoint: '/v1/workspaces/{workspaceId}/lakehouses',
				parameters: { workspaceId }
			})).elements.map(element => element.id);
			assert.ok((await listLakehouses()).includes(lakehouse.id), 'lakehouse not listed before the delete');

			await invokeTool('fabricstudio_delete_api_elements', {
				endpoint: '/v1/workspaces/{workspaceId}/items/{itemId}',
				parameters: { workspaceId, itemId: lakehouse.id }
			});
			const deletedId = lakehouse.id;
			lakehouse = undefined; // already deleted - nothing to clean up

			assert.ok(!(await listLakehouses()).includes(deletedId), 'deleted lakehouse is still listed');
		});
	});
});
