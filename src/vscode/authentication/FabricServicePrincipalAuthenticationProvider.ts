import * as vscode from 'vscode';

import { ENVIRONMENT } from '@env/env';
import { acquireServicePrincipalToken } from '@env/servicePrincipal';
import { getEnvironmentVariable } from '@env/process';

import { ThisExtension } from '../../ThisExtension';
import { FabricConfiguration, SERVICE_PRINCIPAL_AUTH_PROVIDER_ID } from '../configuration/FabricConfiguration';

const SECRET_KEY_PREFIX = "fabricStudio.servicePrincipalSecret";
// only used if the extension runs in development or test mode (e.g. automated end-to-end tests)
const SECRET_ENVIRONMENT_VARIABLE = "FABRICSTUDIO_SP_CLIENT_SECRET";
// tokens are renewed some minutes before they expire so running requests do not fail
const TOKEN_RENEWAL_BUFFER_MS = 5 * 60 * 1000;

interface iCachedSession {
	session: vscode.AuthenticationSession;
	expiresOn: number;
}

// Authentication provider for service principals (client credentials flow with a client secret).
// VS Code's built-in Microsoft authentication provider only supports user sign-ins.
// The client secret is stored in VS Code's secret storage, the access tokens are only kept in memory.
export class FabricServicePrincipalAuthenticationProvider implements vscode.AuthenticationProvider, vscode.Disposable {
	private static _instance: FabricServicePrincipalAuthenticationProvider;

	private _onDidChangeSessions = new vscode.EventEmitter<vscode.AuthenticationProviderAuthenticationSessionsChangeEvent>();
	readonly onDidChangeSessions = this._onDidChangeSessions.event;

	// key = resource scope (e.g. https://api.fabric.microsoft.com/.default)
	private _sessions: Map<string, iCachedSession> = new Map();
	private _pendingSessions: Map<string, Promise<vscode.AuthenticationSession>> = new Map();
	private _pendingCreateSession: Promise<vscode.AuthenticationSession> | undefined;
	private _lastError: string | undefined;
	private _disposables: vscode.Disposable[] = [];

	private constructor(private readonly _secrets: vscode.SecretStorage, private readonly _extensionMode: vscode.ExtensionMode) {
		this._disposables.push(
			vscode.authentication.registerAuthenticationProvider(
				SERVICE_PRINCIPAL_AUTH_PROVIDER_ID,
				"Fabric Studio Service Principal",
				this,
				{ supportsMultipleAccounts: false }
			),
			this._onDidChangeSessions
		);
	}

	static register(context: vscode.ExtensionContext): FabricServicePrincipalAuthenticationProvider {
		if (!this._instance) {
			this._instance = new FabricServicePrincipalAuthenticationProvider(context.secrets, context.extensionMode);
			context.subscriptions.push(this._instance);
		}
		return this._instance;
	}

	static get instance(): FabricServicePrincipalAuthenticationProvider {
		return this._instance;
	}

	dispose(): void {
		this._disposables.forEach(d => d.dispose());
	}

	private get tenantId(): string {
		return FabricConfiguration.tenantId;
	}

	private get clientId(): string {
		return FabricConfiguration.servicePrincipalClientId;
	}

	private get secretKey(): string {
		return `${SECRET_KEY_PREFIX}.${this.tenantId}.${this.clientId}`;
	}

	// installed (production) extensions never read secrets from the environment
	private get environmentSecret(): string | undefined {
		if (this._extensionMode == vscode.ExtensionMode.Production) {
			return undefined;
		}
		return getEnvironmentVariable(SECRET_ENVIRONMENT_VARIABLE) || undefined;
	}

	private async getSecret(): Promise<string | undefined> {
		return this.environmentSecret ?? await this._secrets.get(this.secretKey);
	}

	private get isConfigured(): boolean {
		return !!this.tenantId && !!this.clientId;
	}

	private validateConfiguration(): void {
		if (ENVIRONMENT == "web") {
			throw new Error("Service principal authentication is not supported in VS Code for the Web - please use VS Code Desktop.");
		}
		if (!this.isConfigured) {
			throw new Error("Service principal authentication requires the settings 'fabricStudio.tenantId' and 'fabricStudio.servicePrincipalClientId'!");
		}
	}

	private static getResourceScope(scopes: readonly string[]): string {
		// the client credentials flow only supports a single '<resource>/.default' scope
		// additional scopes used for user sign-ins (e.g. offline_access, VSCODE_TENANT:<id>) are ignored
		const scope = scopes.find(s => s.endsWith("/.default"));
		if (!scope) {
			throw new Error(`Service principal authentication requires a '<resource>/.default' scope but got '${scopes.join(" ")}'!`);
		}
		return scope;
	}

