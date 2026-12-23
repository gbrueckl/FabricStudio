import * as vscode from 'vscode';
import { ThisExtension } from '../../../ThisExtension';
import { FabricSparkNotebook, FabricSparkNotebookCell } from './FabricSparkNotebook';
import { SparkLanguageConfig, SparkLanguageConfigs, SparkNotebookLanguage, SparkNotebookMagic } from './_types';

export class FabricSparkNotebookSerializer implements vscode.NotebookSerializer {
	public readonly label: string = 'Fabric Spark Notebook Serializer';

	// language-indepenent header (without comment-characters)
	private readonly HEADER_SUFFIX: string = `Fabric notebook source`;
	private readonly MAGIC_PREFIX: string = `MAGIC`; // cells with magic start with e.g. # MAGIC
	private readonly META_PREFIX: string = "META"; // metadata lines start with e.g. # META
	private readonly CODE_CELL_SUFFIX: string = "CELL"; // for code-cells
	private readonly PARAMETERS_CELL_SUFFIX: string = "PARAMETERS CELL"; // for the parameters code-cell
	private readonly METADATA_CELL_SUFFIX: string = "METADATA"; // additional metadata for code-cells. Follows directly after the code-cell
	private readonly MARKDOWN_CELL_SUFFIX: string = "MARKDOWN";
	private readonly CELL_SEPARATOR_ASTERIXES: string = "********************";

	private escapeRegex(value: string): string {
		return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	}

	private protectCellSeparators(value: string, commentChars: string): string {
		const escapedCommentChars = this.escapeRegex(commentChars);
		const escapedSeparator = this.escapeRegex(this.CELL_SEPARATOR_ASTERIXES);
		const separator = new RegExp(`(^|\\n)(${escapedCommentChars} (?:${this.PARAMETERS_CELL_SUFFIX}|${this.CODE_CELL_SUFFIX}|${this.MARKDOWN_CELL_SUFFIX}|${this.METADATA_CELL_SUFFIX}) ${escapedSeparator})(?=\\n|$)`, "gm");
		return value.replace(separator, "$1$2 ");
	}

	private restoreCellSeparators(value: string, commentChars: string): string {
		const escapedCommentChars = this.escapeRegex(commentChars);
		const escapedSeparator = this.escapeRegex(this.CELL_SEPARATOR_ASTERIXES);
		const separator = new RegExp(`(^|\\n)(${escapedCommentChars} (?:${this.PARAMETERS_CELL_SUFFIX}|${this.CODE_CELL_SUFFIX}|${this.MARKDOWN_CELL_SUFFIX}|${this.METADATA_CELL_SUFFIX}) ${escapedSeparator}) (?=\\n|$)`, "gm");
		return value.replace(separator, "$1$2");
	}

	// AIDEV-NOTE: internal keys we add to the VS Code metadata - they must not be written to the Fabric notebook source
	private readonly INTERNAL_NOTEBOOK_METADATA: string[] = ["notebookLanguage"];
	private readonly INTERNAL_CELL_METADATA: string[] = ["magic", "parameterCell"];

	private parseMetadata(value: string, escapedCommentChars: string): { [key: string]: any } {
		const metaStr = value.replace(new RegExp(`^${escapedCommentChars} ${this.META_PREFIX}\\s?`, "gm"), "").trim();
		return metaStr ? JSON.parse(metaStr) : {};
	}

	private serializeMetadata(metadata: { [key: string]: any }, internalKeys: string[], commentChars: string): string {
		const fabricMetadata = Object.fromEntries(Object.entries(metadata ?? {}).filter(([key]) => !internalKeys.includes(key)));
		if (Object.keys(fabricMetadata).length == 0) {
			return undefined;
		}
		const metaStr = JSON.stringify(fabricMetadata, null, 2).split("\n").map(line => `${commentChars} ${this.META_PREFIX} ${line}`).join("\n");
		return `${commentChars} ${this.METADATA_CELL_SUFFIX} ${this.CELL_SEPARATOR_ASTERIXES}\n\n${metaStr}`;
	}

