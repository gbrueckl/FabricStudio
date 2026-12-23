import * as vscode from 'vscode';

import { ThisExtension } from '../../ThisExtension';
import { FabricApiItemFormat, FabricApiItemType } from '../../fabric/_types';

/*
CLOUD_CONFIGS are mainly derived from here:
POST https://api.powerbi.com/powerbi/globalservice/v201606/environments/discover?client=powerbi-msolap
$x = Invoke-WebRequest -method POST -uri 'https://api.powerbi.com/powerbi/globalservice/v201606/environments/discover?client=powerbi-msolap'
Write-host $x
*/

export const SERVICE_PRINCIPAL_AUTH_PROVIDER_ID = "fabricstudio-serviceprincipal";

export type FabricAuthenticationMode = "User" | "ServicePrincipal";

interface iCloudConfig {
	friendlyName: string;
	authenticationEndpoint: string;
	authenticationProvider: string;
	// AIDEV-NOTE: Fabric values (REST host, audience, portal); only clouds that set them are selectable
	apiEndpoint?: string;
	resourceId?: string;
	portalUrl?: string;
	powerBIApiEndpoint: string;
	powerBIResourceId: string;
	allowedDomains: string[];
	// value for VSCode's microsoft-sovereign-cloud.environment setting
	sovereignCloudEnvironment?: string;
}

const CLOUD_CONFIGS: { [key: string]: iCloudConfig } = {
	"GlobalCloud": {
		"friendlyName": "Public Azure Cloud",
		"authenticationProvider": "microsoft",
		"authenticationEndpoint": "https://login.microsoftonline.com/common",
		"apiEndpoint": "https://api.fabric.microsoft.com",
		"resourceId": "https://api.fabric.microsoft.com",
		"portalUrl": "https://app.fabric.microsoft.com",
		"powerBIApiEndpoint": "https://api.powerbi.com",
		"powerBIResourceId": "https://analysis.windows.net/powerbi/api",
		"allowedDomains": ["*.analysis.windows.net"]
	},
	"ChinaCloud": {
		"friendlyName": "China Cloud",
		"authenticationProvider": "microsoft-sovereign-cloud",
		"authenticationEndpoint": "https://login.chinacloudapi.cn/common",
		"powerBIApiEndpoint": "https://api.powerbi.cn",
		"powerBIResourceId": "https://analysis.chinacloudapi.cn/powerbi/api",
		"allowedDomains": ["*.analysis.chinacloudapi.cn"]
	},
	"GermanyCloud": {
		"friendlyName": "Germay Cloud",
		"authenticationProvider": "microsoft-sovereign-cloud",
		"authenticationEndpoint": "https://login.microsoftonline.de/common",
		"powerBIApiEndpoint": "https://api.powerbi.de",
		"powerBIResourceId": "https://analysis.cloudapi.de/powerbi/api",
		"allowedDomains": ["*.analysis.cloudapi.de"]
	},
	"USGovCloud": {
		"friendlyName": "US Government Community Cloud (GCC)",
		"authenticationProvider": "microsoft",
		"authenticationEndpoint": "https://login.windows.net/common",
		"powerBIApiEndpoint": "https://api.powerbigov.us",
		"powerBIResourceId": "https://analysis.usgovcloudapi.net/powerbi/api",
		"allowedDomains": ["*.analysis.usgovcloudapi.net"]
	},
	"USGovDoDL4Cloud": {
		"friendlyName": "US Government Community Cloud High (GCC High)",
		"authenticationProvider": "microsoft-sovereign-cloud",
		"authenticationEndpoint": "https://login.microsoftonline.us/common",
		// AIDEV-NOTE: Fabric REST host per Microsoft's GCC High docs; they list no audience, and the Power BI one is accepted there
		"apiEndpoint": "https://highapi.fabric.microsoft.us",
		"resourceId": "https://high.analysis.usgovcloudapi.net/powerbi/api",
		"portalUrl": "https://app.high.powerbigov.us",
		"powerBIApiEndpoint": "https://api.high.powerbigov.us",
		"powerBIResourceId": "https://high.analysis.usgovcloudapi.net/powerbi/api",
		"allowedDomains": ["*.high.analysis.usgovcloudapi.net"],
		"sovereignCloudEnvironment": "USGovernment"
	},
	"USGovDoDL5Cloud": {
		"friendlyName": "US Government DoD",
		"authenticationProvider": "microsoft-sovereign-cloud",
		"authenticationEndpoint": "https://login.microsoftonline.us/common",
		"powerBIApiEndpoint": "https://api.mil.powerbigov.us",
		"powerBIResourceId": "https://mil.analysis.usgovcloudapi.net/powerbi/api",
		"allowedDomains": ["*.mil.analysis.usgovcloudapi.net"]
	},
	"USNatCloud": {
		"friendlyName": "US Government Top Secret",
		"authenticationProvider": "microsoft-sovereign-cloud",
		"authenticationEndpoint": "https://login.microsoftonline.eaglex.ic.gov/common",
		"powerBIApiEndpoint": "https://api.powerbi.eaglex.ic.gov",
		"powerBIResourceId": "https://analysis.eaglex.ic.gov/powerbi/api/common",
		"allowedDomains": ["*.analysis.eaglex.ic.gov"]
	},
	"USSecCloud": {
		"friendlyName": "US Government Secret",
		"authenticationProvider": "microsoft-sovereign-cloud",
		"authenticationEndpoint": "https://login.microsoftonline.eaglex.ic.gov/common",
		"powerBIApiEndpoint": "https://api.powerbi.microsoft.scloud",
		"powerBIResourceId": "https://analysis.microsoft.scloud/powerbi/api",
		"allowedDomains": ["*.analysis.microsoft.scloud"]
	}
}

