import * as vscode from 'vscode';

import { FabricApiService } from '../../fabric/FabricApiService';
import { FabricApiSpecificationUpdater } from '../apiSpecs/FabricApiSpecificationUpdater';

type ApiParameterValue = string | number | boolean;

interface iSetApiElementsToolInput {
	/** A PUT endpoint from the Fabric API specification. */
	endpoint: string;
	/** Path and optional query parameters defined for the selected endpoint. */
	parameters?: Record<string, ApiParameterValue | undefined>;
	/** The request payload defined for the selected endpoint. */
	body?: object;
}

/** Creates or updates (replaces) Fabric API elements through Swagger-defined PUT operations. */
export class FabricStudioSetApiElementsTool implements vscode.LanguageModelTool<iSetApiElementsToolInput> {
	private _setEndpointsPromise: Promise<Set<string>>;

	/** Loaded on first use - the API specification is downloaded on demand if it does not exist yet. */
	private get setEndpointsPromise(): Promise<Set<string>> {
		if (!this._setEndpointsPromise) {
			this._setEndpointsPromise = FabricApiSpecificationUpdater.readSpecification().then(content => this.getSetEndpoints(content));
			// retry on the next invocation if the specification could not be loaded
			this._setEndpointsPromise.catch(() => this._setEndpointsPromise = undefined);
		}
		return this._setEndpointsPromise;
	}

	public async prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<iSetApiElementsToolInput>): Promise<vscode.PreparedToolInvocation> {
		const endpoint = this.resolveEndpointTemplate(options.input.endpoint, await this.setEndpointsPromise);
		return {
			invocationMessage: `Creating or updating Fabric API element with PUT ${endpoint}`,
			confirmationMessages: {
				title: 'Set Fabric API element',
				message: `Send a PUT request to \`${endpoint}\` with the supplied payload? An existing element is replaced.`
			}
		};
	}

	public async invoke(
		options: vscode.LanguageModelToolInvocationOptions<iSetApiElementsToolInput>,
		token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const { endpoint: requestedEndpoint, parameters = {}, body = {} } = options.input;
		const endpointTemplate = this.resolveEndpointTemplate(requestedEndpoint, await this.setEndpointsPromise);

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

		const response = await FabricApiService.put(endpointWithParameters, body, { raw: false, awaitLongRunningOperation: true, cancellationToken: token });
		if (response.error) {
			throw new Error(response.error.message);
		}
		// AIDEV-NOTE: GET requests of the changed element must not return outdated values - this runs after long running operations have finished.
		FabricApiService.clearCacheForChangedElement(endpointWithParameters);

		return new vscode.LanguageModelToolResult([
			new vscode.LanguageModelTextPart(JSON.stringify({ endpoint, method: 'PUT', result: response.success }, undefined, 2))
		]);
	}

	private resolveEndpointTemplate(requestedEndpoint: string, endpoints: Set<string>): string {
		if (endpoints.has(requestedEndpoint)) {
			return requestedEndpoint;
		}

		const endpointShape = requestedEndpoint.replace(/\{[^}]+\}/g, '{}');
		const matchingEndpoint = [...endpoints].find(endpoint => endpoint.replace(/\{[^}]+\}/g, '{}') === endpointShape);
		if (!matchingEndpoint) {
			throw new Error(`endpoint is not a PUT operation in the Fabric API specification: ${requestedEndpoint}. Use fabricStudioUpdateApiElements for PATCH and fabricStudioExecuteApiOperation for POST operations.`);
		}
		return matchingEndpoint;
	}

	private getSetEndpoints(swaggerJson: string): Set<string> {
		const swagger = JSON.parse(swaggerJson) as { paths?: Record<string, Record<string, object>> };
		const endpoints = new Set<string>();

		for (const [endpoint, path] of Object.entries(swagger.paths ?? {})) {
			if (path.put) {
				endpoints.add(endpoint);
			}
		}

		return endpoints;
	}
}