	async getSessions(scopes?: readonly string[], _options?: vscode.AuthenticationProviderSessionOptions): Promise<vscode.AuthenticationSession[]> {
		if (!scopes || scopes.length == 0) {
			return Array.from(this._sessions.values()).map(s => s.session);
		}
		if (ENVIRONMENT == "web" || !this.isConfigured) {
			return [];
		}

		const scope = FabricServicePrincipalAuthenticationProvider.getResourceScope(scopes);
		const secret = await this.getSecret();
		if (!secret) {
			return [];
		}

		try {
			return [await this.getOrAcquireSession(scope, secret)];
		}
		catch (error) {
			// returning no session lets VS Code call createSession() which asks for a new secret
			this._lastError = error instanceof Error ? error.message : String(error);
			ThisExtension.Logger.logError(`Service principal authentication failed: ${this._lastError}`);
			return [];
		}
	}

	// used by Fabric Studio itself instead of vscode.authentication.getSession() (see FabricApiService.getAADAccessToken)
	public async getOrCreateSession(scopes: readonly string[]): Promise<vscode.AuthenticationSession> {
		const sessions = await this.getSessions(scopes);
		if (sessions.length > 0) {
			return sessions[0];
		}
		return this.createSession(scopes);
	}

	async createSession(scopes: readonly string[], _options?: vscode.AuthenticationProviderSessionOptions): Promise<vscode.AuthenticationSession> {
		// many requests can ask for a session at the same time - only prompt once
		if (!this._pendingCreateSession) {
			this._pendingCreateSession = this.createSessionInternal(scopes).finally(() => this._pendingCreateSession = undefined);
		}
		return this._pendingCreateSession;
	}

	private async createSessionInternal(scopes: readonly string[]): Promise<vscode.AuthenticationSession> {
		this.validateConfiguration();
		const scope = FabricServicePrincipalAuthenticationProvider.getResourceScope(scopes);

		const environmentSecret = this.environmentSecret;
		if (environmentSecret) {
			ThisExtension.Logger.logInfo(`Using the client secret from environment variable '${SECRET_ENVIRONMENT_VARIABLE}' (${vscode.ExtensionMode[this._extensionMode]} mode).`);
			return this.acquireSession(scope, environmentSecret);
		}

		const secret = await vscode.window.showInputBox({
			title: "Fabric Studio: Service Principal Sign-in",
			prompt: `Client secret of service principal '${this.clientId}' in tenant '${this.tenantId}'`
				+ (this._lastError ? ` - previous attempt failed: ${this._lastError}` : ""),
			password: true,
			ignoreFocusOut: true
		});
		if (!secret) {
			throw new Error("Service principal sign-in was cancelled.");
		}

		// acquiring a token also validates the secret before it is stored
		const session = await this.acquireSession(scope, secret);
		await this._secrets.store(this.secretKey, secret);
		this._lastError = undefined;
		ThisExtension.Logger.logInfo(`Signed in with service principal '${this.clientId}'.`);

		return session;
	}

	async removeSession(_sessionId: string): Promise<void> {
		// signing out of a service principal removes its stored secret and all of its tokens
		await this.signOut();
	}

	public async signOut(): Promise<void> {
		if (this.isConfigured) {
			await this._secrets.delete(this.secretKey);
		}
		this.clearSessions();
		ThisExtension.Logger.logInfo(`Signed out service principal '${this.clientId}'.`);
	}

	// e.g. after the tenant or client ID changed
	public clearSessions(): void {
		const removed = Array.from(this._sessions.values()).map(s => s.session);
		this._sessions.clear();
		this._pendingSessions.clear();
		if (removed.length > 0) {
			this._onDidChangeSessions.fire({ added: [], removed: removed, changed: [] });
		}
	}

	private async getOrAcquireSession(scope: string, secret: string): Promise<vscode.AuthenticationSession> {
		const cached = this._sessions.get(scope);
		if (cached && cached.expiresOn - TOKEN_RENEWAL_BUFFER_MS > Date.now()) {
			return cached.session;
		}

		let pending = this._pendingSessions.get(scope);
		if (!pending) {
			pending = this.acquireSession(scope, secret).finally(() => this._pendingSessions.delete(scope));
			this._pendingSessions.set(scope, pending);
		}
		return pending;
	}

	private async acquireSession(scope: string, secret: string): Promise<vscode.AuthenticationSession> {
		const tenantId = this.tenantId;
		const clientId = this.clientId;

		ThisExtension.Logger.logDebug(`Acquiring token for service principal '${clientId}' and scope '${scope}' ...`);
		const token = await acquireServicePrincipalToken(FabricConfiguration.getAuthenticationEndpointForTenant(tenantId), clientId, secret, scope);

		const session: vscode.AuthenticationSession = {
			id: `${clientId}.${tenantId}|${scope}`,
			accessToken: token.accessToken,
			// the account ID uses the same '<objectId>.<tenantId>' format as the Microsoft authentication provider
			account: { id: `${clientId}.${tenantId}`, label: `Service Principal ${clientId}` },
			scopes: [scope]
		};

		const isNew = !this._sessions.has(scope);
		this._sessions.set(scope, { session: session, expiresOn: token.expiresOn });
		this._onDidChangeSessions.fire(isNew
			? { added: [session], removed: [], changed: [] }
			: { added: [], removed: [], changed: [session] });

		return session;
	}
}