// known list of Item Typs which support the Definition APIs
// used to show/hide the "Edit Definitions" command and drive subfolders of the Fabric file system provider
// export const TYPES_WITH_DEFINITION: FabricApiItemType[] = [
// 	"DataPipelines",
// 	"Notebooks",
// 	"Reports",
// 	"SemanticModels",
// 	"SparkJobDefinitions",
// 	"MirroredDatabases",
// 	"Eventhouses",
// 	"KQLDatabases",
// 	"KQLQuerysets",
// 	"KQLDashboards",
// 	"Reflexes",
// ];

export const ITEM_FILE_NAMES: Map<FabricApiItemType, string> = new Map([
	["DataPipelines", "pipeline-content"],
	["Notebooks", "notebook-content"],
	["SparkJobDefinitions", "SparkJobDefinitionV1"],
	["MirroredDatabases", "mirroring"],
	["Eventhouses", "EventhouseProperties"],
	["KQLDatabases", "DatabaseProperties"],
	["KQLQuerysets", "RealTimeQueryset"],
	["KQLDashboards", "RealTimeDashboard"],
	["Reflexes", "ReflexEntities"],
	["EventStreams", "eventstream"],
	["MountedDataFactories", "mountedDataFactory-content"],
	["CopyJobs", "copyjob-content"]
]);

// as we get it from the Config
interface iItemTypeFormatConfig {
	itemType: string;
	format: string;
	publishOnSave: boolean;
	compactView: boolean;
	useItemNameAsFileName: boolean;
}

// as we use it internally
interface iItemTypeFormat {
	itemType: FabricApiItemType;
	format: FabricApiItemFormat;
	publishOnSave: boolean;
	compactView: boolean;
	useItemNameAsFileName: boolean;
}

export type WorkspaceViewGrouping = "by ItemType" | "by Folder";
export type ViewNotebooksAs = "Plain Text" | "Notebook";

export abstract class FabricConfiguration {
	static get logLevel(): vscode.LogLevel { return this.getValue("logLevel"); }

	static get itemTypesWithDefinition(): FabricApiItemType[] {
		let itemTypes = ThisExtension.configuration.packageJSON.contributes.configuration[0].properties["fabricStudio.itemTypeFormats"].items.properties.itemType.enum;
		return itemTypes;
	}

	static itemTypeHasDefinition(itemType: FabricApiItemType): boolean {
		return true; // by now almost all itemtypes have a definition, so we will just return true for now. We can re-enable the check later if needed.
		// const enumFromConfig = this.itemTypesWithDefinition;
		// return enumFromConfig.includes(itemType);
	}

	static itemTypeFromString(itemType: string): FabricApiItemType {
		if (!itemType) {
			return undefined;
		}

		let ret: FabricApiItemType = itemType as FabricApiItemType;

		if (!FabricConfiguration.itemTypeHasDefinition(ret)) {
			let itemTypeCase = FabricConfiguration.itemTypesWithDefinition.find((type) => type.toLowerCase() == itemType.toLowerCase());
			if (itemTypeCase) {
				ret = itemTypeCase;
			}
			else {
				ThisExtension.Logger.logTrace(`Item type '${itemType}' is not a valid Fabric item type with support for definition APIs!`);
				return undefined;
			}
		}

		return ret;
	}

