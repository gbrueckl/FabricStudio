const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vscode = require('vscode');
const { getApi } = require('./helpers');

const CELLS = [
	{ kind: 1, value: 'Some *markdown*', languageId: 'markdown' },
	{ kind: 2, value: '%cmd\nSET API_PATH = workspaces/1234', languageId: 'fabric-api' },
	{ kind: 2, value: 'GET ./items', languageId: 'fabric-api' }
];

// these tests do not need Fabric access
describe('API notebook serializer', function () {
	this.timeout(30000);

	afterEach(async function () {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	});

	it('reads cells and context and writes them back without session specific values', async function () {
		await getApi();
		const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fabricstudio-')), 'test.fabnb');
		fs.writeFileSync(file, JSON.stringify({
			cells: CELLS,
			metadata: {
				custom: 'value',
				context: {
					apiRootPath: 'workspaces/1234',
					variables: { MYVAR: 'abc' },
					// written by older versions - must not be restored or saved again
					uri: { $mid: 1, path: '/some/old/location/test.fabnb', scheme: 'file' }
				}
			}
		}));

		const uri = vscode.Uri.file(file);
		const notebook = await vscode.workspace.openNotebookDocument(uri);
		await vscode.window.showNotebookDocument(notebook);
		assert.strictEqual(notebook.notebookType, 'fabric-api-notebook');
		assert.ok(notebook.metadata.guid, 'notebook has no session guid');
		assert.strictEqual(notebook.metadata.context, undefined);
		assert.deepStrictEqual(notebook.getCells().map(c => ({ kind: c.kind, value: c.document.getText(), languageId: c.document.languageId })), CELLS);

		// make the notebook dirty without changing its content, then save to run the serializer
		const original = { ...notebook.metadata };
		for (const metadata of [{ ...original, e2e: true }, original]) {
			const edit = new vscode.WorkspaceEdit();
			edit.set(uri, [vscode.NotebookEdit.updateNotebookMetadata(metadata)]);
			await vscode.workspace.applyEdit(edit);
		}
		await notebook.save();

		const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
		assert.deepStrictEqual(saved.cells.map(c => ({ kind: c.kind, value: c.value, languageId: c.languageId })), CELLS);
		assert.strictEqual(saved.metadata.custom, 'value');
		assert.strictEqual(saved.metadata.guid, undefined);
		assert.deepStrictEqual(saved.metadata.context, { apiRootPath: 'workspaces/1234', variables: { MYVAR: 'abc' } });

		// the session guid must survive the save so the kernel still finds the context
		assert.strictEqual(notebook.metadata.guid, original.guid);
	});
});