	// language of the cells as stored in the cell metadata (META "language") by Fabric
	private readonly CELL_METADATA_LANGUAGES: { [key: string]: SparkNotebookMagic } = {
		"python": "pyspark",
		"r": "sparkr",
		"scala": "spark",
		"sparksql": "sql"
	};

	private getCellMetadataLanguage(magic: SparkNotebookMagic): string {
		return Object.keys(this.CELL_METADATA_LANGUAGES).find(key => this.CELL_METADATA_LANGUAGES[key] == magic);
	}

	// returns the cell magic (e.g. "%%sql" or "%%configure") if the code starts with one
	private getCellMagic(code: string): string {
		const firstToken = code.trimStart().split(/\s/)[0];
		if (/^%%\w+$/.test(firstToken)) {
			return firstToken;
		}
		return undefined;
	}

	private detectNotebookLanguage(commentChars: string, rawCells: string[], contents: string): SparkLanguageConfig {
		// AIDEV-NOTE: the notebook language is the metadata language of the first code cell without a magic
		// it must match the comment characters of the header as they are used for all prefixes when saving
		const escapedCommentChars = this.escapeRegex(commentChars);
		for (let i = 0; i < rawCells.length; i += 2) {
			if (rawCells[i] == this.MARKDOWN_CELL_SUFFIX || rawCells[i + 1].startsWith(`${commentChars} ${this.MAGIC_PREFIX}`)) {
				continue;
			}
			const meta = rawCells[i + 1].split(new RegExp(`^${escapedCommentChars} ${this.METADATA_CELL_SUFFIX} \\*{20}`, "m"))[1];
			const metaLanguage = meta ? this.parseMetadata(meta, escapedCommentChars)?.language : undefined;
			const magic = metaLanguage ? this.CELL_METADATA_LANGUAGES[metaLanguage.toLowerCase()] : undefined;
			const config = magic ? SparkLanguageConfigs.getConfigByMagic(magic) : undefined;
			if (config && config.commentChar == commentChars) {
				return config;
			}
			break; // only the first code cell without a magic is relevant
		}

		// fallback for files without cell metadata - derive it from the comment characters
		const languages: SparkLanguageConfig[] = SparkLanguageConfigs.getConfigsByCommentchars(commentChars);
		if (languages.length == 1) {
			return languages[0];
		}

		// Python and R both use "#"
		const rAssignments = contents.split("<-").length;
		const pythonAssignments = contents.split("=").length;
		if (rAssignments > pythonAssignments) {
			return SparkLanguageConfigs.getConfigByMagic("sparkr");
		}
		return SparkLanguageConfigs.getConfigByMagic("pyspark");
	}