	static get cloud(): string {
		const cloud = this.getValue<string>("cloud");
		if (!CLOUD_CONFIGS[cloud]?.apiEndpoint) {
			const supported = Object.keys(CLOUD_CONFIGS).filter((key) => CLOUD_CONFIGS[key].apiEndpoint);
			ThisExtension.Logger?.logError(`Cloud '${cloud}' is not supported (supported: ${supported.join(", ")}) - using 'GlobalCloud'!`);
			return "GlobalCloud";
		}
		return cloud;
	}
	//static set cloud(value: string) { this.setValue("cloud", value); }

	static get tenantId(): string { return this.getValue("tenantId"); }
	static set tenantId(value: string) { this.setValue("tenantId", value); }

	static get clientId(): string { return this.getValue("clientId"); }
	static set clientId(value: string) { this.setValue("clientId", value); }

	static get authenticationMode(): FabricAuthenticationMode { return this.getValue<FabricAuthenticationMode>("authenticationMode") ?? "User"; }

	static get servicePrincipalClientId(): string { return this.getValue("servicePrincipalClientId"); }

	static get showProWorkspaces(): string { return this.getValue("showProWorkspaces"); }
	static set showProWorkspaces(value: string) { this.setValue("showProWorkspaces", value); }

	static get workspaceFilter(): string { return this.getValue("workspaceFilter"); }
	static set workspaceFilter(value: string) { this.setValue("workspaceFilter", value); }
	static get workspaceFilterRegEx(): RegExp { return new RegExp(this.getValue("workspaceFilter")); }

	static get connectionFilter(): string { return this.getValue("connectionFilter"); }
	static set connectionFilter(value: string) { this.setValue("connectionFilter", value); }
	static get connectionFilterRegEx(): RegExp { return new RegExp(this.getValue("connectionFilter")); }

	static get capacityFilter(): string { return this.getValue("capacityFilter"); }
	static set capacityFilter(value: string) { this.setValue("capacityFilter", value); }
	static get capacityFilterRegEx(): RegExp { return new RegExp(this.getValue("capacityFilter"), "i"); }

	static get adminFilter(): string { return this.getValue("adminFilter"); }
	static set adminFilter(value: string) { this.setValue("adminFilter", value); }
	static get adminFilterRegEx(): RegExp { return new RegExp(this.getValue("adminFilter"), "i"); }

	static get loadItemDefinitionPlatformFile(): boolean { return this.getValue<boolean>("loadItemDefinitionPlatformFile"); }
	static set loadItemDefinitionPlatformFile(value: boolean) { this.setValue<boolean>("loadItemDefinitionPlatformFile", value); }

	static get itemTypeFormats(): iItemTypeFormat[] {
		let confValues = this.getValue("itemTypeFormats") as iItemTypeFormatConfig[];

		let typedValues = confValues.map((item) => {
			return {
				itemType: item.itemType as FabricApiItemType, // loose cast
				format: item.format as FabricApiItemFormat, // loose cast
				publishOnSave: item.publishOnSave,
				compactView: item.compactView,
				useItemNameAsFileName: item.useItemNameAsFileName,
			};
		});

		return typedValues;
	}
	static get itemTypes(): FabricApiItemType[] {
		return this.itemTypeFormats.map((item) => item.itemType);
	}

	static getFabricItemTypeFormat(itemType: FabricApiItemType): FabricApiItemFormat {
		const item = this.itemTypeFormats.find((item) => item.itemType == itemType);
		if (!item || !item.format) {
			return FabricApiItemFormat.DEFAULT;
		}
		return item.format;
	}

	static getFabricItemTypePublishOnSave(itemType: FabricApiItemType): boolean {
		const item = this.itemTypeFormats.find((item) => item.itemType == itemType);
		if (!item || !item.publishOnSave) {
			return false;
		}
		return item.publishOnSave;
	}

	static getFabricItemTypeCompactView(itemType: FabricApiItemType): boolean {
		const item = this.itemTypeFormats.find((item) => item.itemType == itemType);
		if (!item || !item.compactView) {
			return false;
		}
		return item.compactView;
	}

