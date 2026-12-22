const assert = require('assert');
const { getApi, describeWithFabric, findTreeItem, getWorkspaceTreeItem, workspaceId } = require('./helpers');

// outbound IP firewall rules and outbound gateway rules under the workspace settings
// the rules are only available if outbound access protection (OAP) is enabled for the workspace
// hence the write operations are tested against a stubbed API to not change the network policy of the test workspace
describeWithFabric('Workspace outbound rules', function () {
	let api;
	let workspace;

	before(async function () {
		api = await getApi();
		workspace = await getWorkspaceTreeItem(api);
	});

	async function getFolder(itemType) {
		const folder = await findTreeItem([workspace], node => node.itemType == itemType, 2);
		assert.ok(folder, `'${itemType}' not found under the workspace settings`);
		return folder;
	}

	it('Outbound IP Firewall Rules folder uses the correct API path and is read-only', async function () {
		const folder = await getFolder('WorkspaceOutboundIpFirewallRules');
		assert.strictEqual(folder.apiPath, `v1/workspaces/${workspaceId}/networking/communicationPolicy/outbound/ipFirewallRules/`);
		assert.strictEqual(folder.onSaveAction, undefined);
		// either the rules or an error item (if OAP is not enabled) - but must not throw
		assert.ok(Array.isArray(await folder.getChildren()));
	});

	it('Outbound Gateway Rules folder uses the correct API path and can be saved', async function () {
		const folder = await getFolder('WorkspaceOutboundGatewayRules');
		assert.strictEqual(folder.apiPath, `v1/workspaces/${workspaceId}/networking/communicationPolicy/outbound/gateways/`);
		assert.strictEqual(typeof folder.onSaveAction, 'function');
		assert.ok(Array.isArray(await folder.getChildren()));
	});

	describe('with stubbed API', function () {
		let ipFolder;
		let gatewayFolder;

		// resolve the folders before the API is stubbed as the stub does not return the workspace items
		before(async function () {
			ipFolder = await getFolder('WorkspaceOutboundIpFirewallRules');
			gatewayFolder = await getFolder('WorkspaceOutboundGatewayRules');
		});

		const gatewayA = '91c5ae74-e82d-4dd3-bfeb-6b1814030123';
		const gatewayB = '25bac802-080d-4f73-8a42-1b406eb1fceb';
		let originalGet;
		let originalPut;
		let originalPatch;
		let requests;

		beforeEach(function () {
			const service = api.FabricApiService;
			originalGet = service.get;
			originalPut = service.put;
			originalPatch = service.patch;
			requests = [];

			service.get = async (endpoint) => {
				if (endpoint.includes('/outbound/gateways')) {
					return { success: { defaultAction: 'Deny', allowedGateways: [{ id: gatewayA }, { id: gatewayB }] } };
				}
				if (endpoint.includes('/outbound/ipFirewallRules')) {
					return { success: { value: [{ id: 'f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f', type: 'Fqdn', host: 'contoso.example.com', ports: '443', status: 'Active' }] } };
				}
				if (endpoint.includes('gateways')) {
					return { success: { value: [{ id: gatewayA, displayName: 'Gateway A' }] } };
				}
				return { error: { errorCode: 'Unexpected', message: endpoint } };
			};
			service.put = async (endpoint, body) => { requests.push({ method: 'PUT', endpoint, body }); return { success: {} }; };
			service.patch = async (endpoint, body) => { requests.push({ method: 'PATCH', endpoint, body }); return { success: {} }; };
		});

		afterEach(function () {
			api.FabricApiService.get = originalGet;
			api.FabricApiService.put = originalPut;
			api.FabricApiService.patch = originalPatch;
		});

		it('lists the IP firewall rules', async function () {
			const folder = ipFolder;
			const rules = await folder.getChildren();
			assert.strictEqual(rules.length, 1);
			assert.strictEqual(rules[0].label, 'contoso.example.com');
			assert.strictEqual(rules[0].canDelete, true);
			assert.match(rules[0].contextValue, /,DELETE,/);
			assert.strictEqual(rules[0].apiPath, `v1/workspaces/${workspaceId}/networking/communicationPolicy/outbound/ipFirewallRules/f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f/`);
		});

		it('updating an IP firewall rule only sends the updatable properties', async function () {
			const [rule] = await ipFolder.getChildren();
			const { FabricCommandBuilder } = api;
			const originalQuickPick = FabricCommandBuilder.showQuickPick;
			FabricCommandBuilder.showQuickPick = async () => ({ value: 'yes' });
			try {
				const saved = await rule.onSaveAction(JSON.stringify({ ...rule.itemDefinition, ports: '443,1433' }));
				assert.strictEqual(saved, true);
				assert.deepStrictEqual(requests, [{ method: 'PATCH', endpoint: rule.apiPath, body: { ports: '443,1433' } }]);
			}
			finally {
				FabricCommandBuilder.showQuickPick = originalQuickPick;
			}
		});

		it('lists the allowed gateways with their names', async function () {
			const folder = gatewayFolder;
			const rules = await folder.getChildren();
			assert.deepStrictEqual(rules.map(r => r.itemId).sort(), [gatewayA, gatewayB].sort());
			assert.ok(rules.some(r => r.label == 'Gateway A'));
			assert.strictEqual(folder.description, 'Default: Deny');
		});

		it('deleting a gateway rule keeps the default action and the other gateways', async function () {
			const folder = gatewayFolder;
			const rules = await folder.getChildren();
			const ruleA = rules.find(r => r.itemId == gatewayA);

			const response = await ruleA.delete();

			assert.ok(!response.error);
			assert.deepStrictEqual(requests, [{
				method: 'PUT',
				endpoint: folder.apiPath,
				body: { defaultAction: 'Deny', allowedGateways: [{ id: gatewayB }] }
			}]);
		});

		it('setting gateway rules without a default action is rejected', async function () {
			const folder = gatewayFolder;
			const response = await folder.setRules({ allowedGateways: [] });
			assert.ok(response.error);
			assert.strictEqual(requests.length, 0);
		});
	});
});
