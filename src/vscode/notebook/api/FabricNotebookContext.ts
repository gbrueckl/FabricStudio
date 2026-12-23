import * as vscode from 'vscode';
import { Helper } from '@utils/Helper';

const API_ROOT_PATH_ALIASES = ["PATH", "API_ROOT_PATH", "APIROOTPATH", "API_PATH", "APIPATH", "ROOTPATH", "ROOT_PATH"];
export class FabricNotebookContext {
	apiRootPath: string;
	uri: vscode.Uri;
	variables: { [key: string]: string } = {};

	constructor(apiRootPath: string) {
		this.apiRootPath = apiRootPath;
	}

	public setVariable(name: string, value: string): void {
		if (API_ROOT_PATH_ALIASES.includes(name.toUpperCase())) {
			this.apiRootPath = value;
		}
		else {
			this.variables[name.toUpperCase()] = value;
		}
	}

	public getVariable(name: string): string {
		if (API_ROOT_PATH_ALIASES.includes(name.toUpperCase())) {
			return this.apiRootPath;
		}
		return this.variables[name.toUpperCase()];
	}

	//#region static methods to track the context of the notebook
	private static _context: Map<string, FabricNotebookContext> = new Map<string, FabricNotebookContext>();


	static loadFromMetadata(metadata?: { [key: string]: any }): { [key: string]: any } {

		if (metadata == undefined) {
			metadata = {};
		}
		let newContext: FabricNotebookContext = FabricNotebookContext.generateFromOriginalMetadata(metadata);
		let guid = Helper.newGuid(); // we always generate a new guid for the current session

		FabricNotebookContext.set(guid, newContext);

		metadata.guid = guid;
		// remove context so it is not used unintentionally
		metadata.context = undefined;

		// we only return the guid as metadata
		return metadata;
	}

	static saveToMetadata(metadata: { [key: string]: any }): { [key: string]: any } {
		if (metadata?.guid) {
			const context = FabricNotebookContext.get(metadata.guid);
			// AIDEV-NOTE: only persist what is needed to restore the context - the URI is session specific (and a local path)
			metadata.context = context ? { apiRootPath: context.apiRootPath, variables: context.variables } : metadata.context;
			metadata.guid = undefined;
		}

		// we only return the context as metadata
		return metadata;
	}

	static generateFromOriginalMetadata(metadata?: { [key: string]: any }): FabricNotebookContext {
		let newContext = new FabricNotebookContext('/');

		if (metadata?.context) {
			if (metadata.context.apiRootPath) {
				newContext.apiRootPath = metadata.context.apiRootPath;
			}
			if (metadata.context.variables) {
				newContext.variables = metadata.context.variables;
			}
		}

		return newContext;
	}

	static set(guid: string, context: FabricNotebookContext): void {
		FabricNotebookContext._context.set(guid, context);
	}

	static get(guid: string): FabricNotebookContext {
		return FabricNotebookContext._context.get(guid);
	}

	/** Returns the context of the notebook the given URI belongs to - works for the notebook URI and for its cell URIs. */
	static getForUri(uri: vscode.Uri): FabricNotebookContext {
		// AIDEV-NOTE: resolve via the open notebook's metadata.guid - context.uri is only set for notebooks created via openNewNotebook,
		// not for notebooks opened from disk or saved under a new URI
		const uriString = uri.toString();
		const notebook = vscode.workspace.notebookDocuments.find((nb) =>
			nb.uri.toString() == uriString
			|| nb.getCells().some((cell) => cell.document.uri.toString() == uriString));

		if (notebook?.metadata?.guid) {
			const context = FabricNotebookContext.get(notebook.metadata.guid);
			if (context) {
				return context;
			}
		}

		for (let context of FabricNotebookContext._context.values()) {
			if (context.uri && context.uri.path == uri.path) {
				return context;
			}
		}
		return undefined;
	}
	//#endregion
}