	static getFabricItemTypeUseItemNameAsFileName(itemType: FabricApiItemType): boolean {
		const item = this.itemTypeFormats.find((item) => item.itemType == itemType);
		if (!item || !item.useItemNameAsFileName) {
			return false;
		}
		if (!ITEM_FILE_NAMES.has(itemType)) {
			ThisExtension.Logger.logWarning(`UseItemNameAsfileName requested for item type '${itemType}' which does not have a single definition file!`);
			return false;
		}
		return item.useItemNameAsFileName;
	}

	static getFabricItemTypeDefinitionFileName(itemType: FabricApiItemType): string {
		if (ITEM_FILE_NAMES.has(itemType)) {
			return ITEM_FILE_NAMES.get(itemType);
		}
		return undefined;
	}

	static get iconStyle(): string {
		return this.getValue("iconStyle");
	}

	static get viewNotebooksAs(): ViewNotebooksAs { return this.getValue<ViewNotebooksAs>("viewNotebooksAs") ?? "Plain Text"; }

	static readonly SPARK_NOTEBOOK_TYPE: string = "fabric-spark-notebook";
	static readonly SPARK_NOTEBOOK_EDITOR_ASSOCIATIONS: string[] = [
		"**/workspaces/*/Notebooks/**/notebook-content.*", // Fabric Studio file system
		"**/*.Notebook/notebook-content.*" // Fabric Git folders
	];

	// AIDEV-NOTE: the entries in workbench.editorAssociations are managed on the level (user/workspace) where viewNotebooksAs is set
	// - user level: follows the user value (or the default "Plain Text" if it is not set anywhere)
	// - workspace level: only managed if viewNotebooksAs is set in the workspace; "Plain Text" overrides the user entries with "default"
	//   (editor associations of user and workspace are merged), our entries are removed again if the workspace value is removed
	// only our patterns are touched - other associations are kept as they are
	static async applySparkNotebookEditorAssociations(): Promise<void> {
		const viewNotebooksAs = this.config.inspect<ViewNotebooksAs>("viewNotebooksAs");
		const userViewAs: ViewNotebooksAs = viewNotebooksAs?.globalValue ?? viewNotebooksAs?.defaultValue ?? "Plain Text";
		const userEditor = userViewAs == "Notebook" ? this.SPARK_NOTEBOOK_TYPE : undefined;

		await this.updateSparkNotebookEditorAssociations(vscode.ConfigurationTarget.Global, userEditor);

		const hasWorkspace = (vscode.workspace.workspaceFolders?.length ?? 0) > 0 || vscode.workspace.workspaceFile != undefined;
		if (hasWorkspace) {
			let workspaceEditor: string = undefined;
			if (viewNotebooksAs?.workspaceValue == "Notebook") {
				workspaceEditor = this.SPARK_NOTEBOOK_TYPE;
			}
			else if (viewNotebooksAs?.workspaceValue == "Plain Text" && userEditor) {
				workspaceEditor = this.TEXT_EDITOR;
			}
			await this.updateSparkNotebookEditorAssociations(vscode.ConfigurationTarget.Workspace, workspaceEditor);
		}
	}

	private static readonly TEXT_EDITOR: string = "default";

	// sets our patterns to the given editor or removes them (only if they point to the Spark notebook or text editor) if no editor is given
	private static async updateSparkNotebookEditorAssociations(target: vscode.ConfigurationTarget, editor: string): Promise<void> {
		const workbenchConfig = vscode.workspace.getConfiguration("workbench");
		const inspect = workbenchConfig.inspect<{ [pattern: string]: string }>("editorAssociations");
		const current: { [pattern: string]: string } = (target == vscode.ConfigurationTarget.Global ? inspect?.globalValue : inspect?.workspaceValue) ?? {};
		const updated = { ...current };

		for (const pattern of this.SPARK_NOTEBOOK_EDITOR_ASSOCIATIONS) {
			if (editor) {
				updated[pattern] = editor;
			}
			else if ([this.SPARK_NOTEBOOK_TYPE, this.TEXT_EDITOR].includes(updated[pattern])) {
				delete updated[pattern];
			}
		}

		if (JSON.stringify(updated) == JSON.stringify(current)) {
			return;
		}
		const level = target == vscode.ConfigurationTarget.Global ? "user" : "workspace";
		ThisExtension.Logger.logInfo(`Updating Fabric Spark notebook entries in ${level} setting 'workbench.editorAssociations' (${editor ?? "removed"}) ...`);
		await workbenchConfig.update("editorAssociations", Object.keys(updated).length > 0 ? updated : undefined, target);
	}