	public async deserializeNotebook(data: Uint8Array, token: vscode.CancellationToken): Promise<FabricSparkNotebook> {
		var contents = Buffer.from(data).toString();
		contents = contents.replace(/\r/gm, ""); // remove any carriage returns

		if (!contents.trim()) {
			ThisExtension.Logger.logWarning("Not a Fabric Spark Notebook source file. Creating new Notebook.", true);
			return { cells: [] };
		}

		const lines: string[] = contents.trimStart().split("\n");
		let firstLineWithCode: number = 1;
		if (!lines[0].trimEnd().endsWith(this.HEADER_SUFFIX)) {
			ThisExtension.Logger.logWarning("File is not a valid Fabric Spark Notebook source file.", true);
			firstLineWithCode = 0;
		}

		const commentChars = lines[0].split(" ")[0];
		const escapedCommentChars = this.escapeRegex(commentChars);

		let cellLanguage: SparkNotebookLanguage = undefined;
		let notebook: FabricSparkNotebook = new FabricSparkNotebook([]);

		const source = lines.slice(firstLineWithCode).join("\n").trimStart();
		const cellStartRegex = new RegExp(`^${escapedCommentChars} (${this.PARAMETERS_CELL_SUFFIX}|${this.CODE_CELL_SUFFIX}|${this.MARKDOWN_CELL_SUFFIX}) \\*{20}\\n\\n`, "gm");
		const firstCellStart = cellStartRegex.exec(source);
		const cellSource = firstCellStart ? source.substring(firstCellStart.index) : "";
		const notebookMetaSource = firstCellStart ? source.substring(0, firstCellStart.index).trim() : source.trim();

		if (notebookMetaSource.startsWith(`${commentChars} ${this.METADATA_CELL_SUFFIX} ${this.CELL_SEPARATOR_ASTERIXES}`)) {
			const notebookMeta = notebookMetaSource.substring(`${commentChars} ${this.METADATA_CELL_SUFFIX} ${this.CELL_SEPARATOR_ASTERIXES}`.length);
			notebook.metadata = this.parseMetadata(notebookMeta, escapedCommentChars);
		}

		const splitRegex = new RegExp(`^${escapedCommentChars} (${this.PARAMETERS_CELL_SUFFIX}|${this.CODE_CELL_SUFFIX}|${this.MARKDOWN_CELL_SUFFIX}) \\*{20}\\n\\n`, "gm");
		const rawCells: string[] = cellSource.split(splitRegex).slice(1);

		const notebookLanguage: SparkLanguageConfig = this.detectNotebookLanguage(commentChars, rawCells, contents);

		// AIDEV-NOTE: Keep the detected language in metadata so repeated saves retain SQL/Scala comment syntax.
		notebook.metadata = { ...notebook.metadata, notebookLanguage };
		let cellNum = 0;
		let cell: FabricSparkNotebookCell;
		while (cellNum < rawCells.length / 2) {
			const cellType = rawCells[cellNum * 2];
			const rawCell = rawCells[cellNum * 2 + 1];

			if (cellType == this.CODE_CELL_SUFFIX || cellType == this.PARAMETERS_CELL_SUFFIX) {
				let splitMeta = rawCell.split(new RegExp(`^${escapedCommentChars} ${this.METADATA_CELL_SUFFIX} \\*{20}`, "gm"));

				let code = splitMeta[0].trim();
				let meta = splitMeta.length > 1 ? splitMeta[1].trim() : undefined;

				cell = new FabricSparkNotebookCell(vscode.NotebookCellKind.Code, code, notebookLanguage.vscodeLanguage);
				if (cellType == this.PARAMETERS_CELL_SUFFIX) {
					cell.metadata = { parameterCell: true };
				}

				// check for magic
				if (code.startsWith(`${commentChars} ${this.MAGIC_PREFIX}`)) {
					const magicLine = code.split("\n")[0];
					const magic = magicLine.replace(new RegExp(`^${escapedCommentChars} ${this.MAGIC_PREFIX} `, "gm"), "").trim();
					cellLanguage = SparkLanguageConfigs.getLanguageByMagic(magic);
					// AIDEV-NOTE: non-language magics (e.g. %%configure) keep the language of the notebook
					cell.languageId = SparkLanguageConfigs.getConfigByMagic(magic as SparkNotebookMagic)?.vscodeLanguage ?? notebookLanguage.vscodeLanguage;
					cell.metadata = { ...cell.metadata, magic: magic };
					cell.value = code.split("\n").map(line => line.replace(new RegExp(`^${escapedCommentChars} ${this.MAGIC_PREFIX} `, "gm"), "")).join("\n");
				}

				// Parse metadata from value
				if (meta) {
					cell.metadata = { ...cell.metadata, ...this.parseMetadata(meta, escapedCommentChars) };
				}
				cell.value = this.restoreCellSeparators(cell.value, commentChars);
			}
			else if (cellType == this.MARKDOWN_CELL_SUFFIX) {
				const splitMeta = rawCell.split(new RegExp(`^${escapedCommentChars} ${this.METADATA_CELL_SUFFIX} \\*{20}`, "gm"));
				// markdown lines are stored as comments (e.g. "# # Heading") - remove the leading comment characters
				const markdown = splitMeta[0].trim().split("\n").map(line => line.replace(new RegExp(`^${escapedCommentChars} ?`), "")).join("\n");
				cell = new FabricSparkNotebookCell(vscode.NotebookCellKind.Markup, markdown, "markdown");
				if (splitMeta.length > 1) {
					cell.metadata = this.parseMetadata(splitMeta[1], escapedCommentChars);
				}
			}

			notebook.cells.push(cell);
			cellNum++;
		}

		return notebook;
	}


