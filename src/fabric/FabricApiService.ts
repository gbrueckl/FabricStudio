import * as vscode from 'vscode';

import { fetch, RequestInit, Response, getProxyAgent } from '@env/fetch';
import { Helper } from '@utils/Helper';
import { iGenericApiCallConfig, iGenericApiError, iGenericApiResponse } from '@utils/_types';

import { ThisExtension } from '../ThisExtension';
import { FabricApiItemFormat, FabricApiItemType, iFabricApiItem, iFabricApiItemDefinition, iFabricApiItemPart, iFabricApiWorkspace, iFabricErrorResponse, iFabricListResponse, iFabricPollingResponse } from './_types';

import { FabricConfiguration, SERVICE_PRINCIPAL_AUTH_PROVIDER_ID } from '../vscode/configuration/FabricConfiguration';
import { FabricServicePrincipalAuthenticationProvider } from '../vscode/authentication/FabricServicePrincipalAuthenticationProvider';
import { FabricLogger } from '@utils/FabricLogger';

export abstract class FabricApiService {
	private static _initializationPromise: Promise<boolean> | undefined;
	private static _getCache: Map<string, Promise<iGenericApiResponse<any, iGenericApiError>>> = new Map();

	// errors caused by the state of the environment (not by the request itself) are shown to the user as popup
	// the same message is shown at most once per POPUP_ERROR_THROTTLE_MS as many requests (e.g. tree items) can fail at the same time
	private static readonly POPUP_ERROR_CODES: Set<string> = new Set(["CapacityNotActive"]);
	private static readonly POPUP_ERROR_THROTTLE_MS: number = 60000;
	private static _lastErrorPopups: Map<string, number> = new Map();

	protected static _apiBaseUrl: string;
	protected static _browserBaseUrl: string;
	protected static _tenantId: string;
	protected static _clientId: string;
	protected static _authenticationProvider: string;
	protected static _resourceId: string;

	// The home cluster of the tenant (e.g. https://wabi-north-europe-h-primary-redirect.analysis.windows.net/).
	// It is only returned in the `home-cluster-uri` header if a request was redirected to the home cluster,
	// hence we keep the first value we see for the whole session.
	private static _homeClusterUri: string | undefined;
	private static _homeClusterUriPromise: Promise<string | undefined> | undefined;

	// Keep only account metadata for the UI. Access tokens are deliberately kept
	// local to getHeaders() so every request retrieves the current VS Code token.
	protected static _vscodeAccount: vscode.AuthenticationSessionAccountInformation;

	//#region Initialization
	static async initialize(clearSession: boolean = false): Promise<boolean> {
		try {
			this.Logger.log(`Initializing Fabric API Service ...`);

			this._apiBaseUrl = Helper.trimChar(FabricConfiguration.apiUrl, '/');
			this._browserBaseUrl = Helper.trimChar(FabricConfiguration.portalUrl, '/');
			this._tenantId = FabricConfiguration.tenantId;
			this._clientId = FabricConfiguration.clientId;
			this._authenticationProvider = FabricConfiguration.authenticationProvider;
			this._resourceId = FabricConfiguration.resourceId;
			// tenant/cloud might have changed
			this._homeClusterUri = undefined;
			this._homeClusterUriPromise = undefined;

			await this.refreshConnection(clearSession);

			this.Logger.log(`Fabric API Service initialized successfully!`);
			return true;
		} catch (error) {
			this.Logger.logError(error, true);
			return false;
		}
	}

	protected static get Logger(): FabricLogger {
		return ThisExtension.Logger;
	}

	private static async refreshConnection(clearSession: boolean): Promise<boolean> {
		const session = await this.getVSCodeSession(clearSession);

		if (!session || !session.accessToken) {
			this.Logger.logError(`You need to log in before you can use Fabric Studio!`, true);
			return false;
		}

		this._vscodeAccount = session.account;
		this.Logger.logInfo(`Authentication session refreshed!`);
		ThisExtension.updateStatusBarLeft();

		return true;
	}

	public static async changeUser(): Promise<void> {
		await FabricApiService.refreshConnection(true);
		ThisExtension.refreshUI();
	}

	public static async getVSCodeSession(clearSession: boolean = false): Promise<vscode.AuthenticationSession> {
		// we dont need to specify a clientId here as VSCode is a first party app and can use impersonation by default
		let session = await this.getAADAccessToken([`${Helper.trimChar(this._resourceId, "/")}/.default`], this._tenantId, this._clientId, clearSession);
		return session;
	}