	static get workspaceViewGrouping(): WorkspaceViewGrouping {
		return this.getValue<WorkspaceViewGrouping>("workspaceViewGrouping");
	}


	static get apiUrl(): string {
		return CLOUD_CONFIGS[this.cloud].apiEndpoint;
	}

	static get powerBIApiUrl(): string {
		return CLOUD_CONFIGS[this.cloud].powerBIApiEndpoint;
	}

	static get powerBIResourceId(): string {
		return CLOUD_CONFIGS[this.cloud].powerBIResourceId;
	}

	static get portalUrl(): string {
		return CLOUD_CONFIGS[this.cloud].portalUrl;
	}

	static get authenticationProvider(): string {
		if (this.authenticationMode == "ServicePrincipal") {
			return SERVICE_PRINCIPAL_AUTH_PROVIDER_ID;
		}
		return CLOUD_CONFIGS[this.cloud].authenticationProvider;
	}

	static get authenticationEndpoint(): string { return CLOUD_CONFIGS[this.cloud].authenticationEndpoint; }

	// the configured endpoints use the 'common' authority - for a specific (e.g. remote) tenant it has to be replaced by the tenant ID
	// e.g. https://login.microsoftonline.com/<tenantId>
	static getAuthenticationEndpointForTenant(tenantId: string): string {
		return this.authenticationEndpoint.replace(/\/common\/?$/i, `/${encodeURIComponent(tenantId)}`);
	}

	static get resourceId(): string {
		return CLOUD_CONFIGS[this.cloud].resourceId;
	}

	static get isSovereignCloud(): boolean {
		return this.cloud !== "GlobalCloud";
	}

	static get config(): vscode.WorkspaceConfiguration {
		return vscode.workspace.getConfiguration("fabricStudio");
	}

	static getValue<T>(key: string): T {
		if (ThisExtension.Logger) {
			ThisExtension.Logger.logTrace(`Getting configuration value for key '${key}'`);
		}
		const value: T = this.config.get<T>(key);
		if (ThisExtension.Logger) {
			ThisExtension.Logger.logTrace(`Retrieved configuration value for key '${key}': ${value}`);
		}
		return value;
	}

	static setValue<T>(key: string, value: T, target: boolean | vscode.ConfigurationTarget = null): void {
		ThisExtension.Logger.logInfo(`Setting configuration value for key '${key}' to '${value}'`);
		const result = this.config.update(key, value, target);
		ThisExtension.Logger.logInfo(`Set configuration value for key '${key}' to ${value}`);
	}

	static unsetValue(key: string, target: boolean | vscode.ConfigurationTarget = null): void {
		ThisExtension.Logger.logInfo(`Unetting configuration value for key '${key}'`);
		this.setValue(key, undefined, target);
		ThisExtension.Logger.logInfo(`Unset configuration value for key '${key}'`);
	}

	static applySettings(): void {
		const cloudConfig = CLOUD_CONFIGS[this.cloud];
		const required = cloudConfig.sovereignCloudEnvironment;
		if (!required) {
			return;
		}

		const sovereignConfig = vscode.workspace.getConfiguration("microsoft-sovereign-cloud");
		const current = sovereignConfig.get<string>("environment");
		if (current === required) {
			return;
		}
		if (current) {
			// AIDEV-NOTE: never overwrite an existing value; a "custom" environment can be valid for this cloud
			ThisExtension.Logger.logWarning(`'microsoft-sovereign-cloud.environment' is '${current}' but ${cloudConfig.friendlyName} requires '${required}'.`, current !== "custom");
			return;
		}

		// AIDEV-NOTE: Global target as it is about the signed-in identity; a Workspace target fails with no folder open
		ThisExtension.Logger.logInfo(`Setting 'microsoft-sovereign-cloud.environment' to '${required}' ...`);
		sovereignConfig.update("environment", required, vscode.ConfigurationTarget.Global).then(
			async () => {
				const action = await vscode.window.showInformationMessage(`Fabric Studio set 'microsoft-sovereign-cloud.environment' to '${required}' for ${cloudConfig.friendlyName}. Reload the window to sign in.`, "Reload Window");
				if (action == "Reload Window") {
					vscode.commands.executeCommand("workbench.action.reloadWindow");
				}
			},
			(error) => ThisExtension.Logger.logError(`Could not set 'microsoft-sovereign-cloud.environment': ${error}`, true)
		);
	}
}