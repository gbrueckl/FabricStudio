const assert = require('assert');
const vscode = require('vscode');
const { getApi } = require('./helpers');

// these tests do not need Fabric access
describe('Activation', function () {
	it('activates the extension and exposes the test API', async function () {
		const api = await getApi();
		assert.ok(api.ThisExtension.TreeViewWorkspaces, 'Workspaces tree view is not registered');
	});

	it('uses the service principal authentication provider', async function () {
		const api = await getApi();
		assert.strictEqual(api.FabricConfiguration.authenticationMode, 'ServicePrincipal');
		assert.strictEqual(api.FabricConfiguration.authenticationProvider, 'fabricstudio-serviceprincipal');
	});

	it('builds the token endpoint for the configured tenant instead of "common"', async function () {
		const api = await getApi();
		const tenantId = '00000000-1111-2222-3333-444444444444';
		assert.strictEqual(
			api.FabricConfiguration.getAuthenticationEndpointForTenant(tenantId),
			`https://login.microsoftonline.com/${tenantId}`
		);
	});

	it('registers the service principal sign-out command', async function () {
		const commands = await vscode.commands.getCommands(true);
		assert.ok(commands.includes('FabricStudio.signOutServicePrincipal'));
	});
});
