const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vscode = require('vscode');
const { getApi } = require('./helpers');

const CASES = [
	{
		name: 'PySpark',
		fileName: 'notebook-content.py',
		source: [
			'# Fabric notebook source',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "kernel_info": {',
			'# META     "name": "synapse_pyspark"',
			'# META   }',
			'# META }',
			'',
			'# MARKDOWN ********************',
			'',
			'# # Calling the initial utils notebook',
			'# ',
			'# Some *text*',
			'',
			'# CELL ********************',
			'',
			'print("hello")',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "synapse_pyspark"',
			'# META }'
		].join('\n'),
		notebookMetadata: { kernel_info: { name: 'synapse_pyspark' } },
		cells: [
			{ kind: vscode.NotebookCellKind.Markup, text: '# Calling the initial utils notebook\n\nSome *text*' },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: 'print("hello")', metadata: { language: 'python', language_group: 'synapse_pyspark' } }
		]
	},
	{
		name: 'SQL',
		fileName: 'notebook-content.sql',
		source: [
			'-- Fabric notebook source',
			'',
			'-- METADATA ********************',
			'',
			'-- META {',
			'-- META   "kernel_info": {',
			'-- META     "name": "synapse_pyspark"',
			'-- META   },',
			'-- META   "dependencies": {',
			'-- META     "lakehouse": {',
			'-- META       "default_lakehouse": "e6cd5e3d-10ca-461b-8465-9c13531bef61",',
			'-- META       "default_lakehouse_name": "MyFirstLakehouse",',
			'-- META       "default_lakehouse_workspace_id": "f5474d5d-5ab8-4207-96ac-0c747f57b3da",',
			'-- META       "known_lakehouses": [',
			'-- META         {',
			'-- META           "id": "e442f60b-2b49-48d4-9ac3-d2fc9547060f"',
			'-- META         },',
			'-- META         {',
			'-- META           "id": "e6cd5e3d-10ca-461b-8465-9c13531bef61"',
			'-- META         },',
			'-- META         {',
			'-- META           "id": "759b7585-4017-49a0-b7ac-dbea439ff32d"',
			'-- META         }',
			'-- META       ]',
			'-- META     }',
			'-- META   }',
			'-- META }',
			'',
			'-- MARKDOWN ********************',
			'',
			'-- # This is a SQL Notebook',
			'',
			'-- CELL ********************',
			'',
			'SELECT *',
			'FROM dimaccount',
			'',
			'-- METADATA ********************',
			'',
			'-- META {',
			'-- META   "language": "sparksql",',
			'-- META   "language_group": "synapse_pyspark"',
			'-- META }',
			'',
			'-- MARKDOWN ********************',
			'',
			'-- # This is a PySpark magic',
			'',
			'-- CELL ********************',
			'',
			'-- MAGIC %%pyspark',
			'-- MAGIC df = spark.sql("SELECT * FROM dimaccount")',
			'-- MAGIC display(df)',
			'',
			'-- METADATA ********************',
			'',
			'-- META {',
			'-- META   "language": "python",',
			'-- META   "language_group": "synapse_pyspark"',
			'-- META }'
		].join('\n'),
		notebookMetadata: { kernel_info: { name: 'synapse_pyspark' } },
		cells: [
			{ kind: vscode.NotebookCellKind.Markup, text: '# This is a SQL Notebook' },
			{ kind: vscode.NotebookCellKind.Code, language: 'sql', text: 'SELECT *\nFROM dimaccount', metadata: { language: 'sparksql', language_group: 'synapse_pyspark' } },
			{ kind: vscode.NotebookCellKind.Markup, text: '# This is a PySpark magic' },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: '%%pyspark\ndf = spark.sql("SELECT * FROM dimaccount")\ndisplay(df)', metadata: { magic: '%%pyspark', language: 'python', language_group: 'synapse_pyspark' } }
		]
	},
	{
		name: 'PySpark with parameters cell',
		fileName: 'notebook-content.py',
		source: [
			'# Fabric notebook source',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "kernel_info": {',
			'# META     "name": "synapse_pyspark"',
			'# META   },',
			'# META   "dependencies": {',
			'# META     "lakehouse": {',
			'# META       "default_lakehouse": "5290ada1-a061-41b5-acb9-c70bd9012d36",',
			'# META       "default_lakehouse_name": "curated",',
			'# META       "default_lakehouse_workspace_id": "2fbf4661-f142-41a0-b565-763382099016",',
			'# META       "known_lakehouses": [',
			'# META         {',
			'# META           "id": "de586521-bf97-4611-bfad-7317926f41d8"',
			'# META         },',
			'# META         {',
			'# META           "id": "5290ada1-a061-41b5-acb9-c70bd9012d36"',
			'# META         }',
			'# META       ]',
			'# META     }',
			'# META   }',
			'# META }',
			'',
			'# MARKDOWN ********************',
			'',
			'# # Parameters for the notebook',
			'# ',
			'# Parameter cell used to pass in variables form parent notebooks / synapse pipelines.',
			'',
			'# PARAMETERS CELL ********************',
			'',
			'param_load_timestamp = "2026-10-15T22:00:00Z"',
			'param_load_group = "LedgerTransactions"',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "synapse_pyspark"',
			'# META }',
			'',
			'# CELL ********************',
			'',
			'# Do not change',
			'# This notebook only supports full load',
			'param_load_type = "Full"',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "synapse_pyspark"',
			'# META }'
		].join('\n'),
		notebookMetadata: { kernel_info: { name: 'synapse_pyspark' } },
		cells: [
			{ kind: vscode.NotebookCellKind.Markup, text: '# Parameters for the notebook\n\nParameter cell used to pass in variables form parent notebooks / synapse pipelines.' },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: 'param_load_timestamp = "2026-10-15T22:00:00Z"\nparam_load_group = "LedgerTransactions"', metadata: { parameterCell: true, language: 'python', language_group: 'synapse_pyspark' } },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: '# Do not change\n# This notebook only supports full load\nparam_load_type = "Full"', metadata: { language: 'python', language_group: 'synapse_pyspark' } }
		]
	},
	{
		name: 'Scala',
		fileName: 'notebook-content.scala',
		source: [
			'// Fabric notebook source',
			'',
			'// METADATA ********************',
			'',
			'// META {',
			'// META   "kernel_info": {',
			'// META     "name": "synapse_pyspark"',
			'// META   }',
			'// META }',
			'',
			'// MARKDOWN ********************',
			'',
			'// # This is a Scala Notebook',
			'',
			'// CELL ********************',
			'',
			'val df = spark.sql("SELECT * FROM dimaccount")',
			'display(df)',
			'',
			'// METADATA ********************',
			'',
			'// META {',
			'// META   "language": "scala",',
			'// META   "language_group": "synapse_pyspark"',
			'// META }',
			'',
			'// CELL ********************',
			'',
			'// MAGIC %%sql',
			'// MAGIC SELECT * FROM dimaccount',
			'',
			'// METADATA ********************',
			'',
			'// META {',
			'// META   "language": "sparksql",',
			'// META   "language_group": "synapse_pyspark"',
			'// META }'
		].join('\n'),
		notebookMetadata: { kernel_info: { name: 'synapse_pyspark' } },
		cells: [
			{ kind: vscode.NotebookCellKind.Markup, text: '# This is a Scala Notebook' },
			{ kind: vscode.NotebookCellKind.Code, language: 'scala', kernelKind: 'spark', text: 'val df = spark.sql("SELECT * FROM dimaccount")\ndisplay(df)', metadata: { language: 'scala', language_group: 'synapse_pyspark' } },
			{ kind: vscode.NotebookCellKind.Code, language: 'sql', kernelKind: 'sql', text: '%%sql\nSELECT * FROM dimaccount', metadata: { magic: '%%sql', language: 'sparksql', language_group: 'synapse_pyspark' } }
		]
	},
	{
		name: 'R',
		fileName: 'notebook-content.r',
		// starts with a magic cell and uses "=" for assignments - the language must be detected from the metadata of the first code cell without a magic
		source: [
			'# Fabric notebook source',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "kernel_info": {',
			'# META     "name": "synapse_pyspark"',
			'# META   }',
			'# META }',
			'',
			'# MARKDOWN ********************',
			'',
			'# # This is a R Notebook',
			'',
			'# CELL ********************',
			'',
			'# MAGIC %%pyspark',
			'# MAGIC df = spark.sql("SELECT * FROM dimaccount")',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "synapse_pyspark"',
			'# META }',
			'',
			'# CELL ********************',
			'',
			'df = sql("SELECT * FROM dimaccount")',
			'head(df, n = 10)',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "r",',
			'# META   "language_group": "synapse_pyspark"',
			'# META }'
		].join('\n'),
		notebookMetadata: { kernel_info: { name: 'synapse_pyspark' } },
		cells: [
			{ kind: vscode.NotebookCellKind.Markup, text: '# This is a R Notebook' },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', kernelKind: 'pyspark', text: '%%pyspark\ndf = spark.sql("SELECT * FROM dimaccount")', metadata: { magic: '%%pyspark', language: 'python', language_group: 'synapse_pyspark' } },
			{ kind: vscode.NotebookCellKind.Code, language: 'r', kernelKind: 'sparkr', text: 'df = sql("SELECT * FROM dimaccount")\nhead(df, n = 10)', metadata: { language: 'r', language_group: 'synapse_pyspark' } }
		]
	},
	{
		name: 'Python (Jupyter)',
		fileName: 'notebook-content.py',
		source: [
			'# Fabric notebook source',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "kernel_info": {',
			'# META     "name": "jupyter",',
			'# META     "jupyter_kernel_name": "python3.12"',
			'# META   },',
			'# META   "dependencies": {}',
			'# META }',
			'',
			'# MARKDOWN ********************',
			'',
			'# # This is a regular Python notebooks',
			'',
			'# CELL ********************',
			'',
			'print("Hello World!")',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "jupyter_python"',
			'# META }',
			'',
			'# CELL ********************',
			'',
			'import datetime',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "jupyter_python"',
			'# META }'
		].join('\n'),
		notebookMetadata: { kernel_info: { name: 'jupyter', jupyter_kernel_name: 'python3.12' }, dependencies: {} },
		cells: [
			{ kind: vscode.NotebookCellKind.Markup, text: '# This is a regular Python notebooks' },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: 'print("Hello World!")', metadata: { language: 'python', language_group: 'jupyter_python' } },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: 'import datetime', metadata: { language: 'python', language_group: 'jupyter_python' } }
		]
	},
	{
		name: 'PySpark with non-language magic',
		fileName: 'notebook-content.py',
		source: [
			'# Fabric notebook source',
			'',
			'# CELL ********************',
			'',
			'# MAGIC %%configure',
			'# MAGIC {',
			'# MAGIC   "driverMemory": "28g"',
			'# MAGIC }',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "synapse_pyspark"',
			'# META }',
			'',
			'# CELL ********************',
			'',
			'print(1)',
			'',
			'# METADATA ********************',
			'',
			'# META {',
			'# META   "language": "python",',
			'# META   "language_group": "synapse_pyspark"',
			'# META }'
		].join('\n'),
		notebookMetadata: {},
		cells: [
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: '%%configure\n{\n  "driverMemory": "28g"\n}', metadata: { magic: '%%configure', language: 'python', language_group: 'synapse_pyspark' } },
			{ kind: vscode.NotebookCellKind.Code, language: 'python', text: 'print(1)', metadata: { language: 'python', language_group: 'synapse_pyspark' } }
		]
	}
];

