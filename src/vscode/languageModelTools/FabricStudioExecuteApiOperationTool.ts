import * as vscode from 'vscode';

import { FabricApiService } from '../../fabric/FabricApiService';
import { FabricApiSpecificationUpdater } from '../apiSpecs/FabricApiSpecificationUpdater';

type ApiParameterValue = string | number | boolean;

interface iExecuteApiOperationToolInput {
	/** A POST endpoint from the Fabric API specification. */
	endpoint: string;
	/** Path and optional query parameters defined for the selected endpoint. */
	parameters?: Record<string, ApiParameterValue | undefined>;
	/** The request payload defined for the selected endpoint. */
	body?: object;
}

/** Executes Swagger-defined POST operations, e.g. creating items, refreshMetadata, upgradeMetadataSync or running jobs. */
export class FabricStudioExecuteApiOperationTool implements vscode.LanguageModelTool<iExecuteApiOperationToolInput> {
	private _executeEndpointsPromise: Promise<Set<string>>;

	/** Loaded on first use - the API specification is downloaded on demand if it does not exist yet. */
	private get executeEndpointsPromise(): Promise<Set<string>> {
		if (!this._executeEndpointsPromise) {
			this._executeEndpointsPromise = FabricApiSpecificationUpdater.readSpecification().then(content => this.getExecuteEndpoints(content));
			// retry on the next invocation if the specification could not be loaded
			this._executeEndpointsPromise.catch(() => this._executeEndpointsPromise = undefined);
		}
		return this._executeEndpointsPromise;
	}

	public async prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<iExecuteApiOperationToolInput>): Promise<vscode.PreparedToolInvocation> {
		const endpoint = this.resolveEndpointTemplate(options.input.endpoint, await this.executeEndpointsPromise);
		return {
			invocationMessage: `Executing Fabric API operation POST ${endpoint}`,
			confirmationMessages: {
				title: 'Execute Fabric API operation',
				message: `Send a POST request to \`${endpoint}\` with the supplied payload?`
			}
		};
	}

	public async invoke(
		options: vscode.LanguageModelToolInvocationOptions<iExecuteApiOperationToolInput>,
		token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const { endpoint: requestedEndpoint, parameters = {}, body = {} } = options.input;
		const endpointTemplate = this.resolveEndpointTemplate(requestedEndpoint, await this.executeEndpointsPromise);

		const pathParameterNames = new Set<string>();
		const requestedPathParameterNames = Array.from(requestedEndpoint.matchAll(/\{([^}]+)\}/g), match => match[1]);
		const requestedPathParameterNameSet = new Set(requestedPathParameterNames);
		let pathParameterIndex = 0;
		const endpoint = endpointTemplate.replace(/\{([^}]+)\}/g, (_match, parameterName: string) => {
			pathParameterNames.add(parameterName);
			const requestedParameterName = requestedPathParameterNames[pathParameterIndex++];
			const value = parameters[parameterName] ?? parameters[requestedParameterName];
			if (value === undefined || value === '') {
				throw new Error(`Missing required path parameter: ${parameterName}.`);
			}
			return encodeURIComponent(String(value));
		});

		const fixedQueryParameterNames = new Set<string>();
		new URLSearchParams(endpointTemplate.split('?')[1] ?? '').forEach((_value, name) => fixedQueryParameterNames.add(name));
		const queryParameters = Object.fromEntries(
			Object.entries(parameters).filter(([name, value]) =>
				!pathParameterNames.has(name) && !requestedPathParameterNameSet.has(name) && !fixedQueryParameterNames.has(name) && value !== undefined
			)
		);
		const [endpointPath, endpointQueryString = ''] = endpoint.split('?', 2);
		const endpointQuery = new URLSearchParams(endpointQueryString);
		for (const [name, value] of Object.entries(queryParameters)) {
			endpointQuery.set(name, String(value));
		}
		endpointQuery.sort();
		const serializedQuery = endpointQuery.toString();
		const endpointWithParameters = serializedQuery ? `${endpointPath}?${serializedQuery}` : endpointPath;

		const response = await FabricApiService.post(endpointWithParameters, body, { raw: false, awaitLongRunningOperation: true, cancellationToken: token });
		if (response.error) {
			throw new Error(response.error.message);
		}
		// AIDEV-NOTE: GET requests of the changed element must not return outdated values - this runs after long running operations have finished.
		FabricApiService.clearCacheForChangedElement(endpointWithParameters);

		return new vscode.LanguageModelToolResult([
			new vscode.LanguageModelTextPart(JSON.stringify({ endpoint, method: 'POST', result: response.success }, undefined, 2))
		]);
	}

	private resolveEndpointTemplate(requestedEndpoint: string, endpoints: Set<string>): string {
		if (endpoints.has(requestedEndpoint)) {
			return requestedEndpoint;
		}

		const endpointShape = requestedEndpoint.replace(/\{[^}]+\}/g, '{}');
		const matchingEndpoint = [...endpoints].find(endpoint => endpoint.replace(/\{[^}]+\}/g, '{}') === endpointShape);
		if (!matchingEndpoint) {
			throw new Error(`endpoint is not a POST operation in the Fabric API specification: ${requestedEndpoint}. Use fabricStudioUpdateApiElements for PATCH and fabricStudioSetApiElements for PUT operations.`);
		}
		return matchingEndpoint;
	}

	private getExecuteEndpoints(swaggerJson: string): Set<string> {
		const swagger = JSON.parse(swaggerJson) as { paths?: Record<string, Record<string, object>> };
		const endpoints = new Set<string>();

		for (const [endpoint, path] of Object.entries(swagger.paths ?? {})) {
			if (path.post) {
				endpoints.add(endpoint);
			}
		}

		return endpoints;
	}
}
