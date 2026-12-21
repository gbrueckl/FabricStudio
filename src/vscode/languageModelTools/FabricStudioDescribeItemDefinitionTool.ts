import * as vscode from 'vscode';

// AIDEV-NOTE: The per item type definition parts are not part of the Swagger - Microsoft Learn returns its articles as markdown for "Accept: text/markdown".
const DEFINITIONS_BASE_URL = 'https://learn.microsoft.com/en-us/rest/api/fabric/articles/item-management/definitions/';
const OVERVIEW_URL = `${DEFINITIONS_BASE_URL}item-definition-overview`;

interface iDescribeItemDefinitionToolInput {
	/** The Fabric item type, e.g. Lakehouse, Notebook or SemanticModel. Omit it to get the overview and the list of documented item types. */
	itemType?: string;
}

interface iItemDefinitionArticle {
	title: string;
	url: string;
}

/** Returns the documented definition formats and parts of a Fabric item type from Microsoft Learn. */
export class FabricStudioDescribeItemDefinitionTool implements vscode.LanguageModelTool<iDescribeItemDefinitionToolInput> {
	private _documents = new Map<string, Promise<string>>();

	public async prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<iDescribeItemDefinitionToolInput>): Promise<vscode.PreparedToolInvocation> {
		return {
			invocationMessage: options.input.itemType
				? `Reading the Fabric item definition documentation for ${options.input.itemType}`
				: 'Reading the Fabric item definition overview'
		};
	}

	public async invoke(
		options: vscode.LanguageModelToolInvocationOptions<iDescribeItemDefinitionToolInput>,
		_token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const overview = await this.getDocument(OVERVIEW_URL);
		const articles = this.getArticles(overview);
		const itemType = options.input.itemType?.trim();

		let content: string;
		if (!itemType) {
			content = `${overview}\n\nDocumented item types: ${this.getArticleTitles(articles)}\n\nSource: ${OVERVIEW_URL}`;
		}
		else {
			const article = articles.get(this.normalize(itemType));
			if (!article) {
				throw new Error(`No item definition documentation found for item type '${itemType}'. Documented item types: ${this.getArticleTitles(articles)}.`);
			}
			content = `${await this.getDocument(article.url)}\n\nSource: ${article.url}`;
		}

		return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(content)]);
	}

	/** Downloads a Microsoft Learn article as markdown - cached for the session, failed downloads are retried on the next call. */
	private getDocument(url: string): Promise<string> {
		let document = this._documents.get(url);
		if (!document) {
			document = this.downloadDocument(url);
			this._documents.set(url, document);
			document.catch(() => this._documents.delete(url));
		}
		return document;
	}

	private async downloadDocument(url: string): Promise<string> {
		let response: Response;
		try {
			response = await fetch(url, { headers: { Accept: 'text/markdown' } });
		}
		catch (error) {
			const webHint = vscode.env.uiKind == vscode.UIKind.Web
				? ' Microsoft Learn might not allow requests from VS Code for the Web - use VS Code Desktop instead.'
				: '';
			throw new Error(`Could not download '${url}': ${error instanceof Error ? error.message : String(error)}.${webHint}`);
		}
		if (!response.ok) {
			throw new Error(`Could not download '${url}' (HTTP ${response.status} ${response.statusText}).`);
		}
		// remove the YAML front matter - it only contains page metadata
		return (await response.text()).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
	}

	/** Maps normalized item type names (from the link title and the article name) to the articles linked in the overview. */
	private getArticles(overview: string): Map<string, iItemDefinitionArticle> {
		const articles = new Map<string, iItemDefinitionArticle>();
		for (const [, linkTitle, articleName] of overview.matchAll(/\[([^\]]+)\]\(([a-z0-9-]+-definition)\)/gi)) {
			const article: iItemDefinitionArticle = {
				title: linkTitle.replace(/\s*(item\s+)?definition\s*$/i, ''),
				url: `${DEFINITIONS_BASE_URL}${articleName}`
			};
			// e.g. "SparkJobDefinition" matches the article name, "SemanticModel" the title, "Ontology" the first of "Ontology (new)" and "Ontology (old)"
			for (const key of [article.title, articleName.replace(/-definition$/i, ''), articleName]) {
				const normalizedKey = this.normalize(key);
				if (!articles.has(normalizedKey)) {
					articles.set(normalizedKey, article);
				}
			}
		}
		return articles;
	}

	private getArticleTitles(articles: Map<string, iItemDefinitionArticle>): string {
		return [...new Set([...articles.values()].map(article => article.title))].sort().join(', ');
	}

	private normalize(value: string): string {
		return value.replace(/\([^)]*\)/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
	}
}