// these tests do not need Fabric access
describe('Spark notebook serializer', function () {
	this.timeout(30000);

	let folder;

	before(async function () {
		await getApi();
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fabricstudio-'));
	});

	afterEach(async function () {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	});

	for (const testCase of CASES) {
		it(`reads cells and metadata and writes them back unchanged (${testCase.name})`, async function () {
			const file = path.join(folder, testCase.fileName);
			fs.writeFileSync(file, testCase.source);

			const uri = vscode.Uri.file(file);
			await vscode.commands.executeCommand('vscode.openWith', uri, 'fabric-spark-notebook');
			const notebook = vscode.window.activeNotebookEditor?.notebook;
			assert.ok(notebook, 'notebook was not opened');

			for (const [key, value] of Object.entries(testCase.notebookMetadata)) {
				assert.deepStrictEqual(notebook.metadata[key], value, `notebook metadata '${key}'`);
			}

			assert.strictEqual(notebook.cellCount, testCase.cells.length);
			testCase.cells.forEach((expected, i) => {
				const cell = notebook.cellAt(i);
				assert.strictEqual(cell.kind, expected.kind, `kind of cell ${i}`);
				assert.strictEqual(cell.document.getText(), expected.text, `text of cell ${i}`);
				if (expected.language) {
					assert.strictEqual(cell.document.languageId, expected.language, `language of cell ${i}`);
				}
				if (expected.metadata) {
					assert.deepStrictEqual({ ...cell.metadata }, expected.metadata, `metadata of cell ${i}`);
				}
			});

			// make the notebook dirty without changing its content, then save to run the serializer
			const original = { ...notebook.metadata };
			for (const metadata of [{ ...original, e2e: true }, original]) {
				const edit = new vscode.WorkspaceEdit();
				edit.set(uri, [vscode.NotebookEdit.updateNotebookMetadata(metadata)]);
				await vscode.workspace.applyEdit(edit);
			}
			assert.ok(notebook.isDirty, 'notebook is not dirty');
			await notebook.save();

			assert.strictEqual(fs.readFileSync(file, 'utf8').trimEnd(), testCase.source.trimEnd());
		});
	}

	it('adds the language metadata to new cells based on the notebook language or magic', async function () {
		const testCase = CASES.find(c => c.name == 'SQL');
		const file = path.join(folder, 'new-cells-' + testCase.fileName);
		fs.writeFileSync(file, testCase.source);

		const uri = vscode.Uri.file(file);
		await vscode.commands.executeCommand('vscode.openWith', uri, 'fabric-spark-notebook');
		const notebook = vscode.window.activeNotebookEditor?.notebook;
		assert.ok(notebook, 'notebook was not opened');

		const edit = new vscode.WorkspaceEdit();
		edit.set(uri, [vscode.NotebookEdit.insertCells(notebook.cellCount, [
			new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'SELECT 1', 'sql'),
			new vscode.NotebookCellData(vscode.NotebookCellKind.Code, '%%pyspark\nprint(1)', 'python'),
			new vscode.NotebookCellData(vscode.NotebookCellKind.Code, '%%configure\n{}', 'sql')
		])]);
		await vscode.workspace.applyEdit(edit);
		await notebook.save();

		const saved = fs.readFileSync(file, 'utf8');
		const expected = [
			'-- CELL ********************',
			'',
			'SELECT 1',
			'',
			'-- METADATA ********************',
			'',
			'-- META {',
			'-- META   "language": "sparksql",',
			'-- META   "language_group": "synapse_pyspark"',
			'-- META }',
			'',
			'-- CELL ********************',
			'',
			'-- MAGIC %%pyspark',
			'-- MAGIC print(1)',
			'',
			'-- METADATA ********************',
			'',
			'-- META {',
			'-- META   "language": "python",',
			'-- META   "language_group": "synapse_pyspark"',
			'-- META }',
			'',
			'-- CELL ********************',
			'',
			'-- MAGIC %%configure',
			'-- MAGIC {}',
			'',
			'-- METADATA ********************',
			'',
			'-- META {',
			'-- META   "language": "sparksql",',
			'-- META   "language_group": "synapse_pyspark"',
			'-- META }'
		].join('\n');
		assert.strictEqual(saved.trimEnd(), testCase.source.trimEnd() + '\n\n' + expected);
	});
});

