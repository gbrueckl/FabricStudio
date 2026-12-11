export interface iServicePrincipalToken {
	accessToken: string;
	expiresOn: number; // epoch milliseconds
}

// Microsoft Entra ID does not allow cross-origin token requests for the client credentials flow,
// hence service principal authentication is not possible from within the browser.
export async function acquireServicePrincipalToken(
	_authority: string,
	_clientId: string,
	_clientSecret: string,
	_scope: string
): Promise<iServicePrincipalToken> {
	throw new Error("Service principal authentication is not supported in VS Code for the Web - please use VS Code Desktop.");
}