	public static async getAADAccessToken(scopes: string[], tenantId?: string, clientId?: string, clearSession: boolean = false): Promise<vscode.AuthenticationSession> {
		//https://www.eliostruyf.com/microsoft-authentication-provider-visual-studio-code/

		if (!scopes.includes("offline_access")) {
			scopes.push("offline_access") // Required for the refresh token.
		}
		if (tenantId) {
			scopes.push("VSCODE_TENANT:" + tenantId);
		}

		if (clientId) {
			scopes.push("VSCODE_CLIENT_ID:" + clientId);
		}


		this.Logger.logDebug("Getting new session from provider '" + this._authenticationProvider + "' ...");
		try {
			if (this._authenticationProvider == SERVICE_PRINCIPAL_AUTH_PROVIDER_ID) {
				// our own provider is called directly - going through vscode.authentication.getSession()
				// would make VS Code ask the user to allow Fabric Studio to use its own provider
				return await FabricServicePrincipalAuthenticationProvider.instance.getOrCreateSession(scopes);
			}
			const session = await vscode.authentication.getSession(this._authenticationProvider, scopes, { createIfNone: true, clearSessionPreference: clearSession });
			this.Logger.logDebug("Successfully retrieved session from provider '" + this._authenticationProvider + "' ...");
			return session;
		}
		catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			this.Logger.logWarning(`Authentication was not completed: ${message}`);
			throw error;
		}
	}

	public static get SessionUserEmail(): string {
		if (this._vscodeAccount) {
			const email = Helper.getFirstRegexGroup(/([\w\.\-\_]+@[\w\.\-]+\.+[\w-]{2,5})(\s|$)/gm, this._vscodeAccount.label);
			if (email) {
				return email;
			}
		}
		return "UNAUTHENTICATED";
	}

	public static get SessionUser(): string {
		if (this._vscodeAccount) {
			return this._vscodeAccount.label;
		}
		return "UNAUTHENTICATED";
	}

	public static get SessionUserId(): string {
		if (this._vscodeAccount) {
			return this._vscodeAccount.id;
		}
		return "UNAUTHENTICATED";
	}

	public static get SessionUserTenantId(): string {
		if (this._vscodeAccount) {
			return this._vscodeAccount.id.split(".")[1];
		}
		return "UNAUTHENTICATED";
	}

	public static get TenantId(): string {
		return this._tenantId;
	}

	public static get ClientId(): string {
		return this._clientId;
	}

	public static get BrowserBaseUrl(): string {
		return this._browserBaseUrl;
	}

	public static get ApiBaseUrl(): string {
		return this._apiBaseUrl;
	}

	public static async getHeaders(): Promise<HeadersInit> {
		if (!this._initializationPromise) {
			this.Logger.logInfo(`Initializing Connection ...`);
			this._initializationPromise = FabricApiService.initialize(false);
		}

		const initialized = await this._initializationPromise;
		if (!initialized) {
			// A failed initialization must be retried by the next request.
			this._initializationPromise = undefined;
			throw new Error("Fabric API Service initialization failed.");
		}
		// Do not cache access tokens or Authorization headers. VS Code owns token
		// refresh, so obtain the session immediately before every API request.
		const session = await this.getVSCodeSession(false);
		this._vscodeAccount = session.account;
		return {
			"Authorization": 'Bearer ' + session.accessToken,
			"Content-Type": 'application/json',
			"Accept": 'application/json'
		};
	}

	//#region Home Cluster
	private static captureHomeClusterUri(response: Response): void {
		if (this._homeClusterUri) {
			return;
		}
		const homeClusterUri = response?.headers?.get("home-cluster-uri");
		if (homeClusterUri) {
			this._homeClusterUri = Helper.trimChar(homeClusterUri, "/", false, true);
			this.Logger.logDebug(`Home cluster of tenant: ${this._homeClusterUri}`);
		}
	}

	/** The home cluster URI if already known, without trailing slash. Use getHomeClusterUri() to resolve it if unknown. */
	public static get HomeClusterUri(): string | undefined {
		return this._homeClusterUri;
	}

	/**
	 * Returns the home cluster URI of the tenant (without trailing slash).
	 * It is taken from the `home-cluster-uri` header of any previous API response.
	 * If no response contained it yet (it is only sent for redirected requests and is not exposed via CORS in the browser),
	 * it is resolved via the Power BI cluster discovery endpoint.
	 */
	public static async getHomeClusterUri(): Promise<string | undefined> {
		if (this._homeClusterUri) {
			return this._homeClusterUri;
		}
		if (!this._homeClusterUriPromise) {
			this._homeClusterUriPromise = this.discoverHomeClusterUri().finally(() => {
				// allow a retry if the discovery failed
				if (!this._homeClusterUri) {
					this._homeClusterUriPromise = undefined;
				}
			});
		}
		return this._homeClusterUriPromise;
	}

	private static async discoverHomeClusterUri(): Promise<string | undefined> {
		const endpoint = `${Helper.trimChar(FabricConfiguration.powerBIApiUrl, "/")}/powerbi/globalservice/v201606/clusterdetails`;

		// try the Fabric token first (no additional consent), then a Power BI token
		const headerProviders: (() => Promise<HeadersInit>)[] = [
			async () => this.getHeaders(),
			async () => {
				const session = await this.getAADAccessToken([`${Helper.trimChar(FabricConfiguration.powerBIResourceId, "/")}/.default`], this._tenantId, this._clientId);
				return {
					"Authorization": 'Bearer ' + session.accessToken,
					"Accept": 'application/json'
				};
			}
		];

		for (const getHeaders of headerProviders) {
			try {
				this.Logger.logInfo("GET " + endpoint);
				const response = await fetch(endpoint, { method: "GET", headers: await getHeaders(), agent: getProxyAgent() });
				this.captureHomeClusterUri(response);
				if (this._homeClusterUri) {
					return this._homeClusterUri;
				}

				const resultText = await response.text();
				this.logResponse(response, resultText);
				if (response.ok && resultText) {
					const clusterUrl: string = JSON.parse(resultText)?.clusterUrl;
					if (clusterUrl) {
						this._homeClusterUri = Helper.trimChar(clusterUrl, "/", false, true);
						this.Logger.logDebug(`Home cluster of tenant: ${this._homeClusterUri}`);
						return this._homeClusterUri;
					}
				}
			}
			catch (error) {
				this.Logger.logWarning(`Could not discover home cluster via ${endpoint}: ${error}`);
			}
		}

		this.Logger.logWarning(`Could not determine the home cluster of the tenant!`);
		return undefined;
	}
	//#endregion

	public static getFullUrl(endpoint: string, params: any = undefined): string {
		let baseItems = this._apiBaseUrl.split("/");
		baseItems = baseItems.concat(["v1"]);
		let pathItems = endpoint.split("/").filter(x => x);

		let index = baseItems.indexOf(pathItems[0]);
		index = index == -1 ? undefined : index; // in case the item was not found, we append it to the baseUrl

		endpoint = (baseItems.slice(undefined, index).concat(pathItems)).join("/");

		let uri = vscode.Uri.parse(endpoint);

		if (params) {
			let urlParams = new URLSearchParams(uri.query);
			for (let kvp of Object.entries(params)) {
				urlParams.set(kvp[0], `${kvp[1] as number | string | boolean}`);
			}
			urlParams.sort();
			uri = uri.with({ query: urlParams.toString() });
		}

		return uri.toString(true);
	}

	/**
	 * Clears cached GET requests for an endpoint and every endpoint below it.
	 * Query parameters are deliberately ignored so all variants of a URL are cleared.
	 * If no endpoint is supplied, the complete cache is cleared.
	 */
	public static clearCache(endpoint?: string): void {
		if (!endpoint) {
			this._getCache.clear();
			return;
		}

		const url = vscode.Uri.parse(this.getFullUrl(endpoint));
		const path = url.path.replace(/\/+$/, "") || "/";
		let clearedEntries = 0;

		for (const cacheKey of this._getCache.keys()) {
			const cachedUrl = vscode.Uri.parse(cacheKey);
			const cachedPath = cachedUrl.path.replace(/\/+$/, "") || "/";
			const sameApi = cachedUrl.scheme === url.scheme && cachedUrl.authority === url.authority;
			const isSameOrSubpath = cachedPath === path || cachedPath.startsWith(path + "/");

			if (sameApi && isSameOrSubpath) {
				this._getCache.delete(cacheKey);
				clearedEntries++;
			}
		}

		this.Logger.logDebug(`Cleared ${clearedEntries} cached GET response(s) for ${path} and its subpaths`);
	}

	/**
	 * Clears the cached GET requests that might be outdated after a write request (POST/PATCH/PUT) to the given endpoint.
	 * The changed element is identified by the last ID in the path - e.g. the SQL endpoint for /workspaces/{workspaceId}/sqlEndpoints/{itemId}/upgradeMetadataSync.
	 * Cleared are all cached endpoints containing this ID (e.g. /workspaces/{workspaceId}/lakehouses/{itemId} after a change via /workspaces/{workspaceId}/items/{itemId})
	 * and the list the element belongs to (e.g. /workspaces/{workspaceId}/sqlEndpoints).
	 */
	public static clearCacheForChangedElement(endpoint: string): void {
		const url = vscode.Uri.parse(this.getFullUrl(endpoint));
		const segments = url.path.replace(/\/+$/, "").split("/");
		const idIndex = this.getLastIdIndex(segments, segments.length);
		if (idIndex < 0) {
			this.clearCache(endpoint);
			return;
		}

		this.clearCacheForId(url, segments[idIndex], segments.slice(0, idIndex).join("/"));
	}

	/**
	 * Like clearCacheForChangedElement but for a DELETE request - additionally clears the parent element (the last ID before the deleted element)
	 * so the deleted element does not show up in any of its lists anymore - e.g. the workspace for /workspaces/{workspaceId}/items/{itemId}
	 * (including /workspaces/{workspaceId}/lakehouses) or the lakehouse for /workspaces/{workspaceId}/items/{itemId}/shortcuts/{path}/{name}.
	 */
	public static clearCacheForDeletedElement(endpoint: string): void {
		this.clearCacheForChangedElement(endpoint);

		const url = vscode.Uri.parse(this.getFullUrl(endpoint));
		const segments = url.path.replace(/\/+$/, "").split("/");
		// the last segment is the deleted element itself
		const parentIdIndex = this.getLastIdIndex(segments, segments.length - 1);
		if (parentIdIndex >= 0) {
			this.clearCacheForId(url, segments[parentIdIndex], segments.slice(0, parentIdIndex).join("/"));
		}
	}

	private static getLastIdIndex(segments: string[], beforeIndex: number): number {
		return segments.slice(0, beforeIndex).map(segment => Helper.isGuid(segment)).lastIndexOf(true);
	}

	/** Clears all cached GET requests of the same API whose path contains the ID and the list with the given path. */
	private static clearCacheForId(url: vscode.Uri, id: string, listPath: string): void {
		id = id.toLowerCase();
		let clearedEntries = 0;

		for (const cacheKey of this._getCache.keys()) {
			const cachedUrl = vscode.Uri.parse(cacheKey);
			const cachedSegments = cachedUrl.path.replace(/\/+$/, "").split("/");
			const sameApi = cachedUrl.scheme === url.scheme && cachedUrl.authority === url.authority;
			const containsId = cachedSegments.some(segment => segment.toLowerCase() === id);
			const isList = cachedSegments.join("/") === listPath;

			if (sameApi && (containsId || isList)) {
				this._getCache.delete(cacheKey);
				clearedEntries++;
			}
		}

		this.Logger.logDebug(`Cleared ${clearedEntries} cached GET response(s) for element ${id} and list ${listPath}`);
	}

	static async get<TSuccess = any>(
		endpoint: string,
		params?: object,
		config: iGenericApiCallConfig = { "raw": false, "raiseErrorOnFailure": false }
	): Promise<iGenericApiResponse<TSuccess, iGenericApiError>> {
		// Initialize before constructing the URL, since initialization supplies the
		// configured API base URL. The header remains local to this request.
		let headers = await this.getHeaders();
		endpoint = this.getFullUrl(endpoint, params);
		this.Logger.logInfo("GET " + endpoint);

		const executeRequest = async (): Promise<iGenericApiResponse<TSuccess, iGenericApiError>> => {
			try {
				const requestConfig: RequestInit = {
					method: "GET",
					headers: headers,
					agent: getProxyAgent()
				};
				let response: Response = await fetch(endpoint, requestConfig);
				this.captureHomeClusterUri(response);

				if (config.raw) {
					return { "success": response as TSuccess };
				}
				let resultText = await response.text();
				this.logResponse(response, resultText);

				let success: TSuccess | undefined = undefined;
				let error: iGenericApiError | undefined = undefined;
				let responseHeaders = Object.fromEntries(response.headers.entries());

				if (response.ok) {
					if (!resultText || resultText == "") {
						success = { "status": response.status, "statusText": response.statusText } as TSuccess;
					}
					else {
						success = JSON.parse(resultText) as TSuccess;
					}
				}
				else {
					if (!resultText || resultText == "") {
						error = { "errorCode": `${response.status}`, "message": response.statusText };
					}
					else {
						error = JSON.parse(resultText) as iGenericApiError;;
					}
				}

				this.showErrorPopupIfRequired(error);

				if (error && "errorCode" in error && "TokenExpired" == error.errorCode) {
					this.Logger.logError("Token expired - retrieving a new token from VS Code!");
					headers = await this.getHeaders();
					return executeRequest();
				}

				if (error && config.raiseErrorOnFailure) {
					throw new Error(error.message);
				}

				return { success: success, error: error, responseHeaders: responseHeaders } as iGenericApiResponse<TSuccess, iGenericApiError>;

			} catch (error) {
				this.handleApiException(error, false, config.raiseErrorOnFailure);

				const errorTyped = error instanceof Error ? error : new Error(String(error));
				return {
					error: {
						errorCode: "ClientError",
						message: errorTyped.message
					}
				};
			}
		};

		// Raw responses contain a consumable body and calls that raise errors have
		// different behavior, so only regular parsed GET responses are shared.
		// Livy endpoints expose changing session and statement state, so their
		// responses must never be served from the GET cache.
		const isLivyApiRequest = /\/livyapi(?:\/|$)/i.test(vscode.Uri.parse(endpoint).path);
		if (config.raw || config.raiseErrorOnFailure || isLivyApiRequest) {
			if (isLivyApiRequest) {
				this.Logger.logDebug("GET cache bypass for Livy API " + endpoint);
			}
			return executeRequest();
		}

		const cached = this._getCache.get(endpoint);
		if (cached) {
			this.Logger.logDebug("GET cache hit " + endpoint);
			return cached as Promise<iGenericApiResponse<TSuccess, iGenericApiError>>;
		}

		const request = executeRequest();
		this._getCache.set(endpoint, request);
		const result = await request;

		// Transient failures should be retried on the next call instead of becoming
		// a permanent cached error. Guard against deleting a newer request that was
		// started after this URL was invalidated while the request was in flight.
		if ((!result || result.error) && this._getCache.get(endpoint) === request) {
			this._getCache.delete(endpoint);
		}

		return result;
	}

	static async getList<TSuccess = any>(
		endpoint: string,
		params?: object,
		listProperty: string = "value",
		listSortProperty: string = "displayName"
	): Promise<iGenericApiResponse<TSuccess[], iGenericApiError>> {
		let response;
		let ret: TSuccess[] = [];
		do {
			response = await this.get<iFabricListResponse<TSuccess>>(endpoint, params);

			if (response.error) {
				return response;
			}

			if (listProperty && !response.success[listProperty]) {
				this.Logger.logWarning(`List property '${listProperty}' not found in response!`);
				listProperty = Object.keys(response.success).find(x => !x.startsWith("continuation")); // fallback to first real property
			}

			ret = ret.concat(response.success[listProperty]);
			endpoint = response.success.continuationUri;
		}
		while (endpoint)

		if (listSortProperty) {
			Helper.sortArrayByProperty(ret, listSortProperty);
		}

		return {
			"success": ret,
			"responseHeaders": response.responseHeaders
		};
	}

	private static getRetryAfterMs(retryAfter: string | null): number | undefined {
		if (!retryAfter) {
			return undefined;
		}

		const seconds = Number(retryAfter);
		if (Number.isFinite(seconds) && seconds >= 0) {
			return seconds * 1000;
		}

		const retryAt = Date.parse(retryAfter);
		return Number.isNaN(retryAt) ? undefined : Math.max(0, retryAt - Date.now());
	}

	private static async waitForPollInterval(intervalMs: number, cancellationToken?: vscode.CancellationToken): Promise<boolean> {
		if (!cancellationToken) {
			await Helper.wait(intervalMs);
			return false;
		}

		if (cancellationToken.isCancellationRequested) {
			return true;
		}

		return new Promise<boolean>((resolve) => {
			let cancellationSubscription: vscode.Disposable | undefined;
			const complete = (cancelled: boolean) => {
				clearTimeout(timer);
				cancellationSubscription?.dispose();
				resolve(cancelled);
			};

			const timer = setTimeout(() => complete(false), intervalMs);
			cancellationSubscription = cancellationToken.onCancellationRequested(() => complete(true));
		});
	}

	static async longRunningOperation<TSuccess = any>(
		response: Response,
		maxPollIntervalMs: number = 2000,
		timeoutMs: number = 300000,
		cancellationToken?: vscode.CancellationToken
	): Promise<iGenericApiResponse<TSuccess, iGenericApiError>> {
		// https://learn.microsoft.com/en-us/rest/api/fabric/articles/long-running-operation

		let callback = response.headers.get("location");
		let retryAfter = response.headers.get("retry-after");
		let backoffMs: number = 100;
		let resultText: string;
		let pollingResult: iFabricPollingResponse;
		const startedAt = Date.now();

		while (response.ok && callback) {
			if (cancellationToken?.isCancellationRequested) {
				return { error: { errorCode: "Cancelled", message: "Long-running operation was cancelled." } };
			}

			const remainingTimeoutMs = timeoutMs - (Date.now() - startedAt);
			if (remainingTimeoutMs <= 0) {
				return { error: { errorCode: "Timeout", message: `Long-running operation did not finish within ${timeoutMs} ms.` } };
			}

			if (callback.endsWith("/result")) {
				// next callback is the result already
				return this.get<TSuccess>(callback);
			}

			const retryAfterMs = this.getRetryAfterMs(retryAfter);
			const delayMs = Math.min(retryAfterMs ?? backoffMs, maxPollIntervalMs, remainingTimeoutMs);
			const cancelled = await this.waitForPollInterval(delayMs, cancellationToken);
			if (cancelled) {
				return { error: { errorCode: "Cancelled", message: "Long-running operation was cancelled." } };
			}

			backoffMs = Math.min(backoffMs * 2, maxPollIntervalMs);
			let callback_response = await this.get<Response>(callback, undefined, { "raw": true });

			if (callback_response.error) {
				return { error: callback_response.error };
			}

			callback = callback_response.success.headers.get("location");
			retryAfter = callback_response.success.headers.get("retry-after");

			resultText = await callback_response.success.text();
			pollingResult = JSON.parse(resultText) as any as iFabricPollingResponse;

			if (callback_response.success.ok) {
				if (pollingResult["status"] == "Failed") {
					return { error: pollingResult.error ?? pollingResult["failureReason"] };
				}
			}
		}
		return {
			success: pollingResult as TSuccess
		};
	}

	private static async generic<TSuccess = any>(
		method: "POST" | "PATCH" | "PUT" | "DELETE",
		endpoint: string,
		body?: object,
		config: iGenericApiCallConfig = { "raw": false, "awaitLongRunningOperation": true }
	): Promise<iGenericApiResponse<TSuccess>> {
		const headers = await this.getHeaders(); // this also checks if the connection is initialized

		endpoint = this.getFullUrl(endpoint);
		this.Logger.logInfo(`${method} ${endpoint} -->  ${JSON.stringify(body) ?? "{}"}`);

		try {
			const requestConfig: RequestInit = {
				method: method,
				headers: headers,
				body: JSON.stringify(body),
				agent: getProxyAgent()
			};
			let response: Response = await fetch(endpoint, requestConfig);
			this.captureHomeClusterUri(response);

			// AIDEV-NOTE: Keep unrelated API results cached; clear only the mutated endpoint and its descendants.
			if (response.ok) {
				this.clearCache(endpoint);
			}

			if (config.raw) {
				return response as any as TSuccess;
			}

			let resultText = await response.text();
			this.logResponse(response, resultText);

			let success: TSuccess;
			let error: iFabricErrorResponse;
			let responseHeaders = Object.fromEntries(response.headers.entries());

			if (response.ok) {
				if (response.status == 202) {
					if (config.awaitLongRunningOperation) {

						let lroResult = await this.longRunningOperation<TSuccess>(
							response,
							2000,
							config.longRunningOperationTimeoutMs,
							config.cancellationToken
						);
						lroResult.responseHeaders = responseHeaders;

						return lroResult;
					}
					else {
						this.Logger.logInfo("Long Running Operation started! Status available via GET " + response.headers.get("location"));
						success = ({ message: "Long Running Operation started!", url: response.headers.get("location"), responseHeaders: responseHeaders }) as TSuccess;
					}
				}
				else {
					if (!resultText || resultText == "") {
						success = { "status": response.status, "statusText": response.statusText } as TSuccess;
					}
					else {
						success = JSON.parse(resultText) as TSuccess;
					}
				}
			}
			else {
				if (!resultText || resultText == "") {
					error = { "errorCode": `${response.status}`, "message": response.statusText };
				}
				else {
					error = JSON.parse(resultText) as iFabricErrorResponse;
				}
			}

			if (error && "errorCode" in error && "TokenExpired" == error.errorCode) {
				this.Logger.logError("Token expired - refreshing connection!");
				await this.refreshConnection(true);
				return this.generic<TSuccess>(method, endpoint, body, config);
			}

			if (error && config.raiseErrorOnFailure) {
				throw new Error(error.message);
			}

			return { success: success, error: error, responseHeaders: responseHeaders } as iGenericApiResponse<TSuccess, iGenericApiError>;

		} catch (error) {
			this.handleApiException(error, false, config.raiseErrorOnFailure);

			const errorTyped = error instanceof Error ? error : new Error(String(error));
			return {
				error: {
					errorCode: "ClientError",
					message: errorTyped.message
				}
			};
		}
	}

	static async post<TSuccess = any>(
		endpoint: string,
		body: object,
		config: iGenericApiCallConfig = { "raw": false, "awaitLongRunningOperation": true }
	): Promise<iGenericApiResponse<TSuccess>> {

		return this.generic<TSuccess>("POST", endpoint, body, config);
	}

	static async delete<T = any>(endpoint: string, body?: object): Promise<iGenericApiResponse<T>> {
		return this.generic<T>("DELETE", endpoint, body);
	}

	static async patch<T = any>(endpoint: string, body: object): Promise<iGenericApiResponse<T>> {
		return this.generic<T>("PATCH", endpoint, body);
	}

	static async put<T = any>(endpoint: string, body: object): Promise<iGenericApiResponse<T>> {
		return this.generic<T>("PUT", endpoint, body);
	}

	public static async awaitWithProgress<T>(message: string, promise: Promise<T>, showResultMessage: number = 5000): Promise<T> {
		let ret: T = undefined;

		await vscode.window.withProgress({
			location: vscode.ProgressLocation.Notification,
			title: message,
			cancellable: false
		}, async (progress: vscode.Progress<any>) => {
			progress.report({ message: " ..." });
			this.Logger.logInfo(message + " ...");

			const start = new Date().getTime();
			let result = await promise;
			const end = new Date().getTime();
			const duration = end - start;
			this.Logger.logInfo(message + " took " + duration + "ms!");

			let resultMessage = `SUCCEEDED after ${Math.round(duration / 1000)}s!`;
			if (result["error"]) {
				resultMessage = `FAILED after ${Math.round(duration / 1000)}s!`;
				this.Logger.logError(JSON.stringify(result["error"]));
				vscode.window.showErrorMessage(JSON.stringify(result["error"]));
			}
			else {
				Helper.showTemporaryInformationMessage(message + ": " + resultMessage, showResultMessage);
			}
			progress.report({ increment: 100, message: resultMessage });

			ret = result;

			return;
		});

		return ret;
	}

	private static showErrorPopupIfRequired(error: iGenericApiError | undefined): void {
		if (!error?.errorCode || !this.POPUP_ERROR_CODES.has(error.errorCode)) {
			return;
		}

		const message = error.message ?? error.errorCode;
		const now = Date.now();
		const lastShown = this._lastErrorPopups.get(message);
		if (lastShown && now - lastShown < this.POPUP_ERROR_THROTTLE_MS) {
			return;
		}
		this._lastErrorPopups.set(message, now);

		this.Logger.logError(message, true);
	}

	protected static async logResponse(response: Response, resultText: string): Promise<void> {
		if (FabricConfiguration.logLevel > vscode.LogLevel.Off) {
			let logMsg = resultText;

			if (FabricConfiguration.logLevel == vscode.LogLevel.Info) {
				// for Info level, we truncate long responses
				// full response is only shown for Debug and Trace levels
				logMsg = logMsg.length > 200 ? logMsg.substring(0, 200) + " ... (truncated)" : logMsg;
			}
			this.Logger.logDebug(`Response: (${response.status}/${response.statusText}): ${logMsg}`);
		}
	}

	protected static handleApiException(error: any, showErrorMessage: boolean = false, raise: boolean = false): void {
		const errorTyped = error instanceof Error ? error as Error : new Error(String(error));
		this.Logger.logError(errorTyped.name);
		this.Logger.logError(errorTyped.message);
		if (errorTyped.stack) {
			this.Logger.logError(errorTyped.stack);
		}

		if (showErrorMessage) {
			vscode.window.showErrorMessage(errorTyped.message);
		}

		if (raise) {
			throw errorTyped;
		}
	}

	static async listWorkspaces(): Promise<iGenericApiResponse<iFabricApiWorkspace[]>> {
		const endpoint = `/v1/workspaces`;
		return (await FabricApiService.getList<iFabricApiWorkspace>(endpoint));
	}

	static async getWorkspace(id: string): Promise<iGenericApiResponse<iFabricApiWorkspace>> {
		const endpoint = `/v1/workspaces/${id}`;
		return await FabricApiService.get<iFabricApiWorkspace>(endpoint);
	}

	static async listItems(workspaceId: string, itemType?: FabricApiItemType): Promise<iGenericApiResponse<iFabricApiItem[]>> {
		const endpoint = `/v1/workspaces/${workspaceId}/items`;
		const itemTypeFilter = itemType ? { type: itemType } : undefined;
		return (await FabricApiService.getList<iFabricApiItem>(endpoint, itemTypeFilter));
	}

	static async getItem(workspaceId: string, itemId: string): Promise<iGenericApiResponse<iFabricApiItem>> {
		const endpoint = `/v1/workspaces/${workspaceId}/items/${itemId}`;
		return await FabricApiService.get<iFabricApiItem>(endpoint);
	}

	static async getItemDefinition(workspaceId: string, itemId: string, format?: FabricApiItemFormat): Promise<iGenericApiResponse<iFabricApiItemDefinition>> {
		const endpoint = `/v1/workspaces/${workspaceId}/items/${itemId}/getDefinition`;
		const itemFormat = format && format != FabricApiItemFormat.DEFAULT ? `?format=${format}` : '';

		return await FabricApiService.post<iFabricApiItemDefinition>(endpoint + itemFormat, undefined);
	}

	static async getItemDefinitionParts(workspaceId: string, itemId: string, format?: FabricApiItemFormat): Promise<iGenericApiResponse<iFabricApiItemPart[]>> {
		const ret = await FabricApiService.getItemDefinition(workspaceId, itemId, format)

		if (ret.error) {
			return { error: ret.error };
		}
		else {
			return { success: ret.success.definition.parts };
		}
	}

	static async getItemDefinitionPart(workspaceId: string, itemId: string, path: string, format?: FabricApiItemFormat): Promise<iGenericApiResponse<string>> {
		const parts = await FabricApiService.getItemDefinitionParts(workspaceId, itemId, format)

		if (parts.error) {
			return { error: parts.error };
		}
		else {
			const part = parts.success.find(p => p.path === path);
			if (!part) {
				return { error: { errorCode: "PartNotFound", message: `Part with path '${path}' not found in item definition!` } };
			}
			return { success: Buffer.from(part.payload, 'base64').toString('utf-8') };
		}
	}

	static async updateItemDefinition(workspaceId: string, itemId: string, itemDefinition: iFabricApiItemDefinition, updateMetaData: boolean = true, progressText: string = "Creating Item"): Promise<iGenericApiResponse> {
		let endpoint = `/v1/workspaces/${workspaceId}/items/${itemId}/updateDefinition`;

		if (updateMetaData) {
			endpoint = `${endpoint}?updateMetadata=True`;
		}

		return await FabricApiService.awaitWithProgress(progressText, FabricApiService.post(endpoint, itemDefinition), 3000);
	}

	static async updateItem(workspaceId: string, itemId: string, newName?: string, newDescription?: string): Promise<iGenericApiResponse> {
		const endpoint = `/v1/workspaces/${workspaceId}/items/${itemId}`;

		const body = {};

		if (newName) {
			body["displayName"] = newName;
		}
		if (newDescription) {
			body["description"] = newDescription;
		}

		if (Object.keys(body).length > 0) {
			return FabricApiService.patch<iFabricApiItem>(endpoint, body);
		}
		return { success: "No Changes!" };
	}

	static async createItem(workspaceId: string, name: string, type: FabricApiItemType, definition?: iFabricApiItemDefinition, progressText: string = "Publishing Item"): Promise<iGenericApiResponse> {
		if (!FabricConfiguration.itemTypeHasDefinition(type)) {
			this.Logger.logError(`Type '${type}' is not supported for item creation!`, true, true);
		}

		const endpoint = `${this._apiBaseUrl}/v1/workspaces/${workspaceId}/${type}`;

		const body = Object.assign({}, {
			displayName: name
		}, definition)

		return await FabricApiService.awaitWithProgress(progressText, FabricApiService.post<iFabricApiItem>(endpoint, body), 3000);
	}

	static async deleteItem(workspaceId: string, itemId: string, progressText: string = "Deleting Item"): Promise<iGenericApiResponse> {
		const endpoint = `${this._apiBaseUrl}/v1/workspaces/${workspaceId}/items/${itemId}`;

		return await FabricApiService.awaitWithProgress(progressText, FabricApiService.delete<any>(endpoint, undefined), 3000);
	}

	static async copyAccessTokenToClipboard(): Promise<void> {
		const session = await FabricApiService.getVSCodeSession(false);

		if (!session || !session.accessToken) {
			this.Logger.logError(`You need to log in before you can use Fabric Studio!`, true);
			return;
		}

		await vscode.env.clipboard.writeText(session.accessToken);
	}

	static async copyApiHeadersToClipboard(): Promise<void> {
		await vscode.env.clipboard.writeText(JSON.stringify(await FabricApiService.getHeaders(), undefined, 4));
	}
}