// these tests do not need Fabric access
describe('Spark notebook kernel', function () {
	this.timeout(30000);

	let kernel;

	before(async function () {
		const api = await getApi();
		// dummy lakehouse - only the language detection is tested, no Livy session is started
		kernel = new api.FabricSparkKernel({ id: 'e2e-lakehouse', workspaceId: 'e2e-workspace', displayName: 'e2e' }, 'fabric-spark-notebook');
	});

	after(async function () {
		kernel?.Controller?.dispose();
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	});

	async function openNotebook(caseName) {
		const testCase = CASES.find(c => c.name == caseName);
		const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fabricstudio-')), testCase.fileName);
		fs.writeFileSync(file, testCase.source);

		await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.file(file), 'fabric-spark-notebook');
		const notebook = vscode.window.activeNotebookEditor?.notebook;
		assert.ok(notebook, 'notebook was not opened');
		return notebook;
	}

	for (const testCase of CASES.filter(c => c.cells.some(cell => cell.kernelKind))) {
		it(`executes cells with the kind of the notebook or magic (${testCase.name})`, async function () {
			const notebook = await openNotebook(testCase.name);
			testCase.cells.forEach((expected, i) => {
				if (expected.kernelKind) {
					const [language] = kernel.parseCell(notebook.cellAt(i));
					assert.strictEqual(language, expected.kernelKind, `kind of cell ${i}`);
				}
			});
		});
	}

	it('creates the kernel for the default lakehouse when a notebook is opened', async function () {
		const api = await getApi();
		const notebook = await openNotebook('SQL');
		const lakehouseId = notebook.metadata.dependencies.lakehouse.default_lakehouse;

		let notebookKernel;
		for (let i = 0; i < 50 && !notebookKernel; i++) {
			notebookKernel = api.FabricSparkKernelManager.getFabricSparkKernel({ id: lakehouseId });
			await new Promise(resolve => setTimeout(resolve, 100));
		}
		assert.ok(notebookKernel, 'kernel for the default lakehouse was not created');
		assert.strictEqual(notebookKernel.lakehouse.workspaceId, 'f5474d5d-5ab8-4207-96ac-0c747f57b3da');
		assert.strictEqual(notebookKernel.label, 'Fabric Spark - MyFirstLakehouse');
		assert.strictEqual(notebookKernel.Controller.notebookType, 'fabric-spark-notebook');

		// opening it again must reuse the existing kernel
		assert.strictEqual(await api.FabricSparkKernelManager.ensureNotebookKernel(notebook), notebookKernel);
	});

	it('does not create a kernel for notebooks without a default lakehouse', async function () {
		const api = await getApi();
		const notebook = await openNotebook('PySpark');
		assert.strictEqual(await api.FabricSparkKernelManager.ensureNotebookKernel(notebook), undefined);
	});

	it('executes cells of a PySpark notebook as pyspark', async function () {
		const notebook = await openNotebook('PySpark');

		const [language, command] = kernel.parseCell(notebook.cellAt(1));
		assert.strictEqual(language, 'pyspark');
		assert.strictEqual(command, 'print("hello")');
	});

	it('executes cells of a SQL notebook as sql and magic cells with the language of the magic', async function () {
		const notebook = await openNotebook('SQL');

		const [sqlLanguage, sqlCommand] = kernel.parseCell(notebook.cellAt(1));
		assert.strictEqual(sqlLanguage, 'sql');
		assert.strictEqual(sqlCommand, 'SELECT *\nFROM dimaccount');

		const [magicLanguage, magicCommand, magic] = kernel.parseCell(notebook.cellAt(3));
		assert.strictEqual(magicLanguage, 'pyspark');
		assert.strictEqual(magic, 'pyspark');
		assert.strictEqual(magicCommand, 'df = spark.sql("SELECT * FROM dimaccount")\ndisplay(df)');
	});
});

