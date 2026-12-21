const assert = require('assert');
const vscode = require('vscode');
const { getApi, describeWithFabric, workspaceId, uniqueName, expectSuccess } = require('./helpers');

const OPERATION_URL = 'https://lro.example.com/v1/operations/11111111-2222-3333-4444-555555555555';

function fakeResponse(status, body, headers = {}) {
	return new Response(body === undefined ? null : (typeof body == 'string' ? body : JSON.stringify(body)), { status, headers });
}

// replaces FabricApiService.get with a scripted sequence of poll responses
function stubGet(api, responses) {
	const calls = [];
	const originalGet = api.FabricApiService.get;
	api.FabricApiService.get = async (url, params, config) => {
		calls.push({ url, config });
		const next = responses.shift();
		if (!next) {
			throw new Error(`unexpected GET ${url}`);
		}
		return config?.raw ? { success: next } : next;
	};
	return { calls, restore: () => api.FabricApiService.get = originalGet };
}

describe('Long running operations', function () {
	let api;
	before(async function () {
		api = await getApi();
	});

	const start = (headers = { location: OPERATION_URL, 'retry-after': '20' }) => fakeResponse(202, undefined, headers);
	const run = (initial = start()) => api.FabricApiService.longRunningOperation(initial, 50, 10000);

	it('retries throttled polls and returns the uncached result', async function () {
		const stub = stubGet(api, [
			fakeResponse(429, { errorCode: 'RequestBlocked', message: 'throttled' }, { 'retry-after': '0' }),
			fakeResponse(200, { status: 'Running', percentComplete: 50 }, { location: OPERATION_URL }),
			fakeResponse(200, { status: 'Succeeded' }, { location: `${OPERATION_URL}/result` }),
			{ success: { id: 'result' } }
		]);
		try {
			const result = await run();
			assert.deepStrictEqual(result, { success: { id: 'result' } });
			assert.strictEqual(stub.calls.length, 4);
			assert.ok(stub.calls[3].url.endsWith('/result') && stub.calls[3].config.bypassCache, 'result must not be cached');
		}
		finally {
			stub.restore();
		}
	});

	it('polls job instances without location header until they finished', async function () {
		const jobUrl = 'https://lro.example.com/v1/workspaces/w/items/i/jobs/instances/j';
		const stub = stubGet(api, [
			fakeResponse(200, { status: 'NotStarted' }),
			fakeResponse(200, { status: 'InProgress' }),
			fakeResponse(200, { status: 'Completed', id: 'j' })
		]);
		try {
			const result = await run(start({ location: jobUrl, 'retry-after': '60' }));
			assert.strictEqual(result.success?.status, 'Completed');
			assert.ok(stub.calls.every(call => call.url == jobUrl));
		}
		finally {
			stub.restore();
		}
	});

	for (const [status, body] of [
		['Failed', { status: 'Failed', error: { errorCode: 'Boom', message: 'operation failed' } }],
		['Cancelled', { status: 'Cancelled' }],
		['Failed (job)', { status: 'Failed', failureReason: { errorCode: 'JobFailed', message: 'job failed' } }]
	]) {
		it(`returns an error for status ${status}`, async function () {
			const stub = stubGet(api, [fakeResponse(200, body)]);
			try {
				const result = await run();
				assert.ok(result.error?.errorCode, `no error returned: ${JSON.stringify(result)}`);
				assert.ok(!result.success);
			}
			finally {
				stub.restore();
			}
		});
	}

	it('returns an error for non-transient poll errors instead of success', async function () {
		const stub = stubGet(api, [fakeResponse(404, { errorCode: 'OperationNotFound', message: 'not found' })]);
		try {
			const result = await run();
			assert.strictEqual(result.error?.errorCode, 'OperationNotFound');
			assert.ok(!result.success);
		}
		finally {
			stub.restore();
		}
	});

	it('handles non-JSON error pages while polling', async function () {
		const stub = stubGet(api, [
			fakeResponse(502, '<html>Bad Gateway</html>'),
			fakeResponse(200, { status: 'Succeeded' })
		]);
		try {
			const result = await run();
			assert.strictEqual(result.success?.status, 'Succeeded');
		}
		finally {
			stub.restore();
		}
	});
});

describeWithFabric('Long running operations with Fabric', function () {
	let api;
	let notebook;

	before(async function () {
		api = await getApi();
		notebook = expectSuccess(await api.FabricApiService.post(`/v1/workspaces/${workspaceId}/notebooks`, { displayName: uniqueName('fs_e2e_lro') }), 'Create notebook');
	});

	after(async function () {
		if (notebook?.id) {
			const response = await api.FabricApiService.delete(`/v1/workspaces/${workspaceId}/items/${notebook.id}`);
			if (response?.error) {
				console.warn(`Could not delete test notebook '${notebook.displayName}': ${response.error.message}`);
			}
		}
	});

	const getDefinition = config => api.FabricApiService.post(`/v1/workspaces/${workspaceId}/items/${notebook.id}/getDefinition`, {}, config);

	it('returns the result of getDefinition without caching it', async function () {
		const started = Date.now();
		const definition = expectSuccess(await getDefinition(), 'Get definition');
		assert.ok(definition.definition?.parts?.length > 0, 'definition has no parts');
		// Fabric returns "Retry-After: 20" - polling must not wait that long for a fast operation
		assert.ok(Date.now() - started < 15000, `getDefinition took ${Date.now() - started} ms`);
		const cachedOperations = [...api.FabricApiService._getCache.keys()].filter(key => key.includes('/operations/'));
		assert.deepStrictEqual(cachedOperations, []);
	});

	it('returns the operation to check when cancelled', async function () {
		const cancellation = new vscode.CancellationTokenSource();
		cancellation.cancel();
		const response = await getDefinition({ raw: false, awaitLongRunningOperation: true, cancellationToken: cancellation.token });
		assert.strictEqual(response.error?.errorCode, 'Cancelled');
		assert.match(response.error.message, /GET \/v1\/operations\/[0-9a-f-]{36}/);
	});

	it('returns the operation to check after a timeout', async function () {
		const response = await getDefinition({ raw: false, awaitLongRunningOperation: true, longRunningOperationTimeoutMs: 1 });
		assert.strictEqual(response.error?.errorCode, 'Timeout');
		assert.match(response.error.message, /GET \/v1\/operations\/[0-9a-f-]{36}/);
	});
});
