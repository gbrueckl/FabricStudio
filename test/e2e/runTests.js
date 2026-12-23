// Runs the end-to-end tests inside a real VS Code (Electron) instance with the extension under development.
//
// usage:  npm run test:e2e
//
// Fabric access uses a service principal configured in `.secrets/tests.env` (see .secrets/tests.env.example).
// Without that file only the tests that do not need Fabric access are run.
// On Linux without a display, run it via `xvfb-run -a npm run test:e2e`.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { runTests } = require('@vscode/test-electron');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const ENV_FILE = process.env.FABRICSTUDIO_TEST_ENV_FILE || path.join(REPO_ROOT, '.secrets', 'tests.env');

const REQUIRED_VARIABLES = [
	'FABRICSTUDIO_SP_TENANT_ID',
	'FABRICSTUDIO_SP_CLIENT_ID',
	'FABRICSTUDIO_SP_CLIENT_SECRET',
	'FABRICSTUDIO_TEST_WORKSPACE_ID'
];

// minimal KEY=VALUE parser - lines starting with # are comments, values may be quoted
function readEnvFile(file) {
	const values = {};
	for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
		const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
		if (!match || line.trim().startsWith('#')) {
			continue;
		}
		values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
	}
	return values;
}

async function main() {
	let config = {};
	if (fs.existsSync(ENV_FILE)) {
		config = readEnvFile(ENV_FILE);
	}
	else {
		console.warn(`'${ENV_FILE}' not found - only tests without Fabric access will run.`);
	}

	const missing = REQUIRED_VARIABLES.filter(name => !config[name]);
	const hasCredentials = missing.length == 0;
	if (!hasCredentials && fs.existsSync(ENV_FILE)) {
		console.warn(`Missing values in '${ENV_FILE}': ${missing.join(', ')} - only tests without Fabric access will run.`);
	}

	// a throw-away profile so the tests never touch (or depend on) your own VS Code settings and secrets
	const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fabricstudio-e2e-'));
	const settingsFile = path.join(userDataDir, 'User', 'settings.json');
	fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
	fs.writeFileSync(settingsFile, JSON.stringify({
		// service principal mode never opens an interactive sign-in, so the tests cannot hang on a login dialog
		'fabricStudio.authenticationMode': 'ServicePrincipal',
		'fabricStudio.tenantId': config.FABRICSTUDIO_SP_TENANT_ID || null,
		'fabricStudio.servicePrincipalClientId': config.FABRICSTUDIO_SP_CLIENT_ID || null,
		'telemetry.telemetryLevel': 'off',
		'update.mode': 'none',
		'extensions.autoUpdate': false,
		'workbench.startupEditor': 'none',
		'security.workspace.trust.enabled': false
	}, null, '\t'));

	// an (empty) folder is opened so workspace settings can be tested
	const workspaceDir = path.join(userDataDir, 'workspace');
	fs.mkdirSync(workspaceDir, { recursive: true });

	let failed = false;
	try {
		await runTests({
			extensionDevelopmentPath: REPO_ROOT,
			extensionTestsPath: path.join(__dirname, 'suite', 'index.js'),
			launchArgs: [
				workspaceDir,
				'--user-data-dir', userDataDir,
				'--extensions-dir', path.join(userDataDir, 'extensions'),
				'--disable-extensions',
				'--disable-gpu',
				'--no-sandbox'
			],
			// passed via the environment (not the command line) so the secret does not show up in process listings
			extensionTestsEnv: {
				FABRICSTUDIO_SP_CLIENT_SECRET: config.FABRICSTUDIO_SP_CLIENT_SECRET || '',
				FABRICSTUDIO_TEST_WORKSPACE_ID: config.FABRICSTUDIO_TEST_WORKSPACE_ID || '',
				FABRICSTUDIO_TEST_HAS_CREDENTIALS: hasCredentials ? '1' : ''
			}
		});
	}
	catch (error) {
		failed = true;
		throw error;
	}
	finally {
		if (failed) {
			printExtensionLogs(userDataDir);
		}
		fs.rmSync(userDataDir, { recursive: true, force: true });
	}
}

// the reason for a failure is usually only visible in the "Fabric Studio" output channel which is gone with the temporary profile
function printExtensionLogs(userDataDir) {
	const logsDir = path.join(userDataDir, 'logs');
	if (!fs.existsSync(logsDir)) {
		return;
	}
	const logFiles = fs.readdirSync(logsDir, { recursive: true })
		.map(file => path.join(logsDir, file.toString()))
		.filter(file => /fabric/i.test(path.basename(file)) && file.endsWith('.log'));

	for (const file of logFiles) {
		const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
		console.log(`\n----- ${path.basename(file)} (last 100 lines) -----`);
		console.log(lines.slice(-100).join('\n'));
	}
}

main().catch(error => {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
});