// these tests do not need Fabric access
describe('Spark notebook editor associations', function () {
	this.timeout(30000);

	const PATTERNS = ['**/workspaces/*/Notebooks/**/notebook-content.*', '**/*.Notebook/notebook-content.*'];

	function userAssociations() {
		return vscode.workspace.getConfiguration('workbench').inspect('editorAssociations').globalValue ?? {};
	}

	async function waitFor(condition, message) {
		for (let i = 0; i < 50; i++) {
			if (condition()) {
				return;
			}
			await new Promise(resolve => setTimeout(resolve, 100));
		}
		assert.fail(`${message} - current value: ${JSON.stringify(userAssociations())}`);
	}

	before(async function () {
		await getApi();
		await vscode.workspace.getConfiguration('workbench').update('editorAssociations', { '*.foo': 'default' }, vscode.ConfigurationTarget.Global);
	});

	after(async function () {
		await vscode.workspace.getConfiguration('fabricStudio').update('viewNotebooksAs', undefined, vscode.ConfigurationTarget.Global);
		await vscode.workspace.getConfiguration('workbench').update('editorAssociations', undefined, vscode.ConfigurationTarget.Global);
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	});

	function workspaceAssociations() {
		return vscode.workspace.getConfiguration('workbench').inspect('editorAssociations').workspaceValue ?? {};
	}

	async function setViewNotebooksAs(value, target) {
		await vscode.workspace.getConfiguration('fabricStudio').update('viewNotebooksAs', value, target);
	}

	it('manages the associations in the workspace settings if viewNotebooksAs is set there', async function () {
		assert.ok(vscode.workspace.workspaceFolders?.length, 'tests must run with a folder opened');
		try {
			// user: Plain Text, workspace: Notebook -> only the workspace gets the associations
			await setViewNotebooksAs('Plain Text', vscode.ConfigurationTarget.Global);
			await setViewNotebooksAs('Notebook', vscode.ConfigurationTarget.Workspace);
			await waitFor(() => PATTERNS.every(p => workspaceAssociations()[p] == 'fabric-spark-notebook'), 'workspace associations were not added');
			assert.ok(PATTERNS.every(p => userAssociations()[p] == undefined), 'user associations must not be added');

			// user: Notebook, workspace: Plain Text -> the workspace overrides the user associations with the text editor
			await setViewNotebooksAs('Notebook', vscode.ConfigurationTarget.Global);
			await setViewNotebooksAs('Plain Text', vscode.ConfigurationTarget.Workspace);
			await waitFor(() => PATTERNS.every(p => userAssociations()[p] == 'fabric-spark-notebook' && workspaceAssociations()[p] == 'default'), 'workspace associations were not overridden');

			const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fabricstudio-')), 'My.Notebook');
			fs.mkdirSync(folder);
			const file = path.join(folder, 'notebook-content.sql');
			fs.writeFileSync(file, CASES.find(c => c.name == 'SQL').source);
			await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file));
			await waitFor(() => vscode.window.activeTextEditor?.document.uri.fsPath == file, 'notebook-content.sql was not opened as text');
			assert.strictEqual(vscode.window.activeNotebookEditor, undefined);
			await vscode.commands.executeCommand('workbench.action.closeAllEditors');

			// workspace value removed -> our workspace associations are removed again
			await setViewNotebooksAs(undefined, vscode.ConfigurationTarget.Workspace);
			await waitFor(() => PATTERNS.every(p => workspaceAssociations()[p] == undefined), 'workspace associations were not removed');
			assert.ok(PATTERNS.every(p => userAssociations()[p] == 'fabric-spark-notebook'), 'user associations must be kept');
		}
		finally {
			await setViewNotebooksAs(undefined, vscode.ConfigurationTarget.Workspace);
			await vscode.workspace.getConfiguration('workbench').update('editorAssociations', undefined, vscode.ConfigurationTarget.Workspace);
		}
	});

	it('defaults to Plain Text', async function () {
		assert.strictEqual(vscode.workspace.getConfiguration('fabricStudio').inspect('viewNotebooksAs').defaultValue, 'Plain Text');
	});

	it('removes only its associations when changed to Plain Text', async function () {
		await vscode.workspace.getConfiguration('workbench').update('editorAssociations', { '*.foo': 'default', [PATTERNS[0]]: 'fabric-spark-notebook', [PATTERNS[1]]: 'fabric-spark-notebook' }, vscode.ConfigurationTarget.Global);
		await vscode.workspace.getConfiguration('fabricStudio').update('viewNotebooksAs', 'Plain Text', vscode.ConfigurationTarget.Global);
		await waitFor(() => PATTERNS.every(p => userAssociations()[p] == undefined), 'associations were not removed');
		assert.deepStrictEqual(userAssociations(), { '*.foo': 'default' });
	});

	it('adds the associations when changed to Notebook and keeps existing ones', async function () {
		await vscode.workspace.getConfiguration('fabricStudio').update('viewNotebooksAs', 'Notebook', vscode.ConfigurationTarget.Global);
		await waitFor(() => PATTERNS.every(p => userAssociations()[p] == 'fabric-spark-notebook'), 'associations were not added');
		assert.strictEqual(userAssociations()['*.foo'], 'default');

		// a notebook from a Fabric Git folder is now opened as Spark notebook
		const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fabricstudio-')), 'My.Notebook');
		fs.mkdirSync(folder);
		const file = path.join(folder, 'notebook-content.sql');
		fs.writeFileSync(file, CASES.find(c => c.name == 'SQL').source);
		await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file));
		await waitFor(() => vscode.window.activeNotebookEditor?.notebook.notebookType == 'fabric-spark-notebook', 'notebook-content.sql was not opened as Spark notebook');
	});
});