	public async serializeNotebook(data: FabricSparkNotebook, token: vscode.CancellationToken): Promise<Uint8Array> {
		let notebook: FabricSparkNotebook = data;

		// Determine notebook language, default to pyspark if not specified
		let notebookLanguage: SparkLanguageConfig = notebook.metadata?.notebookLanguage || SparkLanguageConfigs.getConfigByMagic("pyspark");
		const commentChars = notebookLanguage.commentChar;

		let output = `${commentChars} ${this.HEADER_SUFFIX}\n\n`;

		// Serialize notebook metadata
		const notebookMeta = this.serializeMetadata(notebook.metadata, this.INTERNAL_NOTEBOOK_METADATA, commentChars);
		if (notebookMeta) {
			output += `${notebookMeta}\n\n`;
		}

		// Serialize cells
		for (const cell of notebook.cells as FabricSparkNotebookCell[]) {
			let cellType: string;
			let cellContent: string;

			let cellMetadata: { [key: string]: any } = cell.metadata;

			if (cell.kind === vscode.NotebookCellKind.Code) {
				cellType = cell.metadata?.parameterCell ? this.PARAMETERS_CELL_SUFFIX : this.CODE_CELL_SUFFIX;
				cellContent = cell.value;

				// Handle magic if present - also for new cells where the magic was typed (e.g. "%%sql")
				const magic: string = cell.metadata?.magic ?? this.getCellMagic(cell.value);
				if (magic) {
					cellContent = cell.value.split("\n").map(line => `${commentChars} ${this.MAGIC_PREFIX} ${line}`).join("\n");
				}
				cellContent = this.protectCellSeparators(cellContent, commentChars);

				// AIDEV-NOTE: new cells have no metadata yet - Fabric expects the language of the cell (notebook language or magic)
				if (!cellMetadata?.language) {
					const cellLanguage = magic ? SparkLanguageConfigs.getConfigByMagic(magic) : notebookLanguage;
					cellMetadata = {
						language: this.getCellMetadataLanguage(cellLanguage?.magic ?? notebookLanguage.magic),
						language_group: notebook.metadata?.kernel_info?.name ?? "synapse_pyspark",
						...cellMetadata
					};
				}
			}
			else if (cell.kind === vscode.NotebookCellKind.Markup) {
				cellType = this.MARKDOWN_CELL_SUFFIX;
				// markdown lines are stored as comments (e.g. "# # Heading")
				cellContent = cell.value.split("\n").map(line => `${commentChars} ${line}`).join("\n");
			}

			const cellMeta = this.serializeMetadata(cellMetadata, this.INTERNAL_CELL_METADATA, commentChars);
			if (cellMeta) {
				cellContent += `\n\n${cellMeta}`;
			}

			output += `${commentChars} ${cellType} ${this.CELL_SEPARATOR_ASTERIXES}\n\n${cellContent}\n\n`;	
		}

		return Buffer.from(output);
	}
	public async xxx(data: FabricSparkNotebook, token: vscode.CancellationToken): Promise<Uint8Array> {
		// // Map the Notebook data into the format we want to save the Notebook data as
		// let notebook: FabricSparkNotebook = data;

		// let notebookLanguage: DatabricksLanguageMapping = notebook.metadata.notebookLanguage;

		// for (const cell of notebook.cells as FabricSparkNotebookCell[]) {
		// 	if (cell.kind == vscode.NotebookCellKind.Markup) {
		// 		cell.magic = "%%md";
		// 		cell.value = `${notebookLanguage.commentCharacters} ${this.MAGIC_PREFIX} ${cell.magic}\n${cell.value}`;
		// 	}

		// 	if (cell.magic) {
		// 		cell.value = cell.value.replace("\n", `\n${notebookLanguage.commentCharacters} ${this.MAGIC_PREFIX} `);
		// 	}
		// }

		// const headerLine = `${notebookLanguage.commentCharacters} ${this.HEADER_SUFFIX}\n`;
		// const codeLines = notebook.cells.flatMap(x => x.value).join(`\n\n${notebookLanguage.commentCharacters} ${this.CELL_SEPARATOR_SUFFIX}\n\n`)


		// // Give a string of all the data to save and VS Code will handle the rest
		// return await Buffer.from(headerLine + codeLines);

		return undefined;
	}
}